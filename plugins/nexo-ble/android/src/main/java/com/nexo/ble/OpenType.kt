package com.nexo.ble

// I-S1 + T-A1 (auditoría 23-11): al ABRIR un archivo recibido, quién decide el nombre en disco, si es una APK y con qué tipo
// se abre. Sin Android (se prueba en la JVM: tests/kotlin OpenTypeTest). La interfaz (src/ui/store_flag.js: openSafeName /
// isApkFile) aplica la MISMA regla, con los mismos casos de prueba, para que la tienda no deje pasar una APK disfrazada.
//  - Nombre: sin carpetas; FUERA los caracteres de control y de dirección (U+202A–202E, U+2066–2069, U+200E/F, U+061C, U+FEFF:
//    «fdp.apk» con un RTL se ve «kpa.pdf»); lo demás que no sea [A-Za-z0-9._ ()-] pasa a «_»; sin espacios a los lados ni
//    puntos delante; tope 80 conservando la extensión (antes un nombre largo perdía el «.apk» y se abría como otra cosa).
//  - APK = el nombre YA SANEADO termina en «.apk». Un tipo de APK con otro nombre NO instala: se abre como octet-stream.
//  - Tipo: text/html, xhtml, svg y xml nunca (octet-stream); si el remitente dice un tipo que no cuadra con la extensión,
//    octet-stream (misma familia image/audio/video/text = cuadra, y se usa el de la extensión: lo que el usuario ve).
//  - CONTENIDO REAL (04-12, aprobado por el dueño 16-11 «revisar cada adjunto por su contenido real»): con los primeros bytes del
//    archivo (forContent). Una «.apk» que no es un ZIP no llega al instalador; un HTML/SVG/XML o un ejecutable (ELF, DEX)
//    con cualquier nombre (salvo .txt) se abre como octet-stream; una foto/audio/vídeo/PDF cuyo contenido es OTRA cosa
//    conocida, también. Contenido desconocido = se respeta el tipo (formatos raros no se rompen).
object OpenType {
    const val APK = "application/vnd.android.package-archive"
    const val OCTET = "application/octet-stream"
    private val DANGER = setOf("text/html", "application/xhtml+xml", "image/svg+xml", "text/xml", "application/xml")
    private val SAME_FAMILY = setOf("image", "audio", "video", "text")
    private val INVISIBLE = Regex("[\\u0000-\\u001F\\u007F-\\u009F\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]")

    fun safeName(name: String?): String {
        val clean = (name ?: "").substringAfterLast('/').substringAfterLast('\\')
            .replace(INVISIBLE, "")
            .replace(Regex("[^A-Za-z0-9._ ()\\-]"), "_").trim().trimStart('.')
        val n = if (clean.isEmpty()) "archivo" else clean
        if (n == "upd") return "upd_"   // F-109: nexo_open/upd es la carpeta de las actualizaciones; un archivo con ese nombre la dejaba sin sitio
        if (n.length <= 80) return n
        val ext = n.substringAfterLast('.', "")
        return if (ext.length in 1..10 && ext.length < n.length - 1) n.take(80 - ext.length - 1).trimEnd() + "." + ext else n.take(80)
    }

    fun ext(safe: String): String = safe.substringAfterLast('.', "").lowercase()

    fun isApk(safe: String): Boolean = ext(safe) == "apk"

    /** Tipo con el que se abre. [byExt] = tipo que Android asocia a la extensión (MimeTypeMap) o null. */
    fun mimeFor(safe: String, claimed: String?, byExt: (String) -> String?): String {
        val e = ext(safe)
        if (e == "apk") return APK
        val c = (claimed ?: "").substringBefore(';').trim().lowercase()
        val em = if (e.isEmpty()) null else byExt(e)?.lowercase()
        if (c == APK || c in DANGER || em in DANGER) return OCTET
        if (!c.contains('/')) return em ?: OCTET
        if (em == null || c == em) return c
        val top = c.substringBefore('/')
        return if (top in SAME_FAMILY && top == em.substringBefore('/')) em else OCTET
    }

    private fun at(h: ByteArray, off: Int, sig: String): Boolean {
        if (h.size < off + sig.length) return false
        for (i in sig.indices) if (h[off + i] != sig[i].code.toByte()) return false
        return true
    }
    private fun u(h: ByteArray, i: Int): Int = if (i < h.size) h[i].toInt() and 0xFF else -1

    /** Tipo real por los primeros bytes, o null si no se reconoce. «markup» = HTML/SVG/XML; «exec» = ejecutable. */
    fun sniff(h: ByteArray): String? {
        if (at(h, 0, "%PDF")) return "application/pdf"
        if (u(h, 0) == 0x89 && at(h, 1, "PNG")) return "image/png"
        if (u(h, 0) == 0xFF && u(h, 1) == 0xD8 && u(h, 2) == 0xFF) return "image/jpeg"
        if (at(h, 0, "GIF8")) return "image/gif"
        if (at(h, 0, "RIFF") && at(h, 8, "WEBP")) return "image/webp"
        if (at(h, 0, "RIFF") && at(h, 8, "WAVE")) return "audio/wav"
        if (at(h, 4, "ftyp")) return "media/ftyp" // MP4/M4A/HEIC/AVIF/3GP: el mismo contenedor para foto, audio y vídeo
        if (u(h, 0) == 0x1A && u(h, 1) == 0x45 && u(h, 2) == 0xDF && u(h, 3) == 0xA3) return "media/matroska" // WebM/MKV (audio o vídeo)
        if (at(h, 0, "OggS")) return "media/ogg"
        if (at(h, 0, "ID3") || (u(h, 0) == 0xFF && (u(h, 1) and 0xE0) == 0xE0)) return "audio/mpeg"
        if (at(h, 0, "PK") && u(h, 2) == 3 && u(h, 3) == 4) return "application/zip"
        if (u(h, 0) == 0x7F && at(h, 1, "ELF")) return "exec"
        if (at(h, 0, "dex\n")) return "exec"
        // Marcado: tras BOM/espacios empieza con «<» y dice html/svg/xml/script
        var i = 0
        if (u(h, 0) == 0xEF && u(h, 1) == 0xBB && u(h, 2) == 0xBF) i = 3
        while (i < h.size && (u(h, i) == 0x20 || u(h, i) == 0x09 || u(h, i) == 0x0A || u(h, i) == 0x0D)) i++
        if (u(h, i) == '<'.code) {
            val t = String(h, i, minOf(h.size - i, 512), Charsets.ISO_8859_1).lowercase()
            if (t.startsWith("<?xml") || t.startsWith("<!doctype") || t.contains("<html") || t.contains("<svg") || t.contains("<script") || t.contains("<body")) return "markup"
        }
        return null
    }

    /** Tipo final con el que se abre, con el contenido real (head = primeros bytes; vacío = no se sabe y no cambia nada). */
    fun forContent(mime: String, head: ByteArray): String {
        if (mime == OCTET || head.isEmpty()) return mime
        val real = sniff(head)
        if (mime == APK) return if (real == "application/zip") APK else OCTET
        if (real == "exec") return OCTET
        if (real == "markup") return if (mime == "text/plain") mime else OCTET
        if (real == null) return mime
        val top = mime.substringBefore('/')
        val ok = when (top) {
            "image" -> real.startsWith("image/") || real == "media/ftyp"
            "audio" -> real.startsWith("audio/") || real.startsWith("media/")
            "video" -> real.startsWith("media/")
            else -> if (mime == "application/pdf") real == "application/pdf" else true
        }
        return if (ok) mime else OCTET
    }
}
