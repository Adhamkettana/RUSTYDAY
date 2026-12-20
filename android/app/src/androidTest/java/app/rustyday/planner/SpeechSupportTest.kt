package app.rustyday.planner

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.*
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test
import org.junit.Assume.assumeTrue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class SpeechSupportTest {
    @Test fun languages(){
        assumeTrue(Build.VERSION.SDK_INT>=33 && InstrumentationRegistry.getArguments().getString("queryLanguages")=="yes")
        val app=InstrumentationRegistry.getInstrumentation()
        val ctx=app.targetContext
        for(language in listOf("ar-EG","en-US")){
            var engine:SpeechRecognizer?=null
            val latch=CountDownLatch(1)
            var result="unknown"
            fun filter(tags:List<String>)=tags.filter{it.startsWith("ar",true)||it.equals("en-US",true)}.joinToString(",").take(150)
            app.runOnMainSync{
                engine=SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
                val request=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE,language).putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1)
                engine!!.checkRecognitionSupport(request,ctx.mainExecutor,object:RecognitionSupportCallback{
                    override fun onSupportResult(s:RecognitionSupport){
                        result="installed="+filter(s.installedOnDeviceLanguages)+" available="+filter(s.supportedOnDeviceLanguages)+" pending="+filter(s.pendingOnDeviceLanguages)
                        latch.countDown()
                    }
                    override fun onError(error:Int){result="check error $error";latch.countDown()}
                })
            }
            latch.await(7,TimeUnit.SECONDS)
            app.runOnMainSync{engine?.destroy()}
            app.sendStatus(0, Bundle().apply{putString("stream","Speech support $language $result\n")})
        }
    }
}
