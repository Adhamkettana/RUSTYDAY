package app.rustyday.planner
import android.content.Context
import android.hardware.*
import android.os.Handler
import android.os.Looper
import kotlin.math.abs
import kotlin.math.sqrt

// Bounded, foreground-only sample. Raw accelerometer data never leaves the callback.
class Movement(private val context:Context):SensorEventListener{
 private val manager=context.getSystemService(SensorManager::class.java)
 private val handler=Handler(Looper.getMainLooper())
 private val end=Runnable{stop()}
 private var hits=0
 fun start(){
    stop()
    val sensor=manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?:return
    hits=0
    if(manager.registerListener(this,sensor,SensorManager.SENSOR_DELAY_NORMAL))handler.postDelayed(end,3500)
 }
 fun stop(){handler.removeCallbacks(end);manager.unregisterListener(this)}
 override fun onAccuracyChanged(s:Sensor?,a:Int){}
 override fun onSensorChanged(e:SensorEvent){
    val v=e.values
    val a=sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2])
    if(abs(a-SensorManager.GRAVITY_EARTH)>1.4f)hits++
    if(hits>=3){
        if(context.state().getBoolean("motion",false))context.state().edit().putLong("moved",System.currentTimeMillis()).apply()
        stop()
    }
 }
}
