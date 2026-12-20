package app.rustyday.planner

import android.content.Context
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal class RenewSession:Exception()

internal fun sameOwner(p:JSONObject, session:String):Boolean {
    val owner=p.optString("owner")
    if(owner.isBlank())return session.isBlank()
    val s=runCatching { JSONObject(session) }.getOrNull() ?: return false
    val url=s.optString("url").trimEnd('/')
    return url.matches(Regex("https://[a-z0-9-]+\\.supabase\\.co")) && owner.startsWith("$url/") && s.optString("owner")==owner
}

// Called on Dispatchers.IO. The sandbox receives an index and rows, never the session.
internal suspend fun dashboardSync(context:Context,p:JSONObject,session:String,raw:String,active:()->Boolean):JSONObject {
    require(sameOwner(p,session))
    val s=JSONObject(session)
    val base=s.getString("url").trimEnd('/')
    suspend fun compute(action:String,value:String="")=runPlanner(context,raw,
        JSONObject().put("prefs",p).put("action",action).put("value",value))
    fun rpc(name:String,body:JSONObject):String {
        check(active())
        val connection=URL("$base/rest/v1/rpc/$name").openConnection() as HttpsURLConnection
        return try {
            connection.instanceFollowRedirects=false
            connection.connectTimeout=8000
            connection.readTimeout=10000
            connection.requestMethod="POST"
            connection.doOutput=true
            connection.setRequestProperty("Content-Type","application/json")
            connection.setRequestProperty("apikey",s.getString("key"))
            connection.setRequestProperty("Authorization","Bearer "+s.getString("access_token"))
            connection.outputStream.use{ it.write(body.toString().toByteArray()) }
            if(connection.responseCode==401)throw RenewSession()
            check(connection.responseCode in 200..299)
            connection.inputStream.bufferedReader().use { reader->
                val buf=CharArray(8192)
                buildString {
                    while(true){
                        val n=reader.read(buf)
                        if(n<0)break
                        check(length+n<=4000000)
                        append(buf,0,n)
                    }
                }
            }
        } finally { connection.disconnect() }
    }
    val delta=rpc("rustyday_delta",compute("cloudIndex"))
    if(delta.isBlank()||delta.trim()=="null")return JSONObject()
    val result=compute("cloudMerge",delta)
    if(result.getJSONArray("changes").length()>0)rpc("rustyday_apply",JSONObject().put("changes",result.remove("changes")))
    return result
}

internal fun renewAccount(p:JSONObject,session:String):String {
    check(sameOwner(p,session))
    val s=JSONObject(session)
    val url=s.getString("url").trimEnd('/')
    val conn=URL("$url/auth/v1/token?grant_type=refresh_token").openConnection() as HttpsURLConnection
    try {
        conn.instanceFollowRedirects=false
        conn.connectTimeout=8000
        conn.readTimeout=10000
        conn.requestMethod="POST"
        conn.doOutput=true
        conn.setRequestProperty("Content-Type","application/json")
        conn.setRequestProperty("apikey",s.getString("key"))
        val body=JSONObject().put("refresh_token",s.getString("refresh_token"))
        conn.outputStream.use{it.write(body.toString().toByteArray())}
        if(conn.responseCode in listOf(400,401,403))throw RenewSession()
        check(conn.responseCode in 200..299)
        val data=JSONObject(conn.inputStream.bufferedReader().use{it.readText()})
        check(s.getString("owner")==url+"/"+data.getJSONObject("user").getString("id"))
        for(k in listOf("access_token","refresh_token"))s.put(k,data.getString(k))
        return s.toString()
    }finally{conn.disconnect()}
}
