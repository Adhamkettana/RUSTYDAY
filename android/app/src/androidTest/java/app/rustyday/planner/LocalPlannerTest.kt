package app.rustyday.planner

import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.UUID

// The fixture never reads or updates the device profile.
class LocalPlannerTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val now = System.currentTimeMillis()
    private suspend fun execute(db:JSONObject, action:String, value:String="", page:Int=0):JSONObject {
        val params = JSONObject().put("now",now).put("action",action).put("value",value)
            .put("page",page).put("seed",UUID.randomUUID().toString())
            .put("prefs",JSONObject().put("platform","android"))
        return runPlanner(context,db.toString(),params)
    }
    @Test fun unlockIntoPlanner() = runBlocking {
        val minute=60000L
        val start=now-12*minute
        val window=UnlockWindow()
        window.event(android.app.usage.UsageEvents.Event.SCREEN_NON_INTERACTIVE,start-6*60*minute)
        window.event(android.app.usage.UsageEvents.Event.KEYGUARD_HIDDEN,start-8*minute)
        window.event(android.app.usage.UsageEvents.Event.ACTIVITY_RESUMED,start-7*minute)
        window.event(android.app.usage.UsageEvents.Event.SCREEN_NON_INTERACTIVE,start-2*minute)
        window.event(android.app.usage.UsageEvents.Event.KEYGUARD_HIDDEN,start)
        window.event(android.app.usage.UsageEvents.Event.USER_INTERACTION,start+1000)
        var db=JSONObject()
        for(key in listOf("module.sleep.wake_detection","integration.android")){
            db.put(key,JSONObject().put("id",key).put("mod","tasks").put("kind","flag").put("title",key).put("rev",now).put("at",now).put("done",true))
        }
        suspend fun event(at:Long,restricted:Boolean=false):JSONObject {
            val params=JSONObject().put("now",at).put("seed",UUID.randomUUID().toString())
                .put("action","refresh").put("prefs",JSONObject().put("platform","android"))
                .put("sample",JSONObject().put("time",window.result).put("idle",window.gap).put("restricted",restricted))
            return runPlanner(context,db.toString(),params)
        }
        window.finish(start+10*minute-1)
        assertEquals(0L,window.result)
        assertFalse(event(start+10*minute-1).has("update"))
        window.finish(start+10*minute)
        val blocked=event(now,true)
        assertFalse(blocked.has("update"))
        assertTrue(blocked.getJSONObject("view").getString("signal").contains("Usage Access"))
        val first=event(now)
        db=JSONObject(first.getString("update"))
        val day=db.getJSONObject("day:"+(start+10*minute))
        assertEquals(start+10*minute,day.getLong("start"))
        assertEquals(60,day.getInt("minutes"))
        assertTrue(first.getJSONObject("view").getBoolean("awake"))
        assertEquals(3,db.length())
        assertFalse(event(now+minute).has("update"))
        db.getJSONObject("integration.android").put("done",false)
        assertEquals("",event(now+minute).getJSONObject("view").getString("signal"))
    }
    @Test fun studyDayAndTravel() = runBlocking {
        val fixture=InstrumentationRegistry.getInstrumentation().context.assets.open("daily-check.js").bufferedReader().use{it.readText()}
        val program=context.assets.open("daycore.js").bufferedReader().use{it.readText()}
        val result=com.dokar.quickjs.quickJs{
            memoryLimit=32L*1024*1024
            maxStackSize=512L*1024
            evaluate<String>(program+"\n"+fixture+"\ncheckDayCore('android')")
        }
        assertEquals("passed",result)
    }
    @Test fun compareOverbookedTargets() = runBlocking {
        val db = JSONObject()
        for (id in listOf("Course","University")) {
            db.put(id, JSONObject().put("id",id).put("title",id).put("kind","goal")
                .put("mod",if(id=="Course") "courses" else "university")
                .put("at",now).put("rev",now).put("due",now+864000000L)
                .put("minutes",40).put("unit","lecture").put("total",12))
        }
        val baseline=execute(db,"scenarios")
        assertEquals(3,baseline.getJSONArray("comparison").length())
        assertEquals(0,baseline.getJSONArray("comparison").getJSONObject(2).getInt("risk"))
        db.put("trip",JSONObject().put("id","trip").put("mod","schedule").put("kind","event")
            .put("title","Travel").put("at",now).put("rev",now).put("start",now-1000L).put("end",now+1209600000L))
        val result=execute(db,"scenarios")
        val report=result.getString("report")
        for(i in 0..2) assertEquals(2,result.getJSONArray("comparison").getJSONObject(i).getInt("risk"))
        assertTrue(report.contains("No option meets every target"))
        assertTrue(report.contains("Finishes after cutoff"))
        assertFalse(result.has("update"))
    }
    @Test fun pagedChecklistAndFocus() = runBlocking {
        var db = JSONObject()
        repeat(1500) { i ->
            val key="task$i"
            db.put(key,JSONObject().put("id",key).put("mod","tasks").put("kind","task")
                .put("title","مراجعة $i").put("at",now).put("rev",now).put("minutes",25))
        }
        val last=execute(db,"tasks",page=187).getJSONObject("view")
        assertEquals(188,last.getInt("pages"))
        assertEquals(4,last.getJSONArray("tasks").length())
        for((action,value) in listOf("check" to "task1499","focusItem" to "task0","timer" to "")){
            db=JSONObject(execute(db,action,value).getString("update"))
        }
        assertTrue(db.getJSONObject("task1499").getBoolean("done"))
        assertEquals(1500,db.getJSONObject("timer").getInt("remaining"))
        val info=execute(db,"finish").getJSONObject("review")
        val saved=execute(db,"creditTime",info.getString("token"))
        db=JSONObject(saved.getString("update"))
        assertTrue(db.getJSONObject("task0").getBoolean("done"))
        assertEquals(10,saved.getJSONObject("view").getInt("breakOffer"))
        assertFalse(execute(db,"creditTime",info.getString("token")).has("update"))
        val pause=JSONObject(execute(db,"break","10").getString("update"))
        assertEquals("break",pause.getJSONObject("timer").getString("phase"))
    }
}
