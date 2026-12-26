package com.nexo.ble

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.radzivon.bartoshyk.avif.coder.AvSpeed
import com.radzivon.bartoshyk.avif.coder.AvifEncodingOptions
import com.radzivon.bartoshyk.avif.coder.Coder

// M2 del paquete multimedia (TABLERO privado §3b, decisión del dueño 04-12): FOTOS EN AVIF codificadas aquí (librería avif-coder,
// libavif + libaom, BSD-3; el lienzo del WebView no sabe codificar AVIF: toDataURL('image/avif') devuelve PNG, medido en Chromium).
// La página entrega la foto ya reducida (JPEG de _photoTarget) y la calidad AVIF que toca; se devuelve el AVIF en base64.
// Medido 06-12 con 5 fotos a la MISMA calidad (SSIM): AVIF pesa el 66 % del JPEG 75 % y el 76 % del JPEG 82 %. Mostrarlo no necesita
// nada nativo: el WebView (Chrome ≥ 85) pinta AVIF en cualquier Android; quien no puede, no lo anuncia y recibe JPEG.
// En su propio hilo (codificar una foto de 1600 px tarda ~0,3–1,5 s): nunca en el hilo del plugin ni en el de la radio.
private val avifExec = java.util.concurrent.Executors.newSingleThreadExecutor(hilosDe("nexo-avif"))

internal fun NexoBlePlugin.encodeAvifImpl(call: PluginCall) {
    val data = call.getString("data")
    if (data.isNullOrEmpty()) { call.reject("data requerido"); return }
    val quality = (call.getInt("quality") ?: 63).coerceIn(20, 95)
    avifExec.execute {
        var bmp: Bitmap? = null
        try {
            val t0 = android.os.SystemClock.elapsedRealtime()
            val raw = Base64.decode(data, Base64.DEFAULT)
            bmp = BitmapFactory.decodeByteArray(raw, 0, raw.size)
            if (bmp == null) { call.reject("no se pudo leer la foto", "DECODE"); return@execute }
            if (bmp.config != Bitmap.Config.ARGB_8888) { val c = bmp.copy(Bitmap.Config.ARGB_8888, false); bmp.recycle(); bmp = c }
            val out = Coder().encodeAvif(bmp!!, null, AvifEncodingOptions(quality = quality, speed = AvSpeed.FAST))
            val ret = JSObject()
            ret.put("data", Base64.encodeToString(out, Base64.NO_WRAP))
            ret.put("w", bmp!!.width); ret.put("h", bmp!!.height)
            ret.put("ms", android.os.SystemClock.elapsedRealtime() - t0)
            call.resolve(ret)
        } catch (e: Throwable) { // también UnsatisfiedLinkError / OutOfMemoryError: la página manda el JPEG
            call.reject("AVIF: " + (e.message ?: e.javaClass.simpleName), "AVIF_FAIL")
        } finally { try { bmp?.recycle() } catch (e: Throwable) {} }
    }
}
