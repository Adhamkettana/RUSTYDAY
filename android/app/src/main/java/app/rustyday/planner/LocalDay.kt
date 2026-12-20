package app.rustyday.planner

import android.content.Context
import com.dokar.quickjs.quickJs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

// Run the bundled planner in isolation. No Android or network functions are registered.
class LocalDay(private val context: Context,private val vault:LocalVault){
    companion object { private val lock=Mutex() }
    suspend fun synchronize(active:()->Boolean):JSONObject?=withContext(Dispatchers.IO){
        val (policy,account,initial)=lock.withLock{Triple(vault.load("home"),vault.load("account"),vault.load("planner"))}
        if(account.isBlank()||policy.isBlank())return@withContext null
        fun valid()=active()&&!context.state().getBoolean("lock",false)&&policy==vault.load("home")&&account==vault.load("account")
        val result=try{dashboardSync(context,JSONObject(policy),account,initial,::valid)}catch(e:RenewSession){
            if(!valid())return@withContext null
            val fresh=renewAccount(JSONObject(policy),account)
            synchronized(vault){if(vault.load("account")==account)vault.save("account",fresh)}
            return@withContext null
        }
        withContext(Dispatchers.Main.immediate){
            lock.withLock{
                if(!valid()||vault.load("planner")!=initial)return@withLock null
                if(result.has("update")){
                    vault.save("quick","")
                    vault.save("planner",result.getString("update"))
                }
                result
            }
        }
    }
    private var lastSample:JSONObject?=null
    private fun wakeSignal(refresh:Boolean):JSONObject? {
        val state=context.state()
        if(!state.getBoolean("wake",false)){lastSample=null;return null}
        if(!context.usageAllowed()){
            state.edit().remove("candidate").apply()
            lastSample=null
            return JSONObject().put("restricted",true)
        }
        if(refresh||lastSample==null)lastSample=runCatching{
            val current=context.sample()
            val saved=JSONObject(state.getString("candidate","{}")?:"{}")
            if(current.optBoolean("restricted")||current.optLong("time")>=saved.optLong("time"))current else saved
        }.getOrElse{JSONObject().put("restricted",true)}
        return lastSample
    }
    suspend fun step(action:String,value:String,page:Int):JSONObject?=withContext(Dispatchers.Default){
        lock.withLock {
            val policy=vault.load("home")
            if(policy.isBlank()||context.state().getBoolean("lock",false))return@withLock null
            val prefs=JSONObject(policy)
            if(prefs.optString("platform")!="android" || !sameOwner(prefs,vault.load("account")))return@withLock null
            val initial=vault.load("planner")
            if(initial.length>3000000)return@withLock null
            val params=JSONObject().put("action",action).put("value",value).put("page",page)
                .put("now",System.currentTimeMillis()).put("seed",UUID.randomUUID().toString()).put("prefs",prefs)
            val sample=if(prefs.optBoolean("allowWake"))wakeSignal(action=="refresh") else null
            if(sample!=null)params.put("sample",sample)
            val result=runPlanner(context,initial,params)
            if(result.has("update")){
                if(context.state().getBoolean("lock",false)||vault.load("home")!=policy||vault.load("planner")!=initial)
                    throw IllegalStateException("Profile changed while saving")
                if(action=="refresh"&&sample!=null&&(!context.state().getBoolean("wake",false)||!context.usageAllowed()))return@withLock null
                val updated=result.getString("update")
                vault.save("planner",updated)
                result.remove("update")
            }
            val view=result.optJSONObject("view")
            view?.put("linked",prefs.optString("owner").isNotEmpty())
            if(view!=null && prefs.optBoolean("mini")){
                val lines=JSONArray()
                val tasks=JSONArray()
                val goals=JSONArray()
                val plan=view.getJSONArray("plan")
                for(n in 0 until minOf(4,plan.length())){
                    val i=plan.getJSONObject(n)
                    lines.put(i.optString("time")+"   "+i.optString("title"))
                }
                val ts=view.getJSONArray("tasks")
                for(n in 0 until ts.length()){
                    val t=ts.getJSONObject(n)
                    if(!t.optBoolean("done")&&tasks.length()<3)tasks.put(t.optString("title"))
                }
                val gs=view.getJSONArray("goals")
                for(n in 0 until minOf(gs.length(),3))goals.put(gs.getJSONObject(n).optString("name"))
                val stamp=java.text.SimpleDateFormat("HH:mm",java.util.Locale.US).format(java.util.Date())
                val snapshot=JSONObject().put("enabled",true).put("at",System.currentTimeMillis()).put("stamp",stamp)
                    .put("header",view.optString("stats")).put("end",view.optLong("end")).put("capture",view.optBoolean("capture"))
                    .put("tasks",tasks).put("lines",lines).put("goals",goals)
                runCatching{vault.save("quick",snapshot.toString())}
            }
            result
        }
    }
}

internal suspend fun runPlanner(context:Context,initial:String,params:JSONObject):JSONObject {
            val program=context.assets.open("daycore.js").bufferedReader().use{it.readText()}
            val response=quickJs {
                memoryLimit=32L*1024*1024
                maxStackSize=512L*1024
                // JSON quoting keeps record contents and input in string literals.
                evaluate<String>(program+"\n;rustyDayStep("+JSONObject.quote(initial)+","+JSONObject.quote(params.toString())+")")
            }
            return JSONObject(response)
}
