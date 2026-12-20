package app.rustyday.planner

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Test
import org.junit.Assume.assumeTrue
import org.junit.Assert.*
import java.util.UUID

class WakeSignalTest {
    private val ctx=InstrumentationRegistry.getInstrumentation().targetContext
    @Test fun realIntervals()=runBlocking {
        assumeTrue(InstrumentationRegistry.getArguments().getString("verifyWake")=="yes")
        check(ctx.usageAllowed())
        val now=System.currentTimeMillis()
        val stream=ctx.getSystemService(UsageStatsManager::class.java).queryEvents(now-30*3600000L,now)
        val event=UsageEvents.Event()
        var short=false
        var matched=false
        val window=UnlockWindow()
        val replay=UnlockWindow()
        var db=JSONObject()
        for(k in listOf("module.sleep.wake_detection","integration.android","module.sleep")){
            db.put(k,JSONObject().put("id",k).put("mod","tasks").put("kind","flag").put("title",k).put("rev",now).put("at",now).put("done",true))
        }
        suspend fun step(t:Long):JSONObject=runPlanner(ctx,db.toString(),JSONObject().put("action","refresh").put("now",t)
            .put("prefs",JSONObject().put("platform","android")).put("seed",UUID.randomUUID().toString())
            .put("sample",JSONObject().put("time",window.result).put("idle",window.gap)))
        suspend fun end(t:Long){
            val start=window.start
            if(start==0L||!window.active||matched)return
            if(t-start<600000L){short=true;return}
            if(!short)return
            check(window.result==0L)
            val old=window.result
            window.finish(start+599999)
            assertEquals(old,window.result)
            assertFalse(step(start+599999).has("update"))
            window.finish(start+600000)
            assertEquals(start+600000,window.result)
            val first=step(window.result)
            db=JSONObject(first.getString("update"))
            val day=db.getJSONObject("day:"+window.result)
            assertEquals(60,day.getInt("minutes"))
            assertFalse(step(window.result+1).has("update"))
            matched=true
        }
        while(stream.hasNextEvent()){
            stream.getNextEvent(event)
            val type=event.eventType
            val time=event.timeStamp
            if(type==UsageEvents.Event.SCREEN_NON_INTERACTIVE||type==UsageEvents.Event.KEYGUARD_SHOWN)end(time)
            window.event(type,time)
            replay.event(type,time)
            if(!matched&&window.start==0L)window.result=0L
        }
        end(now)
        check(short){"No qualifying interrupted period"}
        check(matched){"No subsequent ten-minute interval after an interrupted unlock"}
        replay.finish(now)
        assertEquals(replay.result,ctx.sample().optLong("time"))
    }
}
