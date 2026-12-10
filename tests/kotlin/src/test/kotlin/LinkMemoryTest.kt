import com.nexo.ble.LinkConf
import com.nexo.ble.LinkMemory
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Fase 2 de Bluetooth, paso 3: la memoria del reconector del nativo (LinkMemory.kt: fallos seguidos, espera Full Jitter, pausa por
 * «sin servicio», «congelado» y guardado) da EXACTAMENTE lo mismo que el gemelo del simulador (tests/sim/link_memory.js) con los
 * vectores comunes tests/vectores/link_memory.json (los que corre tests/sim/linkmemvec.js). Si se cambia una sin la otra, falla.
 */
class LinkMemoryTest {
    private val v = JSONObject(File("../vectores/link_memory.json").readText())

    /** El azar de los vectores: cada paso trae los números que debe gastar, en orden. */
    private class Azar {
        val cola = ArrayDeque<Double>(); var deMas = 0; var fijo: Double? = null
        fun next(): Double { fijo?.let { return it }; if (cola.isEmpty()) { deMas++; return 0.0 }; return cola.removeFirst() }
    }

    private fun field(s: LinkMemory.View, k: String): Any = when (k) {
        "n" -> s.n; "why" -> s.why; "nextAt" -> s.nextAt; "frozen" -> s.frozen; "frozenUntil" -> s.frozenUntil; "frozenMs" -> s.frozenMs
        "frozenCount" -> s.frozenCount; "frozenWhy" -> s.frozenWhy; "noService" -> s.noService; "noServiceUntil" -> s.noServiceUntil
        else -> fail("campo desconocido en los vectores: $k")
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos"); var pasos = 0
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val az = Azar(); var m = LinkMemory { az.next() }; val ps = c.getJSONArray("pasos")
            for (j in 0 until ps.length()) {
                val p = ps.getJSONObject(j); val e = p.getJSONArray("ev"); val name = e.getString(0)
                val donde = c.getString("nombre") + " #" + (j + 1) + " " + name
                az.cola.clear(); az.deMas = 0
                p.optJSONArray("azar")?.let { a -> for (k in 0 until a.length()) az.cola.addLast(a.getDouble(k)) }
                var sale: Any? = null; var ret: LinkMemory.View? = null; val at: Long
                when (name) {
                    "fail" -> { at = e.getLong(3); ret = m.fail(e.getString(1), LinkMemory.Fail.of(e.getString(2)), at, e.getBoolean(4)) }
                    "noService" -> { at = e.getLong(2); ret = m.noService(e.getString(1), at, e.getBoolean(3)) }
                    "halfDead" -> { at = e.getLong(2); ret = m.halfDead(e.getString(1), at, e.getBoolean(3)) }
                    "shortLife" -> { at = e.getLong(2); ret = m.shortLife(e.getString(1), at, e.getBoolean(3)) }
                    "stable" -> { at = e.getLong(3); sale = m.stable(e.getString(1), e.getLong(2), at) }
                    "alive" -> { at = e.getLong(2); sale = m.alive(e.getString(1), at) }
                    "btOn" -> { at = e.getLong(1); m.btOn() }
                    "mira" -> at = e.getLong(1)
                    "nextAt" -> { at = e.getLong(3); sale = if (e.isNull(2)) m.nextAt(e.getString(1)) else m.nextAt(e.getString(1), e.getBoolean(2)) }
                    "shortLived" -> { at = e.getLong(2); sale = LinkMemory.shortLived(e.getLong(1), at) }
                    "reload" -> {
                        at = e.getLong(2)
                        val txt = if (e.length() > 3) m.toJson(e.getLong(1), e.getLong(3)) else m.toJson(e.getLong(1))
                        m = LinkMemory { az.next() }
                        sale = if (e.length() > 3) m.fromJson(txt, at, e.getLong(4)) else m.fromJson(txt, at)
                    }
                    "fromJson" -> { at = e.getLong(2); sale = m.fromJson(e.getString(1), at) }
                    "muchos" -> {
                        at = e.getLong(2); az.fijo = 0.0
                        for (k in 0 until e.getInt(1)) m.fail("a:" + k.toString(16).padStart(12, '0'), LinkMemory.Fail.CONEXION, at + k, false)
                        az.fijo = null
                    }
                    else -> fail("evento desconocido en los vectores: $name")
                }
                assertTrue(az.cola.isEmpty() && az.deMas == 0, "$donde: azar sin gastar ${az.cola.size}, pedido de más ${az.deMas}")
                if (p.has("sale")) assertEquals(p.get("sale").toString(), sale.toString(), "$donde: lo que devuelve")
                // lo que devuelve un fallo es la vista de ese contacto a esa hora
                ret?.let { if (it.nx.isNotEmpty()) assertEquals(m.view(it.nx, at), it, "$donde: lo que devuelve no es la vista del contacto") }
                val ver = p.optJSONObject("ver")
                ver?.keys()?.forEach { nx ->
                    val s = m.view(nx, at); val w = ver.getJSONObject(nx)
                    w.keys().forEach { k -> assertEquals(w.get(k).toString(), field(s, k).toString(), "$donde: $nx.$k") }
                    // las lecturas sueltas dicen lo mismo que la vista
                    assertEquals(s.frozen, m.isFrozen(nx, at), "$donde: $nx isFrozen"); assertEquals(s.frozenUntil, m.frozenUntil(nx, at), "$donde: $nx frozenUntil")
                    assertEquals(s.why, m.why(nx), "$donde: $nx why"); assertEquals(s.nextAt, m.nextAt(nx), "$donde: $nx nextAt")
                }
                if (p.has("foto") || p.has("fotoN")) {
                    val foto = m.snapshot(at).map { it.nx }
                    p.optJSONArray("foto")?.let { a -> assertEquals((0 until a.length()).map { a.getString(it) }, foto, "$donde: recordados") }
                    if (p.has("fotoN")) assertEquals(p.getInt("fotoN"), foto.size, "$donde: cuántos recordados")
                }
                pasos++
            }
        }
        assertTrue(casos.length() >= 23 && pasos >= 220, "los vectores se quedaron cortos: ${casos.length()} casos, $pasos pasos")
    }

    @Test fun constantes() {
        val conf = v.getJSONObject("conf")
        val kt = mapOf(
            "T_STABLE_MS" to LinkConf.T_STABLE_MS,
            "BACKOFF_BASE_MS" to LinkConf.BACKOFF_BASE_MS, "BACKOFF_CAP_HURRY_MS" to LinkConf.BACKOFF_CAP_HURRY_MS, "BACKOFF_CAP_CALM_MS" to LinkConf.BACKOFF_CAP_CALM_MS,
            "NS_THRESHOLD" to LinkConf.NS_THRESHOLD.toLong(), "NS_BASE_MS" to LinkConf.NS_BASE_MS, "NS_MAX_MS" to LinkConf.NS_MAX_MS, "NS_DECAY_MS" to LinkConf.NS_DECAY_MS,
            "FREEZE_COUNT" to LinkConf.FREEZE_COUNT.toLong(), "FREEZE_WINDOW_MS" to LinkConf.FREEZE_WINDOW_MS, "FREEZE_BASE_MS" to LinkConf.FREEZE_BASE_MS,
            "FREEZE_MID_MS" to LinkConf.FREEZE_MID_MS, "FREEZE_MAX_MS" to LinkConf.FREEZE_MAX_MS, "FREEZE_RELAPSE_MS" to LinkConf.FREEZE_RELAPSE_MS, "FREEZE_JITTER_PCT" to LinkConf.FREEZE_JITTER_PCT.toLong(),
            "SHORT_LIFE_MS" to LinkConf.SHORT_LIFE_MS, "MEM_TTL_MS" to LinkConf.MEM_TTL_MS, "MEM_MAX" to LinkConf.MEM_MAX.toLong()
        )
        assertEquals(kt.keys, conf.keys().asSequence().toSet(), "las constantes de los vectores y las de esta prueba")
        for ((k, n) in kt) assertEquals(conf.getLong(k), n, k)
    }

    /** Sin azar inyectado usa el del sistema (dentro del rango); un azar fuera de [0, 1] se recorta. */
    @Test fun azarEnRango() {
        repeat(200) {
            val s = LinkMemory().fail("nxbbbbbbbb", LinkMemory.Fail.CONEXION, 5000, true)
            assertTrue(s.nextAt in 5000L..7000L, "espera fuera de rango: ${s.nextAt}")
        }
        assertEquals(7000L, LinkMemory { 5.0 }.fail("nxbbbbbbbb", LinkMemory.Fail.CONEXION, 5000, true).nextAt)
        assertEquals(5000L, LinkMemory { Double.NaN }.fail("nxbbbbbbbb", LinkMemory.Fail.CONEXION, 5000, true).nextAt)
        assertEquals(5000L, LinkMemory { -1.0 }.fail("nxbbbbbbbb", LinkMemory.Fail.CONEXION, 5000, true).nextAt)
    }

    /** Lo guardado es JSON pequeño con la versión; lo caducado no se escribe; cargar SUSTITUYE lo que había. */
    @Test fun textoGuardado() {
        val m = LinkMemory { 0.5 }
        m.halfDead("nxbbbbbbbb", 1_000_000, true); m.fail("nxcccccccc", LinkMemory.Fail.CONEXION, 4_000_000, false)
        val o = JSONObject(m.toJson(5_000_000))                    // lo de B (hace más de 1 h) ya no se escribe
        assertEquals(1, o.getInt("v")); assertEquals(5_000_000L, o.getLong("w"))
        assertEquals(setOf("nxcccccccc"), o.getJSONObject("c").keys().asSequence().toSet())
        val otra = LinkMemory { 0.5 }
        otra.fail("nxdddddddd", LinkMemory.Fail.CONEXION, 5_000_000, false)
        assertEquals(1, otra.fromJson(o.toString(), 5_000_100))
        assertEquals(listOf("nxcccccccc"), otra.snapshot(5_000_100).map { it.nx })
        assertEquals(0, otra.fromJson(null, 5_000_100)); assertTrue(otra.snapshot(5_000_100).isEmpty())
    }

    /** Los tipos de fallo por su nombre (los que viajan en los vectores y en el diagnóstico). */
    @Test fun tipos() {
        assertEquals(listOf("conexion", "sin_servicio", "a_medias", "medio_muerto", "vida_corta", "identidad"), LinkMemory.Fail.values().map { it.key })
        for (t in LinkMemory.Fail.values()) assertEquals(t, LinkMemory.Fail.of(t.key))
        assertEquals(LinkMemory.Fail.CONEXION, LinkMemory.Fail.of("otra cosa")); assertEquals(LinkMemory.Fail.CONEXION, LinkMemory.Fail.of(null))
    }
}
