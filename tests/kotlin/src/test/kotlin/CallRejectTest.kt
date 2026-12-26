import com.nexo.ble.CallReject
import com.nexo.ble.NetBg
import com.nexo.ble.Secp256k1
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

// F-28 (dueño 22-12): «Rechazar» con la app cerrada le llega al que llama al momento, firmado con la clave de la pareja.
class CallRejectTest {
    private val yo = "nxbbbbbbbb"
    private val ana = "nxaaaaaaaa"
    private val k = ByteArray(32) { (it + 1).toByte() }

    @Test fun laConfirmacionLlevaElRechazoFirmado() {
        val o = JSONObject(assertNotNull(CallReject.payload(yo, ana, "cs1", 7) { NetBg.ackMac(k, it) }))
        assertEquals("ack", o.getString("type")); assertEquals("cs1", o.getString("msgId")); assertEquals(yo, o.getString("from"))
        assertEquals(NetBg.ackMac(k, "ack|cs1|$yo|$ana"), o.getString("a"), "una app anterior la ve como una ✓✓ normal")
        assertEquals(NetBg.ackMac(k, "call_no|cs1|$yo|$ana"), o.getString("cr"))
        assertNull(CallReject.payload(yo, ana, "cs1", 7) { null }, "sin la clave de la pareja no se dice nada")
        assertNull(CallReject.payload(yo, ana, "", 7) { "x" }, "sin saber qué oferta, tampoco")
    }
    @Test fun saleSoloPorDondeLlegoEsaOferta() {
        val out = ArrayList<String>()
        CallReject.cameFrom(ana, "cs1", yo, "bt:1") { out.add(it) }
        CallReject.send(ana, "cs2") { _, f -> NetBg.ackMac(k, f) }; CallReject.send("nxcccccccc", "cs1") { _, f -> NetBg.ackMac(k, f) }
        assertEquals(0, out.size, "otra oferta u otra persona: nada")
        CallReject.send("NXAAAAAAAA", "cs1") { _, f -> NetBg.ackMac(k, f) }; CallReject.send(ana, "cs1") { _, f -> NetBg.ackMac(k, f) }
        assertEquals(1, out.size, "una vez")
    }
    // Lectura en frío: otra oferta, o la misma repetida por otro enlace (quizá de un tercero que la captó), no le quita el camino a la buena
    @Test fun variasOfertasYEnlaces() {
        val out = ArrayList<String>()
        CallReject.cameFrom(ana, "cs3", yo, "bt:1") { out.add("bt1") }; CallReject.cameFrom(ana, "cs3", yo, "bt:1") { out.add("bt1") }
        CallReject.cameFrom(ana, "cs3", yo, "lan") { out.add("lan") }
        CallReject.cameFrom("nxcccccccc", "cs4", yo, "bt:2") { out.add("bt2") }
        for (i in 0..9) CallReject.cameFrom(ana, "cs3", yo, "x$i") { out.add("x") }
        CallReject.send(ana, "cs3") { _, f -> NetBg.ackMac(k, f) }
        assertEquals(listOf("bt1", "lan"), out.take(2)); assertTrue(out.size <= CallReject.MAX_LINKS, "acotado: $out")
        out.clear(); CallReject.send("nxcccccccc", "cs4") { _, f -> NetBg.ackMac(k, f) }
        assertEquals(listOf("bt2"), out)
    }
    // Lectura en frío: sin un relé abierto en ese momento se perdía; se insiste mientras el otro aún llama
    @Test fun insisteMientrasNoHayRele() {
        var n = 0; var ms = 0L
        assertTrue(CallReject.insist({ ms += it }) { ++n == 4 }); assertEquals(4, n)
        n = 0; ms = 0; assertFalse(CallReject.insist({ ms += it }) { n++; false }); assertTrue(ms in 15_000..45_000, "acotado: $ms ms")
    }
    // Lectura en frío: cada intento puede esperar unos segundos a que contesten las conexiones; eso también cuenta en los 20 s
    @Test fun loQueTardaCadaIntentoCuentaEnElTope() {
        var ms = 0L; assertFalse(CallReject.insist({ ms += it }, { ms }) { ms += 4_000; false }); assertTrue(ms in 18_000..26_000, "$ms ms")
    }
    @Test fun porInternetSaleEnSuSobre() {
        val p = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        val lines = CopyOnWriteArrayList<String>(); val rd = BufferedReader(InputStreamReader(p.inputStream)); val w = p.outputStream.bufferedWriter()
        val url = rd.readLine().removePrefix("URL ").trim()
        Thread { try { while (true) lines.add(rd.readLine() ?: break) } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val bg = NetBg({ _, _, _, _, _, _ -> })
        try {
            bg.configure(yo, listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact(ana, "Ana", k))); bg.setAckKeys(mapOf(ana to k)); bg.start()
            fun rechazos(): List<JSONObject> {
                lines.clear(); w.write("DUMP\n"); w.flush()
                val t0 = System.currentTimeMillis(); while (lines.none { it.startsWith("EVENTS ") } && System.currentTimeMillis() - t0 < 5000) Thread.sleep(20)
                val evs = JSONArray(lines.last { it.startsWith("EVENTS ") }.removePrefix("EVENTS "))
                return (0 until evs.length()).mapNotNull { NetBg.open(k, yo, ana, evs.getJSONObject(it).getString("content")) }.map { JSONObject(it.getString("p")) }.filter { it.has("cr") }
            }
            val t0 = System.currentTimeMillis()
            while (!bg.rejectCall(ana, "cs9") && System.currentTimeMillis() - t0 < 10000) Thread.sleep(100)
            var l = rechazos(); while (l.isEmpty() && System.currentTimeMillis() - t0 < 15000) { Thread.sleep(100); l = rechazos() }
            assertEquals(NetBg.ackMac(k, "call_no|cs9|$yo|$ana"), l.first().getString("cr"))
            assertFalse(bg.rejectCall("nxcccccccc", "cs9"), "a quien no es contacto, nada")
        } finally { bg.stop(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
}
