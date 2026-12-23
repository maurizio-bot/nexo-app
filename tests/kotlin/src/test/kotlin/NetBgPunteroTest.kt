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
 * F-75b (22-12): el puntero de un archivo nombra unos relés y el otro busca ahí los trozos. El nativo los subía a 3 relés abiertos suyos, fueran o no
 * de esos, los daba por subidos y mandaba el aviso: el otro no encontraba el archivo. Con relés locales y la escucha real:
 * abierto solo uno que NO está en el puntero: ni trozo por subido ni aviso; al abrir los del puntero, sale entero.
 */
class NetBgPunteroTest {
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

    // La red del teléfono (3204: NetBg.setNet). Por reflexión: con el NetBg de antes no existe (escucha siempre todos)
    private fun host(u: String) = u.removePrefix("ws://").removePrefix("wss://").substringBefore('/')
    private fun setNet(bg: NetBg, type: String) { bg.javaClass.methods.firstOrNull { it.name == "setNet" }?.invoke(bg, type) }

    private class St(val reqs: Int, val subs: Int, val open: Int)
    private fun stats(relay: Proc): List<St> {
        val a = JSONArray(relay.ask("STATS", "STATS "))
        return (0 until a.length()).map { a.getJSONObject(it).let { o -> St(o.getInt("reqs"), o.getInt("subs"), o.getInt("open")) } }
    }
    // Espera a que los relés queden como se pide (y sigan así medio segundo: sin conexiones que se abren para soltarse enseguida)
    private fun waitStats(relay: Proc, ms: Long, ok: (List<St>) -> Boolean): List<St> {
        val t0 = System.currentTimeMillis()
        var s = stats(relay)
        while (System.currentTimeMillis() - t0 < ms) {
            if (ok(s)) { Thread.sleep(500); val s2 = stats(relay); if (ok(s2)) return s2; s = s2 } else { Thread.sleep(200); s = stats(relay) }
        }
        return s
    }
    private fun subs(s: List<St>) = s.map { it.subs }
    private fun opens(s: List<St>) = s.map { it.open }
    private fun waitFor(ms: Long, ok: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (!ok() && System.currentTimeMillis() - t0 < ms) Thread.sleep(100); return ok() }

    private fun pubs(relay: Proc): List<Pair<Int, Int>> = JSONArray(relay.ask("PUBS", "PUBS ")).let { a -> (0 until a.length()).map { a.getJSONObject(it).let { o -> Pair(o.getInt("ok"), o.getInt("no")) } } }


    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"
    private fun conReles(prueba: (relay: Proc, urls: List<String>, cfg: (List<String>) -> NetBgSaved.Config) -> Unit) {
        val relay = node("multi", "4"); val peer = node("peer")
        try {
            val urls = JSONArray(relay.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
            val pkA = relay.ask("PK", "PK "); peer.await("PK ")
            val n0 = peer.lines.size
            peer.send(JSONObject().put("cfg", JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", System.currentTimeMillis() - 3_600_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString())
            val c = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0)))
            prueba(relay, urls) { l -> NetBgSaved.Config(c.me, l, c.since, c.contacts, c.known, c.reqOut, c.reqSince, c.gwHelp) }
        } finally { relay.close(); peer.close() }
    }
    // la bandeja como la deja la app en el disco: un archivo de 4 trozos cuyo puntero nombra rl
    private val evs = (0 until 4).map { NetBg.event(ByteArray(32) { 7 }, 1064, listOf(listOf("expiration", (System.currentTimeMillis() / 1000 + 86400).toString())), "QUJD".repeat(20 + it)).toString() }
    private fun bandeja(bg: NetBg, rl: List<String>) {
        val it = JSONObject().put("id", "foto-1").put("nx", A).put("p", """{"v":1,"type":"chat","msgId":"foto-1"}""").put("at", System.currentTimeMillis())
            .put("ck", JSONArray(evs.map { e -> JSONArray().put(JSONObject(e).getString("id")).put(0) })).put("rl", JSONArray(rl))
        assertEquals(1, bg.outboxLoad(JSONObject().put("v", 1).put("items", JSONArray().put(it)).toString()) { evs })
    }

    @Test fun unTrozoSoloCuentaEnUnReleDelPuntero() = conReles { relay, urls, cfg ->
        val logs = CopyOnWriteArrayList<String>(); val b = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) })
        val sale = { logs.any { it.contains("foto-1") && it.contains("sale por internet") } }
        try {
            NetBgSaved.apply(b, NetBgSaved.Saved(cfg(listOf(urls[2])), emptyMap())); setNet(b, "wifi")
            bandeja(b, listOf(urls[0], urls[1]))
            b.start()
            waitStats(relay, 10000) { it[2].subs >= 1 }
            // dos repasos de la bandeja con solo el de reserva abierto
            assertFalse(waitFor(11000) { sale() }, "el aviso salió sin un trozo en los relés del puntero: $logs")
            assertEquals(4 to 0, b.outbox.chunkState("foto-1"))
            NetBgSaved.apply(b, NetBgSaved.Saved(cfg(urls), emptyMap(), b.outbox.toJson())) { evs } // de paso: los relés del puntero siguen al guardar y cargar
            assertTrue(waitFor(20000) { sale() }, "abiertos los del puntero, sale: ${b.outbox.toJson()} $logs")
            assertTrue(pubs(relay)[0].first + pubs(relay)[1].first >= 4, "los 4 trozos en el puntero: ${pubs(relay)}")
        } finally { b.stop() }
    }
}
