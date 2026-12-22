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
 * F-25 y F-33, parte nativa (app cerrada u oculta), con relés locales que exigen identificarse y las dos apps REALES (netbg_helper.mjs).
 * F-25: la escucha pedía a cada relé desde UNA marca común, que sube con lo que entrega cualquiera: lo que solo guardaba el relé que
 * estuvo caído no llegaba nunca (ni aviso ni mensaje) hasta abrir la app.
 *  M1 el relé se cae en marcha y vuelve; M2 estaba caído al empezar; M3 la app ya lo oía con retraso (seenBy) al ocultarse.
 * F-33: un «too many auth attempts» a una IDENTIFICACIÓN no es un límite de publicar, y ese relé vuelve a oírse cuando pasa.
 */
class NetBgMarcaTest {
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

    private fun waitFor(ms: Long, ok: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (!ok() && System.currentTimeMillis() - t0 < ms) Thread.sleep(100); return ok() }
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"

    private inner class Mesa : AutoCloseable {
        val relay = node("multi", "2"); val peer = node("peer")
        val urls = JSONArray(relay.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
        val pkA = relay.ask("PK", "PK "); val pkB = peer.await("PK ")
        val got = CopyOnWriteArrayList<String>(); val logs = CopyOnWriteArrayList<String>()
        val bg = NetBg({ _, _, msgId, _, _, _ -> got.add(msgId) }, { logs.add(it) })
        // La configuración la da la app real de B (_bgConfig): lastSeen = lo último que vio; seenBy = hasta dónde oyó a cada relé
        fun arranca(lastSeen: Long, seenBy: JSONObject? = null) {
            val n0 = peer.lines.size
            val c = JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", lastSeen)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))
            if (seenBy != null) c.put("seenBy", seenBy)
            peer.send(JSONObject().put("cfg", c).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0))); peer.await("ACK ", n0)
            NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgSaved.configFrom(NetBgSaved.configJson(cfg))!!, HashMap())) // por el disco: como sin la app
            bg.setNet("wifi"); bg.start()
        }
        fun stat(i: Int): JSONObject = JSONArray(relay.ask("STATS", "STATS ")).getJSONObject(i)
        fun oye(i: Int, ms: Long = 25000) = waitFor(ms) { stat(i).getInt("subs") == 1 }
        fun manda(id: String, only: List<Int>, ago: Int) {
            val o = JSONObject().put("from", A).put("to", B).put("toPk", pkB).put("ago", ago).put("only", JSONArray(only))
                .put("p", JSONObject().put("type", "chat").put("msgId", id).put("content", "hola $id").toString())
            assertEquals(only.size, JSONArray(relay.ask(JSONObject().put("send", o).toString(), "PUBLISHED ")).length(), "publicado $id")
        }
        fun cae(i: Int) { relay.ask("{\"down\":$i}", "DOWN ") }
        fun vuelve(i: Int) { relay.ask("{\"up\":$i}", "UP ") }
        override fun close() { try { bg.stop() } catch (e: Exception) { }; relay.close(); peer.close() }
    }

    @Test fun m1_loQueSoloTieneElReleQueSeCayoLlegaAlVolver() = Mesa().use { m ->
        m.arranca(System.currentTimeMillis() - 3_600_000)
        assertTrue(m.oye(0) && m.oye(1), "escucha los 2")
        m.manda("dm1", listOf(0, 1), 60); assertTrue(waitFor(10000) { "dm1" in m.got }, "dm1: ${m.got}")
        m.cae(0); m.vuelve(0)
        m.manda("solo0", listOf(0), 20)
        m.manda("nuevo", listOf(1), 0); assertTrue(waitFor(10000) { "nuevo" in m.got }, "nuevo: ${m.got}")
        assertTrue(m.oye(0), "el 1.º se vuelve a oír")
        assertTrue(waitFor(8000) { "solo0" in m.got }, "lo que solo guardaba el relé caído: ${m.got}")
        assertEquals(1, m.got.count { it == "dm1" }, "sin repetir avisos: ${m.got}")
    }

    @Test fun m2_caidoAlEmpezar() = Mesa().use { m ->
        m.cae(0)
        m.arranca(System.currentTimeMillis() - 3_600_000)
        assertTrue(m.oye(1), "escucha el 2.º")
        m.manda("nuevo", listOf(1), 0); assertTrue(waitFor(10000) { "nuevo" in m.got }, "nuevo: ${m.got}")
        m.vuelve(0); m.manda("solo0", listOf(0), 600)
        assertTrue(m.oye(0), "el 1.º se oye al volver")
        assertTrue(waitFor(8000) { "solo0" in m.got }, "lo que solo guardaba el caído al empezar: ${m.got}")
    }

    @Test fun m3_laAppLoOiaConRetraso() = Mesa().use { m ->
        val now = System.currentTimeMillis()
        m.manda("solo0", listOf(0), 600); m.manda("visto1", listOf(1), 600)
        m.arranca(now, JSONObject().put(m.urls[0], now - 1_800_000).put(m.urls[1], now))
        assertTrue(m.oye(0) && m.oye(1), "escucha los 2")
        assertTrue(waitFor(8000) { "solo0" in m.got }, "la app oyó al 1.º hasta hace 30 min: ${m.got}")
        assertFalse("visto1" in m.got, "al que iba al día no se le pide de más: ${m.got}")
    }

    @Test fun f33_limiteDeIdentificarseNoEsDePublicarYVuelve() = Mesa().use { m ->
        m.relay.ask("{\"authlim\":0,\"ms\":8000}", "AUTHLIM ")
        m.arranca(System.currentTimeMillis() - 3_600_000)
        assertTrue(m.oye(1), "escucha el 2.º")
        assertTrue(waitFor(5000) { m.stat(0).getInt("tries") > 0 }, "se identifica en el 1.º: ${m.logs}")
        Thread.sleep(1000)
        val n = m.stat(0).getInt("tries")
        assertTrue(m.bg.pausesForApp().isEmpty(), "identificarse de más no es un límite de publicar: ${m.logs}")
        Thread.sleep(5000)
        assertEquals(n, m.stat(0).getInt("tries"), "durante el límite no se vuelve a identificar: ${m.logs}")
        assertTrue(m.oye(0, 60000), "pasado el límite, el 1.º se vuelve a oír: ${m.logs}")
        m.manda("solo0", listOf(0), 0); assertTrue(waitFor(8000) { "solo0" in m.got }, "y llega lo suyo: ${m.got}")
        assertEquals(0, JSONArray(m.relay.ask("PUBS", "PUBS ")).getJSONObject(0).getInt("no"), "nada rechazado")
    }
}
