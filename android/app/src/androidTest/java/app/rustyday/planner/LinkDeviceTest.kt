package app.rustyday.planner

import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.Assume.assumeTrue
import java.io.File
import kotlinx.coroutines.runBlocking

class LinkDeviceTest {
    @Test fun linkEmptyDevice()=runBlocking {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val file=File(context.cacheDir,"rd-link")
        assumeTrue(file.isFile)
        val session=try{file.readText()}finally{file.delete()}
        val s=JSONObject(session)
        val p=JSONObject("""{"platform":"android","kinds":["task","goal","event","review","day","session","timer","log"],"briefAr":true}""").put("owner",s.getString("owner"))
        val vault=LocalVault(context)
        check(vault.load("account").isBlank() && vault.load("planner") in listOf("","{}"))
        check(s.getBoolean("provisioned") && sameOwner(p,session))
        dashboardSync(context,p,session,"{}"){true}
        vault.save("account",session)
        vault.save("home",p.toString())
        assertTrue(vault.load("account")==session)
        assertTrue(vault.load("home")==p.toString())
    }
}
