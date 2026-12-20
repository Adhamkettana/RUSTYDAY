package app.rustyday.planner

import android.app.NotificationManager
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test
import org.junit.Assert.*
import org.junit.Assume.assumeTrue

class NotificationTest {
    @Test fun delivery(){
        val args=InstrumentationRegistry.getArguments()
        assumeTrue(args.getString("verifyDelivery")=="yes")
        val ctx=InstrumentationRegistry.getInstrumentation().targetContext
        val nm=ctx.getSystemService(NotificationManager::class.java)
        check(nm.areNotificationsEnabled()&&!ctx.quietHours()){"Notification settings prevent the test"}
        val minutes=args.getString("minutes")!!.split(",").map{it.toInt()}
        assertEquals(listOf(5,15,30),minutes)
        val title="RUSTYDAY · Test"
        val messages=minutes.map{"Focus reminder · $it min"}
        val ids=messages.map{(title+it).hashCode()}.toSet()
        fun posted()=nm.activeNotifications.filter{it.id in ids}
        check(posted().isEmpty())
        try{
            for(body in messages){
                ctx.sendNotice(title,body)
                Thread.sleep(750)
            }
            val active=posted()
            assertEquals(ids,active.map{it.id}.toSet())
            ctx.sendNotice(title,messages.last())
            Thread.sleep(550)
            assertEquals(3,posted().size)
        }finally{for(id in ids)nm.cancel(id)}
    }
}
