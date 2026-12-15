import com.nexo.ble.NetBg
import com.nexo.ble.NetBgSaved
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * palomitas r2 (15-12, CAMBIOS de la revisora 021bc31, punto 8): el toque FCM (NetBgHome → NetBg.fcmRead, y el aparcado `peek` que lo acompaña)
 * lee ya mis relés hasta su EOSE: (a) parada la escucha no hace nada; (b) con la escucha en marcha vuelve a pedir lo mío a los relés
 * abiertos (un REQ más en cada uno) y a los caídos les borra la espera de reintento (vuelven en segundos, no tras su retroceso);
 * (c) un segundo toque en < 20 s no repite la lectura. De punta a punta con 2 relés locales que exigen identificarse (NIP-42) y la
 * app REAL (netbg_helper.mjs) dando la configuración, como NetBgDatosTest.
 * ROJA sin el arreglo: sin fcmRead (dc9ec13) no compila / ni lee ni devuelve la espera.
 */
class NetBgFcmReadTest {
    private val helper = File("netbg_helper.mjs").absoluteFile

    private class Proc(val p: Process) {
        val lines = CopyOnWriteArrayList<String>()
        private val w: BufferedWriter = p.outputStream.bufferedWriter()
        init {
            val rd = BufferedReader(InputStreamReader(p.inputStream))
            Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        }
        fun send(s: String) { w.write(s + "\n"); w.flush() }
        fun await(prefix: String, from: Int = 0, ms: Long = 20000): String {
            val t0 = System.currentTimeMillis()
            while (System.currentTimeMillis() - t0 < ms) {
                for (i in from until lines.size) { val l = lines[i]; if (l.startsWith(prefix)) return l.removePrefix(prefix).trim() }
                lines.drop(from).firstOrNull { it.startsWith("ERROR ") }?.let { fail("el ayudante falló: $it") }
                Thread.sleep(50)
            }
            fail("no llegó «$prefix»: $lines")
        }
        fun ask(cmd: String, prefix: String): String { val n = lines.size; send(cmd); return await(prefix, n) }
        fun close() { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
    private fun node(vararg args: String) = Proc(ProcessBuilder(listOf("node", helper.path) + args).redirectError(ProcessBuilder.Redirect.INHERIT).start())

    private fun reqs(relay: Proc): List<Int> { val a = JSONArray(relay.ask("STATS", "STATS ")); return (0 until a.length()).map { a.getJSONObject(it).getInt("reqs") } }
    private fun subs(relay: Proc): List<Int> { val a = JSONArray(relay.ask("STATS", "STATS ")); return (0 until a.length()).map { a.getJSONObject(it).getInt("subs") } }
    private fun waitFor(ms: Long, ok: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (!ok() && System.currentTimeMillis() - t0 < ms) Thread.sleep(150); return ok() }

    @Test fun elToqueFcmLeeLosRelesYDevuelveLaEsperaDeLosCaidos() {
        val relay = node("multi", "2"); val peer = node("peer")
        var bg: NetBg? = null
        try {
            val urls = JSONArray(relay.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
            val pkA = relay.ask("PK", "PK ")
            peer.await("PK ")
            val A = "nxaaaaaaaa"; val B = "nxbbbbbbbb"
            val n0 = peer.lines.size
            peer.send(JSONObject().put("cfg", JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", System.currentTimeMillis() - 3_600_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0)))
            peer.await("ACK ", n0)
            val logs = CopyOnWriteArrayList<String>()
            val b = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) })
            bg = b
            NetBgSaved.apply(b, NetBgSaved.Saved(cfg, HashMap()))
            // (a) sin la escucha en marcha el toque no hace nada
            b.fcmRead("toque FCM")
            assertTrue(logs.none { it.contains("lectura de") }, "parada, no lee: $logs")
            b.start()
            assertTrue(b.running)
            assertTrue(waitFor(10000) { subs(relay).all { it == 1 } }, "los 2 relés suscritos antes del toque")
            // se cae el 1.º y vuelve: la NetBg ya le ha sumado fallos y espera su retroceso
            relay.ask("{\"down\":0}", "DOWN ")
            Thread.sleep(3000)
            relay.ask("{\"up\":0}", "UP ")
            // r2 revisora 05:52: el caído tiene ≥ 1 fallo → su retroceso es ≥ 10 s desde el fallo (≥ 7 s desde el UP). Sin toque sigue
            // caído 1,5 s; con el toque vuelve en ≤ 3 s: 4,5 s < 7 s, así que la lectura la hizo fcmRead y no su propia reconexión
            Thread.sleep(1500)
            assertEquals(0, subs(relay)[0], "sin toque el caído espera su retroceso: ${subs(relay)}")
            val antes = reqs(relay)
            // (b) el toque FCM: lee los 2 relés (uno sin conexión) y no espera el retroceso
            b.fcmRead("toque FCM")
            assertTrue(logs.any { Regex("lectura de 2 relé\\(s\\) hasta EOSE").containsMatchIn(it) }, "registro de la lectura: $logs")
            assertTrue(waitFor(3000) { subs(relay).all { it == 1 } }, "el caído vuelve en ≤ 3 s tras el toque (antes de su retroceso): ${subs(relay)}")
            val despues = reqs(relay)
            assertTrue(despues[1] > antes[1], "el relé abierto vuelve a recibir su REQ: antes=$antes despues=$despues")
            assertTrue(despues[0] > antes[0], "y el que estaba caído también: antes=$antes despues=$despues")
            // (c) un segundo toque en < 20 s no repite la lectura
            val n = logs.count { it.contains("lectura de") }
            b.fcmRead("toque FCM otra vez")
            Thread.sleep(300)
            assertEquals(n, logs.count { it.contains("lectura de") }, "el segundo toque en < 20 s no lee otra vez: $logs")
        } finally { try { bg?.stop() } catch (e: Exception) { }; relay.close(); peer.close() }
    }

    // r2 revisora 05:52: con datos móviles el relé que no se escucha queda aparcado; el toque lo abre (peek) hasta su EOSE y se re-aparca
    @Test fun conDatosElToqueAbreElAparcadoYLoReaparca() {
        val relay = node("multi", "2"); val peer = node("peer")
        var bg: NetBg? = null
        try {
            val urls = JSONArray(relay.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
            val pkA = relay.ask("PK", "PK ")
            peer.await("PK ")
            val A = "nxaaaaaaaa"; val B = "nxbbbbbbbb"
            val n0 = peer.lines.size
            peer.send(JSONObject().put("cfg", JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", System.currentTimeMillis() - 3_600_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0)))
            peer.await("ACK ", n0)
            val logs = CopyOnWriteArrayList<String>()
            val b = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) })
            bg = b
            NetBgSaved.apply(b, NetBgSaved.Saved(cfg, HashMap()))
            b.cellReadN = 1
            b.setNet("cell")
            b.start()
            assertTrue(waitFor(10000) { subs(relay) == listOf(1, 0) }, "con datos escucha solo el 1.º: ${subs(relay)}")
            Thread.sleep(1500)
            assertEquals(listOf(1, 0), subs(relay), "el aparcado no se abre solo: ${subs(relay)}")
            val antes = reqs(relay)
            b.fcmRead("toque FCM")
            assertTrue(logs.any { Regex("lectura de 2 relé\\(s\\) hasta EOSE \\(1 sin conexión\\)").containsMatchIn(it) }, "registro de la lectura: $logs")
            assertTrue(waitFor(5000) { reqs(relay)[1] > antes[1] }, "el aparcado recibe su REQ por el toque: antes=$antes despues=${reqs(relay)}")
            assertTrue(waitFor(8000) { subs(relay) == listOf(1, 0) }, "tras su EOSE se re-aparca: ${subs(relay)}")
        } finally { try { bg?.stop() } catch (e: Exception) { }; relay.close(); peer.close() }
    }
}
