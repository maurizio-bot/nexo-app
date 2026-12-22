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
        CallReject.cameFrom(ana, "cs1", yo) { out.add(it) }
        CallReject.send(ana, "cs2") { _, f -> NetBg.ackMac(k, f) }; CallReject.send("nxcccccccc", "cs1") { _, f -> NetBg.ackMac(k, f) }
        assertEquals(0, out.size, "otra oferta u otra persona: nada")
        CallReject.send("NXAAAAAAAA", "cs1") { _, f -> NetBg.ackMac(k, f) }; CallReject.send(ana, "cs1") { _, f -> NetBg.ackMac(k, f) }
        assertEquals(1, out.size, "una vez")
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
