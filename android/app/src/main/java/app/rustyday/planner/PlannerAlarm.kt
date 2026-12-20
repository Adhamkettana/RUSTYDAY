package app.rustyday.planner

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

// One pending wake-up, with no course labels or account details outside the vault.
object ReminderTimes {
    fun parse(raw:String,now:Long):List<Long> = raw.split(',').mapNotNull { it.toLongOrNull() }
        .filter{it>now && it<=now+7L*86400000}.distinct().sorted().take(64)
    fun next(times:List<Long>,now:Long) = times.firstOrNull {it-600000L>now}
}
private fun Context.reminderIntent()=PendingIntent.getBroadcast(this,25,Intent(this,PlannerAlarm::class.java),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
fun Context.setReminderTimes(raw:String,force:Boolean=false){
    val now=System.currentTimeMillis()
    val times=ReminderTimes.parse(raw,now)
    val pending=ReminderTimes.next(times,now)?:0L
    if(!force && state().getString("deadlines","")==raw && state().getLong("deadline",0L)==pending)return
    val alarm=getSystemService(AlarmManager::class.java)
    val action=reminderIntent()
    alarm.cancel(action)
    state().edit().putString("deadlines",times.joinToString(",")).putLong("deadline",pending).apply()
    if(pending>0L)alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,pending-600000L,action)
}
class PlannerAlarm:BroadcastReceiver(){
    override fun onReceive(c:Context,intent:Intent){
        val prefs=c.state()
        val raw=prefs.getString("deadlines","").orEmpty()
        if(intent.action==Intent.ACTION_BOOT_COMPLETED){
            c.setReminderTimes(raw,true)
            val end=prefs.getLong("end",0L)
            if(end>System.currentTimeMillis()){
                prefs.edit().remove("end").apply()
                c.schedule(org.json.JSONObject().put("end",end))
            }
            return
        }
        val now=System.currentTimeMillis()
        val deadline=prefs.getLong("deadline",0L)
        if(deadline>now && deadline<=now+600000L && !c.quietHours()){
            val group=ReminderTimes.parse(raw,now).filter{it<=now+600000L}
            if(group.isNotEmpty()){
                prefs.edit().putString("recentAlerts",group.joinToString(",")).apply()
                val ar=prefs.getBoolean("ar",false)
                c.sendNotice("RUSTYDAY",if(ar)"عندك حاجة قرب معادها. راجع خطتك." else "Something is due soon. Check your plan.")
            }
        }
        c.setReminderTimes(raw,true)
    }
}
