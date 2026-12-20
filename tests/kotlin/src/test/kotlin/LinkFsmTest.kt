import com.nexo.ble.LinkConf
import com.nexo.ble.LinkFsm
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Fase 2 de Bluetooth: la máquina del enlace por contacto del nativo (LinkFsm.kt) da EXACTAMENTE lo mismo que el gemelo del
 * simulador (tests/sim/link_fsm.js) con los vectores comunes tests/vectores/link_fsm.json (los que corre tests/sim/linkvec.js;
 * se generan con tests/sim/linkvec_gen.js). Si se cambia una sin la otra, falla. Paso 2: además de los avisos se comparan lo que la
 * máquina manda hacer (la pregunta `lp`, el corte) y cuándo quiere que la despierten.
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
        "lpIn" -> f.lpIn(e.getString(1), e.getString(2), e.getString(3), e.getBoolean(4), e.getLong(5))
        "lpAck" -> f.lpAck(e.getString(1), e.getString(2), e.getString(3), e.getBoolean(4), e.getLong(5))
        "keys" -> f.keys(e.getLong(1))
        "tick" -> f.tick(e.getLong(1))
        "btOff" -> f.btOff(e.getLong(1))
        "btOn" -> f.btOn(e.getLong(1))
        "clock" -> f.clock(e.getLong(1))
        "setMy" -> f.setMy(e.getString(1))
        "cutReq" -> f.cutReq(e.getString(1), e.getString(2), e.getLong(3))
        "sync" -> f.sync(ins(e.getJSONArray(1)), ins(e.getJSONArray(2)), e.getLong(3))
        else -> fail("evento desconocido en los vectores: " + e.getString(0))
    }

    private fun field(s: LinkFsm.Snap, k: String): Any? = when (k) {
        "state" -> s.state.name; "ready" -> s.ready; "link" -> s.link; "role" -> s.role; "mac" -> s.mac; "mtu" -> s.mtu
        "mtuExplicit" -> s.mtuExplicit; "coded" -> s.coded; "near" -> s.near; "seenAt" -> s.seenAt; "rssi" -> s.rssi
        "readySince" -> s.readySince; "heardAt" -> s.heardAt; "links" -> s.links; "all" -> s.all.joinToString(",")
        "awake" -> s.awake; "awakeAt" -> s.awakeAt; "rttMs" -> s.rttMs; "lostWhy" -> s.lostWhy; "lostAt" -> s.lostAt; "idFail" -> s.idFail
        else -> fail("campo desconocido en los vectores: $k")
    }

    private fun b01(v: Boolean) = if (v) 1 else 0
    /** Las tablas que ve el reconector, como texto (igual que `dialTxt` de tests/sim/link_fsm.js). */
    private fun dialTxt(v: LinkFsm.DialView): String = "on=${b01(v.on)} my=${v.my} C[" +
        v.contacts.joinToString(" ") { c -> listOf(c.nx, b01(c.near), c.mac, b01(c.coded), c.seenAt).joinToString("|") } + "] L[" +
        v.links.joinToString(" ") { l -> listOf(l.key, l.nx, b01(l.connected), b01(l.setUp), b01(l.ok), b01(l.noService), l.at, l.connAt, l.okAt, l.heardAt, l.mtu, b01(l.cutting)).joinToString("|") } + "]"

    @Test fun vectores() {
        val casos = v.getJSONArray("casos"); var pasos = 0
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val f = LinkFsm(c.getString("my"), 0L); val ps = c.getJSONArray("pasos")
            for (j in 0 until ps.length()) {
                val p = ps.getJSONObject(j); val e = p.getJSONArray("ev"); val donde = c.getString("nombre") + " #" + (j + 1) + " " + e.getString(0)
                pasos++
                if (e.getString(0) == "lpTarget") {
                    assertEquals(if (p.isNull("ret")) null else p.getString("ret"), f.lpTarget(e.getString(1), e.getString(2)), donde)
                    continue
                }
                if (e.getString(0) == "dialView") { assertEquals(p.getString("ret"), dialTxt(f.dialView(e.getLong(1))), donde); continue }
                val res = apply(f, e)
                val strs = { a: JSONArray -> (0 until a.length()).map { a.getString(it) } }
                assertEquals(strs(p.getJSONArray("emit")), res.filterIsInstance<LinkFsm.Action.Emit>().map { it.nx }, "$donde: avisos")
                assertEquals(strs(p.getJSONArray("acts")), res.mapNotNull { a -> when (a) {
                    is LinkFsm.Action.SendLp -> "lp ${a.mac} ${a.nx.ifEmpty { "-" }} ${a.id}"
                    is LinkFsm.Action.Cut -> "cut ${a.mac} ${a.why}"
                    is LinkFsm.Action.Note -> "note ${a.mac} ${a.nx} ${a.what}"
                    else -> null
                } }, "$donde: lo que manda hacer")
                assertEquals(p.getLong("wake"), f.nextWake(), "$donde: despertador")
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
            }
        }
        assertTrue(casos.length() >= 25 && pasos >= 630, "los vectores se quedaron cortos: ${casos.length()} casos, $pasos pasos")
    }

    @Test fun constantes() {
        val conf = v.getJSONObject("conf")
        val mias = mapOf<String, Long>("MTU_MIN" to LinkConf.MTU_MIN.toLong(), "NEAR_SEEN_MS" to LinkConf.NEAR_SEEN_MS, "NEAR_DROP_MS" to LinkConf.NEAR_DROP_MS, "SHORT_LIFE_MS" to LinkConf.SHORT_LIFE_MS, "CODED_NEAR_MS" to LinkConf.CODED_NEAR_MS,
            "T_VERIFY_MS" to LinkConf.T_VERIFY_MS, "T_VERIFY_SLOW_MS" to LinkConf.T_VERIFY_SLOW_MS, "T_QUIET_MS" to LinkConf.T_QUIET_MS, "LP_FAILS" to LinkConf.LP_FAILS.toLong(), "T_JUMP_MS" to LinkConf.T_JUMP_MS, "JUMP_MAX" to LinkConf.JUMP_MAX.toLong(),
            "T_ANON_MS" to LinkConf.T_ANON_MS, "T_DUP_QUIET_MS" to LinkConf.T_DUP_QUIET_MS, "T_ID_RETRY_MS" to LinkConf.T_ID_RETRY_MS, "T_CUT_RETRY_MS" to LinkConf.T_CUT_RETRY_MS, "T_AWAKE_MS" to LinkConf.T_AWAKE_MS, "T_AWAKE_STALE_MS" to LinkConf.T_AWAKE_STALE_MS,
            "LP_RTT_N" to LinkConf.LP_RTT_N.toLong(), "DUP_RSSI_DB" to LinkConf.DUP_RSSI_DB.toLong())
        assertEquals(mias.keys, conf.keySet(), "las constantes del gemelo y las de LinkConf.kt no son las mismas")
        for ((k, x) in mias) assertEquals(conf.getLong(k), x, k)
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
    /** S23e (#48, CAMBIOS 5009bf8): el acuse de una escritura NO entra a LinkFsm (ni oído ni gracias): la escritura de la propia `lp`
     *  reiniciaría las gracias en cada pregunta y el tope nunca llegaría (par con la app congelada y la radio viva = medio muerto). */
    @Test fun escrituraNoEntraALinkFsm() {
        val src = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginGatt.kt").readText()
        val i = src.indexOf("override fun onCharacteristicWrite("); assertTrue(i > 0)
        val cuerpo = src.substring(i, src.indexOf("override fun ", i + 10))
        assertFalse(cuerpo.contains("LinkHost."), "onCharacteristicWrite no debe avisar a LinkHost")
    }

    /** F1 E2b (#48): el wakelock «nexo:lp» se toma solo con una pregunta en vuelo y se suelta con la respuesta o el corte. */
    @Test fun lpEnVueloParaElWakelock() {
        val f = LinkFsm("nxaaaaaaaa"); val mac = "AA:AA:AA:AA:AA:02"
        assertFalse(f.lpInFlight())
        f.sync(ins(JSONArray("""[{"mac":"$mac","connected":true,"subscribed":true,"mtu":247,"coded":false,"nx":"nxbbbbbbbb"}]""")), emptyList(), 1000)
        assertTrue(f.lpInFlight(), "al verificar sale una lp: CPU despierta")
        f.lpAck(mac, "00000001", "ok", true, 1100)
        assertFalse(f.lpInFlight(), "la respuesta suelta el wakelock")
        f.tick(16100); assertTrue(f.lpInFlight())
        f.tick(22100); f.tick(28100)
        assertFalse(f.lpInFlight(), "par muerto: tras el corte no queda lp en vuelo")
    }

    @Test fun unaClavePorDireccion() {
        val f = LinkFsm("nxaaaaaaaa")
        f.connected("c", "AA:BB:CC:DD:EE:07", 1000); f.connected("c", "aabbccddee07", 1001)
        assertEquals(1, f.snap("a:aabbccddee07", 1002).links)
        assertEquals("c:aabbccddee07", LinkFsm.linkKey("c", "AA:BB:CC:DD:EE:07"))
        assertEquals("s:aabbccddee07", LinkFsm.linkKey("s", "aabbccddee07"))
    }
}
