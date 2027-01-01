package com.nexo.ble

import org.json.JSONObject
import java.math.BigInteger
import java.security.KeyFactory
import java.security.interfaces.ECPublicKey
import java.security.spec.ECFieldFp
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * D-8 (dueño 22-12): el texto del mensaje en el aviso del teléfono con la app congelada o cerrada (antes, «Mensaje nuevo»).
 * SOLO LECTURA: con lo que la app dejó en nexo_ratchet.json (cifrado en reposo) calcula la clave de ESE mensaje como `_tryDecrypt` de
 * e2e_ratchet.js y lo abre. No guarda ni avanza la sesión (eso lo hace la app al abrirse, con el mismo paquete), ni deja clave o texto en
 * disco o registro. Ante cualquier duda, null = el aviso de siempre: primer mensaje de una sesión (X3DH), sesión de otra clave que la
 * aceptada del contacto, demasiados saltados, repetido, algo que no sea un texto, o un error.
 * Sin Android: se prueba en JVM (AvisoDescifraTest) con vectores hechos por el e2e_ratchet.js de verdad.
 */
object AvisoDescifra {
    const val FILE = "nexo_ratchet.json"
    private const val PREFIX = "E2:"
    private const val MAX_SKIP = 1000
    const val MAX_PACKED = 24000   // lo que viene entero en un paquete; lo más largo llega en trozos
    const val MAX_LARGO = 600_000 // D-8b: lo juntado de sus trozos (del texto solo se enseña el principio)
    const val NADA = "\u0000" // F-289: se abrió y no es un mensaje: sin aviso
    const val MAX_TEXTO = 80               // como `_cut(…, 80)` de la app

    /** Texto listo para el aviso o null (aviso genérico). estado = nexo_ratchet.json; clave = la aceptada de ese contacto (base64). */
    fun texto(estado: String?, from: String, to: String, msgId: String, packed: String, clave: String, grupo: String = "", grupos: String? = null, mencion: String = "", marca: Boolean = false): String? = try {
        if (estado == null || clave.isEmpty() || msgId.isEmpty() || packed.length > MAX_LARGO || !packed.startsWith(PREFIX)) null
        else abrir(JSONObject(estado), from.lowercase().trim(), to.lowercase().trim(), msgId, packed, clave)?.let { val t = String(it, Charsets.UTF_8); if (grupo.isEmpty()) visible(t) else deGrupo(t, grupo.lowercase(), from.lowercase().trim(), grupos, mencion, marca) }
    } catch (e: Exception) { null }

    /**
     * D-8b: el texto de un mensaje de grupo (sobre `nexo_grp` de groups.js). [grupo] = el id que va por fuera, sin cifrar: solo vale si dentro
     * dice el mismo. [grupos] = nexo_groups.json. Las mismas comprobaciones que la app al recibir (_receive, gsWriteOk): sigo en el grupo (y acepté entrar) y
     * quien lo manda es miembro y puede escribir. Lo interno (gs, gj, gl, pedir o traer un estado), null.
     * D-1: con [mencion] (mi NEXO ID), solo si me menciona.
     */
    fun deGrupo(t: String, grupo: String, from: String, grupos: String?, mencion: String = "", marca: Boolean = false): String? {
        val e = JSONObject(t); val c = e.opt("c") as? String ?: return null
        if (e.optString("type") != "nexo_grp" || e.optString("g").lowercase() != grupo) return null
        val i = if (c.trimStart().startsWith("{")) try { JSONObject(c) } catch (x: Exception) { null } else null
        if (marca && i != null && (i.optString("type") == "nexo_act" || si(i, "gj") || (si(i, "gs") && i.optString("t").isEmpty()))) return NADA // F-289: la app lo apunta y no lo enseña
        if (e.has("s") || e.has("q") || e.has("nk")) return null
        val g = JSONObject(grupos ?: return null).optJSONObject("groups")?.optJSONObject(grupo) ?: return null
        if (si(g, "left") || si(g, "kicked") || si(g, "pend") || si(g, "inv")) return null
        val s = g.optJSONObject("s")
        if (!tiene((s ?: g).optJSONArray(if (s != null) "m" else "members"), from) || (s != null && si(s, "ow") && !tiene(s.optJSONArray("ad"), from))) return null
        return if (i != null && (si(i, "gs") || si(i, "gj") || si(i, "gl"))) null else if (mencion.isNotEmpty() && !menciona(i, mencion)) null else visible(c)
    }
    /** D-1: ¿este texto menciona a [yo] y su «@Nombre» sigue en él? ({type:'nexo_txt', t, mn:[[NEXO ID, nombre]]}, menciones_texto.js) */
    private fun menciona(o: JSONObject?, yo: String): Boolean {
        val mn = o?.optJSONArray("mn") ?: return false; val t = o.opt("t") as? String ?: return false
        return (0 until minOf(mn.length(), 32)).any { k -> mn.optJSONArray(k)?.let { it.optString(0).lowercase() == yo && it.optString(1).isNotEmpty() && t.contains("@" + it.optString(1)) } == true }
    }
    private fun si(o: JSONObject, k: String): Boolean = when (val v = o.opt(k)) { null, JSONObject.NULL, false, "" -> false; is Number -> v.toDouble() != 0.0; else -> true }
    private fun tiene(a: org.json.JSONArray?, nx: String): Boolean = a != null && (0 until a.length()).any { a.optString(it).lowercase() == nx }

    /** F-203: el latigazo, en el idioma de este teléfono (lo pone AvisoLector), no en el de quien lo da. */
    @Volatile var latigo = "🐙 ¡Sacudida!"

    /** Lo que se enseña de un texto ya abierto: el texto suelto o el de `nexo_txt`; cualquier otra cosa (acción, grupo, sticker…), null. */
    fun visible(s: String): String? {
        var t = s
        if (s.trimStart().startsWith("{")) {
            val o = try { JSONObject(s) } catch (e: Exception) { null }
            if (o != null && o.has("type")) { if (o.optString("type") != "nexo_txt" || o.opt("t") !is String) return null; t = if (o.opt("lat") == 1) latigo else o.getString("t") }
        }
        t = t.trim()
        if (t.isEmpty()) return null
        if (t.length <= MAX_TEXTO) return t
        return t.substring(0, if (t[MAX_TEXTO - 1].isHighSurrogate()) MAX_TEXTO - 1 else MAX_TEXTO)
    }

    private fun abrir(st: JSONObject, from: String, to: String, msgId: String, packed: String, clave: String): ByteArray? {
        val p = packed.substring(PREFIX.length).split(':'); if (p.size != 2) return null
        val f = p[0].split('.'); if (f.size != 3 && f.size != 4) return null // 6 o 7 campos: primer mensaje de una sesión, lo abre la app
        val dh = f[0]; val pn = f[1].toInt(); val n = f[2].toInt(); val e = if (f.size == 4) f[3].toInt() else 0; if (pn < 0 || n < 0 || (f.size == 4 && e < 1)) return null // e: época poscuántica (SEG-PQ1)
        val ct = b64(p[1])
        val list = st.optJSONObject("sessions")?.optJSONArray(from) ?: return null
        for (i in 0 until list.length()) {
            val s = list.optJSONObject(i) ?: continue
            if (s.optString("rik") != clave) continue
            val mk = try { claveDe(s, dh, pn, n, e) } catch (e: Exception) { null } ?: continue
            val aad = "NEXO2|${s.getString("ad")}|${p[0]}|$from|$to|$msgId".toByteArray(Charsets.UTF_8)
            val o = hkdf(mk, ByteArray(32), "NEXO-MK-v2", 44); mk.fill(0)
            try {
                val c = Cipher.getInstance("AES/GCM/NoPadding")
                c.init(Cipher.DECRYPT_MODE, SecretKeySpec(o, 0, 32, "AES"), GCMParameterSpec(128, o, 32, 12)); c.updateAAD(aad)
                return sinRelleno(c.doFinal(ct))
            } catch (e: java.security.GeneralSecurityException) { /* de otra sesión: la siguiente */ } finally { o.fill(0) }
        }
        return null
    }

    // La clave de ESE mensaje, sin tocar la sesión: guardada (saltado), de la cadena actual o tras un paso nuevo del ratchet
    private fun claveDe(s: JSONObject, dh: String, pn: Int, n: Int, e: Int): ByteArray? {
        s.optJSONObject("skipped")?.optString("$dh|$n")?.takeIf { it.isNotEmpty() }?.let { return b64(it) }
        val dhr = if (s.isNull("dhr")) "" else s.optString("dhr"); var ck: ByteArray; val nr: Int
        if (dh == dhr) {
            nr = s.getInt("nr"); if (n < nr || s.isNull("ckr")) return null // ya recibido
            ck = b64(s.getString("ckr"))
        } else {
            val old = s.optJSONArray("oldDhr"); val tag = dh.take(24)
            if (old != null) for (i in 0 until old.length()) if (old.optString(i).let { it == dh || it == tag }) return null // cadena anterior
            if (!s.isNull("ckr") && pn - s.getInt("nr") > MAX_SKIP) return null
            nr = 0
            // SEG-PQ1: el paso que lleva época mezcla además el secreto ML-KEM que la app dejó en la sesión; sin él, aviso de siempre
            val q = s.optJSONObject("q"); val S = if (e == 0) null else { if (!s.optString("id").startsWith("r") || q == null || q.optInt("e") != e || q.optString("S").isEmpty()) return null; b64(q.getString("S")) }
            val sec = ecdh(s.getJSONObject("dhs").getJSONObject("priv").getString("d"), b64(dh))
            val ikm = if (S == null) sec else sec + S
            val o = hkdf(ikm, b64(s.getString("rk")), if (S == null) "NEXO-RK-v2" else "NEXO-RK-PQ-v1", 64); ikm.fill(0); S?.fill(0); ck = o.copyOfRange(32, 64); o.fill(0); sec.fill(0)
        }
        if (n - nr > MAX_SKIP) return null
        for (i in nr until n) { val sig = hmac(ck, byteArrayOf(2)); ck.fill(0); ck = sig }
        return hmac(ck, byteArrayOf(1)).also { ck.fill(0) }
    }

    private fun sinRelleno(b: ByteArray): ByteArray? {
        var i = b.size - 1
        while (i >= 0 && b[i] == 0.toByte()) i--
        return if (i < 0 || b[i] != 0x80.toByte()) null else b.copyOf(i)
    }

    private fun b64(s: String): ByteArray = Base64.getDecoder().decode(s)
    private fun hmac(k: ByteArray, d: ByteArray): ByteArray = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(d) }
    private fun hkdf(ikm: ByteArray, salt: ByteArray, info: String, len: Int): ByteArray {
        val prk = hmac(salt, ikm); val out = ByteArray(len); var t = ByteArray(0); var at = 0; var c = 1
        while (at < len) { t = hmac(prk, t + info.toByteArray(Charsets.UTF_8) + c.toByte()); val k = minOf(t.size, len - at); t.copyInto(out, at, 0, k); at += k; c++ }
        prk.fill(0); return out
    }

    private val P256: ECParameterSpec by lazy {
        val g = java.security.KeyPairGenerator.getInstance("EC"); g.initialize(java.security.spec.ECGenParameterSpec("secp256r1"))
        (g.generateKeyPair().public as ECPublicKey).params
    }
    private fun ecdh(dUrl: String, pub: ByteArray): ByteArray {
        require(pub.size == 65 && pub[0] == 4.toByte())
        val x = BigInteger(1, pub.copyOfRange(1, 33)); val y = BigInteger(1, pub.copyOfRange(33, 65))
        val q = (P256.curve.field as ECFieldFp).p
        // el punto tiene que ser de la curva (no se confía en que lo mire el proveedor del teléfono)
        require(x < q && y < q && y.multiply(y).mod(q) == x.pow(3).add(P256.curve.a.multiply(x)).add(P256.curve.b).mod(q))
        val kf = KeyFactory.getInstance("EC"); val ka = KeyAgreement.getInstance("ECDH")
        ka.init(kf.generatePrivate(ECPrivateKeySpec(BigInteger(1, Base64.getUrlDecoder().decode(dUrl)), P256)))
        ka.doPhase(kf.generatePublic(ECPublicKeySpec(ECPoint(x, y), P256)), true)
        return ka.generateSecret()
    }
}
