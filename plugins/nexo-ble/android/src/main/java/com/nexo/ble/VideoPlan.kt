package com.nexo.ble

import java.io.File

/**
 * P3·F3 — parte PURA (sin Android) de la recodificación nativa de vídeo (PluginVideo.kt, Media3 Transformer): límites que se
 * comprueban ANTES de empezar, lado y bitrates (mismas cuentas que el canvas de video_tools.js, que sigue de respaldo) y nombres
 * y barrido de la carpeta propia de caché. Se prueba en JVM (VideoPlanTest).
 */
object VideoPlan {
    const val DIR = "nexo_tc"                       // carpeta propia dentro de cacheDir: solo entrada/salidas de una recodificación
    const val MAX_INPUT_BYTES = 150_000_000L        // entrada razonable: más es un archivo, no un vídeo para mandar por el chat
    const val MAX_SECONDS_CAP = 120                 // JS pide PREVIEW_MAX_SECONDS (60); nunca se acepta más de esto
    const val MAX_SIDE_CAP = 1920
    const val MIN_SIDE = 64
    const val PREV_AUDIO_BPS = 32_000               // la previa lleva audio a poco (el canvas usaba 24 kbps; AAC-LC no baja de ~32 en todos)
    const val HD_AUDIO_BPS = 64_000

    // r2 (8): topes de espera con UNA regla (la página, video_native.js watchdogMs, usa la misma: duración×4 + 180 s).
    // Cada pasada de Transformer (previa, y luego HD) espera como mucho duración×2 + 60 s; un trabajo tiene dos pasadas
    // (duración×4 + 120 s) y la página espera además PAGE_MARGIN_MS (subida de la entrada por el puente, lectura de la salida):
    // el tope de la página SIEMPRE es mayor que el del teléfono, así el teléfono es quien da el código real (TIMEOUT).
    const val STAGE_BASE_MS = 60_000L
    const val PAGE_MARGIN_MS = 60_000L
    fun stageWaitMs(durMs: Long): Long = durMs * 2 + STAGE_BASE_MS
    fun jobMaxMs(durMs: Long): Long = 2 * stageWaitMs(durMs)
    fun pageWatchdogMs(durMs: Long): Long = jobMaxMs(durMs) + PAGE_MARGIN_MS

    // Código de rechazo si el vídeo no cumple los límites (null = vale). Orden: tamaño de entrada, dimensiones, duración.
    fun check(inBytes: Long, durMs: Long, w: Int, h: Int, maxSeconds: Int): String? {
        if (inBytes <= 0L) return "VACIO"
        if (inBytes > MAX_INPUT_BYTES) return "TOO_BIG"
        if (w <= 0 || h <= 0 || maxOf(w, h) > 8192) return "DIMS"
        if (durMs <= 0L) return "SIN_DURACION"
        if (durMs > maxSeconds.coerceIn(1, MAX_SECONDS_CAP) * 1000L) return "TOO_LONG"
        return null
    }

    // Tamaño de salida (par, sin agrandar) con el lado mayor ≤ maxSide. La rotación de 90/270 intercambia ancho y alto de lo que lee Transformer.
    fun fit(w: Int, h: Int, rotation: Int, maxSide: Int): Pair<Int, Int> {
        val sw = if (rotation == 90 || rotation == 270) h else w
        val sh = if (rotation == 90 || rotation == 270) w else h
        val side = maxSide.coerceIn(MIN_SIDE, MAX_SIDE_CAP)
        val scale = minOf(1.0, side.toDouble() / maxOf(sw, sh))
        val ow = maxOf(2, (Math.round(sw * scale / 2.0) * 2).toInt())
        val oh = maxOf(2, (Math.round(sh * scale / 2.0) * 2).toInt())
        return Pair(ow, oh)
    }

    // Previa: ~250 KB de objetivo, entre 60 y 200 kbps de vídeo (igual que el canvas)
    fun previewBps(durSec: Double): Int {
        val d = if (durSec > 0) durSec else 10.0
        return maxOf(60_000, minOf(200_000, Math.round(250000 * 8 / maxOf(d, 1.0)).toInt() - 24_000))
    }

    // HD: con objetivo de bytes (estados: hdTargetBytes) el bitrate justo para caber (entre 350 kbps y el de siempre); sin él, el de siempre
    fun hdBps(durSec: Double, targetBytes: Long, reencodeBps: Int): Int {
        val top = reencodeBps.coerceIn(350_000, 8_000_000)
        if (targetBytes <= 0L) return top
        val d = maxOf(1.0, durSec)
        val bps = Math.round(targetBytes * 8 / d).toInt() - HD_AUDIO_BPS
        return maxOf(350_000, minOf(top, bps))
    }

    // ¿hace falta un HD recodificado aparte? (objetivo de bytes, original grande o más de HD)
    fun needHd(inBytes: Long, w: Int, h: Int, hdTargetBytes: Long, hdDirectBytes: Long, hdSide: Int): Boolean =
        hdTargetBytes > 0L || inBytes > hdDirectBytes || maxOf(w, h) > hdSide

    // Nombres de archivo en la carpeta propia: el id viene de la página, así que solo letras, números, _ y - (nada de rutas)
    fun safeId(id: String?): String? = if (id != null && Regex("[A-Za-z0-9_-]{1,40}").matches(id)) id else null
    fun inName(id: String) = "$id.in"
    fun outName(id: String, key: String) = "$id.$key.mp4"
    fun isOurs(name: String) = name.endsWith(".in") || name.endsWith(".prev.mp4") || name.endsWith(".hd.mp4")

    // Borra los archivos de ESTA recodificación (entrada y salidas). Devuelve cuántos borró.
    fun deleteJob(dir: File, id: String): Int {
        var n = 0
        for (name in listOf(inName(id), outName(id, "prev"), outName(id, "hd"))) { val f = File(dir, name); if (f.exists() && f.delete()) n++ }
        return n
    }

    // Barrido de la carpeta propia al arrancar el plugin: nada puede estar en curso, así que se va todo lo nuestro. Devuelve cuántos borró.
    fun sweepAll(dir: File): Int {
        var n = 0
        dir.listFiles()?.forEach { if (it.isFile && isOurs(it.name) && it.delete()) n++ }
        return n
    }
}
