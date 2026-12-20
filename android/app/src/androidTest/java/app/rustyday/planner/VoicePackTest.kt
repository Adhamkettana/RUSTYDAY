package app.rustyday.planner

import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.Assume.assumeTrue
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest

class VoicePackTest {
    @Test fun synthesizedEgyptian()=runBlocking {
        val ctx=InstrumentationRegistry.getInstrumentation().targetContext
        val file=File(ctx.cacheDir,"voice8.pcm")
        assumeTrue(file.isFile&&InstrumentationRegistry.getArguments().getString("testPack")=="yes")
        val raw=file.readBytes()
        check(raw.size==224800)
        check(MessageDigest.getInstance("SHA-256").digest(raw).joinToString(""){"%02x".format(it)}=="4e6198afbee48fb3281b4a36d771aeb98b24ca378452739934789932f0b202e7")
        val pcm=ShortArray(raw.size/2)
        ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(pcm)
        check(VoicePack.ready(ctx)) // Worker verifies every byte before loading
        val transcript=transcribe(ctx,pcm,"ar-EG")
        // Never print the result. Verify that language switching and the time range survived.
        check(transcript.contains("محاضر")){"Missing Egyptian speech"}
        check(transcript.contains("JavaScript",ignoreCase=true)||transcript.contains("جافا")){"Missing JavaScript"}
        check(Regex("[6٦]|ستة|سته").containsMatchIn(transcript)&&Regex("[7٧]|سبعة|سبعه").containsMatchIn(transcript)){"Missing time range"}
    }
}
