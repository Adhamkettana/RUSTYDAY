package app.rustyday.planner

import android.app.*
import android.app.job.*
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.*
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.BatteryManager
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import org.json.JSONObject
import java.util.Calendar

private const val CHECK_ID=1792
fun Context.routeIntent(dest:String)=Intent(this,MainActivity::class.java)
    .setAction("app.rustyday.planner.OPEN")
    .putExtra("route",dest).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
fun Context.route(dest:String,id:Int)=PendingIntent.getActivity(this,id,routeIntent(dest),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

class CaptureTile:TileService(){
    override fun onStartListening(){
        super.onStartListening()
        qsTile?.also{it.state=if(state().getBoolean("tile",false))Tile.STATE_ACTIVE else Tile.STATE_UNAVAILABLE;it.updateTile()}
    }
    @Suppress("DEPRECATION")
    override fun onClick(){
        super.onClick()
        if(!state().getBoolean("tile",false))return
        if(Build.VERSION.SDK_INT>=34)startActivityAndCollapse(route("Capture",51)) else startActivityAndCollapse(routeIntent("Capture"))
    }
}
fun Context.configure(j:JSONObject){
    val old=state()
    val raw=j.toString()
    if(old.getString("surfaces","")==raw)return
    val edit=old.edit().putString("surfaces",raw)
    for(k in listOf("mini","arabic","tile","shortcuts","dynamic","actions","wake","charging","motion","quiet","ar","sounds","local","cloud","healthPreview","private"))edit.putBoolean(k,j.optBoolean(k))
    for(k in listOf("from","until"))edit.putString(k,j.optString(k))
    if(!j.optBoolean("wake"))edit.remove("candidate")
    if(!j.optBoolean("motion"))edit.remove("moved")
    edit.apply()
    val jobs=getSystemService(JobScheduler::class.java)
    if(j.optBoolean("wake")){
        if(jobs.getPendingJob(CHECK_ID)==null)jobs.schedule(JobInfo.Builder(CHECK_ID,ComponentName(this,WakeReview::class.java)).setPeriodic(15*60000L).setPersisted(true).build())
    }else jobs.cancel(CHECK_ID)
    val sm=getSystemService(ShortcutManager::class.java)
    if(j.optBoolean("shortcuts")||j.optBoolean("mini")){
        val entries=mutableListOf<String>()
        if(j.optBoolean("mini"))entries.add("Today mini")
        if(j.optBoolean("shortcuts"))entries.addAll(listOf("Capture","Checklist","Goals"))
        sm.dynamicShortcuts=entries.take(sm.maxShortcutCountPerActivity).map{
            ShortcutInfo.Builder(this,it).setShortLabel(it).setIcon(Icon.createWithResource(this,R.mipmap.ic_launcher)).setIntent(if(it=="Today mini")Intent(this,MiniActivity::class.java).setAction(Intent.ACTION_VIEW)else routeIntent(it)).build()
        }
    }else sm.removeAllDynamicShortcuts()
    updateWidget()
}
fun Context.quietHours():Boolean{
    if(!state().getBoolean("quiet",false))return false
    val c=Calendar.getInstance()
    val now="%02d:%02d".format(java.util.Locale.US,c.get(Calendar.HOUR_OF_DAY),c.get(Calendar.MINUTE))
    val a=state().getString("from","23:00")?:"23:00"
    val b=state().getString("until","07:00")?:"07:00"
    return if(a<=b)now>=a&&now<b else now>=a||now<b
}
// A bounded state machine. Process only screen and interaction timestamps.
class UnlockWindow {
    var lastOff=0L
    var start=0L
    var active=false
    var priorGap=0L
    var result=0L
    var gap=0L
    fun event(kind:Int,t:Long){
        when(kind){
            UsageEvents.Event.KEYGUARD_HIDDEN->{if(start==0L){
                val idle=if(lastOff==0L)0L else t-lastOff
                if(idle>=1200000L||priorGap==0L)priorGap=idle
                start=t;active=false
            }}
            UsageEvents.Event.USER_INTERACTION,UsageEvents.Event.ACTIVITY_RESUMED->{if(start>0&&t>start)active=true}
            UsageEvents.Event.SCREEN_NON_INTERACTIVE,UsageEvents.Event.KEYGUARD_SHOWN->{finish(t);lastOff=t;start=0;active=false}
        }
    }
    fun finish(t:Long){
        if(start==0L||!active||t-start<600000L)return
        if(priorGap>=20*60000L||result==0L){
            result=start+600000L
            gap=priorGap
            priorGap=0L
        }
    }
}
fun Context.usageAllowed():Boolean{
    val ops=getSystemService(AppOpsManager::class.java)
    @Suppress("DEPRECATION")
    val mode=if(Build.VERSION.SDK_INT>=29)ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,applicationInfo.uid,packageName)
             else ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,applicationInfo.uid,packageName)
    return mode==AppOpsManager.MODE_ALLOWED
}
fun Context.sample():JSONObject{
    if(!usageAllowed())return JSONObject().put("restricted",true)
    val now=System.currentTimeMillis()
    val stream=getSystemService(UsageStatsManager::class.java).queryEvents(now-30*3600000L,now)?:return JSONObject()
    val ev=UsageEvents.Event()
    val window=UnlockWindow()
    while(stream.hasNextEvent()){stream.getNextEvent(ev);window.event(ev.eventType,ev.timeStamp)}
    window.finish(now)
    return JSONObject().put("time",window.result).put("idle",window.gap).apply{
        if(state().getBoolean("motion",false))put("movement",now-state().getLong("moved",0)<600000L)
        if(state().getBoolean("charging",false))put("charging",getSystemService(BatteryManager::class.java).isCharging)
    }
}
class WakeReview:JobService(){
    @Volatile private var stopped=false
    override fun onStartJob(p:JobParameters):Boolean{
        stopped=false
        Thread{
            val result=runCatching{sample()}.getOrNull()
            if(!stopped&&state().getBoolean("wake",false)&&result!=null&&result.optLong("time")>0){
                state().edit().putString("candidate",result.toString()).apply()
            }
            if(!stopped)jobFinished(p,false)
        }.start()
        return true
    }
    override fun onStopJob(p:JobParameters):Boolean{stopped=true;return false}
}
