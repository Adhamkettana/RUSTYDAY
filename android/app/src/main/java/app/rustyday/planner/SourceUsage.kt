package app.rustyday.planner

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import java.util.Calendar
import java.util.concurrent.TimeUnit

private val sources=mapOf(
    "chrome" to "com.android.chrome", "edge" to "com.microsoft.emmx", "firefox" to "org.mozilla.firefox",
    "spotify" to "com.spotify.music", "youtube" to "com.google.android.youtube",
    "samsung_health" to "com.sec.android.app.shealth", "whatsapp" to "com.whatsapp",
    "discord" to "com.discord", "telegram" to "org.telegram.messenger",
    "github" to "com.github.android", "notion" to "notion.id", "obsidian" to "md.obsidian",
    "steam" to "com.valvesoftware.android.steam.community","udemy" to "com.udemy.android"
)

// A single requested app and a single local day. Keep only an elapsed-time accumulator.
class ForegroundDuration {
    private var since:Long?=null
    private var total=0L
    fun active(at:Long){ if(since==null)since=at }
    fun inactive(at:Long){
        val from=since?:return
        total+=(at-from).coerceAtLeast(0)
        since=null
    }
    fun elapsed(at:Long)=total+(since?.let{(at-it).coerceAtLeast(0)}?:0L)
}
fun Context.todayUsage(source:String):String{
    val target=sources[source]?:return "unsupported"
    if(!usageAllowed())return "restricted"
    val now=System.currentTimeMillis()
    val start=Calendar.getInstance().apply{
        timeInMillis=now
        set(Calendar.HOUR_OF_DAY,0);set(Calendar.MINUTE,0);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
    }.timeInMillis
    val events=getSystemService(UsageStatsManager::class.java).queryEvents(start,now)?:return "unavailable"
    val e=UsageEvents.Event()
    val duration=ForegroundDuration()
    while(events.hasNextEvent()){
        events.getNextEvent(e)
        when(e.eventType){
            UsageEvents.Event.ACTIVITY_RESUMED->if(e.packageName==target)duration.active(e.timeStamp) else duration.inactive(e.timeStamp)
            UsageEvents.Event.ACTIVITY_PAUSED->if(e.packageName==target)duration.inactive(e.timeStamp)
            UsageEvents.Event.SCREEN_NON_INTERACTIVE,UsageEvents.Event.KEYGUARD_SHOWN,UsageEvents.Event.DEVICE_SHUTDOWN->duration.inactive(e.timeStamp)
        }
    }
    return TimeUnit.MILLISECONDS.toMinutes(duration.elapsed(now)).toString()
}
