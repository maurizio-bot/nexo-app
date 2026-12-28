package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F-233 (dueño 27-12: lo contestado desde el aviso «se tiene que enviar en el mismo momento y no hasta que se abra la app»).
 * PORQUÉ: el cifrado de punta a punta es de la app; cerrada, nadie podía cifrar la respuesta y esperaba en el disco.
 * CÓMO: la app aparta por adelantado unas pocas llaves de mensaje de cada contacto (ratchetReserva, e2e_ratchet.js): su cadena ya avanzó y se guardó
 * ANTES de dárnoslas, así que ella no puede volver a usarlas. Aquí cada una se quita del disco ANTES de cifrar con ella: si Android corta en medio se
 * pierde una llave, nunca se usa dos veces. Lo que sale es lo mismo que mandaría la app (cifrado, datos autenticados, sobre y sellos); quien lo
 * recibe lo abre como un mensaje que llegó fuera de orden. No hay sesión, ni clave de identidad, ni forma de sacar más llaves de estas.
 * Sin Android: RespLlavesTest. Nunca registra lo escrito.
 */
class RespLlaves(private val d: Disco) {
    interface Disco { fun lee(): String?; fun escribe(t: String) }
    companion object {
        const val FILE = "nexo_netbg_llaves.json" // «nexo_netbg_»: no viaja al pasar la cuenta
        const val MAX = 12; const val MAX_CHATS = 200; const val MAX_TEXTO = 4000
        const val CADUCA_MS = 7 * 86400_000L // una llave sin usar no espera más: si alguien copió este disco, deja de servirle
        private val NX = Regex("^nx[0-9a-z]{8}$"); private val GR = Regex("^gr[0-9a-z]{8}$")

        /** [pt] cifrado con una llave de mensaje, como _seal de e2e_ratchet.js: "E2:cabecera:base64". */
        fun cifra(mk: ByteArray, cab: String, ad: String, fuera: String, texto: String): String {
            val b = texto.toByteArray(Charsets.UTF_8); val pt = ByteArray(largo(b.size + 1)); b.copyInto(pt); pt[b.size] = 0x80.toByte()
            val o = hkdf(mk, "NEXO-MK-v2", 44)
            try {
                val c = Cipher.getInstance("AES/GCM/NoPadding")
                c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(o, 0, 32, "AES"), GCMParameterSpec(128, o, 32, 12)); c.updateAAD("NEXO2|$ad|$cab|$fuera".toByteArray(Charsets.UTF_8))
                return "E2:$cab:" + Base64.getEncoder().encodeToString(c.doFinal(pt))
            } finally { o.fill(0); pt.fill(0); b.fill(0) }
        }
        // _padLen: hasta 4 KB, múltiplos de 160; más, «Padmé»
        internal fun largo(n: Int): Int {
            if (n <= 4096) return (n + 159) / 160 * 160
            val e = 31 - Integer.numberOfLeadingZeros(n); val s = 32 - Integer.numberOfLeadingZeros(e); val m = (1 shl (e - s)) - 1
            return (n + m) and m.inv()
        }
        private fun hmac(k: ByteArray, x: ByteArray): ByteArray = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(x) }
        private fun hkdf(ikm: ByteArray, info: String, len: Int): ByteArray {
            val prk = hmac(ByteArray(32), ikm); val out = ByteArray(len); var t = ByteArray(0); var at = 0; var c = 1
            while (at < len) { t = hmac(prk, t + info.toByteArray(Charsets.UTF_8) + c.toByte()); val k = minOf(t.size, len - at); t.copyInto(out, at, 0, k); at += k; c++ }
            prk.fill(0); return out
        }
    }

    private var o: JSONObject? = null
    private fun lee(): JSONObject = o ?: (try { d.lee()?.takeIf { !SafeJson.reject(it) }?.let { JSONObject(it) } } catch (e: org.json.JSONException) { null } ?: JSONObject()).also { o = it } // ilegible: vacío, la app aparta otras. Si el disco falla, lanza
    private fun chats(): JSONObject = lee().let { it.optJSONObject("c") ?: JSONObject().also { n -> it.put("c", n) } }

    /** Fuera del disco las caducadas (t = cuándo se apartó; con el reloj cambiado, también). */
    private fun poda(now: Long) {
        val c = chats(); var hubo = false
        c.keys().forEach { nx -> val x = c.getJSONObject(nx); val a = x.getJSONArray("es"); val b = JSONArray()
            for (i in 0 until a.length()) a.getJSONObject(i).let { if (now - it.optLong("t") in -86400_000L..CADUCA_MS) b.put(it) }
            if (b.length() < a.length()) { x.put("es", b); hubo = true } }
        if (hubo) try { d.escribe(lee().toString()) } catch (e: Throwable) { o = null; throw e }
    }
    /** Cuántas quedan de cada contacto, de qué clave, de qué sesión y de cuándo es la más vieja. */
    @Synchronized fun quedan(now: Long): JSONObject { poda(now); return JSONObject().also { r -> val c = chats(); c.keys().forEach { nx -> c.getJSONObject(nx).let { x -> val a = x.getJSONArray("es")
        r.put(nx, JSONObject().put("ik", x.optString("ik")).put("sid", x.optString("sid")).put("n", a.length()).put("t", (0 until a.length()).minOfOrNull { a.getJSONObject(it).optLong("t") } ?: 0L)) } } } }

    /**
     * Lo que da la app: { yo, nom, leer, c: { nx: { ik, sid, ad, wk, mf, mas: [{h, k, q, t}], nuevo } }, g: { gr: { e, to } } }. Quien no viene en c se borra; con nuevo, las que
     * quedaban de ese contacto también. Las llaves se AÑADEN a las que quedan aquí: la app nunca devuelve una lista entera, porque podría traer una que ya se usó mientras la armaba.
     */
    @Synchronized fun pon(n: JSONObject) {
        val c = chats(); val nuevo = JSONObject(); val de = n.optJSONObject("c") ?: JSONObject()
        de.keys().asSequence().filter { NX.matches(it) }.take(MAX_CHATS).forEach { nx ->
            val x = de.getJSONObject(nx); val antes = c.optJSONObject(nx)?.takeIf { x.optInt("nuevo") != 1 && it.optString("ik") == x.optString("ik") && it.optString("sid") == x.optString("sid") && (!x.has("ad") || it.optString("ad") == x.optString("ad")) }
            val es = JSONArray(); val hay = HashSet<String>()
            for (l in listOf(antes?.optJSONArray("es"), x.optJSONArray("mas"))) if (l != null) for (i in 0 until l.length()) { val e = l.getJSONObject(i); if (es.length() < MAX && e.optString("h").isNotEmpty() && e.optString("k").isNotEmpty() && hay.add(e.getString("h"))) es.put(e) }
            nuevo.put(nx, JSONObject().put("ik", x.optString("ik")).put("sid", x.optString("sid")).put("ad", x.optString("ad").ifEmpty { antes?.optString("ad") ?: "" }).put("wk", x.optString("wk")).put("mf", x.optString("mf")).put("es", es))
        }
        val t = JSONObject().put("v", 1).put("yo", n.optString("yo")).put("nom", n.optString("nom")).put("leer", n.optInt("leer")).put("c", nuevo).put("g", n.optJSONObject("g") ?: JSONObject())
        d.escribe(t.toString()); o = t
    }
    @Synchronized fun olvida() { o = JSONObject() }
    /** ¿Digo que leí? Lo eligió la persona en la app. */
    @Synchronized fun leer(): Boolean = lee().optInt("leer") == 1

    /** Los sobres ya cifrados. entera = sale para todos los que tocaba. */
    class Hecho(val items: List<NetOutbox.Item>, val entera: Boolean)

    /**
     * Cifra la respuesta. null = no se puede (sin llaves, demasiado larga, grupo donde no escribo). [vale] = ¿se le puede mandar a ese contacto ahora?
     * [firma] = firma corta de la pareja (ackTag). Lanza si no se pudo apuntar en el disco que la llave ya no está: entonces no se cifra nada.
     */
    @Synchronized fun sella(r: AvisoBotones.Resp, now: Long, vale: (String) -> Boolean, firma: (String, String) -> String?): Hecho? {
        poda(now); val yo = lee().optString("yo"); val nom = lee().optString("nom"); val c = chats()
        if (r.no || yo.isEmpty() || nom.isEmpty() || r.t.length > MAX_TEXTO) return null
        val g = if (GR.matches(r.chat)) (lee().optJSONObject("g")?.optJSONObject(r.chat) ?: return null) else null
        val para = if (g == null) listOf(r.chat) else g.optJSONArray("to")?.let { a -> (0 until a.length()).map { a.getString(it) } } ?: return null
        val van = para.filter { nx -> NX.matches(nx) && vale(nx) && (c.optJSONObject(nx)?.optJSONArray("es")?.length() ?: 0) > 0 }
        if (van.isEmpty()) return null
        val texto = if (g == null) r.t else JSONObject(g.getJSONObject("e").toString()).put("i", r.id).put("c", r.t).toString()
        // 1) fuera del disco; 2) cifrar. Nunca al revés
        val llaves = van.map { nx -> val es = c.getJSONObject(nx).getJSONArray("es"); nx to (es.remove(0) as JSONObject) }
        try { d.escribe(lee().toString()) } catch (e: Throwable) { o = null; throw e } // en el disco siguen: se releen; no se ha cifrado nada con ellas
        val items = llaves.mapNotNull { (nx, e) ->
            val x = c.getJSONObject(nx); val id = if (g == null) r.id else r.id + "_" + nx.substring(2); val a = yo.lowercase()
            val mk = Base64.getDecoder().decode(e.getString("k")); val ct = try { cifra(mk, e.getString("h"), x.getString("ad"), "$a|$nx|$id", texto) } finally { mk.fill(0) }
            val s = JSONObject().put("v", 1).put("type", "chat").put("from", yo).put("to", "").put("ts", now).put("seq", e.optLong("q")).put("msgId", id)
                .put("payload", JSONObject().put("text", ct).put("senderNexoId", yo).put("senderName", nom).put("timestamp", now)).put("ss", 1).put("nt", 1)
            if (g != null) s.put("g", r.chat)
            s.put("dn", nx)
            // los mismos sellos que _ponSellos (ble_send.js); sin la clave de la pareja no sale: su teléfono no lo daría por bueno
            s.put("nf", firma(nx, listOf("nom", id, a, nx, nom).joinToString("|")) ?: return@mapNotNull null)
            s.put("sl", firma(nx, "msg|$id|$a|$nx") ?: return@mapNotNull null)
            s.put("s2", firma(nx, SelloMarcas.campos(s, a, nx)) ?: return@mapNotNull null)
            val p = s.toString()
            if (!NetOutbox.valid(id, nx, p)) null else NetOutbox.Item(id, nx, p, r.at, x.optString("wk"), x.optString("mf").let { if (it.startsWith("s2.") && it.length in 40..6200) it else "" })
        }
        return if (items.isEmpty()) null else Hecho(items, items.size == para.size)
    }
}
