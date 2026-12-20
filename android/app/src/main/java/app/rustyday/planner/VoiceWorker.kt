package app.rustyday.planner

import android.app.Service
import android.content.*
import android.os.*
import kotlinx.coroutines.*
import java.util.concurrent.Executors
import android.system.OsConstants
import java.nio.ByteOrder

// Binder marshals shorts as 32-bit values. Keep the parcel constant-size even at 15 s.
@Suppress("DEPRECATION")
private fun readPcm(packet:Bundle):ShortArray?{
    val memory=packet.getParcelable<SharedMemory>("audio")?:return null
    memory.use{
        require(it.size in 3200..480000 && it.size%2==0)
        val view=it.mapReadOnly()
        try{
            val samples=ShortArray(it.size/2)
            view.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(samples)
            return samples
        }finally{SharedMemory.unmap(view)}
    }
}
private fun sendPcm(service:IBinder,reply:Messenger,pcm:ShortArray,lang:String,wide:Boolean){
    SharedMemory.create("rustyday-voice",pcm.size*2).use{memory->
        val view=memory.mapReadWrite()
        try{view.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().put(pcm)}
        finally{SharedMemory.unmap(view)}
        check(memory.setProtect(OsConstants.PROT_READ))
        val payload=Message.obtain().apply{
            replyTo=reply
            data=Bundle().apply{
                putParcelable("audio",memory)
                putBoolean("wide",wide)
                putString("language",if(lang.startsWith("en"))"en" else "ar")
            }
        }
        Messenger(service).send(payload)
    }
}

/** The isolated lifetime bounds native model memory. Receives one mono 16 kHz utterance. */
class VoiceWorker:Service(){
    private val executor=Executors.newSingleThreadExecutor()
    private val inbox=Messenger(Handler(Looper.getMainLooper()){msg->
        val reply=msg.replyTo
        val samples=runCatching{readPcm(msg.data)}.getOrNull()
        val wide=msg.data.getBoolean("wide",true)
        val language=if(msg.data.getString("language")=="en")"en" else "ar"
        if(reply!=null && samples==null)runCatching{reply.send(Message.obtain())}
        if(reply!=null && samples!=null){
            executor.execute{
                val result=runCatching{recognize(samples,language,wide)}.getOrNull()
                samples.fill(0)
                val response=Message.obtain().apply{data=Bundle().apply{putString("text",result)}}
                runCatching{reply.send(response)}
            }
        }
        true
    })
    private external fun canAccelerate():Boolean
    private external fun decodeFast(path:String, samples:ShortArray, english:Boolean,wide:Boolean):ByteArray?
    private external fun decode(path:String, samples:ShortArray, english:Boolean,wide:Boolean):ByteArray?
    private fun recognize(samples:ShortArray,lang:String,wide:Boolean):String {
        require(VoicePack.verified(this))
        System.loadLibrary("rdvoice")
        val file=VoicePack.dir(this).resolve(VoicePack.name).path
        val fast=canAccelerate() && runCatching{System.loadLibrary("rdvoice_fast")}.isSuccess
        val bytes=checkNotNull(if(fast) decodeFast(file,samples,lang=="en",wide&&lang!="en") else decode(file,samples,lang=="en",wide&&lang!="en"))
        return bytes.toString(Charsets.UTF_8).trim().take(1600)
    }
    override fun onBind(intent:Intent)=inbox.binder
    override fun onUnbind(intent:Intent):Boolean{
        executor.shutdownNow()
        // Only this app's dedicated decoder process exits. Android retains the main planner.
        if(android.app.Application.getProcessName()==packageName+":dictate")android.os.Process.killProcess(android.os.Process.myPid())
        return false
    }
}

internal suspend fun transcribe(c:Context,pcm:ShortArray,lang:String,wide:Boolean=true):String=withContext(Dispatchers.Main.immediate){
    require(pcm.size in 1600..240000)
    if(pcm.none{it.toInt() !in -100..100})return@withContext ""
    val result=CompletableDeferred<String>()
    val callback=Messenger(Handler(Looper.getMainLooper()){message->
        val text=message.data.getString("text")
        if(text!=null)result.complete(text)else result.completeExceptionally(IllegalStateException("Model unavailable"))
        true
    })
    val connection=object:ServiceConnection{
        override fun onServiceConnected(name:ComponentName?,service:IBinder?){
            if(!result.isActive||service==null)return
            try{sendPcm(service,callback,pcm,lang,wide)}catch(e:Exception){result.completeExceptionally(e)}
        }
        override fun onServiceDisconnected(name:ComponentName?){result.completeExceptionally(IllegalStateException("Speech stopped"))}
    }
    check(c.bindService(Intent(c,VoiceWorker::class.java),connection,Context.BIND_AUTO_CREATE))
    try{withTimeoutOrNull(90000){result.await()} ?: error("Speech timed out")}finally{result.cancel();c.unbindService(connection)}
}
