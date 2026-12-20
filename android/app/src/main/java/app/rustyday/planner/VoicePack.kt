package app.rustyday.planner

import android.content.Context
import java.io.File
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.*

internal object VoicePack {
    const val name="egy-q5.bin"
    private const val source="https://huggingface.co/AbdelrhmanX2/drone-transcripter-4/resolve/90ead10455b226e6c852eabeaebafa51ce592216/ggml-drone-transcripter-v4-q5_0.bin"
    private val files=mapOf(name to (574041195L to "81bf7d4a5b58748516f7b432a512b78529d41d246185b71d7c421cc4871a3912"))
    fun dir(c:Context)=File(c.noBackupFilesDir,"voice-egy-4")
    fun ready(c:Context)=files.all{(name,info)->File(dir(c),name).length()==info.first}
    fun clear(c:Context){
        for(name in files.keys){
            File(dir(c),name).delete()
            File(dir(c),"$name.part").delete()
        }
    }
    private fun verify(file:File):Boolean{
        val info=files[file.name.removeSuffix(".part")]?:return false
        if(file.length()!=info.first)return false
        val sha=MessageDigest.getInstance("SHA-256")
        file.inputStream().use{input->
            val buf=ByteArray(65536)
            while(true){
                val n=input.read(buf)
                if(n<0)break
                sha.update(buf,0,n)
            }
        }
        return sha.digest().joinToString(""){"%02x".format(it)}==info.second
    }
    fun verified(c:Context)=files.keys.all{verify(File(dir(c),it))}
    suspend fun install(c:Context,progress:(Int)->Unit)=withContext(Dispatchers.IO){
        val folder=dir(c)
        folder.mkdirs()
        val total=files.values.sumOf{it.first}
        var done=0L
        var last=-1
        for((name,info)in files){
            val final=File(folder,name)
            if(verify(final)){done+=info.first;continue}
            val temp=File(folder,"$name.part")
            val conn=URL(source).openConnection() as HttpsURLConnection
            try{
                conn.connectTimeout=15000
                conn.readTimeout=30000
                conn.useCaches=false
                check(conn.responseCode==200&&conn.url.protocol=="https")
                conn.inputStream.use{source->
                    temp.outputStream().use{out->
                        val buf=ByteArray(65536)
                        var nbytes=0L
                        while(true){
                            ensureActive()
                            val n=source.read(buf)
                            if(n<0)break
                            nbytes+=n
                            check(nbytes<=info.first)
                            out.write(buf,0,n)
                            val percent=((done+nbytes)*100/total).toInt()
                            if(percent!=last){last=percent;progress(percent)}
                        }
                    }
                }
                ensureActive()
                check(verify(temp)&&temp.renameTo(final))
                done+=info.first
            }finally{conn.disconnect();temp.delete()}
        }
    }
}
