import com.nexo.ble.NetBg
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetForApp
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.LinkedBlockingQueue
import kotlin.test.*

/**
 * F-215: al pasar de la app al teléfono y al revés se volvía a bajar de cada relé lo ya recibido. Aquí, la app REAL (NetLink con sus conexiones,
 * netbg_helper.mjs app), la escucha REAL (NetBg) y relés locales que cuentan lo que mandan. Las fechas de los sobres hacen de reloj: van minutos
 * separadas y siempre fuera del margen contra relojes, así que nada depende de lo que tarde la máquina.
 */
class NetBgRelevoTest {
    private class Proc(vararg a: String) {
        val p: Process = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absolutePath) + a).redirectError(ProcessBuilder.Redirect.DISCARD).start()
        val lines = CopyOnWriteArrayList<String>(); private val w = p.outputStream.bufferedWriter(); val pide = LinkedBlockingQueue<JSONObject>()
        init { Thread { try { p.inputStream.bufferedReader().forEachLine { if (it.startsWith("PIDE ")) pide.add(JSONObject(it.drop(5))) else lines.add(it) } } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        fun send(s: String) = synchronized(w) { w.write(s + "\n"); w.flush() }
        fun ask(cmd: String?, prefix: String): String { val n = if (cmd == null) 0 else lines.size; if (cmd != null) send(cmd); var r: String? = null
            Hecho.espera { r = lines.drop(n).firstOrNull { it.startsWith(prefix) || it.startsWith("ERROR ") }; r != null }
            return assertNotNull(r, "no llegó «$prefix»").also { assertFalse(it.startsWith("ERROR "), it) }.removePrefix(prefix).trim() }
        fun close() { p.destroy() }
    }
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"

    private inner class Mesa(val n: Int) : AutoCloseable {
        val relay = Proc("multi", "$n"); val app = Proc("app")
        val urls = JSONArray(relay.ask(null, "URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
        val pkA = relay.ask("PK", "PK "); val pkB = app.ask(null, "PK ")
        val dir: File = java.nio.file.Files.createTempDirectory("f215").toFile()
        val avisos = CopyOnWriteArrayList<String>()
        val bg = NetBg({ _, _, id, _, _, _ -> avisos.add(id) }, { }).also { it.keep = NetForApp(File(dir, "red")) }
        val t0 = System.currentTimeMillis() // las fechas se cuentan desde aquí
        init { Thread { try { while (true) { val q = app.pide.take(); app.send(JSONObject().put("n", q.getInt("n")).put("r", plugin(q.getString("m"), q.getJSONObject("x"))).toString()) } } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        // Lo que hace el plugin (netBgConfigImpl, netBgDrainImpl y PluginRelevo)
        private fun plugin(m: String, x: JSONObject): JSONObject = when (m) {
            "config" -> { NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgSaved.fromApp(x), HashMap())); JSONObject() }
            "drain" -> { val ex = extra(); val t = bg.daForApp(); JSONObject().put("events", JSONArray(t.evs)).put("gaps", JSONObject(bg.drainGapsForApp())).also { r -> ex.forEach { (k, v) -> r.put(k, v) } } }
            else -> { bg.stop(); JSONObject().put("seguia", true) }
        }
        private fun extra(): Map<String, Any> = EXTRA(bg)
        fun abre(haceMin: Int) { app.ask(JSONObject().put("abre", JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", t0 - haceMin * 60_000L).put("oye", true)
            .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString(), "ABIERTA") }
        fun est() = JSONObject(app.ask("{\"est\":1}", "EST "))
        fun got(): List<String> = est().getJSONArray("got").let { a -> (0 until a.length()).map { a.getString(it) } }
        fun appOye(k: Int) = assertTrue(Hecho.espera { est().let { it.getInt("vivos") >= k && it.getInt("va") == 0 } }, "la app oye $k: ${est()}")
        fun oculta(k: Int) { app.ask("{\"oculta\":1}", "OCULTA"); bg.setNet("wifi"); bg.start(); assertTrue(Hecho.escucha(bg, k), "el teléfono oye $k") }
        fun vuelve(k: Int) { bg.relevo = true; app.ask("{\"vuelve\":1}", "VUELVE"); appOye(k) }
        fun manda(id: String, haceS: Int, en: List<Int>) { val ago = haceS + (System.currentTimeMillis() - t0) / 1000
            val o = JSONObject().put("from", A).put("to", B).put("toPk", pkB).put("ago", ago).put("only", JSONArray(en)).put("p", JSONObject().put("type", "chat").put("msgId", id).put("content", "hola $id " + "x".repeat(400)).toString())
            assertEquals(en.size, JSONArray(relay.ask(JSONObject().put("send", o).toString(), "PUBLISHED ")).length(), id) }
        fun sirvio(): Pair<Int, Int> = JSONArray(relay.ask("STATS", "STATS ")).let { a -> (0 until a.length()).map { a.getJSONObject(it) }.let { l -> Pair(l.sumOf { it.getInt("ev") }, l.sumOf { it.getInt("by") }) } }
        override fun close() { try { bg.stop() } catch (e: Exception) { }; relay.close(); app.close(); dir.deleteRecursively() }
    }

    // R1: 5 pasos con 3 relés; el 3.º, caído hace 3 h. Cada sobre baja una vez por relé (el que lo oye en vivo); al cambiar de manos, solo el margen
    @Test fun r1_noSeVuelveABajarLoMismo() = Mesa(3).use { m ->
        val dos = listOf(0, 1); val todos = ArrayList<String>()
        m.manda("solo2", 9000, listOf(2)); m.relay.ask("{\"down\":2}", "DOWN ")
        for (i in 0 until 30) m.manda("viejo$i".also { todos.add(it) }, 10_000 - i * 60, dos)
        m.abre(180); m.appOye(2); assertTrue(Hecho.espera { m.got().containsAll(todos) }, "lo guardado entra")
        val rep = ArrayList<Pair<Int, Int>>()
        for (p in 0 until 5) {
            val (e0, b0) = m.sirvio()
            m.oculta(2)
            val nuevos = (0 until 10).map { "p${p}n$it" }; nuevos.forEachIndexed { i, id -> m.manda(id, 7800 - p * 1200 - i * 100, dos) }
            assertTrue(Hecho.espera { m.avisos.containsAll(nuevos) }, "el teléfono avisa: ${m.avisos}")
            m.vuelve(2); assertTrue(Hecho.espera { m.got().containsAll(nuevos) }, "lo del teléfono entra"); todos.addAll(nuevos)
            val (e1, b1) = m.sirvio(); val utiles = nuevos.size * 2
            rep.add(Pair(e1 - e0 - utiles, (b1 - b0) * (e1 - e0 - utiles) / maxOf(1, e1 - e0)))
        }
        println("F215 repetidos por paso (sobres, bytes): $rep")
        // el relé que volvió se pone al día una vez
        m.relay.ask("{\"up\":2}", "UP "); m.oculta(3); assertTrue(Hecho.espera { "solo2" in m.avisos }, "lo que solo tenía el caído"); m.vuelve(3)
        assertTrue(Hecho.espera { "solo2" in m.got() }, "y entra en la app"); todos.add("solo2")
        assertEquals(todos.sorted(), m.got().filter { !it.startsWith("saludo") }.sorted(), "todo, una vez")
        assertEquals(m.avisos.distinct(), m.avisos.toList(), "sin avisos repetidos")
        // margen de 2 min y un sobre cada 100 s: como mucho 2 por relé en cada cambio de manos (ida y vuelta)
        assertTrue(rep.all { it.first <= 8 }, "sobres repetidos por paso: $rep")
    }

    private fun EXTRA(bg: NetBg): Map<String, Any> = emptyMap()
}
