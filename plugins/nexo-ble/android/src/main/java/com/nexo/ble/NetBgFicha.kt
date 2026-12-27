package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyPairGenerator
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F-222 (dueño 27-12: al buscar a alguien por su ID «ya tiene que venir con el nombre y la foto»): quién soy, CONTESTADO CON LA APP DETRÁS O CERRADA. El
 * gemelo de src/net/net_ficha.js (ahí, el formato y los porqués): misma pregunta ('iq'), misma respuesta ('ir') y mismos frenos.
 * La clave de la cuenta vive en la app, así que aquí se firma con una propia del teléfono (Tel.firma, no sale del almacén del sistema) que la cuenta
 * autoriza por unos días y solo para esto (`cd`). Lo mío lo da la app ([pon]) ya en pedazos: aquí nunca está el número ni el correo completos.
 * Sin Android: se prueba en JVM (NetBgFichaTest). Lo que no se pueda contestar aquí se le guarda a la app (quien llama).
 */
object NetBgFicha {
    interface Tel { fun lee(): String?; fun guarda(t: String): Boolean; fun pub(): String?; fun firma(d: ByteArray): ByteArray? }
    @Volatile var tel: Tel? = null
    const val FILE = "nexo_ficha.json"; const val ALIAS = "nexo_ficha"
    const val YA = 10; const val DIA = 50; const val PERSONA = 4; const val COLA = 60; const val VISTAS = 400; const val INTENTOS = 5
    private const val HORA_MS = 3_600_000L; private const val DIA_MS = 86_400_000L; private const val VIVE_MS = 3 * DIA_MS; private const val FUTURO_MS = 600_000L
    private const val FOTO = 10920
    private val NX = Regex("^nx[0-9a-z]{8}$"); private val PK = Regex("^[A-Za-z0-9+/=]{80,100}$"); private val NUM = Regex("^[0-9a-f]{32}$"); private val B64 = Regex("^[A-Za-z0-9+/]*={0,2}$")

    private class Q(val id: String, val pk: String, val n: String, var at: Long, var i: Int)
    private class E(val c: JSONObject?, val v: LinkedHashMap<String, Long>, val q: ArrayList<Q>, val h: ArrayList<Long>, val f: Long)
    private var mem: E? = null
    private fun nx(s: String) = s.trim().lowercase()
    private fun e64(b: ByteArray): String = Base64.getEncoder().encodeToString(b)
    private fun u64(s: String): ByteArray = Base64.getDecoder().decode(s)
    private fun canon(s: String): Boolean = try { e64(u64(s)) == s } catch (_: Exception) { false }

    private fun estado(t: Tel): E = mem ?: (try { JSONObject(t.lee() ?: "{}") } catch (_: Exception) { JSONObject() }).let { j ->
        val v = LinkedHashMap<String, Long>(); j.optJSONObject("v")?.let { o -> o.keys().asSequence().map { it to o.optLong(it) }.sortedBy { it.second }.forEach { v[it.first] = it.second } }
        val q = ArrayList<Q>(); j.optJSONArray("q")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { q.add(Q(it.optString("id"), it.optString("pk"), it.optString("n"), it.optLong("at"), it.optInt("i"))) } }
        val h = ArrayList<Long>(); j.optJSONArray("h")?.let { a -> for (i in 0 until a.length()) h.add(a.optLong(i)) }
        E(j.optJSONObject("c"), v, q, h, if (j.has("f")) j.optLong("f") else (java.security.SecureRandom().nextInt(HORA_MS.toInt())).toLong())
    }.also { mem = it }
    private fun guarda(t: Tel, e: E): Boolean {
        val v = JSONObject(); e.v.forEach { (k, x) -> v.put(k, x) }
        val q = JSONArray(); e.q.forEach { q.put(JSONObject().put("id", it.id).put("pk", it.pk).put("n", it.n).put("at", it.at).put("i", it.i)) }
        val ok = try { t.guarda(JSONObject().put("c", e.c).put("v", v).put("q", q).put("h", JSONArray(e.h)).put("f", e.f).toString()) } catch (_: Exception) { false }
        mem = if (ok) e else null; return ok
    }
    private fun limpia(e: E, now: Long) { e.v.entries.removeAll { now - it.value >= VIVE_MS + DIA_MS }; while (e.v.size > VISTAS) e.v.remove(e.v.keys.first()); e.h.removeAll { now - it >= DIA_MS || it > now } }

    /** La clave de aquí, para que la cuenta la autorice. */
    fun llave(): String? = try { tel?.pub() } catch (_: Exception) { null }
    /** Lo mío: { me, pk, rk, ha, cd, en, nm, tel, co, foto }. Reemplaza lo que había; lo visto y lo contestado se queda si es la misma cuenta. */
    @Synchronized fun pon(o: JSONObject): Boolean {
        val t = tel ?: return false; val e = estado(t); val c = JSONObject()
        for (k in listOf("me", "pk", "rk", "cd", "nm", "tel", "co", "foto")) c.put(k, o.optString(k)); c.put("ha", o.optLong("ha")).put("en", o.optInt("en"))
        if (!NX.matches(c.getString("me")) || !PK.matches(c.getString("pk")) || c.getString("rk") != llave() || !B64.matches(c.getString("foto")) || c.getString("foto").length > FOTO || c.getString("tel").length > 4) return false
        val misma = e.c?.optString("me") == c.getString("me"); if (e.c != null && misma && e.c.toString() == c.toString()) return true
        return guarda(t, if (misma || e.c == null) E(c, e.v, e.q, e.h, e.f) else E(c, LinkedHashMap(), ArrayList(), ArrayList(), e.f))
    }
    @Synchronized fun olvida() { mem = null; tel = null }

    fun texto(o: JSONObject): String {
        val c = arrayListOf("nexo-ficha-1", o.optString("t"), nx(o.optString("from")), nx(o.optString("to")), o.optString("pk"), o.optLong("ts").toString(), o.optString("n"))
        if (o.optString("t") == "ir") for (k in listOf("nm", "tel", "co", "foto", "rk")) c.add(o.optString(k))
        return c.joinToString("|")
    }
    /** Lo que se puede contestar aquí: la cuenta es esta y su permiso no venció. */
    private fun lista(e: E, me: String, now: Long): JSONObject? = e.c?.takeIf { it.optString("me") == nx(me) && it.optLong("ha") > now + FUTURO_MS && it.optString("cd").isNotEmpty() }
    /** Una pregunta que alguien dejó en mi buzón. false = no lo es, o aquí no se puede contestar: que la vea la app. [sale]: (para, sellado) → ¿salió? */
    @Synchronized fun oye(me: String, b64: String, now: Long, bloqueado: (String) -> Boolean, sale: (String, String) -> Boolean): Boolean {
        val o = abre(me, b64) ?: return false; if (o.optString("t") != "iq") return false
        val t = tel ?: return false; val e = estado(t); if (lista(e, me, now) == null) return false
        val de = nx(o.optString("from")); val pk = o.optString("pk"); val n = o.optString("n"); val ts = o.optLong("ts"); val k = de + n; limpia(e, now)
        if (!NX.matches(de) || de == nx(me) || nx(o.optString("to")) != nx(me) || !PK.matches(pk) || !canon(pk) || !NUM.matches(n) || now - ts > VIVE_MS || ts - now > FUTURO_MS) return true
        if (e.v.containsKey(k) || bloqueado(de)) return true
        val sg = o.optString("sg"); val vale = try { canon(sg) && BuscaFormato.idDe(u64(pk)).lowercase() == de && BuscaFormato.firmaVale(u64(sg), texto(o).toByteArray(), u64(pk)) } catch (_: Exception) { false }
        if (!vale || e.v.count { it.key.startsWith(de) && now - it.value < DIA_MS } >= PERSONA || e.q.size >= COLA) return true
        e.v[k] = now; e.q.add(Q(de, pk, n, now, 0)); if (!guarda(t, e)) return false
        contesta(me, now, bloqueado, sale); return true
    }
    /** Una que ya comprobó la app y no toca al momento: aquí se contesta en su tanda aunque la app se cierre. */
    @Synchronized fun encola(o: JSONObject, now: Long): Boolean {
        val t = tel ?: return false; val e = estado(t); val id = nx(o.optString("id")); val pk = o.optString("pk"); val n = o.optString("n"); limpia(e, now)
        if (lista(e, e.c?.optString("me") ?: "", now) == null || !NX.matches(id) || !PK.matches(pk) || !NUM.matches(n) || e.q.size >= COLA) return false
        if (e.v.containsKey(id + n)) return true; e.v[id + n] = now; e.q.add(Q(id, pk, n, now, 0)); return guarda(t, e)
    }
    /** Las que tocan ahora: 10 al momento; luego, y siempre con «en línea» apagado, cada hora las de la hora anterior, hasta 50 al día. */
    @Synchronized fun contesta(me: String, now: Long, bloqueado: (String) -> Boolean, sale: (String, String) -> Boolean) {
        val t = tel ?: return; if (mem?.q?.isEmpty() == true) return
        for (vuelta in 0 until COLA) {
            val e = estado(t); val c = lista(e, me, now) ?: return; limpia(e, now); val linea = c.optInt("en") == 1
            fun hora(x: Long) = Math.floorDiv(x + e.f, HORA_MS)
            val s = e.q.firstOrNull { (linea && e.h.size < YA && (it.i == 0 || now - it.at >= 60_000L * it.i)) || (hora(it.at) < hora(now) && e.h.size < DIA) } ?: return
            s.i++; s.at = now
            if (bloqueado(s.id) || s.i > INTENTOS) { e.q.remove(s); if (!guarda(t, e)) return; continue }
            e.h.add(now); if (!guarda(t, e)) return // cuenta antes de salir: si el proceso muere no se contesta de más
            val bien = try { sale(s.id, sella(s.pk, respuesta(t, c, s, now))) } catch (_: Exception) { false }
            if (bien) e.q.remove(s) else e.h.remove(now); guarda(t, e); if (!bien) return
        }
    }
    private fun respuesta(t: Tel, c: JSONObject, s: Q, now: Long): String {
        val o = JSONObject().put("v", 1).put("t", "ir").put("from", c.getString("me")).put("to", s.id).put("pk", c.getString("pk")).put("ts", now).put("n", s.n)
        for (k in listOf("nm", "tel", "co", "foto")) c.optString(k).let { if (it.isNotEmpty()) o.put(k, it) } // lo vacío no va
        o.put("rk", c.getString("rk")).put("ha", c.getLong("ha")).put("cd", c.getString("cd"))
        return o.put("sg", e64(t.firma(texto(o).toByteArray()) ?: throw IllegalStateException("sin firma"))).toString()
    }

    // ----- los sobres -----
    /** Lo del buzón de mi ID (NetLink._onReq): iv[12] + AES-GCM con la clave que sale de mi ID. */
    private fun abre(me: String, b64: String): JSONObject? = try {
        val raw = u64(b64); val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, SecretKeySpec(NetBg.reqAesKey(me), "AES"), GCMParameterSpec(128, raw, 0, 12))
        val s = String(c.doFinal(raw, 12, raw.size - 12), Charsets.UTF_8); if (SafeJson.reject(s)) null else JSONObject(s)
    } catch (_: Exception) { null }
    /** Cerrado a la clave de quien preguntó, como e2eSealAnon (e2e_crypto.js): solo él lo abre. */
    fun sella(para: String, txt: String): String {
        val suya = GwMarca.publica(u64(para)) ?: throw IllegalArgumentException("clave")
        val par = KeyPairGenerator.getInstance("EC").run { initialize(ECGenParameterSpec("secp256r1")); generateKeyPair() }; val w = (par.public as ECPublicKey).w
        val eph = e64(byteArrayOf(4) + GwMarca.fijo(w.affineX) + GwMarca.fijo(w.affineY))
        val z = KeyAgreement.getInstance("ECDH").run { init(par.private); doPhase(suya, true); generateSecret() }
        fun hmac(k: ByteArray, d: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(d) }
        val llave = hmac(hmac(ByteArray(32), z), "NEXO-SEAL-v1|$eph|$para".toByteArray() + 1) // HKDF-SHA256, sal vacía, 32 bytes
        val iv = ByteArray(12).also { java.security.SecureRandom().nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(llave, "AES"), GCMParameterSpec(128, iv)); updateAAD(para.toByteArray()) }
        return "S1:$eph:${e64(iv)}:${e64(c.doFinal(txt.toByteArray(Charsets.UTF_8)))}"
    }
    /** El sobre para el buzón de solicitudes de [para]. */
    fun sobre(para: String, b64: String, now: Long): JSONObject = NetBg.event(NetBg.randomSk(), NetBg.KIND,
        listOf(listOf("p", Secp256k1.hex(Secp256k1.xOnly(NetBg.reqKey(para, NetBg.day(0, now))))), listOf("expiration", ((now + VIVE_MS) / 1000).toString())), b64, now / 1000)
}
