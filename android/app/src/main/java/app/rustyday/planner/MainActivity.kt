package app.rustyday.planner

import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.webkit.*
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager.Authenticators
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.Locale

private const val ROOT="https://appassets.androidplatform.net/"

class MainActivity:FragmentActivity(){
    private lateinit var shell:TodayScreen
    private var nowView:android.app.AlertDialog?=null
    private var scheduled=false
    private fun <T> observable(initial:T)=kotlin.properties.Delegates.observable(initial){_,_,_->queueRender()}
    private val backAction=object:OnBackPressedCallback(false){
        override fun handleOnBackPressed(){
            when {
                showNow->showNow=false
                modal->dispatch("back")
                else->navigate("Today")
            }
        }
    }
    private fun queueRender(){
        if(!::shell.isInitialized||scheduled)return
        scheduled=true
        shell.root.post {
            scheduled=false
            if(!isDestroyed&&!isFinishing)render()
        }
    }
    private fun render(){
        if(!locked&&!local&&!checking&&web==null)web=createWeb()
        val data=if(loaded&&page=="Today"&&!modal&&summary.optBoolean("nativeToday"))summary else null
        shell.render(loaded,locked,page,sections,arabic,web,data,local)
        backAction.isEnabled=!locked&&(modal||page!="Today"||showNow)
        if(showNow&&!locked&&nowView==null){
            nowView=showNowPanel(this,summary,{showNow=false;nowView=null}){key,value->
                if(key=="route")navigate(value)else dispatch(key,value)
            }
        }else if(!showNow||locked){
            nowView?.dismiss()
            nowView=null
        }
    }
    private val movement by lazy{Movement(this)}
    private var arabic by observable(false)
    private fun ui(text:String):String=if(!arabic)text else mapOf("Today" to "النهارده","Goals" to "الأهداف","Checklist" to "المهام","Schedule" to "الجدول","Revision" to "المراجعة","Assistant" to "المساعد","Areas" to "المجالات","Insights" to "التقارير","Settings" to "الإعدادات","Now" to "دلوقتي","More" to "المزيد")[text]?:text
    private var modal by observable(false)
    private val vault by lazy { LocalVault(this) }
    private var loaded by observable(false)
    private var local by observable(false)
    private var checking by observable(true)
    private var busy=false
    @Volatile private var foreground=false
    @Volatile private var nativeSync=false
    private var syncing=false
    private var syncDue=0L
    private var syncState=0
    private fun synchronize(){
        if(!nativeSync||!foreground||locked||busy||syncing||syncDue>android.os.SystemClock.elapsedRealtime())return
        syncing=true
        syncDue=android.os.SystemClock.elapsedRealtime()+25000
        lifecycleScope.launch{
            try{
                val reply=localDay.synchronize{foreground&&nativeSync}
                if(reply==null||reply.optBoolean("more"))syncDue=0
                if(reply!=null&&local&&foreground&&!locked){
                    val changed=syncState!=1||reply.has("update")
                    syncState=1
                    if(changed)step()
                }
            }catch(e:RenewSession){
                if(local&&foreground&&!locked&&!busy)planner() else syncDue=0
            }catch(e:Exception){
                val changed=syncState!=2
                syncState=2
                if(changed&&local&&foreground&&!locked)step()
            }finally{syncing=false}
        }
    }
    private var handoff=""
    private val localDay by lazy{LocalDay(applicationContext,vault)}
    private fun planner(action:String="",value:String=""){
        if(busy)return
        dictation.cancel()
        if(action=="page"||action=="route")destination=value
        else handoff=action
        page="Today"
        loaded=false
        nativeSync=false
        local=false
        checking=false
    }
    private fun step(action:String="refresh",value:String=""){
        if(busy||locked||(!checking&&!local))return
        if(action=="page"||action=="route"){
            if(value=="Today"){return}
            if(value in listOf("Schedule","Goals","Checklist")){step(value,"0");return}
            planner(action,value);return
        }
        busy=true
        lifecycleScope.launch{
            val pg=if(action=="tasks")value.toIntOrNull()?:0 else summary.optInt("page")
            val result=try{localDay.step(action,value,pg)}catch(e:Exception){
                if(action!="refresh")toast("Check your last change in the planner.")
                null
            }finally{busy=false}
            if(isFinishing||isDestroyed)return@launch
            if(result==null||result.optBoolean("handoff")){
                val route=result?.optString("route").orEmpty()
                if(route in sections)planner("route",route)else planner(route)
                return@launch
            }
            if(result.has("panel")){
                if(!foreground)return@launch
                val menu=result.getJSONObject("panel")
                val choices=menu.getJSONArray("options")
                val labels=Array(choices.length()){choices.getJSONObject(it).getString("label")}
                shell.overview(menu.getString("title"),menu.getString("body"),labels.toList()){ idx->
                    val item=choices.getJSONObject(idx)
                    step(item.getString("action"),item.getString("value"))
                }
                return@launch
            }
            if(result.has("review")){
                if(!foreground)return@launch
                val info=result.getJSONObject("review")
                val token=info.getString("token")
                val choices=listOf(info.getString("save"),info.optString("credit")).filter{it.isNotBlank()}
                shell.overview(info.getString("title"),"",choices){i->step(if(i==0)"saveTime" else "creditTime",token)}
                return@launch
            }
            if(result.has("comparison")){
                android.app.AlertDialog.Builder(this@MainActivity)
                    .setTitle(if(arabic)"قارن الخطط" else "Workload comparison").setMessage(result.getString("report"))
                    .setPositiveButton(if(arabic)"التفاصيل" else "View details"){_,_->planner("scenarios")}
                    .setNegativeButton(if(arabic)"إغلاق" else "Close",null).show()
                return@launch
            }
            val view=result.getJSONObject("view")
            if(!local&&(destination.isNotEmpty()||shared.isNotEmpty())){planner();return@launch}
            if(action=="approve"&&view.optString("message").isBlank())shell.clearDraft()
            if(view.has("sections")){
                val pages=view.getJSONArray("sections")
                sections=List(pages.length()){pages.getString(it)}
            }
            nativeSync=view.optBoolean("linked")
            if(nativeSync){
                if(action!="refresh"&&action!="tasks")syncDue=0
                view.put("cloud",syncState)
            }
            summary=view
            arabic=view.optBoolean("ar")
            local=true;checking=false;loaded=true
            synchronize()
            if(destination.isNotEmpty()||shared.isNotEmpty()){planner();return@launch}
            val message=view.optString("message")
            if(message.isNotEmpty())toast(message)
            if(view.optString("preview").isNotBlank()&&foreground){
                android.app.AlertDialog.Builder(this@MainActivity).setTitle(if(arabic)"راجع قبل الإضافة" else "Review change")
                    .setMessage(view.optString("preview")).setNegativeButton(if(arabic)"إلغاء" else "Cancel",null)
                    .setPositiveButton(if(arabic)"إضافة" else "Save"){_,_->step("approve",view.getString("approval"))}.show()
            }
            val minutes=view.optInt("breakOffer")
            if(minutes>0&&foreground){
                android.app.AlertDialog.Builder(this@MainActivity)
                    .setTitle(if(arabic)"تبدأ راحة $minutes دقيقة؟" else "Start a $minutes min break?")
                    .setPositiveButton(if(arabic)"ابدأ" else "Start"){_,_->step("break",minutes.toString())}
                    .setNegativeButton(if(arabic)"لاحقًا" else "Skip",null).show()
            }
            schedule(JSONObject().put("end",if(view.optBoolean("alarm"))view.optLong("end") else 0L))
            setReminderTimes(view.optString("deadlines"))
            val label=view.optString("widget")
            if(state().getString("next","")!=label){state().edit().putString("next",label).apply();updateWidget()}
        }
    }
    private var showNow by observable(false)
    private var summary by observable(JSONObject())
    private var page by observable("Today")
    private var locked by observable(false)
    private var unlockPending=false
    private var shared=""
    private var exportText=""
    private var engines:TextToSpeech?=null
    private var web:WebView?=null
    private var wakeCache="{}"
    private var destination=""
    private var wakeChecked=0L
    private var sections by observable(listOf("Today","Checklist","Schedule","Goals","Revision","Areas","Insights","Assistant","Settings"))
    private fun toast(s:String)=Toast.makeText(this,s,Toast.LENGTH_SHORT).show()
    private fun dispatch(action:String,text:String=""){
        if(!loaded||locked)return
        if(local){step(action,text);return}
        web?.evaluateJavascript("window.dispatchEvent(new CustomEvent('rd',{detail:{action:"+JSONObject.quote(action)+",text:"+JSONObject.quote(text)+"}}))",null)
    }
    private fun returnToDay(policy:String){
        dictation.cancel()
        val old=web?:return
        if(!foreground||local||busy||locked||checking||page!="Today"||modal||showNow||
            transfer!=null||waitingFile!=null||fileCallback!=null||shared.isNotEmpty()||destination.isNotEmpty())return
        if(policy.isBlank()||runCatching{vault.load("home")!=policy}.getOrDefault(true))return
        checking=true
        loaded=false
        old.stopLoading()
        old.removeJavascriptInterface("Rusty")
        (old.parent as? android.view.ViewGroup)?.removeView(old)
        web=null
        old.destroy()
        syncState=0
        syncDue=0L
        step()
    }
    private fun navigate(s:String){
        if(!loaded||busy)return
        if(!local)page=s
        dispatch("page",s)
    }
    private val healthPreview=HealthPreview(this,{
        foreground&&!locked&&!local&&page=="Settings"&&state().getBoolean("healthPreview",false)&&!state().getBoolean("private",false)
    }){info->
        if(!locked&&!local&&page=="Settings")web?.evaluateJavascript("window.dispatchEvent(new CustomEvent('rdhealth',{detail:$info}))",null)
    }
    private val dictation=VoiceCapture(this,this,{engine->
        foreground&&!locked&&!local&&page=="Assistant"&&!state().getBoolean("private",false)&&
            state().getBoolean(if(engine=="local")"local" else "cloud",false)
    }){name,detail->
        web?.evaluateJavascript("window.dispatchEvent(new CustomEvent('$name',{detail:$detail}))",null)
    }
    private val pin=registerForActivityResult(ActivityResultContracts.StartActivityForResult()){result->
        unlockPending=false
        if(result.resultCode==Activity.RESULT_OK)unlocked()
    }
    private val export=registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")){uri->
        if(uri!=null && exportText.isNotBlank()){
            val copy=exportText
            Thread { runCatching{contentResolver.openOutputStream(uri)?.bufferedWriter()?.use{it.write(copy)}}.onFailure{runOnUiThread{toast("Could not write backup")}} }.start()
        }
        exportText=""
    }
    private var transfer:java.io.File?=null
    private var fileName="download"
    private var waitingFile:java.io.File?=null
    private val saveFile=registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")){uri->
        val file=waitingFile
        waitingFile=null
        if(file!=null)Thread{
            try{if(uri!=null)file.inputStream().use{input->requireNotNull(contentResolver.openOutputStream(uri)).use{output->input.copyTo(output)}}}
            catch(e:Exception){runOnUiThread{toast("Could not save the selected file.")}}
            finally{file.delete()}
        }.start()
    }
    private var fileCallback:ValueCallback<Array<android.net.Uri>>?=null
    private val importFile=registerForActivityResult(ActivityResultContracts.OpenDocument()){uri->fileCallback?.onReceiveValue(uri?.let{arrayOf(it)});fileCallback=null}
    private fun unlocked(){locked=false;unlockPending=false;dispatch("refresh");deliver()}
    @Suppress("DEPRECATION")
    private fun unlock(){
        if(unlockPending)return
        unlockPending=true
        if(Build.VERSION.SDK_INT<30){
            val i=getSystemService(KeyguardManager::class.java).createConfirmDeviceCredentialIntent("RUSTYDAY","Unlock planner")
            if(i!=null)pin.launch(i)else unlockPending=false
            return
        }
        val prompt=BiometricPrompt(this,mainExecutor,object:BiometricPrompt.AuthenticationCallback(){
            override fun onAuthenticationSucceeded(result:BiometricPrompt.AuthenticationResult){unlocked()}
            override fun onAuthenticationError(errorCode:Int,errString:CharSequence){unlockPending=false;toast(errString.toString())}
        })
        prompt.authenticate(BiometricPrompt.PromptInfo.Builder().setTitle("Unlock RUSTYDAY").setAllowedAuthenticators(Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL).build())
    }
    private fun deliver(){
        if(local&&(destination.isNotEmpty()||shared.isNotEmpty())){planner();return}
        if(loaded&&!locked&&handoff.isNotEmpty()){val action=handoff;handoff="";dispatch(action)}
        if(loaded&&!locked&&destination.isNotEmpty()){
            if(destination=="Capture")dispatch("now")else dispatch("page",destination)
            destination=""
        }
        if(loaded&&!locked&&shared.isNotEmpty()){dispatch("add",shared);shared=""}}
    private fun speak(t:String){
        val play={engines?.apply{language=if(t.any{it.code in 1536..1791})Locale.forLanguageTag("ar-EG")else Locale.US;speak(t,TextToSpeech.QUEUE_FLUSH,null,"briefing")}}
        if(engines!=null)play()else engines=TextToSpeech(this){if(it==TextToSpeech.SUCCESS)play()}
    }
    inner class Device{
        @JavascriptInterface fun send(action:String,value:String):String{
            if(action.startsWith("vault:"))return runCatching{
                val slot=action.substringAfterLast(":")
                require(slot!="health")
                if(action.startsWith("vault:read:"))vault.load(slot) else {vault.save(slot,value);"ok"}
            }.getOrDefault("!error")
            if(action.startsWith("file"))return runCatching{
                when(action){
                    "fileBegin"->{
                        transfer?.delete()
                        transfer=java.io.File.createTempFile("rd-transfer-",".tmp",cacheDir)
                        fileName=java.io.File(value).name.take(140).ifEmpty{"download"}
                    }
                    "fileChunk"->{
                        val f=requireNotNull(transfer)
                        check(value.length<=65536&&f.length()<26214400)
                        f.appendBytes(android.util.Base64.decode(value,android.util.Base64.NO_WRAP))
                    }
                    "fileSave"->{
                        check(waitingFile==null)
                        waitingFile=transfer
                        transfer=null
                        runOnUiThread{saveFile.launch(fileName)}
                    }
                    "fileCancel"->{transfer?.delete();transfer=null}
                    else->error("unknown action")
                }
                "ok"
            }.getOrDefault("")
            if(action in setOf("healthSaved","healthClear","healthSave")){
                if(!foreground||locked||local||page!="Settings"||!state().getBoolean("healthPreview",false)||state().getBoolean("private",false))return ""
                return runCatching{
                    if(action=="healthClear"){vault.save("health","");return@runCatching "ok"}
                    val existing=org.json.JSONArray(vault.load("health").ifBlank{"[]"})
                    if(action=="healthSaved")return@runCatching existing.toString()
                    val v=JSONObject(value)
                    val metric=v.getString("type")
                    val total=v.getLong("total")
                    val at=v.getLong("at")
                    require(metric in setOf("steps","sleep") && total in 0L..(if(metric=="steps")1000000L else 86400000L))
                    require(at in (System.currentTimeMillis()-300000)..System.currentTimeMillis())
                    val rows=org.json.JSONArray().put(JSONObject().put("type",metric).put("at",at).put("total",total))
                    for(i in 0 until existing.length())if(existing.getJSONObject(i).getString("type")!=metric)rows.put(existing.getJSONObject(i))
                    vault.save("health",rows.toString())
                    "ok"
                }.getOrDefault("")
            }
            if(action=="voiceStatus")return dictation.statusJson()
            if(action=="samsung"){
                val power=getSystemService(android.os.PowerManager::class.java)
                return JSONObject().put("samsung",Build.MANUFACTURER.equals("samsung",true)).put("saver",power.isPowerSaveMode).put("unrestricted",power.isIgnoringBatteryOptimizations(packageName)).toString()
            }
            if(action=="recentAlerts")return state().getString("recentAlerts","").orEmpty()
            if(action=="usageMinutes")return if(locked)"restricted" else runCatching{todayUsage(value)}.getOrDefault("unavailable")
            if(action=="accessStatus")return if(usageAllowed())"allowed" else "restricted"
            if(action=="wake"){
                if(!usageAllowed()){
                    wakeCache="{}"
                    state().edit().remove("candidate").apply()
                    return JSONObject().put("restricted",true).toString()
                }
                if(System.currentTimeMillis()-wakeChecked>60000){
                    wakeChecked=System.currentTimeMillis()
                    wakeCache=runCatching{
                        val fresh=sample()
                        val stored=JSONObject(state().getString("candidate","{}")?:"{}")
                        if(fresh.optLong("time")>=stored.optLong("time"))fresh.toString()else stored.toString()
                    }.getOrDefault("{}")
                }
                return wakeCache.toString()
            }
            runOnUiThread {
                runCatching {
                    when(action){
                        "surfaces"->{
                            val j=JSONObject(value)
                            val start=j.optBoolean("motion")&&!state().getBoolean("motion",false)
                            arabic=j.optBoolean("arabic")
                            configure(j)
                            dictation.onSurfacesChanged()
                            if(start)movement.start()else if(!j.optBoolean("motion"))movement.stop()
                        }
                        "healthPreview"->healthPreview.preview(value)
                        "healthCancel"->healthPreview.invalidate()
                        "deviceSettings"->startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+packageName)))
                        "batterySettings"->startActivity(Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS))
                        "silence"->engines?.stop()
                        "external"->{
                            val u=android.net.Uri.parse(value)
                            if(u.scheme=="https"&&!u.host.isNullOrBlank()&&u.userInfo==null)startActivity(Intent(Intent.ACTION_VIEW,u))
                        }
                        "modal"->modal=(value=="1")
                        "ready"->{loaded=true;deliver()}
                        "nav"->{sections=value.split("|");if(page !in sections){page="Today";dictation.cancel()}}
                        "summary"->summary=JSONObject(value)
                        "active"->{if(value!="Assistant")dictation.cancel();page=value}
                        "returnToday"->returnToDay(value)
                        "notifyPermission"->if(Build.VERSION.SDK_INT>=33)requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),18)
                        "notify"->{val j=JSONObject(value);sendNotice(j.getString("title"),j.getString("msg"))}
                        "deadlines"->setReminderTimes(value)
                        "timer"->schedule(JSONObject(value))
                        "widget"->{if(value!=state().getString("next","")){state().edit().putString("next",value.take(120)).apply();updateWidget()}}
                        "usage"->startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                        "say"->speak(value.take(2000))
                        "pause"->{dictation.cancel();engines?.stop();schedule(JSONObject());setReminderTimes("")}
                        "dictate"->dictation.dictate(value)
                        "stopVoice"->dictation.done()
                        "cancelVoice"->dictation.cancel()
                        "installVoice"->dictation.install()
                        "removeVoice"->dictation.remove()
                        "export"->{exportText=value;export.launch("RUSTYDAY-backup.json")}
                        "lock"->{
                            if(!getSystemService(KeyguardManager::class.java).isDeviceSecure)toast("Set a device PIN first.")
                            else{
                                val use=!state().getBoolean("lock",false)
                                state().edit().putBoolean("lock",use).apply();updateWidget()
                                if(use)dictation.cancel()
                                locked=use
                                toast(if(use)"App lock enabled." else "App lock disabled.")
                            }
                        }
                    }
                }.onFailure{toast("This service is unavailable on this device.")}
            }
            return ""
        }
    }
    @SuppressLint("SetJavaScriptEnabled")
    private fun createWeb():WebView{
        return WebView(this).apply{
            setBackgroundColor(0xff1e1b19.toInt())
            settings.javaScriptEnabled=true
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT,true)
            settings.domStorageEnabled=true
            settings.allowFileAccess=false
            settings.allowContentAccess=false
            settings.mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(Device(),"Rusty")
            webViewClient=object:WebViewClient(){
                override fun onRenderProcessGone(view:WebView,detail:android.webkit.RenderProcessGoneDetail):Boolean{
                    (view.parent as? android.view.ViewGroup)?.removeView(view)
                    web=null
                    view.destroy()
                    if(!isFinishing)recreate()
                    return true
                }
                override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest)=true
                override fun shouldInterceptRequest(view:WebView,req:WebResourceRequest):WebResourceResponse?{
                    val u=req.url
                    fun denied()=WebResourceResponse("text/plain","UTF-8",403,"Denied",emptyMap(),ByteArrayInputStream(byteArrayOf()))
                    if(u.scheme!="https")return denied()
                    if(u.host=="api.github.com"&&req.method=="GET"&&u.path?.matches(Regex("/repos/[a-z0-9-]+/[a-z0-9_.-]+/issues"))==true)return null
                    if(u.host?.endsWith(".supabase.co")==true)return null
                    if(!u.toString().startsWith(ROOT))return denied()
                    val key=u.path?.trimStart('/')?:"index.html"
                    if(key.contains(".."))return denied()
                    val mime=when(key.substringAfterLast('.')){
                        "js"->"application/javascript"
                        "html"->"text/html"
                        "css"->"text/css"
                        "woff2"->"font/woff2"
                        "woff"->"font/woff"
                        "svg"->"image/svg+xml"
                        else->return denied()
                    }
                    return runCatching{WebResourceResponse(mime,if(mime.startsWith("font"))null else "UTF-8",assets.open(key))}.getOrElse{denied()}
                }
            }
            webChromeClient=object:WebChromeClient(){
                override fun onJsConfirm(view:WebView,url:String,message:String,result:JsResult):Boolean{
                    android.app.AlertDialog.Builder(this@MainActivity).setMessage(message).setPositiveButton("Continue"){_,_->result.confirm()}.setNegativeButton("Cancel"){_,_->result.cancel()}.setOnCancelListener{result.cancel()}.show();return true
                }
                override fun onShowFileChooser(view:WebView,cb:ValueCallback<Array<android.net.Uri>>,params:FileChooserParams):Boolean{
                    fileCallback?.onReceiveValue(null);fileCallback=cb;importFile.launch(if(params.acceptTypes.any{it=="*/*"})arrayOf("*/*")else arrayOf("application/json"));return true
                }
            }
            loadUrl(ROOT+"index.html")
        }
    }
    private fun receive(i:Intent?){
        if(i?.action=="app.rustyday.planner.OPEN"){
            val d=i.getStringExtra("route")
            if(d in listOf("Capture","Checklist","Goals","Today","Schedule"))destination=d.orEmpty()
            i.removeExtra("route")
        }
        if(i?.action==Intent.ACTION_SEND)shared=i.getStringExtra(Intent.EXTRA_TEXT)?.take(180).orEmpty()
        deliver()
    }
    override fun onNewIntent(i:Intent){super.onNewIntent(i);receive(i)}
    override fun onCreate(b:Bundle?){
        super.onCreate(b)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        locked=state().getBoolean("lock",false)
        shell=TodayScreen(this,::ui){action,value->
            when(action){
                "unlock"->unlock()
                "nowPanel"->showNow=true
                "route"->navigate(value)
                else->dispatch(action,value)
            }
        }
        setContentView(shell.root)
        onBackPressedDispatcher.addCallback(this,backAction)
        receive(intent)
        if(locked||destination.isNotEmpty()||shared.isNotEmpty())checking=false else step()
        render()
        lifecycleScope.launch{
            while(true){delay(60000);if(local&&foreground&&!locked)step()}
        }
        lifecycleScope.launch{
            while(true){delay(5000);synchronize()}
        }
    }
    override fun onStop(){foreground=false;dictation.cancel();shell.pause();showNow=false;super.onStop();web?.onPause();movement.stop();if(state().getBoolean("lock",false)&&!unlockPending)locked=true}
    override fun onResume(){super.onResume();syncDue=0;foreground=true;shell.resume();wakeChecked=0L;web?.onResume();if(state().getBoolean("motion",false)&&!locked)movement.start();if(!locked){deliver();dispatch("refresh")}}
    override fun onDestroy(){dictation.destroy();nowView?.dismiss();shell.pause();transfer?.delete();waitingFile?.delete();engines?.shutdown();web?.destroy();super.onDestroy()}
}
