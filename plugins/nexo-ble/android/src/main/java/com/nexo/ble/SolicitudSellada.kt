package com.nexo.ble

import org.json.JSONObject
import java.math.BigInteger
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.spec.ECPrivateKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F-269 (dueño 2-01: «tiene que llegar la notificación al otro contacto en cuanto él tenga la aplicación instalada»): una solicitud o un «sí»
 * SELLADOS con mi clave pública (los de un enlace de invitación lo van siempre) se guardaban para la app sin avisar: con la app cerrada no se
 * sabía que alguien aceptó. Aquí se abren SOLO para poner el aviso, con las comprobaciones de la app (net_req._onReq y ble_links): para mí,
 * con su firma y con un NEXO ID que sale de esa clave; «aceptó tu invitación», además con el secreto de un enlace MÍO vigente (AvisoTexto.inv).
 * Solo lectura: no agrega a nadie ni gasta el enlace (eso lo hace la app al abrirse, con la misma solicitud). Ante la duda, null = sin aviso.
 * La clave y el contenido no van a disco ni al registro. Sin Android: SolicitudSelladaTest, con sobres hechos por la app de verdad.
 */
object SolicitudSellada {
    const val FILE = "nexo_e2e_identity.json"
    const val MAX = 16_000
    /** Abrir cuesta y quien tenga mi enlace puede mandar las que quiera: como mucho estas por hora (las demás esperan a la app, sin aviso). */
    const val POR_HORA = 30
    private val CODIGO = Regex("^[2-9A-HJ-NP-Z]{8}$"); private val SECRETO = Regex("^\\d{39}$"); private val NX = Regex("^nx[0-9a-z]{8}$")
    private val abiertas = ArrayDeque<Long>()

    @Synchronized fun cabe(ahora: Long): Boolean {
        while (abiertas.isNotEmpty() && (ahora - abiertas.first() >= 3600_000L || abiertas.first() > ahora)) abiertas.removeFirst()
        return (abiertas.size < POR_HORA).also { if (it) abiertas.addLast(ahora) }
    }
    @Synchronized fun olvida() = abiertas.clear()

    /** [identidad] = nexo_e2e_identity.json; [inv] = los enlaces míos vigentes. kind: "inv" aceptó mi enlace · "ya" aceptó y quedamos conectados · "acc" · "req". */
    fun abre(identidad: String?, yo: String, sobre: String, inv: Map<String, Long>, ahora: Long): NetBg.Req? = try {
        val p = sobre.split(':'); val me = yo.trim().lowercase()
        if (identidad == null || sobre.length > MAX || p.size != 4 || p[0] != "S1") null
        else { val i = JSONObject(identidad); val t = claro(i.getJSONObject("priv").getString("d"), i.getString("pub"), p); if (SafeJson.reject(t)) null else lee(JSONObject(t), me, inv, ahora) }
    } catch (e: Exception) { null }

    private fun lee(o: JSONObject, me: String, inv: Map<String, Long>, ahora: Long): NetBg.Req? {
        val t = o.opt("t") as? String ?: return null; val from = (o.opt("from") as? String ?: "").trim().lowercase(); val pk = o.opt("pk") as? String ?: return null
        if ((t != "req" && t != "acc") || !NX.matches(from) || from == me || (o.opt("to") as? String ?: "").trim().lowercase() != me) return null
        val k = b64(pk) ?: return null; val ts = (o.opt("ts") as? Number ?: return null).toLong()
        if (ts > ahora + 600_000L || ahora - ts > 7 * 86400_000L) return null // como _sgFresh
        val ic = o.optString("ic"); val s = o.optString("is")
        val firma = b64(o.optString("sg")) ?: return null
        if (BuscaFormato.idDe(k).lowercase() != from || !BuscaFormato.firmaVale(firma, "nexo-req-2|$t|$from|$me|$pk|$ts|$ic|$s".toByteArray(Charsets.UTF_8), k)) return null
        val f3 = if (o.has("sg3")) b64(o.optString("sg3")) ?: return null else null // el nombre, firmado (SEG-E)
        val name = o.opt("name") as? String ?: ""
        if (f3 != null && !BuscaFormato.firmaVale(f3, tres(o, t, from, me, pk, ts, ic, s, name).toByteArray(Charsets.UTF_8), k)) return null
        val kind = when {
            t == "acc" -> if (CODIGO.matches(ic)) "ya" else "acc"
            CODIGO.matches(ic) && SECRETO.matches(s) && (inv[huella(ic, s)] ?: 0L) > ahora -> "inv"
            else -> "req"
        }
        return NetBg.Req(from, name.replace(Regex("[<>]"), "").take(40), kind, sellada = true)
    }
    /** _req3Text (net_req.js): un JSON.stringify de una lista, letra por letra. */
    private fun tres(o: JSONObject, t: String, from: String, me: String, pk: String, ts: Long, ic: String, s: String, name: String): String =
        "nexo-req-3|[" + listOf(t, from, me, pk).joinToString(",") { js(it) } + ",$ts," + listOf(ic, s, name, o.optString("ph"), o.optString("em")).joinToString(",") { js(it) } + ",${if (o.opt("sl") == 1) 1 else 0}]"
    private fun js(s: String): String { // JSON.stringify de un texto
        val b = StringBuilder("\"")
        for ((i, c) in s.withIndex()) when {
            c == '"' || c == '\\' -> b.append('\\').append(c)
            c == '\n' -> b.append("\\n"); c == '\r' -> b.append("\\r"); c == '\t' -> b.append("\\t"); c == '\b' -> b.append("\\b"); c == '\u000c' -> b.append("\\f")
            c < ' ' || (c.isHighSurrogate() && s.getOrNull(i + 1)?.isLowSurrogate() != true) || (c.isLowSurrogate() && s.getOrNull(i - 1)?.isHighSurrogate() != true) -> b.append("\\u%04x".format(c.code))
            else -> b.append(c)
        }
        return b.append('"').toString()
    }
    /** inviteSecretHash (invite.js). */
    fun huella(codigo: String, secreto: String): String = MessageDigest.getInstance("SHA-256").digest("nexo-inv-1|$codigo|$secreto".toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    // e2eOpenAnon (e2e_crypto.js): ECDH P-256 con la efímera → HKDF-SHA256 (sin sal) → AES-256-GCM; datos asociados = mi clave pública
    private fun claro(d: String, pub: String, p: List<String>): String {
        val eph = GwMarca.publica(Base64.getDecoder().decode(p[1])) ?: throw IllegalArgumentException("efímera")
        val sec = KeyAgreement.getInstance("ECDH").run { init(KeyFactory.getInstance("EC").generatePrivate(ECPrivateKeySpec(BigInteger(1, Base64.getUrlDecoder().decode(d)), GwMarca.P256))); doPhase(eph, true); generateSecret() }
        val prk = hmac(ByteArray(32), sec); val k = hmac(prk, "NEXO-SEAL-v1|${p[1]}|$pub".toByteArray(Charsets.UTF_8) + 1)
        try {
            val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, SecretKeySpec(k, "AES"), GCMParameterSpec(128, Base64.getDecoder().decode(p[2])))
            c.updateAAD(pub.toByteArray(Charsets.UTF_8)); return String(c.doFinal(Base64.getDecoder().decode(p[3])), Charsets.UTF_8)
        } finally { sec.fill(0); prk.fill(0); k.fill(0) }
    }
    private fun hmac(k: ByteArray, d: ByteArray): ByteArray = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(d) }
    private fun b64(s: String): ByteArray? = try { Base64.getDecoder().decode(s).takeIf { it.isNotEmpty() && Base64.getEncoder().encodeToString(it) == s } } catch (e: IllegalArgumentException) { null }
}
