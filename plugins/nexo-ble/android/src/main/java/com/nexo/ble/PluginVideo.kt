package com.nexo.ble

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.effect.Presentation
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

// P3·F3 (previa de vídeo nativa): «Preparando vídeo…» duraba lo que el vídeo porque la previa 240p y el HD 720p se recodificaban
// reproduciéndolo en un canvas (MediaRecorder, tiempo real). Aquí lo hace el códec de HARDWARE con Media3 Transformer (H.264/AAC en MP4),
// una fracción del tiempo. Protocolo con la página (video_native.js): transcodePut (la entrada en trozos a la carpeta propia de caché
// nexo_tc/), transcodeVideo (previa y, si hace falta, HD) y cancelTranscode. Las cuentas (límites, lado, bitrates, nombres, barrido)
// están en VideoPlan.kt (prueba JVM). Si algo falla se rechaza con un código y la página cae al canvas diciéndolo (c4, nada silencioso).
//  c1: Media3 conserva la ubicación del original en su salida; la página la pasa por el limpiador de cajas MP4 (video_clean.js) y, si
//      no la puede limpiar, descarta la salida y usa el canvas (que no copia metadatos). Aquí no se lee ni se guarda nada de ubicación.
//  c2: entrada y salidas de caché se borran al terminar, fallar o cancelar; al cargar el plugin se barre la carpeta (tcSweepOnLoad).
//  c3: límites ANTES de empezar (entrada, dimensiones, duración); Transformer exige un Looper: se crea y arranca en el hilo principal
//      (patrón oficial) y se espera en el hilo propio; cancelTranscode corta de verdad (Transformer.cancel) y las trabajos en cola.
private val tcExec = Executors.newSingleThreadExecutor(hilosDe("nexo-video"))
private val tcMain = Handler(Looper.getMainLooper())
// r2 (7): la cancelación es POR ID (ya no global): el id cancelado se anota y ni sus trozos (put) ni su trabajo en cola vuelven a correr;
// el trabajo de otro vídeo no se toca. Se guarda un máximo de 256 ids (los más viejos salen primero).
private val tcCancelled = LinkedHashSet<String>()
private fun tcMarkCancelled(id: String) { synchronized(tcCancelled) { tcCancelled.add(id); if (tcCancelled.size > 256) { val it = tcCancelled.iterator(); it.next(); it.remove() } } }
@Volatile private var tcAllCancelled = false   // el plugin se destruye: nada más corre
private fun tcIsCancelled(id: String): Boolean = tcAllCancelled || synchronized(tcCancelled) { tcCancelled.contains(id) }
@Volatile private var tcRunningId: String? = null
@Volatile private var tcRunning: Transformer? = null
@Volatile private var tcLatch: CountDownLatch? = null

private fun NexoBlePlugin.tcDir(): File = File(context.cacheDir, VideoPlan.DIR).also { it.mkdirs() }

internal fun NexoBlePlugin.tcSweepOnLoad() { try { VideoPlan.sweepAll(File(context.cacheDir, VideoPlan.DIR)) } catch (e: Throwable) {} }

internal fun NexoBlePlugin.transcodePutImpl(call: PluginCall) {
    val id = VideoPlan.safeId(call.getString("id")); val data = call.getString("data")
    if (id == null || data.isNullOrEmpty()) { call.reject("id y data requeridos", "ARGS"); return }
    val first = call.getBoolean("first") ?: false
    val dir = tcDir()
    if (tcIsCancelled(id)) { call.reject("cancelado", "CANCELADO"); return }   // r2 (6): un trabajo cancelado no recrea su <id>.in
    tcExec.execute {
        try {
            if (tcIsCancelled(id)) { VideoPlan.deleteJob(dir, id); call.reject("cancelado", "CANCELADO"); return@execute }
            val f = File(dir, VideoPlan.inName(id))
            if (first && f.exists()) f.delete()
            val raw = Base64.decode(data, Base64.DEFAULT)
            if (f.length() + raw.size > VideoPlan.MAX_INPUT_BYTES) { VideoPlan.deleteJob(dir, id); call.reject("entrada demasiado grande", "TOO_BIG"); return@execute }
            FileOutputStream(f, true).use { it.write(raw) }
            call.resolve(JSObject().put("bytes", f.length()))
        } catch (e: Throwable) { VideoPlan.deleteJob(dir, id); call.reject("escritura: " + (e.message ?: e.javaClass.simpleName), "IO") }
    }
}

internal fun NexoBlePlugin.cancelTranscodeImpl(call: PluginCall) {
    val id = VideoPlan.safeId(call.getString("id"))
    if (id == null) { call.resolve(); return }                                    // sin id no se cancela nada ajeno
    tcMarkCancelled(id)
    if (tcRunningId == id) {                                                       // solo se corta lo que corre si es de ESE id
        tcMain.post { try { if (tcRunningId == id) tcRunning?.cancel() } catch (e: Throwable) {} }
        tcLatch?.countDown()
    }
    val dir = tcDir(); tcExec.execute { VideoPlan.deleteJob(dir, id) }
    call.resolve()
}

internal fun NexoBlePlugin.transcodeVideoImpl(call: PluginCall) {
    val id = VideoPlan.safeId(call.getString("id"))
    if (id == null) { call.reject("id requerido", "ARGS"); return }
    val maxSeconds = call.getInt("maxSeconds") ?: 60
    val prevSide = call.getInt("previewSide") ?: 426
    val hdSide = call.getInt("hdSide") ?: 1280
    val hdDirect = (call.getInt("hdDirectBytes") ?: 2_500_000).toLong()
    val hdBpsTop = call.getInt("hdReencodeBps") ?: 1_200_000
    val hdTarget = (call.getInt("hdTargetBytes") ?: 0).toLong()
    val dir = tcDir()
    val ctx = context.applicationContext
    tcExec.execute {
        val inF = File(dir, VideoPlan.inName(id))
        try {
            if (tcIsCancelled(id)) { call.reject("cancelado", "CANCELADO"); return@execute }
            if (!inF.exists()) { call.reject("sin entrada", "SIN_ENTRADA"); return@execute }
            val mmr = MediaMetadataRetriever()
            var durMs = 0L; var w = 0; var h = 0; var rot = 0; var thumb: String? = null
            try {
                mmr.setDataSource(inF.absolutePath)
                durMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                w = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
                h = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
                rot = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
                thumb = tcThumb(mmr, prevSide)
            } catch (e: Throwable) { call.reject("no se pudo leer el vídeo", "PROBE"); return@execute } finally { try { mmr.release() } catch (e: Throwable) {} }
            val bad = VideoPlan.check(inF.length(), durMs, w, h, maxSeconds)
            if (bad == "TOO_LONG") { call.resolve(JSObject().put("tooLong", true).put("duration", durMs / 1000.0)); return@execute }
            if (bad != null) { call.reject("fuera de límites: $bad", bad); return@execute }
            val durSec = durMs / 1000.0
            val out = JSObject(); val outs = JSObject()
            val (pw, ph) = VideoPlan.fit(w, h, rot, prevSide)
            val pf = File(dir, VideoPlan.outName(id, "prev"))
            val e1 = tcRun(ctx, inF, pf, pw, ph, VideoPlan.previewBps(durSec), VideoPlan.PREV_AUDIO_BPS, durMs, id)
            if (e1 != null) { call.reject("recodificar previa: $e1", e1); return@execute }
            outs.put("prev", JSObject().put("data", Base64.encodeToString(pf.readBytes(), Base64.NO_WRAP)).put("bytes", pf.length()))
            if (VideoPlan.needHd(inF.length(), w, h, hdTarget, hdDirect, hdSide)) {
                val (hw, hh) = VideoPlan.fit(w, h, rot, hdSide)
                val hf = File(dir, VideoPlan.outName(id, "hd"))
                val e2 = tcRun(ctx, inF, hf, hw, hh, VideoPlan.hdBps(durSec, hdTarget, hdBpsTop), VideoPlan.HD_AUDIO_BPS, durMs, id)
                if (e2 == null) outs.put("hd", JSObject().put("data", Base64.encodeToString(hf.readBytes(), Base64.NO_WRAP)).put("bytes", hf.length()))
                // si el HD falla, sigue la previa sola (como el canvas cuando el segundo grabador no arrancaba)
            }
            out.put("duration", durSec).put("w", if (rot == 90 || rot == 270) h else w).put("h", if (rot == 90 || rot == 270) w else h)
            out.put("outputs", outs); if (thumb != null) out.put("thumb", thumb)
            call.resolve(out)
        } catch (e: Throwable) { // también OutOfMemoryError: la página usa el canvas
            call.reject("nativo: " + (e.message ?: e.javaClass.simpleName), if (e is OutOfMemoryError) "OOM" else "EXCEPCION")
        } finally { VideoPlan.deleteJob(dir, id) }
    }
}

// Un fotograma a ~0,3 s, lado mayor ≤ side, JPEG 60 en base64 (la miniatura de la burbuja)
private fun tcThumb(mmr: MediaMetadataRetriever, side: Int): String? {
    var bmp: Bitmap? = null
    return try {
        bmp = mmr.getFrameAtTime(300_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: return null
        val sc = minOf(1.0, side.toDouble() / maxOf(bmp.width, bmp.height))
        val t = if (sc < 1.0) Bitmap.createScaledBitmap(bmp, maxOf(2, (bmp.width * sc).toInt()), maxOf(2, (bmp.height * sc).toInt()), true) else bmp
        val bo = ByteArrayOutputStream(); t.compress(Bitmap.CompressFormat.JPEG, 60, bo)
        if (t !== bmp) t.recycle()
        Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP)
    } catch (e: Throwable) { null } finally { try { bmp?.recycle() } catch (e: Throwable) {} }
}

// Una pasada de Transformer, en bloque (se llama desde el hilo propio). Devuelve null si salió bien o el código del fallo.
private fun tcRun(ctx: android.content.Context, inF: File, outF: File, ow: Int, oh: Int, vBps: Int, aBps: Int, durMs: Long, id: String): String? {
    if (tcIsCancelled(id)) return "CANCELADO"
    val latch = CountDownLatch(1)
    val errRef = java.util.concurrent.atomic.AtomicReference<String?>(null)
    tcLatch = latch; tcRunningId = id
    tcMain.post {
        try {
            val enc = DefaultEncoderFactory.Builder(ctx)
                .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(vBps).build())
                .setRequestedAudioEncoderSettings(AudioEncoderSettings.Builder().setBitrate(aBps).build())
                .build()
            val tr = Transformer.Builder(ctx)
                .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC)
                .setEncoderFactory(enc)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) { tcRunning = null; latch.countDown() }
                    override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                        errRef.set("EXPORT_" + exportException.errorCode); tcRunning = null; latch.countDown()
                    }
                }).build()
            val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(inF)))
                .setEffects(Effects(listOf(), listOf(Presentation.createForWidthAndHeight(ow, oh, Presentation.LAYOUT_SCALE_TO_FIT))))
                .build()
            tcRunning = tr
            if (tcIsCancelled(id)) { errRef.set("CANCELADO"); tcRunning = null; latch.countDown() } else tr.start(item, outF.absolutePath)
        } catch (e: Throwable) { errRef.set("INICIO_" + e.javaClass.simpleName); tcRunning = null; latch.countDown() }
    }
    // tope de espera: bien por encima de lo que tarda el hardware (el canvas tardaba la duración + 25 s)
    val ok = latch.await(VideoPlan.stageWaitMs(durMs), TimeUnit.MILLISECONDS)
    tcLatch = null; tcRunningId = null
    if (!ok) { tcMain.post { try { tcRunning?.cancel() } catch (e: Throwable) {} }; return "TIMEOUT" }
    if (tcIsCancelled(id)) return "CANCELADO"
    val err = errRef.get()
    if (err == null && (!outF.exists() || outF.length() <= 0L)) return "SIN_SALIDA"
    return err
}

// Al cerrarse el plugin (la app se destruye): cortar lo que corre y vaciar la caché propia (c2)
internal fun NexoBlePlugin.tcCancelAll() {
    tcAllCancelled = true
    tcMain.post { try { tcRunning?.cancel() } catch (e: Throwable) {} }
    tcLatch?.countDown()
    val dir = File(context.cacheDir, VideoPlan.DIR)
    tcExec.execute { VideoPlan.sweepAll(dir) }
}
