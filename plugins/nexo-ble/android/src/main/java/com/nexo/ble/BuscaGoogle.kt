package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.math.BigInteger
import java.util.Base64

/**
 * F-165: ¿ese testigo de Google demuestra que el correo es de la cuenta con esa llave? Gemelo de correoPrueba y correoNorm (src/core/correo_google.js): los
 * mismos ejemplos, tests/vectores/correo_google.json. Aquí también, porque el aviso de que aceptó sale con la app cerrada. Sin Android, red ni reloj.
 */
object BuscaGoogle {
    private const val MAX = 4096; private const val FUTURO_S = 600L; private const val VIEJO_S = 8 * 86_400L
    private val PARTE = Regex("[A-Za-z0-9_-]+"); private val ETIQUETA = Regex("[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?"); private val VISIBLE = Regex("[\\x21-\\x7e]+"); private val NO_VALEN = "<>\"(),:;\\[]".toSet()
    private fun un(t: String) = Base64.getUrlDecoder().decode(t)
    private fun objeto(t: String) = JSONObject(Charsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(un(t))).toString())

    /** '' = vale. El primer fallo, con el nombre que le da la app. 'kid' = falta la llave de Google: pendiente, no falso. [k]: la llave pública entera. */
    fun motivo(jwt: String, keys: JSONArray, aud: String, k: ByteArray, correo: String, ms: Long): String {
        if (jwt.length > MAX) return "forma"; val t = jwt.split('.'); if (t.size != 3 || !t.all { PARTE.matches(it) }) return "forma"
        val cab: JSONObject; val c: JSONObject; val firma: ByteArray
        try { cab = objeto(t[0]); c = objeto(t[1]); firma = un(t[2]) } catch (_: Exception) { return "forma" }
        if (cab.opt("alg") != "RS256") return "alg"
        val kid = cab.opt("kid") as? String ?: ""
        // Solo la llave de la lista de Google, nunca una que venga en el testigo
        val g = (0 until keys.length()).mapNotNull { keys.optJSONObject(it) }.firstOrNull { kid.isNotEmpty() && it.opt("kid") == kid && it.opt("kty") == "RSA" } ?: return "kid"
        val va = try { java.security.Signature.getInstance("SHA256withRSA").run {
            initVerify(java.security.KeyFactory.getInstance("RSA").generatePublic(java.security.spec.RSAPublicKeySpec(BigInteger(1, un(g.getString("n"))), BigInteger(1, un(g.getString("e")))))); update("${t[0]}.${t[1]}".toByteArray()); verify(firma) } } catch (_: Exception) { false }
        if (!va) return "firma"
        comun(c, aud, nonce(k)).let { if (it.isNotEmpty()) return it }
        val n = norm(c.opt("email") as? String ?: ""); if (n.isEmpty() || n != norm(correo)) return "correo"
        val iat = (c.opt("iat") as? Number)?.toDouble() ?: return "iat"; val s = ms / 1000.0
        return if (iat <= s + FUTURO_S && iat >= s - VIEJO_S) "" else "iat"
    }
    /** El que me acaba de dar la hoja de Google en este teléfono: (mi correo en su forma única, '') o ('', motivo). Sin mirar la firma: no lo trajo nadie de fuera,
     *  y quien lo reciba sí la mira ([motivo]). */
    fun mio(jwt: String, aud: String, nonce: String): Pair<String, String> {
        val t = jwt.split('.'); if (jwt.length > MAX || t.size != 3 || !t.all { PARTE.matches(it) }) return "" to "forma"
        val c = try { objeto(t[1]) } catch (_: Exception) { return "" to "forma" }
        comun(c, aud, nonce).let { if (it.isNotEmpty()) return "" to it }
        return norm(c.opt("email") as? String ?: "").let { if (it.isEmpty()) "" to "correo" else it to "" }
    }
    private fun comun(c: JSONObject, aud: String, nonce: String): String {
        if (c.opt("iss") != "accounts.google.com" && c.opt("iss") != "https://accounts.google.com") return "iss"
        if (aud.isEmpty() || c.opt("aud") != aud) return "aud"
        if (c.opt("email_verified") != true) return "verificado"
        // Google solo responde por gmail.com y por las cuentas de empresa (hd); en otros dominios el correo pudo cambiar de dueño
        val email = c.opt("email") as? String ?: ""; val dom = email.lowercase(java.util.Locale.ROOT).substringAfterLast('@'); val hd = (c.opt("hd") as? String ?: "").lowercase(java.util.Locale.ROOT)
        if (dom != "gmail.com" && dom != "googlemail.com" && (hd.isEmpty() || hd != dom)) return "dominio"
        return if (nonce.isEmpty() || c.opt("nonce") != nonce) "nonce" else ""
    }
    internal fun nonce(k: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(Secp256k1.sha256(("NEXBEAT-CORREO-NONCE-v1|" + Base64.getEncoder().encodeToString(k)).toByteArray()))
    /** El correo en su forma única; '' si no vale. */
    fun norm(texto: String): String {
        val t = texto.trim(); if (t.length > 254 || !VISIBLE.matches(t) || t.any { it in NO_VALEN }) return ""
        val p = t.lowercase(java.util.Locale.ROOT).split('@'); if (p.size != 2) return ""
        var u = p[0]; var d = p[1]; val e = d.split('.'); if (e.size < 2 || !e.all { ETIQUETA.matches(it) }) return ""
        if (u.isEmpty() || u.length > 64 || u.startsWith('.') || u.endsWith('.') || ".." in u) return ""
        if (d == "gmail.com" || d == "googlemail.com") { d = "gmail.com"; u = u.substringBefore('+').replace(".", ""); if (u.isEmpty()) return "" }
        return "$u@$d"
    }
}
