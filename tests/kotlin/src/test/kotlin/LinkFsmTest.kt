import com.nexo.ble.LinkConf
import com.nexo.ble.LinkFsm
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Fase 2 de Bluetooth, paso 1: la máquina del enlace por contacto del nativo (LinkFsm.kt) da EXACTAMENTE lo mismo que el gemelo del
 * simulador (tests/sim/link_fsm.js) con los vectores comunes tests/vectores/link_fsm.json (los que corre tests/sim/linkvec.js).
 * Si se cambia una sin la otra, falla.
 */
class LinkFsmTest {
    private val v = JSONObject(File("../vectores/link_fsm.json").readText())

    private fun ins(a: JSONArray): List<LinkFsm.In> = (0 until a.length()).map { val o = a.getJSONObject(it); LinkFsm.In(o.getString("mac"), o.getBoolean("connected"), o.getBoolean("subscribed"), o.getInt("mtu"), o.optBoolean("coded"), o.optString("nx")) }

    private fun apply(f: LinkFsm, e: JSONArray): List<LinkFsm.Action> = when (e.getString(0)) {
        "seen" -> f.seen(e.getString(1), e.getString(2), e.getInt(3), e.getBoolean(4), e.getLong(5))
        "dial" -> f.dial(e.getString(1), e.getString(2), e.getBoolean(3), e.getLong(4))
        "connected" -> f.connected(e.getString(1), e.getString(2), e.getLong(3))
        "dropped" -> f.dropped(e.getString(1), e.getString(2), e.getLong(3))
        "services" -> f.services(e.getString(1), e.getBoolean(2), e.getLong(3))
        "mtu" -> f.mtu(e.getString(1), e.getString(2), e.getInt(3), e.getLong(4))
        "subscribed" -> f.subscribed(e.getString(1), e.getString(2), e.getBoolean(3), e.getLong(4))
        "identified" -> f.identified(e.getString(1), e.getString(2), e.getLong(3))
        "heard" -> f.heard(e.getString(1), e.getString(2), e.getLong(3))
        "btOff" -> f.btOff(e.getLong(1))
        "btOn" -> f.btOn(e.getLong(1))
        "clock" -> f.clock(e.getLong(1))
        "setMy" -> f.setMy(e.getString(1))
        "sync" -> f.sync(ins(e.getJSONArray(1)), ins(e.getJSONArray(2)), e.getLong(3))
        else -> fail("evento desconocido en los vectores: " + e.getString(0))
    }

    private fun field(s: LinkFsm.Snap, k: String): Any? = when (k) {
        "state" -> s.state.name; "ready" -> s.ready; "link" -> s.link; "role" -> s.role; "mac" -> s.mac; "mtu" -> s.mtu
        "mtuExplicit" -> s.mtuExplicit; "coded" -> s.coded; "near" -> s.near; "seenAt" -> s.seenAt; "rssi" -> s.rssi
        "readySince" -> s.readySince; "heardAt" -> s.heardAt; "links" -> s.links; "all" -> s.all.joinToString(",")
        else -> fail("campo desconocido en los vectores: $k")
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos"); var pasos = 0
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val f = LinkFsm(c.getString("my")); val ps = c.getJSONArray("pasos")
            for (j in 0 until ps.length()) {
                val p = ps.getJSONObject(j); val e = p.getJSONArray("ev"); val donde = c.getString("nombre") + " #" + (j + 1) + " " + e.getString(0)
                val out = apply(f, e).map { (it as LinkFsm.Action.Emit).nx }
                val want = p.getJSONArray("emit").let { a -> (0 until a.length()).map { a.getString(it) } }
                assertEquals(want, out, donde)
                val now = if (p.has("at")) p.getLong("at") else e.getLong(e.length() - 1)
                val snap = p.optJSONObject("snap")
                snap?.keys()?.forEach { nx ->
                    val s = f.snap(nx, now); val w = snap.getJSONObject(nx)
                    w.keys().forEach { k ->
                        val exp = if (w.isNull(k)) null else w.get(k)
                        val got = field(s, k)
                        assertEquals(exp?.toString(), got?.toString(), "$donde: $nx.$k")
                    }
                }
                pasos++
            }
        }
        assertTrue(casos.length() >= 9 && pasos >= 70, "los vectores se quedaron cortos: ${casos.length()} casos, $pasos pasos")
    }

    @Test fun constantes() {
        val conf = v.getJSONObject("conf")
        assertEquals(conf.getInt("MTU_MIN"), LinkConf.MTU_MIN)
        assertEquals(conf.getLong("NEAR_SEEN_MS"), LinkConf.NEAR_SEEN_MS)
        assertEquals(conf.getLong("NEAR_DROP_MS"), LinkConf.NEAR_DROP_MS)
    }

    /** La foto entera sale ordenada por contacto y sin anónimos fantasma tras identificarlos. */
    @Test fun fotoEntera() {
        val f = LinkFsm("nxaaaaaaaa")
        f.connected("s", "11:22:33:44:55:66", 1000); f.subscribed("s", "11:22:33:44:55:66", true, 1100)
        f.dial("AA:BB:CC:DD:EE:01", "nxzzzzzzzz", false, 1200)
        f.identified("11:22:33:44:55:66", "nxbbbbbbbb", 1300)
        assertEquals(listOf("nxbbbbbbbb", "nxzzzzzzzz"), f.snapshot(1400).map { it.nx })
        assertEquals("nxbbbbbbbb", f.contactOf("11-22-33-44-55-66"))
        assertEquals("a:000000000009", f.contactOf("00:00:00:00:00:09"))
    }

    /** Contraprueba de la clave: dos formas de escribir la misma dirección NO crean dos enlaces. */
    @Test fun unaClavePorDireccion() {
        val f = LinkFsm("nxaaaaaaaa")
        f.connected("c", "AA:BB:CC:DD:EE:07", 1000); f.connected("c", "aabbccddee07", 1001)
        assertEquals(1, f.snap("a:aabbccddee07", 1002).links)
        assertEquals("c:aabbccddee07", LinkFsm.linkKey("c", "AA:BB:CC:DD:EE:07"))
        assertEquals("s:aabbccddee07", LinkFsm.linkKey("s", "aabbccddee07"))
    }
}
