package com.nexo.ble

/**
 * 3129 — Enlace de invitación (PLAN etapa 2; dueño 15-11: «WhatsApp y TikTok»; la página va en su GitHub). El que invita comparte
 * https://maurizio-bot.github.io/nexo-app/i#NX12345678-ABCDEFGH (su NEXO ID y un código de un uso que caduca a los 7 días; el ID y
 * el código van después de «#», que el navegador no manda a ningún servidor). Al tocarlo con NEXO instalado se abre la app
 * (intent-filter de MainActivity, también nexo://i/NX…-…) y la app pone ese ID en «Agregar por NEXO ID».
 * Parte pura (se prueba en JVM: tests/kotlin InviteLinkTest): solo acepta NUESTRAS direcciones y un ID/código bien formados; la
 * pantalla principal está exportada y cualquier app podría mandarle un enlace, así que todo lo demás se ignora.
 */
object InviteLink {
    const val HTTPS_HOST = "maurizio-bot.github.io"
    const val HTTPS_PATH = "/nexo-app/i"
    private val ID_CODE = Regex("^(NX[0-9A-Z]{8})(?:-([2-9A-HJ-NP-Z]{8}))?$")

    /** «nx12345678» y el código («» si no trae) de un enlace de invitación nuestro; null si no lo es. */
    fun parse(url: String?): Pair<String, String>? {
        if (url == null || url.length > 300) return null
        val u = url.trim()
        val tail = when {
            u.startsWith("nexo://i/", ignoreCase = true) -> u.substring(9)
            u.startsWith("nexo://i#", ignoreCase = true) -> u.substring(9)
            u.startsWith("https://", ignoreCase = true) -> {
                val rest = u.substring(8)
                val hostEnd = rest.indexOfFirst { it == '/' || it == '#' || it == '?' }
                if (hostEnd < 0 || !rest.substring(0, hostEnd).equals(HTTPS_HOST, ignoreCase = true)) return null
                val afterHost = rest.substring(hostEnd)
                val hash = afterHost.indexOf('#')
                if (hash < 0) return null
                val path = afterHost.substring(0, hash).substringBefore('?').removeSuffix("/").removeSuffix(".html")
                if (path != HTTPS_PATH) return null
                afterHost.substring(hash + 1)
            }
            else -> return null
        }
        val m = ID_CODE.matchEntire(tail.substringBefore('~').trim().uppercase()) ?: return null
        return Pair(m.groupValues[1].lowercase(), m.groupValues[2])
    }

    /** DOC2 #1 (29-11): el nombre de quien invita, que va tras «~» (solo letras, espacios, ' y -; 30 como mucho); «» si no trae. */
    fun name(url: String?): String {
        if (url == null || url.length > 300 || parse(url) == null) return ""
        val raw = url.substringAfter('#', url.substringAfter("nexo://i/", "")).substringAfter('~', "").substringBefore('&')
        if (raw.isEmpty()) return ""
        val dec = try { java.net.URLDecoder.decode(raw.replace("+", "%2B"), "UTF-8") } catch (e: Exception) { return "" }
        return dec.filter { it.isLetter() || it == ' ' || it == '\'' || it == '-' }.replace(Regex("\\s+"), " ").trim().take(30)
    }

    /** Seguridad 07-12: lo que va tras «&2.» en un enlace nuevo: la clave pública de quien invita (80 cifras) y un secreto de 128 bits
     * (39 cifras), como «cifras.cifras» para la app (invite.js inviteExtra); «» si no trae. En cifras para que las builds anteriores lo
     * quiten del nombre (solo dejan letras) y les siga abriendo la app. */
    private val EXTRA = Regex("&2\\.(\\d{80})\\.(\\d{39})(?!\\d)")
    fun extra(url: String?): String {
        if (url == null || url.length > 300 || parse(url) == null) return ""
        val m = EXTRA.find(url) ?: return ""
        return m.groupValues[1] + "." + m.groupValues[2]
    }

    /** DOC2 #2 (29-11): el «referrer» que Google Play le pasa a la app al instalarla desde el enlace («inv=NX…-CÓDIGO~Nombre»):
     * el mismo enlace de invitación, como si se hubiera tocado. null si no es una invitación nuestra. */
    fun fromReferrer(ref: String?): String? {
        if (ref == null || ref.length > 300) return null
        val dec = try { java.net.URLDecoder.decode(ref.replace("+", "%2B"), "UTF-8") } catch (e: Exception) { return null }
        val parts = dec.split('&')
        val i = parts.indexOfFirst { it.startsWith("inv=") }
        if (i < 0) return null
        // seguridad 07-12: «&2.cifras.cifras» (clave y secreto del enlace) es parte de la invitación, no otro parámetro
        val x = parts.getOrNull(i + 1)?.takeIf { Regex("^2\\.\\d{80}\\.\\d{39}$").matches(it) }
        val v = parts[i].substring(4) + (if (x != null) "&" + x else "")
        val url = "nexo://i/" + v
        return if (parse(url) != null) url else null
    }
}
