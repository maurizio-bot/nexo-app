import com.nexo.ble.LinkConf
import com.nexo.ble.LinkCore
import com.nexo.ble.LinkDial
import com.nexo.ble.LinkFsm
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Fase 2 de Bluetooth, paso 3: el reconector único con la máquina del enlace (LinkCore.kt = LinkFsm + LinkDial) da EXACTAMENTE lo mismo
 * que el gemelo del simulador (tests/sim/link_core.js) con los vectores comunes tests/vectores/link_dial.json (los que corre
 * tests/sim/linkdialvec.js; se generan con tests/sim/linkdial_gen.js). Si se cambia una sin la otra, falla.
 */
class LinkDialTest {
    private val v = JSONObject(File("../vectores/link_dial.json").readText())

    private fun ins(a: JSONArray): List<LinkFsm.In> = (0 until a.length()).map { val o = a.getJSONObject(it); LinkFsm.In(o.getString("mac"), o.getBoolean("connected"), o.getBoolean("subscribed"), o.getInt("mtu"), o.optBoolean("coded"), o.optString("nx")) }
    private fun wants(a: JSONArray): List<LinkDial.WantIn> = (0 until a.length()).map { val o = a.getJSONObject(it); LinkDial.WantIn(o.getString("nx"), o.getInt("prio"), o.optString("why"), o.optLong("manual"), o.optLong("alive"), o.optBoolean("carga"), o.optString("eq")) }

    private fun apply(f: LinkCore, e: JSONArray): List<LinkCore.Out> = when (e.getString(0)) {
        "seen" -> f.seen(e.getString(1), e.getString(2), e.getInt(3), e.getBoolean(4), e.getLong(5))
        "sync" -> f.sync(ins(e.getJSONArray(1)), ins(e.getJSONArray(2)), e.getLong(3))
        "identified" -> f.identified(e.getString(1), e.getString(2), e.getLong(3))
        "services" -> f.services(e.getString(1), e.getBoolean(2), e.getLong(3))
        "heard" -> { f.heard(e.getString(1), e.getString(2), e.getLong(3)); emptyList() }
        "lpIn" -> f.lpIn(e.getString(1), e.getString(2), e.getString(3), e.getBoolean(4), e.getLong(5))
        "lpAck" -> f.lpAck(e.getString(1), e.getString(2), e.getString(3), e.getBoolean(4), e.getLong(5))
        "keys" -> f.keys(e.getLong(1))
        "tick" -> f.tick(e.getLong(1))
        "clock" -> f.clock(e.getLong(1))
        "btOff" -> f.btOff(e.getLong(1))
        "btOn" -> f.btOn(e.getLong(1))
        "setWants" -> f.setWants(e.getString(1), wants(e.getJSONArray(2)), e.getLong(3), e.getLong(4))
        "visible" -> f.visible(e.getBoolean(1), e.getLong(2))
        "drop" -> f.drop(e.getString(1), e.getString(2), e.getLong(3))
        else -> fail("evento desconocido en los vectores: " + e.getString(0))
    }

    private fun txt(a: LinkCore.Out): String = when (a) {
        is LinkCore.Out.Emit -> "emit ${a.nx}"
        is LinkCore.Out.SendLp -> "lp ${a.mac} ${a.nx.ifEmpty { "-" }} ${a.id}"
        is LinkCore.Out.Cut -> "cut ${a.mac} ${a.why}"
        is LinkCore.Out.Connect -> "connect ${a.mac} ${a.nx} ${if (a.coded) 1 else 0}"
    }

    private fun field(s: LinkCore.Snap, k: String): Any? = when (k) {
        "state" -> s.state; "ready" -> s.base.ready; "near" -> s.base.near; "link" -> s.base.link; "links" -> s.base.links
        "pausedUntil" -> s.pausedUntil; "frozenUntil" -> s.frozenUntil; "why" -> s.why; "fails" -> s.fails; "want" -> s.want
        else -> fail("campo desconocido en los vectores: $k")
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos"); var pasos = 0
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val az = c.getJSONArray("azar"); var n = 0
            val f = LinkCore(c.getString("my"), 0L) { az.getDouble(n++ % az.length()) }
            val ps = c.getJSONArray("pasos")
            for (j in 0 until ps.length()) {
                val p = ps.getJSONObject(j); val e = p.getJSONArray("ev"); val donde = c.getString("nombre").take(40) + " #" + (j + 1) + " " + e.getString(0)
                pasos++
                val res = apply(f, e).map { txt(it) }
                val exp = p.getJSONArray("out").let { a -> (0 until a.length()).map { a.getString(it) } }
                assertEquals(exp, res, "$donde: lo que sale")
                assertEquals(p.getLong("wake"), f.nextWake(), "$donde: despertador")
                val name = e.getString(0)
                val now = if (name == "setWants" || name == "drop") e.getLong(3) else e.getLong(e.length() - 1)
                val snap = p.optJSONObject("snap")
                snap?.keys()?.forEach { nx ->
                    val s = f.snap(nx, now); val w = snap.getJSONObject(nx)
                    w.keys().forEach { k -> assertEquals((if (w.isNull(k)) null else w.get(k))?.toString(), field(s, k)?.toString(), "$donde: $nx.$k") }
                }
            }
        }
        assertTrue(casos.length() >= 16 && pasos >= 250, "los vectores se quedaron cortos: ${casos.length()} casos, $pasos pasos")
    }

    @Test fun constantes() {
        val conf = v.getJSONObject("conf")
        val mias = mapOf<String, Long>("T_CONNECT_MS" to LinkConf.T_CONNECT_MS, "T_SETUP_MS" to LinkConf.T_SETUP_MS, "T_ECO_MS" to LinkConf.T_ECO_MS, "T_ECO_VIVO_MS" to LinkConf.T_ECO_VIVO_MS, "ECO_MAX" to LinkConf.ECO_MAX.toLong(), "T_JUMP_MS" to LinkConf.T_JUMP_MS, "JUMP_MAX" to LinkConf.JUMP_MAX.toLong(), "T_HOLD_MS" to LinkConf.T_HOLD_MS, "T_YIELD_MS" to LinkConf.T_YIELD_MS,
            "T_YIELD_JITTER_MS" to LinkConf.T_YIELD_JITTER_MS, "YIELD_CALM_X" to LinkConf.YIELD_CALM_X, "T_WANT_TTL_MS" to LinkConf.T_WANT_TTL_MS, "T_CEDE_MIN_MS" to LinkConf.T_CEDE_MIN_MS,
            "T_CEDE_HOLD_MS" to LinkConf.T_CEDE_HOLD_MS, "T_REDIAL_MS" to LinkConf.T_REDIAL_MS, "T_TRIM_MS" to LinkConf.T_TRIM_MS, "T_DIAL_START_MS" to LinkConf.T_DIAL_START_MS, "T_BACK_MS" to LinkConf.T_BACK_MS,
            "T_STABLE_MS" to LinkConf.T_STABLE_MS, "LINK_WAIT_MS" to LinkConf.LINK_WAIT_MS,
            "PASO_BASE_MS" to LinkConf.PASO_BASE_MS, "PASO_MAX_MS" to LinkConf.PASO_MAX_MS, "PASO_SIRVIO_MS" to LinkConf.PASO_SIRVIO_MS, "PASO_VUELTA_MS" to LinkConf.PASO_VUELTA_MS, "PASO_VUELTAS" to LinkConf.PASO_VUELTAS.toLong())
        assertEquals(mias.keys, conf.keySet(), "las constantes del gemelo y las de LinkConf.kt no son las mismas")
        for ((k, x) in mias) assertEquals(conf.getLong(k), x, k)
    }

    /** La memoria del reconector sobrevive a un reinicio del proceso: lo guardado se carga en una máquina nueva y el contacto sigue congelado. */
    @Test fun laMemoriaSeGuardaYSeCarga() {
        val a = LinkCore("nxaaaaaaaa", 0L) { 0.5 }; val B = "nxbbbbbbbb"; val M = "aabbccddee01"
        a.setWants("app", listOf(LinkDial.WantIn(B, 3)), 1000)
        var t = 1000L
        repeat(3) {
            a.seen(B, M, -60, false, t)
            a.sync(listOf(LinkFsm.In(M, true, false, 0, false, B)), emptyList(), t + 100)
            a.tick(t + 100 + LinkConf.T_SETUP_MS)
            a.sync(emptyList(), emptyList(), t + 200 + LinkConf.T_SETUP_MS)
            t += 60_000
        }
        assertEquals("CONGELADO", a.snap(B, t).state)
        val guardado = a.memJson(t, 5_000_000)
        val b = LinkCore("nxaaaaaaaa", 0L) { 0.5 }
        assertEquals(1, b.memLoad(guardado, t + 100, 5_000_100)) // otro proceso del mismo arranque del teléfono, 100 ms después
        b.setWants("app", listOf(LinkDial.WantIn(B, 3)), t + 110)
        assertTrue(b.seen(B, M, -60, false, t + 120).none { it is LinkCore.Out.Connect }, "sigue congelado tras reiniciar el proceso: no se le llama")
        assertEquals("CONGELADO", b.snapshot(t + 130).single { it.base.nx == B }.state)
        // tras reiniciar el TELÉFONO (el reloj desde el arranque vuelve a cero) lo guardado ya no vale: el problema podía ser de aquel arranque
        assertEquals(0, LinkCore("nxaaaaaaaa", 0L) { 0.5 }.memLoad(guardado, 77, 5_000_100))
    }
}
