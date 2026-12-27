import com.nexo.ble.NetBg
import com.nexo.ble.NetBgEscucha
import com.nexo.ble.NetBgRele
import com.nexo.ble.NetBgSaved
import com.nexo.ble.WsClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * F-212: con la app detrás escucha solo el teléfono. Aquí, lo que él le dice a la app, con relés locales y las dos apps reales (netbg_helper.mjs):
 *  E1 qué relés oye ya de verdad (con lo guardado entregado), que uno cayó, que volvió y que paró; E2 con la app suelta, avisa de lo que guarda.
 */
class NetBgEscuchaTest {
    private val helper = File("netbg_helper.mjs").absoluteFile
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"

    private inner class Proc(vararg args: String) {
        val lines = CopyOnWriteArrayList<String>()
        val p: Process = ProcessBuilder(listOf("node", helper.path) + args).redirectError(ProcessBuilder.Redirect.INHERIT).start()
        private val w = p.outputStream.bufferedWriter()
        init {
            val rd = BufferedReader(InputStreamReader(p.inputStream))
            Thread { try { while (true) lines.add(rd.readLine() ?: break) } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        }
        fun send(s: String) { w.write(s + "\n"); w.flush() }
        fun await(prefix: String, from: Int = 0): String {
            assertTrue(Hecho.espera { lines.drop(from).any { it.startsWith(prefix) } }, "no llegó «$prefix»: $lines")
            return lines.drop(from).first { it.startsWith(prefix) }.removePrefix(prefix).trim()
        }
        fun ask(cmd: String, prefix: String): String { val n = lines.size; send(cmd); return await(prefix, n) }
        fun close() { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    private inner class Mesa : AutoCloseable {
        val relay = Proc("multi", "2"); val peer = Proc("peer")
        val urls = JSONArray(relay.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
        val pkA = relay.ask("PK", "PK "); val pkB = peer.await("PK ")
        val got = CopyOnWriteArrayList<String>(); val dichos = CopyOnWriteArrayList<List<String>>(); val nuevos = CopyOnWriteArrayList<Long>()
        val bg = NetBg({ _, _, msgId, _, _, _ -> got.add(msgId) }, { })
        init { bg.escucha.alCambiar = { dichos.add(bg.escucha.listos().sorted()) }; bg.escucha.alGuardar = { nuevos.add(System.currentTimeMillis()) } }
        fun arranca() {
            val c = JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", System.currentTimeMillis() - 3_600_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))
            val cfg = NetBgSaved.fromApp(JSONObject(peer.ask(JSONObject().put("cfg", c).toString(), "CFG ")))
            NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgSaved.configFrom(NetBgSaved.configJson(cfg))!!, HashMap()))
            bg.setNet("wifi"); bg.start()
        }
        fun manda(id: String) {
            val o = JSONObject().put("from", A).put("to", B).put("toPk", pkB).put("ago", 0)
                .put("p", JSONObject().put("type", "chat").put("msgId", id).put("content", "hola $id").toString())
            relay.ask(JSONObject().put("send", o).toString(), "PUBLISHED ")
        }
        override fun close() { try { bg.stop() } catch (e: Exception) { }; relay.close(); peer.close() }
    }

    @Test fun e1_diceQueRelesOyeYCuandoDejaDeOirlos() = Mesa().use { m ->
        val todos = m.urls.sorted()
        m.arranca(); assertTrue(Hecho.espera { m.dichos.lastOrNull() == todos }, "dice que oye los 2: ${m.dichos}")
        assertTrue(Hecho.reles(m.bg).all { it.enVivo() }, "y con lo guardado ya entregado")
        val n = m.dichos.size; m.relay.ask("{\"down\":0}", "DOWN ")
        assertTrue(Hecho.espera(3000) { m.dichos.size > n && m.dichos.last() == listOf(m.urls[1]) }, "cayó uno: lo dice enseguida: ${m.dichos}")
        m.relay.ask("{\"up\":0}", "UP "); assertTrue(Hecho.espera { m.dichos.last() == todos }, "volvió: ${m.dichos}")
        val k = m.dichos.size; m.bg.escucha.suelta = true; m.bg.stop()
        assertTrue(m.dichos.size > k && m.dichos.last().isEmpty(), "al parar lo dice en el acto: ${m.dichos}"); assertFalse(m.bg.escucha.suelta)
        Thread.sleep(300); assertTrue(m.dichos.last().isEmpty(), "y nadie lo desdice")
    }

    @Test fun e2_conLaAppSueltaAvisaDeLoQueGuarda() = Mesa().use { m ->
        m.arranca(); assertTrue(Hecho.escucha(m.bg, 2))
        m.manda("s1"); assertTrue(Hecho.espera { "s1" in m.got }); Thread.sleep(900)
        assertEquals(0, m.nuevos.size, "escucha la app: no se le avisa")
        m.bg.escucha.suelta = true
        m.manda("s2"); assertTrue(Hecho.espera { "s2" in m.got }); assertTrue(Hecho.espera(3000) { m.nuevos.isNotEmpty() }, "suelta: se le avisa")
        Thread.sleep(900); assertEquals(1, m.nuevos.size, "una vez")
        assertTrue(m.bg.daForApp().evs.size >= 2, "y lo tiene guardado")
    }

    // ---- a solas
    @Test fun e3_juntaLosAvisosYLoDeUnaLlamadaVaEnElActo() {
        val cola = ArrayList<() -> Unit>(); var n = 0; val e = NetBgEscucha { ms, f -> assertEquals(500L, ms); cola.add(f) }; e.alGuardar = { n++ }
        e.guardo(); assertEquals(0, cola.size, "sin soltar, nada")
        e.suelta = true; repeat(5) { e.guardo() }; assertEquals(1, cola.size); assertEquals(0, n); cola.removeAt(0)(); assertEquals(1, n)
        e.guardo(); assertEquals(1, cola.size, "lo siguiente, otro aviso"); e.ya(); assertEquals(2, n, "una llamada no espera")
        e.para(); cola.removeAt(0)(); assertEquals(2, n, "parada, ninguno")
    }
    // Lo de ayer se pide cada hora a los relés abiertos: si contara como sordo, la app reabriría cada hora sin motivo
    @Test fun e4_volverAPedirConLaConexionAbiertaNoEsDejarDeOir() = Mesa().use { m ->
        m.arranca(); assertTrue(Hecho.espera { m.dichos.lastOrNull()?.size == 2 })
        val r = Hecho.reles(m.bg)[0]
        r.pidio(listOf("x")); assertFalse(r.alDia()); assertTrue(r.oyeTodo(), "sigue oyendo lo nuevo")
        r.debe(1000L); assertFalse(r.oyeTodo(), "si se le debe algo, no")
        r.eose(); r.eose()
    }
    @Test fun e5_unoRecienAbiertoSinNadaPedidoNoCuenta() {
        val r = NetBgRele("ws://x"); r.ws = WsClient("ws://127.0.0.1:1", {}, {}); assertFalse(r.oyeTodo())
    }
}
