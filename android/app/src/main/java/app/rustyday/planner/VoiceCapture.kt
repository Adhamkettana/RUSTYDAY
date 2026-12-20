package app.rustyday.planner

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Explicit dictation engines: the private Whisper model (bounded AudioRecord PCM to [transcribe])
 * or Android system online speech. The two never fall back to each other.
 */
internal class VoiceCapture(
    private val host: ComponentActivity,
    private val context: Context,
    private val allowed: (String) -> Boolean,
    private val emit: (String, String) -> Unit,
) {
    private companion object {
        const val RATE = 16000
        const val MAX_SAMPLES = 240000
        const val MIN_SAMPLES = 1600
        const val CHUNK = 1600
    }
    private class Session(val engine: String, val lang: String, val wide: Boolean) {
        val stop = AtomicBoolean(false)
    }
    private val main = Handler(Looper.getMainLooper())
    private val prefs by lazy { context.getSharedPreferences("rustyday-voice", Context.MODE_PRIVATE) }
    @Volatile private var capturing = false
    @Volatile private var transcribing = false
    @Volatile private var installing = false
    @Volatile private var clearing = false
    @Volatile private var installPercent = 0
    private var installJob: Job? = null
    private var transcribeJob: Job? = null
    private var session: Session? = null
    private var awaiting: Session? = null
    private var recognizer: SpeechRecognizer? = null

    private val permission = host.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val pending = awaiting
        awaiting = null
        if (pending == null) {
            emitStatus()
            return@registerForActivityResult
        }
        if (!granted) {
            fail("permission")
            return@registerForActivityResult
        }
        if (!allowed(pending.engine)) {
            fail("inactive")
            return@registerForActivityResult
        }
        if (pending.engine == "local" && !VoicePack.ready(context)) {
            fail("model")
            return@registerForActivityResult
        }
        if (pending.engine == "cloud" && !SpeechRecognizer.isRecognitionAvailable(context)) {
            fail("online")
            return@registerForActivityResult
        }
        startSession(pending)
    }

    fun statusJson(): String {
        val granted = host.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val permission = when {
            granted -> "granted"
            prefs.getBoolean("asked", false) -> "denied"
            else -> "prompt"
        }
        val state = context.state()
        return JSONObject()
            .put("installed", VoicePack.ready(context))
            .put("installing", installing)
            .put("percent", installPercent)
            .put("permission", permission)
            .put("online", SpeechRecognizer.isRecognitionAvailable(context))
            .put("localEnabled", state.getBoolean("local", false))
            .put("cloudEnabled", state.getBoolean("cloud", false))
            .put("capturing", capturing)
            .put("transcribing", transcribing)
            .toString()
    }
    private fun emitStatus() {
        emit("rdvoicestatus", statusJson())
    }
    private fun fail(code: String) {
        emit("rdvoiceerror", JSONObject().put("code", code).toString())
        emitStatus()
    }
    private fun normalizeLang(raw: String): String = if (raw.trim().lowercase().startsWith("en")) "en-US" else "ar-EG"

    fun install() {
        if (installing || clearing || session != null || !allowed("local")) return
        installing = true
        installPercent = 0
        emitStatus()
        installJob = host.lifecycleScope.launch(Dispatchers.Main) {
            try {
                VoicePack.install(context) { p ->
                    installPercent = p
                    main.post {
                        if (installing) emit("rdvoiceprogress", JSONObject().put("percent", p).toString())
                    }
                }
                installPercent = 100
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                installPercent = 0
                emit("rdvoiceerror", JSONObject().put("code", "install").toString())
            } finally {
                installing = false
                installJob = null
                emitStatus()
            }
        }
    }

    fun remove() {
        if (clearing || session != null) return
        val prior = installJob
        installJob = null
        installing = false
        installPercent = 0
        prior?.cancel()
        clearing = true
        host.lifecycleScope.launch(Dispatchers.Main) {
            try {
                prior?.cancelAndJoin()
                withContext(Dispatchers.IO) { VoicePack.clear(context) }
            } finally {
                clearing = false
                emitStatus()
            }
        }
    }

    fun onSurfacesChanged() {
        awaiting?.let { if (!allowed(it.engine)) awaiting = null }
        val current = session ?: return
        if (!allowed(current.engine)) cancel()
    }

    fun dictate(raw: String) {
        val j = runCatching { JSONObject(raw) }.getOrNull()
        val engine = if (j?.optString("engine") == "cloud") "cloud" else "local"
        val lang = normalizeLang(j?.optString("lang").orEmpty())
        cancelInternal(false)
        if (!allowed(engine) || clearing || installing) {
            fail("disabled")
            return
        }
        if (engine == "local") {
            if (!VoicePack.ready(context)) {
                fail("model")
                return
            }
        } else if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            fail("online")
            return
        }
        val next = Session(engine, lang, j?.optString("profile") != "fast")
        if (host.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            awaiting = next
            prefs.edit().putBoolean("asked", true).apply()
            try {
                permission.launch(Manifest.permission.RECORD_AUDIO)
            } catch (e: Exception) {
                awaiting = null
                fail("permission")
                return
            }
            emitStatus()
            return
        }
        startSession(next)
    }

    fun done() {
        awaiting = null
        val s = session ?: return
        if (s.engine == "local") {
            s.stop.set(true)
            return
        }
        val r = recognizer ?: return
        capturing = false
        transcribing = true
        emitStatus()
        try {
            r.stopListening()
        } catch (e: Exception) {
            stopRecognizer()
            finishError(s, "speech")
        }
    }

    fun cancel() {
        cancelInternal(true)
    }

    fun destroy() {
        cancelInternal(false)
        installJob?.cancel()
        installJob = null
        installing = false
    }

    private fun cancelInternal(announce: Boolean) {
        awaiting = null
        session?.stop?.set(true)
        session = null
        transcribeJob?.cancel()
        transcribeJob = null
        stopRecognizer()
        val active = capturing || transcribing
        capturing = false
        transcribing = false
        if (active && announce) emit("rdvoicecancel", "null")
        if (active || announce) emitStatus()
    }

    private fun stopRecognizer() {
        val r = recognizer
        recognizer = null
        if (r != null) {
            runCatching { r.cancel() }
            runCatching { r.destroy() }
        }
    }

    private fun startSession(next: Session) {
        session = next
        if (next.engine == "local") startLocal(next) else startCloud(next)
    }

    private fun openRecorder(bufBytes: Int): AudioRecord? {
        for (source in intArrayOf(MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC)) {
            val record = runCatching {
                AudioRecord(
                    source,
                    RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    bufBytes,
                )
            }.getOrNull() ?: continue
            if (record.state == AudioRecord.STATE_INITIALIZED) return record
            record.release()
        }
        return null
    }

    private fun startLocal(s: Session) {
        val minBuf = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        if (minBuf <= 0) {
            finishError(s, "audio")
            return
        }
        val record = openRecorder(maxOf(minBuf, CHUNK * 2 * 4))
        if (record == null) {
            finishError(s, "audio")
            return
        }
        capturing = true
        transcribing = false
        emitStatus()
        val samples = ShortArray(MAX_SAMPLES)
        val chunk = ShortArray(CHUNK)
        val thread = Thread {
            Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
            var count = 0
            var failure: String? = null
            try {
                record.startRecording()
                if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) failure = "audio"
                while (failure == null && !s.stop.get() && count < MAX_SAMPLES) {
                    val want = minOf(CHUNK, MAX_SAMPLES - count)
                    val n = record.read(chunk, 0, want)
                    if (n < 0) {
                        failure = "audio"
                        break
                    }
                    if (n > 0) {
                        System.arraycopy(chunk, 0, samples, count, n)
                        count += n
                    }
                }
            } catch (e: SecurityException) {
                failure = "permission"
            } catch (e: Exception) {
                failure = "audio"
            } finally {
                runCatching { if (record.recordingState == AudioRecord.RECORDSTATE_RECORDING) record.stop() }
                runCatching { record.release() }
                chunk.fill(0)
            }
            main.post { localCaptured(s, samples, count, failure) }
        }
        thread.isDaemon = true
        thread.name = "rustyday-dictation"
        thread.start()
    }

    private fun localCaptured(s: Session, samples: ShortArray, count: Int, failure: String?) {
        if (session !== s) {
            samples.fill(0)
            return
        }
        capturing = false
        if (failure != null) {
            samples.fill(0)
            finishError(s, failure)
            return
        }
        if (count < MIN_SAMPLES) {
            samples.fill(0)
            finishError(s, "too_short")
            return
        }
        val pcm = samples.copyOf(count)
        samples.fill(0)
        transcribing = true
        emitStatus()
        transcribeJob = host.lifecycleScope.launch(Dispatchers.Main, start = CoroutineStart.UNDISPATCHED) {
            try {
                val text = try {
                    transcribe(host, pcm, s.lang, s.wide)
                } finally {
                    pcm.fill(0)
                }
                if (session !== s) return@launch
                if (!allowed(s.engine)) { cancel(); return@launch }
                transcribing = false
                transcribeJob = null
                session = null
                if (text.isBlank()) fail("empty") else {
                    emit("rdvoice", JSONObject.quote(text.trim().take(1600)))
                    emitStatus()
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (session !== s) return@launch
                if (!allowed(s.engine)) { cancel(); return@launch }
                transcribing = false
                transcribeJob = null
                session = null
                fail(if (!VoicePack.ready(context)) "model" else "decoder")
            }
        }
    }

    private fun cloudIntent(lang: String): Intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
        .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false)
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, host.packageName)

    private fun cloudError(error: Int): String = when (error) {
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
        SpeechRecognizer.ERROR_AUDIO -> "audio"
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT, SpeechRecognizer.ERROR_NO_MATCH -> "empty"
        else -> "speech"
    }

    private fun startCloud(s: Session) {
        val r = try {
            SpeechRecognizer.createSpeechRecognizer(host)
        } catch (e: Exception) {
            null
        }
        if (r == null) {
            finishError(s, "online")
            return
        }
        recognizer = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {
                buffer?.fill(0)
            }
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
            override fun onError(error: Int) {
                if (recognizer !== r || session !== s) return
                recognizer = null
                runCatching { r.cancel() }
                runCatching { r.destroy() }
                capturing = false
                transcribing = false
                session = null
                fail(cloudError(error))
            }
            override fun onResults(results: Bundle?) {
                if (recognizer !== r || session !== s) return
                recognizer = null
                runCatching { r.cancel() }
                runCatching { r.destroy() }
                capturing = false
                transcribing = false
                session = null
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()?.trim()?.take(1600).orEmpty()
                if (!allowed(s.engine)) fail("inactive") else if (text.isEmpty()) fail("empty") else {
                    emit("rdvoice", JSONObject.quote(text))
                    emitStatus()
                }
            }
        })
        capturing = true
        transcribing = false
        try {
            r.startListening(cloudIntent(s.lang))
        } catch (e: Exception) {
            stopRecognizer()
            capturing = false
            transcribing = false
            session = null
            fail("online")
            return
        }
        emitStatus()
    }

    private fun finishError(s: Session, code: String) {
        if (session !== s) return
        capturing = false
        transcribing = false
        session = null
        fail(code)
    }
}
