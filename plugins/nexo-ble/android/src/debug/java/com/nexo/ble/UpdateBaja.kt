package com.nexo.ble

import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/**
 * Bajar el APK de una versión nueva (sacado de PluginUpdate.kt), sin nada de Android: se prueba en la JVM contra un servidor local (UpdateBajaTest).
 *
 * F-239: si se corta, lo bajado se queda en [out] y la vez siguiente se pide solo lo que falta (antes se tiraba, y encima se empezaba desde cero la
 * normal, 11 MB más grande). Al lado queda un apunte (de qué archivo es, su marca y su tamaño). GitHub da el trozo aunque la marca pedida no sea la
 * suya (visto el 28-12): se compara la que contesta. Que esté bien entero lo dice la firma del APK, como siempre (apkNotOurs).
 */
object UpdateBaja {
    /** El motivo cuando quedó algo guardado con lo que seguir. */
    const val CORTADA = "cortada"
    private const val EN_VANO = 3 // veces seguidas sin avanzar ni un byte: se tira y se prueba con la otra
    private fun apunte(out: File) = File(out.path + ".json")
    fun olvida(out: File) { out.delete(); apunte(out).delete() }

    /** Baja [url0] a [out]. null = entera en [out]; si no, el motivo. [abrir] da la conexión ya con sus plazos; [vale], a qué dirección puede mandar GitHub. */
    fun baja(url0: String, dir: File, out: File, abrir: (String) -> HttpURLConnection, vale: (String) -> Boolean = UpdateSpec::isAllowedRedirect,
             nota: (Int) -> Unit = {}, avance: (Long, Long) -> Unit = { _, _ -> }): String? {
        var c: HttpURLConnection? = null; val ap = apunte(out); val clave = url0.substringAfterLast('/')
        var a = try { JSONObject(ap.readText()) } catch (e: Exception) { null }
        var desde = if (a != null && a.optString("de") == clave && a.optString("marca").isNotEmpty() && out.length() in 1 until a.optLong("total")) out.length() else 0L
        var guardado = desde > 0
        fun mal(por: String): String { // se cortó
            if (!guardado) { olvida(out); return por }
            val van = if (out.length() > desde) 0 else (a?.optInt("vano") ?: 0) + 1
            if (van >= EN_VANO) { olvida(out); return por }
            try { ap.writeText(a!!.put("vano", van).toString()) } catch (e: Exception) { olvida(out); return por }
            return CORTADA
        }
        try {
            var url = url0; var hops = 0
            while (true) {
                c = abrir(url).apply { instanceFollowRedirects = false; if (desde > 0) setRequestProperty("Range", "bytes=$desde-") }
                val code = c.responseCode
                if (code in 300..399) {
                    val loc = c.getHeaderField("Location")
                    val next = try { URL(URL(url), loc ?: "").toString() } catch (e: Exception) { "" }
                    c.disconnect()
                    if (++hops > 5 || !vale(next)) return "bad_redirect"
                    url = next; continue
                }
                if (code == 206 && desde > 0 && c.getHeaderField("ETag") == a!!.optString("marca") && c.getHeaderField("Content-Range") == "bytes $desde-${a.optLong("total") - 1}/${a.optLong("total")}") break
                if (desde > 0 && (code == 206 || code == 416)) { c.disconnect(); olvida(out); desde = 0L; guardado = false; a = null; url = url0; hops = 0; continue } // cambió: desde cero
                if (code != 200) return "http_$code"
                desde = 0L; guardado = false; break // la da entera
            }
            val total = if (desde > 0) a!!.optLong("total") else c!!.contentLengthLong
            if (total > UpdateSpec.MAX_APK_BYTES) return "too_big"
            dir.listFiles()?.forEach { if (it.name.startsWith("nexo-update") && !(desde > 0 && (it == out || it == ap))) it.delete() }
            if (desde == 0L) {
                val marca = c!!.getHeaderField("ETag") ?: ""; a = JSONObject().put("de", clave).put("marca", marca).put("total", total)
                if (marca.startsWith("\"") && total > 0) { ap.writeText(a.toString()); guardado = true }
            }
            var done = desde
            FileOutputStream(out, desde > 0).use { os ->
                c!!.inputStream.use { ins ->
                    val chunk = ByteArray(64 * 1024)
                    while (true) {
                        val n = ins.read(chunk); if (n < 0) break
                        done += n; nota(n)
                        if (done > UpdateSpec.MAX_APK_BYTES || (total > 0 && done > total)) { guardado = false; throw java.io.IOException("demasiado grande") }
                        os.write(chunk, 0, n); avance(done, total)
                    }
                }
            }
            if (total > 0 && done != total) return mal("incomplete")
            ap.delete(); return null
        } catch (e: Exception) { return mal("net") } finally { try { c?.disconnect() } catch (e: Exception) { } }
    }
}
