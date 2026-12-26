import com.nexo.ble.NetBg
import com.nexo.ble.NetBgGrp
import com.nexo.ble.NetBgSaved
import com.nexo.ble.Secp256k1
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * 07-12 (pendiente «etiqueta de grupo en el nativo»; NetBgGrp): la escucha sin la app oye los SOBRES DE GRUPO y avisa en el grupo con
 * quién lo manda, sin abrirlos. La app REAL (netbg_helper.mjs grp: NetLink._bgConfig y NetLink._grpTag del bundle) le da las etiquetas
 * públicas (gt) y publica un sobre de grupo con la etiqueta real de hoy en un relé local.
 *  - G1: NetBg avisa (quién = el remitente, grupo = su id, id del aviso «gs…» del evento) y deja el evento para la app;
 *  - G2: lo de la app se guarda y se vuelve a leer igual (nexo_netbg_cfg.json), y lo que no cuadra se descarta;
 *  - G3: nunca viaja la llave de remitente (solo p/g/f).
 *  - G4 (07-12): el sobre de grupo (que el nativo no abre) no adelanta su `since`.
 *  - G5 (SEG-5, 07-12): un evento con la etiqueta de un grupo mío pero SIN la firma de la clave de la etiqueta (cualquiera que la vea en
 *    los relés lo publica; o una build anterior, que firmaba con una clave al azar) NO avisa con grupo ni nombre: aviso genérico (sin
 *    quién ni grupo), uno cada 2 min como mucho, y el evento queda para la app igual. Base: «Ana: mensaje nuevo» en el grupo → ROJA.
 *  - G6: NetBgGrp.signed y Secp256k1.verify rechazan firma tocada, id tocado y pubkey distinta de la etiqueta.
 *  - G7 ((e) 08-12, como _tagsOn de la app): la etiqueta de grupo de un remitente que me publica repartido (rf) va solo a los relés de su
 *    par; las de los demás, a todos. Base: todas a todos (no existía NetBgGrp.escuchar) → ROJA.
 * Base (sin gt): G1 sin aviso ni evento para la app → ROJA.
 */
class NetBgGrpTest {
    private val helper = File("netbg_helper.mjs").absoluteFile
    private val gid = "grabcd1234"
    private val k = java.util.Base64.getEncoder().encodeToString(ByteArray(32) { (it * 7 + 3).toByte() })

    private class Proc(val p: Process) {
        val lines = CopyOnWriteArrayList<String>()
        private val w = p.outputStream.bufferedWriter()
        init { val rd = BufferedReader(InputStreamReader(p.inputStream)); Thread { try { while (true) { lines.add(rd.readLine() ?: break) } } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        fun await(prefix: String, from: Int = 0, ms: Long = Hecho.TOPE_MS): String {
            val t0 = System.currentTimeMillis()
            while (System.currentTimeMillis() - t0 < ms) { lines.drop(from).firstOrNull { it.startsWith(prefix) }?.let { return it.removePrefix(prefix) }; lines.drop(from).firstOrNull { it.startsWith("ERROR ") }?.let { fail(it) }; Thread.sleep(50) }
            fail("sin «$prefix»: $lines")
        }
        fun ask(cmd: String, prefix: String): String { val n = lines.size; w.write(cmd + "\n"); w.flush(); return await(prefix, n) }
        fun close() { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    private fun cfgFromApp(h: Proc, url: String): JSONObject {
        val cfg = JSONObject().put("me", "nxbbbbbbbb").put("relays", JSONArray(listOf(url)))
            .put("contacts", JSONArray(listOf(JSONObject().put("nx", "nxaaaaaaaa").put("name", "Ana").put("pk", "SELF"))))
            .put("groups", JSONArray(listOf(JSONObject().put("gid", gid).put("from", "nxaaaaaaaa").put("k", k))))
        return JSONObject(h.ask(JSONObject().put("cfg", cfg).toString(), "CFG "))
    }

    @Test fun avisaElSobreDeGrupoYLoGuardaParaLaApp() {
        val h = Proc(ProcessBuilder(listOf("node", helper.path, "grp")).redirectError(ProcessBuilder.Redirect.INHERIT).start())
        try {
            val url = h.await("URL ").trim()
            val raw = cfgFromApp(h, url)
            // G3: solo lo público (nunca la llave)
            val gt = raw.optJSONArray("gt")
            assertNotNull(gt, "la app manda las etiquetas de sus grupos (gt): $raw")
            assertEquals(3, gt.length(), "su llave de ahora: ayer, hoy y mañana")
            for (i in 0 until gt.length()) assertEquals(setOf("p", "g", "f"), gt.getJSONObject(i).keySet(), "solo p/g/f")
            assertFalse(raw.toString().contains(k), "la llave de remitente no sale hacia el nativo")
            val cfg = NetBgSaved.fromApp(raw)
            val got = CopyOnWriteArrayList<List<Any>>()
            val logs = CopyOnWriteArrayList<String>()
            val bg = NetBg({ nx, name, msgId, isCall, group, _ -> got.add(listOf(nx, name, msgId, isCall, group)) }, { logs.add(it) })
            val since0 = System.currentTimeMillis() - 60_000
            bg.configure(cfg.me, cfg.relays, since0, cfg.contacts, cfg.known, cfg.reqOut, cfg.reqSince, cfg.lo, cfg.cool, cfg.gtags)
            bg.start()
            assertTrue(Hecho.escucha(bg), "no escucha: $logs")
            val evId = h.ask(JSONObject().put("grp", JSONObject().put("gid", gid).put("k", k)).toString(), "PUBLISHED ").trim()
            Hecho.espera { got.isNotEmpty() }
            val kept = bg.drainForApp().map { JSONObject(it) }
            bg.stop()
            // G1
            assertEquals(1, got.size, "un aviso del sobre de grupo: $got / $logs")
            assertEquals(listOf<Any>("nxaaaaaaaa", "Ana", NetBgGrp.noticeId(evId), false, gid), got[0])
            assertEquals(listOf(evId), kept.map { it.optString("id") }, "el evento queda para la app (lo abre ella)")
            // 07-12 (verificación): el nativo no abre el sobre (no tiene la llave): no mueve su `since` (desde cuándo pide a los relés).
            // Solo lo mueve un sobre que abrió (el 1 a 1); en la app, lastSeen solo avanza si el sobre del grupo se abrió (net_grp._onGrpEv)
            assertEquals(since0, bg.lastSeen(), "un sobre de grupo sin abrir no adelanta el since del nativo")
        } finally { h.close() }
    }

    @Test fun sinFirmaDeLaEtiquetaAvisoGenerico() {
        val h = Proc(ProcessBuilder(listOf("node", helper.path, "grp")).redirectError(ProcessBuilder.Redirect.INHERIT).start())
        try {
            val url = h.await("URL ").trim()
            val cfg = NetBgSaved.fromApp(cfgFromApp(h, url))
            val got = CopyOnWriteArrayList<List<Any>>()
            val logs = CopyOnWriteArrayList<String>()
            val bg = NetBg({ nx, name, msgId, isCall, group, _ -> got.add(listOf(nx, name, msgId, isCall, group)) }, { logs.add(it) })
            bg.configure(cfg.me, cfg.relays, System.currentTimeMillis() - 60_000, cfg.contacts, cfg.known, cfg.reqOut, cfg.reqSince, cfg.lo, cfg.cool, cfg.gtags)
            bg.start()
            assertTrue(Hecho.escucha(bg), "no escucha: $logs")
            val ev1 = h.ask(JSONObject().put("grp", JSONObject().put("gid", gid).put("k", k).put("old", true)).toString(), "PUBLISHED ").trim()
            Hecho.espera { got.isNotEmpty() }
            val ev2 = h.ask(JSONObject().put("grp", JSONObject().put("gid", gid).put("k", k).put("old", true)).toString(), "PUBLISHED ").trim()
            val kept = ArrayList<String>(); fun recoge() = bg.drainForApp().forEach { kept.add(JSONObject(it).optString("id")) }
            Hecho.espera { recoge(); kept.size >= 2 }; Thread.sleep(1500); recoge() // y sin un segundo aviso
            bg.stop()
            assertEquals(1, got.size, "un solo aviso genérico (el segundo, frenado): $got / $logs")
            assertEquals(listOf<Any>("", NetBg.GRP_GEN_NAME, NetBgGrp.noticeId(ev1), false, ""), got[0], "sin grupo ni nombre")
            assertEquals(setOf(ev1, ev2), kept.toSet(), "los dos quedan para la app (ella los abre y comprueba)")
        } finally { h.close() }
    }

    @Test fun firmaDeLaEtiquetaSeComprueba() {
        val sk = NetBg.randomSk(); val p = Secp256k1.hex(Secp256k1.xOnly(sk))
        val ev = NetBg.event(sk, 1059, listOf(listOf("p", p)), "abc/+=")
        assertTrue(NetBgGrp.signed(ev, p), "bien firmada")
        assertFalse(NetBgGrp.signed(ev, "cd".repeat(32)), "pubkey distinta de la etiqueta")
        val other = NetBg.event(NetBg.randomSk(), 1059, listOf(listOf("p", p)), "abc")
        assertFalse(NetBgGrp.signed(other, p), "firmada por otra clave (al azar)")
        val badSig = JSONObject(ev.toString()); val sg = badSig.getString("sig")
        badSig.put("sig", sg.substring(0, 126) + (if (sg.endsWith("0")) "1" else "0"))
        assertFalse(NetBgGrp.signed(badSig, p), "firma tocada")
        val badId = JSONObject(ev.toString()).put("content", "abd")
        assertFalse(NetBgGrp.signed(badId, p), "contenido tocado (id no cuadra)")
        // pubkey = etiqueta con firma copiada de otro evento: no cuadra
        val forged = JSONObject(other.toString()).put("pubkey", p)
        assertFalse(NetBgGrp.signed(forged, p), "pubkey puesta a mano")
        val m = Secp256k1.sha256("x".toByteArray())
        assertTrue(Secp256k1.verify(Secp256k1.sign(m, sk), m, Secp256k1.xOnly(sk)))
        assertFalse(Secp256k1.verify(Secp256k1.sign(m, sk), Secp256k1.sha256("y".toByteArray()), Secp256k1.xOnly(sk)))
    }

    @Test fun seGuardaYSeLeeIgualYDescartaLoQueNoCuadra() {
        val p = "ab".repeat(32)
        val app = JSONObject().put("me", "nxbbbbbbbb").put("relays", JSONArray(listOf("wss://r.example.com")))
            .put("gt", JSONArray(listOf(
                JSONObject().put("p", p).put("g", gid).put("f", "nxaaaaaaaa"),
                JSONObject().put("p", "zz").put("g", gid).put("f", "nxaaaaaaaa"),        // etiqueta que no es hex de 32 bytes
                JSONObject().put("p", "cd".repeat(32)).put("g", "x").put("f", "nxaaaaaaaa"), // grupo mal formado
                JSONObject().put("p", "ef".repeat(32)).put("g", gid).put("f", "ana"))))   // remitente mal formado
        val c = NetBgSaved.fromApp(app)
        assertEquals(setOf(p), c.gtags.keys)
        val back = NetBgSaved.configFrom(NetBgSaved.configJson(c))!!
        assertEquals(gid, back.gtags[p]?.gid); assertEquals("nxaaaaaaaa", back.gtags[p]?.from)
        // tope
        val many = JSONArray((0 until NetBgGrp.MAX + 50).map { JSONObject().put("p", "%064x".format(it)).put("g", gid).put("f", "nxaaaaaaaa") })
        assertEquals(NetBgGrp.MAX, NetBgGrp.parse(many).size)
    }

    @Test fun etiquetasDeGrupoRepartidasComoLaApp() {
        val a = "a".repeat(64); val b = "b".repeat(64)
        val m = linkedMapOf(a to NetBgGrp.Tag(gid, "nxaaaaaaaa"), b to NetBgGrp.Tag(gid, "nxbbbbbbbb"))
        // rf = nxaaaaaaaa: su etiqueta, solo donde enPar dice que sí; la de nxbbbbbbbb (sin reparto) va siempre
        assertEquals(listOf(b), NetBgGrp.escuchar(m, setOf("nxaaaaaaaa"), { false }))
        assertEquals(listOf(a, b), NetBgGrp.escuchar(m, setOf("nxaaaaaaaa"), { it == a }))
        assertEquals(listOf(a, b), NetBgGrp.escuchar(m, emptySet(), { false }))
        // rf = nxbbbbbbbb: ahora la suya es la que va solo en su par (aquí no) y la de nxaaaaaaaa, a todos
        assertEquals(listOf(a), NetBgGrp.escuchar(m, setOf("nxbbbbbbbb"), { it == a }))
        // mayúsculas en el NEXO ID del remitente: cuenta igual
        assertEquals(listOf(a), NetBgGrp.escuchar(linkedMapOf(a to NetBgGrp.Tag(gid, "NXAAAAAAAA")), setOf("nxaaaaaaaa"), { true }))
    }
}
