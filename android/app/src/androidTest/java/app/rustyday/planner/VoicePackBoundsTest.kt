package app.rustyday.planner

import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.Assume.assumeTrue
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest

class VoicePackBoundsTest {
    @Test fun silenceAndMaximumWindow()=runBlocking {
        val ctx=InstrumentationRegistry.getInstrumentation().targetContext
        val file=File(ctx.cacheDir,"voice8.pcm")
        assumeTrue(file.isFile && InstrumentationRegistry.getArguments().getString("testPack")=="yes")
        val raw=file.readBytes()
        check(MessageDigest.getInstance("SHA-256").digest(raw).joinToString(""){"%02x".format(it)}=="4e6198afbee48fb3281b4a36d771aeb98b24ca378452739934789932f0b202e7")
        val pcm=ShortArray(240000)
        check(transcribe(ctx,pcm,"ar-EG").isBlank())
        // A pause between sentences, then a second phrase ending at the input boundary.
        val clip=ShortArray(raw.size/2)
        ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(clip)
        clip.copyInto(pcm)
        clip.copyInto(pcm, pcm.size-clip.size)
        val draft=transcribe(ctx,pcm,"ar-EG")
        check(Regex("JavaScript|جافا",RegexOption.IGNORE_CASE).findAll(draft).count()>=2){"Second phrase missing"}
        check(Regex("[7٧]|سبعة|سبعه").containsMatchIn(draft.takeLast(30))){"Final time missing"}
    }
}
