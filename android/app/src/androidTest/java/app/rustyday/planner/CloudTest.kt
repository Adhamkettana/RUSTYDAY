package app.rustyday.planner

import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.Assume.assumeTrue
import java.io.File
import java.util.UUID

class CloudTest {
    private val context=InstrumentationRegistry.getInstrumentation().targetContext
    private val now=System.currentTimeMillis()
    private val prefs=JSONObject("""{"platform":"android","kinds":["task","goal","notice","timer","session","log"]}""")
    private suspend fun step(raw:String,action:String,value:String=""):JSONObject{
        return runPlanner(context,raw,JSONObject().put("action",action).put("prefs",prefs)
            .put("value",value).put("seed",UUID.randomUUID().toString()).put("now",now)
            .put("sample",JSONObject().put("restricted",!context.usageAllowed())))
    }
    @Test fun restricted()=runBlocking{
        assumeTrue(!context.usageAllowed())
        val db=JSONObject()
        for(key in listOf("module.sleep.wake_detection","integration.android")){
            db.put(key,JSONObject().put("id",key).put("mod","tasks").put("kind","flag").put("title",key).put("rev",now).put("at",now).put("done",true))
        }
        val refresh=step(db.toString(),"refresh")
        assertFalse(refresh.has("update"))
        assertTrue(refresh.getJSONObject("view").getString("signal").contains("Usage Access"))
        assertTrue(step(db.toString(),"day").getJSONObject("view").getBoolean("awake"))
    }
    @Test fun roundTrip()=runBlocking{
        val f=File(context.cacheDir,"cloud-test")
        assumeTrue(f.exists())
        val original=try{f.readText()}finally{f.delete()}
        prefs.put("owner",JSONObject(original).getString("owner"))
        val session=renewAccount(prefs,original)
        suspend fun sync(raw:String)=dashboardSync(context,prefs,session,raw){true}
        val first=sync("{}").getString("update")
        assertTrue(JSONObject(first).has("course"))
        val checked=step(first,"check","task-0").getString("update")
        assertTrue(JSONObject(checked).getJSONObject("task-0").getBoolean("done"))
        assertTrue(JSONObject(checked).getJSONObject("reminder").getBoolean("done"))
        assertEquals(1,JSONObject(checked).getJSONObject("credit:task-0:course").getInt("amount"))
        val offline=step(checked,"timer")
        assertTrue(offline.getJSONObject("view").getLong("end")>now)
        val db=JSONObject(offline.getString("update"))
        db.put("phone",JSONObject("""{"id":"phone","kind":"task","mod":"tasks","title":"Synthetic","at":1,"rev":2}"""))
        db.getJSONObject("reminder").put("done",true).put("del",true).put("rev",15)
        sync(db.toString())
        assertFalse(sync(db.toString()).has("update"))
    }
}
