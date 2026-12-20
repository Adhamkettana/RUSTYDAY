package app.rustyday.planner

import android.Manifest
import android.app.*
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.appwidget.*
import android.content.*
import android.content.pm.PackageManager
import android.os.Build
import android.widget.RemoteViews
import org.json.JSONObject

private const val CHANNEL = "rd-focus"
fun Context.state()=getSharedPreferences("state",Context.MODE_PRIVATE)
fun Context.launch():PendingIntent = PendingIntent.getActivity(this, 9, Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
fun Context.sendNotice(title:String, body:String) {
    if (Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) return
    val nm=getSystemService(NotificationManager::class.java)
    if(quietHours())return
    val sound=state().getBoolean("sounds",true)
    val channel=if(sound)CHANNEL else "rd-quiet"
    nm.createNotificationChannel(NotificationChannel(channel,if(sound)"Sessions" else "Silent",if(sound)NotificationManager.IMPORTANCE_DEFAULT else NotificationManager.IMPORTANCE_LOW))
    val id=(title+body).hashCode()
    if(nm.activeNotifications.any{it.id==id&&it.tag==null})return
    val b=Notification.Builder(this,channel).setOnlyAlertOnce(true).setContentTitle(title).setContentText(body).setContentIntent(launch()).setSmallIcon(R.drawable.ic_session).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true)
    if(state().getBoolean("actions",false))b.addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this,R.drawable.ic_session),"Review",route("Today",70)).build())
    nm.notify(id,b.build())
}
class FocusAlert:BroadcastReceiver(){
    override fun onReceive(c:Context,intent:Intent){
        val end=c.state().getLong("end",0)
        if(end>0 && end<=System.currentTimeMillis()){
            c.sendNotice("RUSTYDAY",if(c.state().getBoolean("ar",false))"الجلسة خلصت. راجع وقتك." else "Session finished. Review your time.")
            c.state().edit().putLong("end",0).apply();c.updateWidget()
        }
    }
}
fun Context.schedule(json:JSONObject){
    val end=json.optLong("end")
    if(state().getLong("end",0)==end)return
    val alarm=getSystemService(AlarmManager::class.java)
    val pi=PendingIntent.getBroadcast(this,14,Intent(this,FocusAlert::class.java),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    alarm.cancel(pi)
    state().edit().putLong("end",end).apply()
    updateWidget()
    if(end>System.currentTimeMillis())alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,end,pi)
}
class DayWidget:AppWidgetProvider(){
    override fun onUpdate(c:Context,m:AppWidgetManager,ids:IntArray){
        val text=if(c.state().getBoolean("lock",false))"Unlock to view" else c.state().getString("next","").orEmpty().ifBlank{"Open your day"}
        val view=RemoteViews(c.packageName,R.layout.day_widget)
        view.setTextViewText(R.id.summary,text)
        val dyn=c.state().getBoolean("dynamic",false)
        val end=c.state().getLong("end",0)
        val running=dyn&&end>System.currentTimeMillis()
        view.setViewVisibility(R.id.remaining,if(running)0 else 8)
        if(running){
            view.setChronometerCountDown(R.id.remaining,true)
            view.setChronometer(R.id.remaining,android.os.SystemClock.elapsedRealtime()+end-System.currentTimeMillis(),null,true)
        }
        view.setViewVisibility(R.id.capture,if(dyn)0 else 8)
        view.setOnClickPendingIntent(R.id.capture,c.route("Capture",52))
        view.setOnClickPendingIntent(R.id.open,c.launch())
        ids.forEach{m.updateAppWidget(it,view)}
    }
}
fun Context.updateWidget(){
    val m=AppWidgetManager.getInstance(this)
    DayWidget().onUpdate(this,m,m.getAppWidgetIds(ComponentName(this,DayWidget::class.java)))
}
