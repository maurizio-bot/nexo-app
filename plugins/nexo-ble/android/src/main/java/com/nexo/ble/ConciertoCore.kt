package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * MODO CONCIERTO, parte NATIVA (docs/MODO_CONCIERTO.md, «Nativo: propuesta A», aprobada por el dueño el 02-12 ~07:10).
 *
 * Con la app dormida la parte JS (src/ui/concierto.js) no corre: no se entera de que la buscan ni manda su ubicación, y el nativo no
 * descifra los mensajes de punta a punta. Por eso cada integrante del modo tiene una CLAVE DEL MODO (32 bytes al azar, la suya, por
 * grupo) que reparte DENTRO de sus acciones 'inv'/'on' (cifradas de punta a punta) y que su app le da a este nativo (ccSetModes).
 *  - El que busca pone por FUERA del sobre una marca `cs` = "<grupo>.<hasta>.<mac>" firmada con SU clave del modo
 *    (HMAC-SHA256 de "nexo-cc-seek|grupo|de|para|hasta", 12 bytes). `hasta` = 0 es «ya no te busco».
 *  - Este nativo (el del buscado) la verifica con la clave que conoce de ese integrante, solo si los dos siguen en el modo de ese
 *    grupo, y entonces enciende el GPS hasta `hasta` (≤ 20 min) y le manda su ubicación cada 15 s cifrada con la clave del modo DEL
 *    QUE BUSCA (AES-GCM, datos asociados "NEXO-CC|grupo|de|para"): solo su app la abre.
 *  - Límite (dicho al dueño): cualquier integrante del modo de ese grupo conoce esa clave y podría leer esa ubicación si la
 *    intercepta; nadie más. Sin historial: aquí no se guarda ninguna ubicación.
 * Sin Android (JVM: ConciertoCoreTest, con los MISMOS vectores que tests/sim/conciertonativo.js para la app).
 */
class ConciertoCore(private val now: () -> Long = { System.currentTimeMillis() }) {

    class Member(val nx: String, val until: Long, val key: ByteArray)
    class Mode(val g: String, val until: Long, val key: ByteArray, val mem: Map<String, Member>)
    /** Alguien me busca: nx (el que busca), grupo y hasta cuándo. */
    data class Seek(val nx: String, val g: String, val until: Long)

    companion object {
        const val SEEK_MS = 20 * 60000L               // una búsqueda dura 20 min (batería)
        const val LOC_MS = 15000L                     // la ubicación sale cada 15 s
        const val MODE_MAX_MS = 12 * 3600000L + 5 * 60000L // nadie se da más de 12 h (como _cap de la app)
        private val GID = Regex("^gr[0-9a-z]{8}$")
        private val NXID = Regex("^nx[0-9a-z]{8}$")
        private val B64 = Regex("^[A-Za-z0-9+/]{43}=$") // 32 bytes

        fun key(b64: String): ByteArray? = if (B64.matches(b64)) try { Base64.getDecoder().decode(b64).takeIf { it.size == 32 } } catch (e: Exception) { null } else null

        fun macOf(key: ByteArray, g: String, from: String, to: String, until: Long): String {
            val m = Mac.getInstance("HmacSHA256"); m.init(SecretKeySpec(key, "HmacSHA256"))
            return Base64.getEncoder().encodeToString(m.doFinal("nexo-cc-seek|$g|$from|$to|$until".toByteArray(Charsets.UTF_8)).copyOf(12))
        }
        /** La marca que pone por fuera el que busca (la app; aquí para las pruebas y los vectores). */
        fun mark(key: ByteArray, g: String, from: String, to: String, until: Long): String = "$g.$until.${macOf(key, g, from, to, until)}"

        fun sealLoc(key: ByteArray, g: String, from: String, to: String, plain: String, iv: ByteArray = ByteArray(12).also { java.security.SecureRandom().nextBytes(it) }): String {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
            c.updateAAD("NEXO-CC|$g|$from|$to".toByteArray(Charsets.UTF_8))
            val ct = c.doFinal(plain.toByteArray(Charsets.UTF_8))
            return Base64.getEncoder().encodeToString(iv + ct)
        }
        fun openLoc(key: ByteArray, g: String, from: String, to: String, b64: String): String? = try {
            val raw = Base64.getDecoder().decode(b64)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, raw, 0, 12))
            c.updateAAD("NEXO-CC|$g|$from|$to".toByteArray(Charsets.UTF_8))
            String(c.doFinal(raw, 12, raw.size - 12), Charsets.UTF_8)
        } catch (e: Exception) { null }

        /** Lo que manda la app: {me, modes:[{g, u, k, mem:[{nx, u, k}]}]}. Lo que no cuadra se ignora. */
        fun parse(json: String, now: Long): Pair<String, Map<String, Mode>> {
            val o = try { if (SafeJson.reject(json)) null else JSONObject(json) } catch (e: Exception) { null } ?: return Pair("", emptyMap())
            val me = o.optString("me").lowercase().trim().takeIf { NXID.matches(it) } ?: return Pair("", emptyMap())
            val out = HashMap<String, Mode>()
            val arr = o.optJSONArray("modes") ?: JSONArray()
            for (i in 0 until minOf(arr.length(), 50)) {
                val m = arr.optJSONObject(i) ?: continue
                val g = m.optString("g").lowercase()
                val u = minOf(m.optLong("u"), now + MODE_MAX_MS)
                val k = key(m.optString("k")) ?: continue
                if (!GID.matches(g) || u <= now) continue
                val mem = HashMap<String, Member>()
                val ma = m.optJSONArray("mem") ?: JSONArray()
                for (j in 0 until minOf(ma.length(), 256)) {
                    val x = ma.optJSONObject(j) ?: continue
                    val nx = x.optString("nx").lowercase()
                    val xk = key(x.optString("k")) ?: continue
                    if (NXID.matches(nx) && nx != me) mem[nx] = Member(nx, minOf(x.optLong("u"), now + MODE_MAX_MS), xk)
                }
                out[g] = Mode(g, u, k, mem)
            }
            return Pair(me, out)
        }
    }

    private val lock = Any()
    private var me = ""
    private var modes: Map<String, Mode> = emptyMap()
    private val seeks = HashMap<String, Seek>()   // nx (el que me busca) → búsqueda
    private val locAt = HashMap<String, Long>()   // nx → cuándo le mandé mi ubicación

    /** La app me da (o me quita) los modos. Las búsquedas de un modo que ya no está se acaban. */
    fun setModes(json: String) = synchronized(lock) {
        val (m, ms) = parse(json, now())
        me = m; modes = ms
        prune()
    }
    fun me(): String = synchronized(lock) { me }
    fun hasModes(): Boolean = synchronized(lock) { val t = now(); modes.values.any { it.until > t } }

    /**
     * Llegó un sobre de `from` con la marca `cs` por fuera. Devuelve "seek" (empieza o sigue), "end" (ya no me busca) o null (no vale:
     * firma, grupo, alguno de los dos fuera del modo, vencida).
     */
    fun onMark(from: String, cs: String): String? = synchronized(lock) {
        val nx = from.lowercase().trim()
        val parts = cs.split('.')
        if (parts.size != 3 || !NXID.matches(nx) || me.isEmpty() || MutedChats.isBlocked(nx)) return null // F-135: un bloqueado no me busca
        val g = parts[0]; val u = parts[1].toLongOrNull() ?: return null
        val t = now()
        val mode = modes[g] ?: return null
        val mem = mode.mem[nx] ?: return null
        if (mode.until <= t || mem.until <= t) return null // recíproco: los dos en el modo
        val want = macOf(mem.key, g, nx, me, u)
        if (!java.security.MessageDigest.isEqual(want.toByteArray(), parts[2].toByteArray())) return null
        if (u == 0L) { val had = seeks.remove(nx) != null; locAt.remove(nx); return if (had) "end" else null }
        val until = minOf(u, t + SEEK_MS + 60000L)
        if (until <= t) return null
        seeks[nx] = Seek(nx, g, until)
        locAt.remove(nx) // la primera ubicación sale ya
        return "seek"
    }

    /** La app volvió y se encarga ella (o quiere parar todo). */
    fun stopAll() = synchronized(lock) { seeks.clear(); locAt.clear() }

    /** Búsquedas vivas (quita las vencidas y las de un modo que se acabó). Vacío = apagar el GPS. */
    fun active(): List<Seek> = synchronized(lock) { prune(); seeks.values.toList() }

    private fun prune() {
        val t = now()
        val it = seeks.entries.iterator()
        while (it.hasNext()) {
            val s = it.next().value
            val mode = modes[s.g]
            if (s.until <= t || MutedChats.isBlocked(s.nx) || mode == null || mode.until <= t || (mode.mem[s.nx]?.until ?: 0L) <= t) { it.remove(); locAt.remove(s.nx) }
        }
    }

    /**
     * Con una ubicación nueva: lo que toca mandar ya (cada 15 s por persona), cifrado con la clave del modo de cada uno que me busca.
     * ts: la hora en que se tomó; ag: cuánto hace, en ms (no depende de la hora del teléfono). Devuelve (nx, grupo, sobre en base64).
     */
    fun locFor(la: Double, lo: Double, ac: Double, ts: Long, ag: Long): List<Triple<String, String, String>> = synchronized(lock) {
        prune()
        val t = now()
        val out = ArrayList<Triple<String, String, String>>()
        val plain = JSONObject().put("la", Math.round(la * 1e6) / 1e6).put("lo", Math.round(lo * 1e6) / 1e6).put("ac", Math.round(ac)).put("ts", ts).put("ag", ag).toString()
        for (s in seeks.values) {
            if (t - (locAt[s.nx] ?: 0L) < LOC_MS) continue
            val k = modes[s.g]?.mem?.get(s.nx)?.key ?: continue
            locAt[s.nx] = t
            out.add(Triple(s.nx, s.g, sealLoc(k, s.g, me, s.nx, plain)))
        }
        return out
    }
}
