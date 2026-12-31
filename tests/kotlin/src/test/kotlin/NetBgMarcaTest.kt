import com.nexo.ble.NetBg
import com.nexo.ble.NetBgRele
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetBgViejas
import com.nexo.ble.WsClient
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
    @BeforeTest fun mediodia() = Hecho.mediodia()
    @AfterTest fun horaReal() = Hecho.horaReal()
    private val helper = File("netbg_helper.mjs").absoluteFile

    private class Proc(val p: Process) {
        val lines = CopyOnWriteArrayList<String>()
        private val w: BufferedWriter = p.outputStream.bufferedWriter()
        init {
            val rd = BufferedReader(InputStreamReader(p.inputStream))
            Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        }
        fun send(s: String) { w.write(s + "\n"); w.flush() }
        fun await(prefix: String, from: Int = 0, ms: Long = Hecho.TOPE_MS): String {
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

    private fun waitFor(ms: Long = Hecho.TOPE_MS, ok: () -> Boolean): Boolean = Hecho.espera(ms, ok)
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"

    private inner class Mesa : AutoCloseable {
        val relay = node("multi", "2"); val peer = node("peer")
        val urls = JSONArray(relay.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
        val pkA = relay.ask("PK", "PK "); val pkB = peer.await("PK ")
        val got = CopyOnWriteArrayList<String>(); val logs = CopyOnWriteArrayList<String>()
        val bg = NetBg({ _, _, msgId, _, _, _ -> got.add(msgId) }, { logs.add(it) })
        // La configuración la da la app real de B (_bgConfig): lastSeen = lo último que vio; seenBy = hasta dónde oyó a cada relé
        fun arranca(lastSeen: Long, seenBy: JSONObject? = null, vistos: JSONObject? = null) {
            val n0 = peer.lines.size
            val c = JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", lastSeen)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))
            if (seenBy != null) c.put("seenBy", seenBy)
            if (vistos != null) c.put("vistos", vistos)
            peer.send(JSONObject().put("cfg", c).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0))); peer.await("ACK ", n0)
            NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgSaved.configFrom(NetBgSaved.configJson(cfg))!!, HashMap())) // por el disco: como sin la app
            bg.setNet("wifi"); bg.start()
        }
        fun stat(i: Int): JSONObject = JSONArray(relay.ask("STATS", "STATS ")).getJSONObject(i)
        fun rele(i: Int): NetBgRele = Hecho.reles(bg).first { it.url == urls[i] }
        fun oye(i: Int, ms: Long = Hecho.TOPE_MS) = waitFor(ms) { stat(i).getInt("subs") == 1 }
        fun manda(id: String, only: List<Int>, ago: Int) {
            val o = JSONObject().put("from", A).put("to", B).put("toPk", pkB).put("ago", ago).put("only", JSONArray(only))
                .put("p", JSONObject().put("type", "chat").put("msgId", id).put("content", "hola $id").toString())
            assertEquals(only.size, JSONArray(relay.ask(JSONObject().put("send", o).toString(), "PUBLISHED ")).length(), "publicado $id")
        }
        fun ultimoId() = relay.lines.last { it.startsWith("EVID ") }.removePrefix("EVID ").trim()
        fun cae(i: Int) { relay.ask("{\"down\":$i}", "DOWN ") }
        fun vuelve(i: Int) { relay.ask("{\"up\":$i}", "UP ") }
        override fun close() { try { bg.stop() } catch (e: Exception) { }; relay.close(); peer.close() }
    }

    @Test fun m1_loQueSoloTieneElReleQueSeCayoLlegaAlVolver() = Mesa().use { m ->
        m.arranca(System.currentTimeMillis() - 3_600_000)
        assertTrue(m.oye(0) && m.oye(1), "escucha los 2")
        m.manda("dm1", listOf(0, 1), 60); assertTrue(waitFor { "dm1" in m.got }, "dm1: ${m.got}")
        m.cae(0); m.vuelve(0)
        m.manda("solo0", listOf(0), 20)
        m.manda("nuevo", listOf(1), 0); assertTrue(waitFor { "nuevo" in m.got }, "nuevo: ${m.got}")
        assertTrue(m.oye(0), "el 1.º se vuelve a oír")
        assertTrue(waitFor { "solo0" in m.got }, "lo que solo guardaba el relé caído: ${m.got}")
        assertEquals(1, m.got.count { it == "dm1" }, "sin repetir avisos: ${m.got}")
    }

    @Test fun m2_caidoAlEmpezar() = Mesa().use { m ->
        m.cae(0)
        m.arranca(System.currentTimeMillis() - 3_600_000)
        assertTrue(m.oye(1), "escucha el 2.º")
        m.manda("nuevo", listOf(1), 0); assertTrue(waitFor { "nuevo" in m.got }, "nuevo: ${m.got}")
        m.vuelve(0); m.manda("solo0", listOf(0), 600)
        assertTrue(m.oye(0), "el 1.º se oye al volver")
        assertTrue(waitFor { "solo0" in m.got }, "lo que solo guardaba el caído al empezar: ${m.got}")
    }

    @Test fun m3_laAppLoOiaConRetraso() = Mesa().use { m ->
        val now = System.currentTimeMillis()
        m.manda("solo0", listOf(0), 600); m.manda("visto1", listOf(1), 600)
        m.arranca(now, JSONObject().put(m.urls[0], now - 1_800_000).put(m.urls[1], now))
        assertTrue(m.oye(0) && m.oye(1), "escucha los 2")
        assertTrue(waitFor { "solo0" in m.got }, "la app oyó al 1.º hasta hace 30 min: ${m.got}")
        assertFalse("visto1" in m.got, "al que iba al día no se le pide de más: ${m.got}")
    }

    // Frío 22-12: lo que la app ya abrió por otro relé no se vuelve a avisar al pedírselo al que iba con retraso (los de grupo no llevan
    // msgId a la vista: SeenMsgs no los conoce)
    @Test fun m4_loQueLaAppYaAbrioNoSeRepite() = Mesa().use { m ->
        val now = System.currentTimeMillis()
        m.manda("abierto", listOf(0, 1), 600); val id = m.ultimoId()
        m.manda("solo0", listOf(0), 500)
        m.arranca(now, JSONObject().put(m.urls[0], now - 1_800_000).put(m.urls[1], now), JSONObject().put(id, now - 600_000))
        assertTrue(waitFor { "solo0" in m.got }, "lo que faltaba: ${m.got}"); Thread.sleep(500)
        assertEquals(listOf("solo0"), m.got.toList(), "lo ya abierto no se avisa otra vez")
    }

    // ---- NetBgRele a solas (frío 22-12) ----
    private val LIM = "rate-limited: too many auth attempts"
    private fun rele(): NetBgRele = NetBgRele("ws://x").also { it.conecta(1000L); it.ws = WsClient("ws://127.0.0.1:1", {}, {}); it.nuevoReto("r1") }
    private fun NetBgRele.pide() { gapAsked = gapSince >= 0 }

    // F-152: la etiqueta de ayer se firma al empezar y luego una vez por hora, no en cada reconexión
    @Test fun m5_alVolverUnReleNoSeFirmaOtraVezLoDeAyer() = Mesa().use { m ->
        m.arranca(System.currentTimeMillis() - 3_600_000)
        assertTrue(m.oye(0) && m.oye(1), "escucha los 2")
        val t0 = m.stat(0).getInt("tries"); assertEquals(6, t0, "al empezar: Ana (hoy y ayer) y mi buzón de solicitudes (hoy y los 3 días anteriores, F-176)")
        m.manda("vivo", listOf(0), 0); assertTrue(waitFor { "vivo" in m.got })
        assertTrue(waitFor { Hecho.oyoLoDeAyer(m.bg, m.rele(0)) && !NetBgViejas.toca(m.urls[0], System.currentTimeMillis()) }, "consta que lo de ayer y lo de antes se oyó: ${m.logs}")
        m.cae(0); m.vuelve(0); assertTrue(m.oye(0), "se vuelve a oír"); waitFor { m.stat(0).getInt("tries") - t0 >= 3 }; Thread.sleep(6000) // y en la vuelta siguiente, ni una más
        val cerca = System.currentTimeMillis() % 86_400_000L < 900_000L // recién cambiado el día sí toca otra vez
        if (!cerca) assertEquals(3, m.stat(0).getInt("tries") - t0, "al volver, sin lo de ayer de Ana ni las solicitudes de antes de ayer (una vez al día)")
        m.manda("luego", listOf(0), 0); assertTrue(waitFor { "luego" in m.got }, "lo de hoy, como siempre: ${m.got}")
    }
    // F-152: con más de 40, las de los chats recientes (las primeras de la lista) y a los 8 s las demás; antes, de la 41 en adelante, ninguna
    @Test fun u7_conMasDe40SeFirmanTodasPorTandas() {
        val r = rele(); val pubs = (1..90).map { "p$it" }; var t = 100_000L; val l = ArrayList<List<String>>()
        repeat(3) { l.add(r.porFirmar(pubs, t).also { x -> x.forEach { r.firmada(it, "e$it", t) } }); assertEquals(it < 2, r.porLotes); assertTrue(r.porFirmar(pubs, t + 1000).isEmpty()); t += NetBgRele.LOTE_MS }
        assertEquals(listOf(pubs.take(40), pubs.subList(40, 80), pubs.drop(80)), l)
        r.porFirmar(pubs, t); assertFalse(r.porLotes, "acabado")
    }

    // F-85: el que está abriendo o se acaba de caer sigue contando como «dónde leo»; si no, los demás recibían todas mis etiquetas
    @Test fun u0_recienCaidoOAbriendoSigueContando() {
        val r = NetBgRele("ws://x"); val t = 5_000_000L
        assertTrue(r.cuenta(t), "aún no abrió"); assertTrue(r.cuenta(t + 29_999)); assertFalse(r.cuenta(t + 30_000), "30 s sin abrir: ya no")
        assertTrue(r.cuenta(t - 60_000), "reloj hacia atrás: empieza otra vez")
    }

    @Test fun u1_limitePorNoticeSinContestarSeVuelveAFirmar() {
        val r = rele(); r.firmada("a", "e1", 0); r.firmada("b", "e2", 0)
        assertTrue(r.authLimita(LIM, 1000)) // un NOTICE: sin id
        val h = r.authHasta(1000); assertTrue(h > 1000)
        assertEquals(emptyList(), r.porFirmar(listOf("a", "b"), h - 1), "en el límite, nada")
        assertTrue(r.repide, "hay que volver"); assertEquals(listOf("a", "b"), r.porFirmar(listOf("a", "b"), h + 1), "pasado, las dos")
    }
    @Test fun u2_firmarLasQueFaltabanRecuperaLaMarca() {
        val r = rele(); r.firmada("a", "e1", 0); r.firmada("b", "e2", 0)
        r.authContesta("e1", true); r.authLimita(LIM, 1000, "e2"); r.authContesta("e2", false)
        r.pide(); r.eose() // el relé no dice que falta «b»: contesta vacío
        r.firmada("b", "e3", 60_000); assertTrue(r.authContesta("e3", true))
        assertEquals(1000L, r.gapSince, "lo guardado de «b» se pide desde la marca de la conexión")
        r.pide(); r.eose(); assertEquals(-1L, r.gapSince, "y ya va al día")
    }
    @Test fun u3_okDePublicarAntesDelAuthNoPierdeLaMarca() {
        val r = rele(); r.pide(); r.eose(); r.firmada("a", "e1", 0)
        r.authed = true // un «OK» a algo publicado
        assertTrue(r.authContesta("e1", true)); assertEquals(1000L, r.gapSince)
    }
    @Test fun u4_okTardioVuelveAPedir() {
        val r = rele(); r.firmada("a", "e1", 0); r.firmada("b", "e2", 0); r.authContesta("e1", true)
        assertTrue(r.authTarda(4000)); r.repide = false
        r.authContesta("e2", true); assertTrue(r.repide, "llegó tarde: se le vuelve a pedir con ella")
    }
    @Test fun u5_elLimiteConOtroPrefijoTambienEspera() {
        val r = rele(); r.firmada("a", "e1", 0); r.authLimita("error: too many auth attempts", 1000, "e1")
        assertTrue(r.authHasta(1000) > 1000, "sin espera sería un AUTH cada 5 s")
    }

    @Test fun f33_limiteDeIdentificarseNoEsDePublicarYVuelve() = Mesa().use { m ->
        m.relay.ask("{\"authlim\":0,\"ms\":3600000}", "AUTHLIM ")
        m.arranca(System.currentTimeMillis() - 3_600_000)
        assertTrue(m.oye(1), "escucha el 2.º")
        assertTrue(waitFor { m.stat(0).getInt("tries") >= 6 }, "se identifica en el 1.º: ${m.logs}") // las 6 van juntas
        assertTrue(waitFor { m.logs.any { "limita la identificación" in it } }, "nota el límite: ${m.logs}")
        val n = m.stat(0).getInt("tries"); val pasa = m.rele(0).authHasta(0L)
        assertTrue(m.bg.pausesForApp().isEmpty(), "identificarse de más no es un límite de publicar: ${m.logs}")
        repeat(5) { // cada medida vale si acabó antes de que pase su límite
            Thread.sleep(1000); val x = m.stat(0).getInt("tries")
            if (System.currentTimeMillis() < pasa) assertEquals(n, x, "durante el límite no se vuelve a identificar: ${m.logs}")
        }
        m.relay.ask("{\"authlim\":0,\"ms\":0}", "AUTHLIM ")
        assertTrue(m.oye(0, 120000), "pasado el límite, el 1.º se vuelve a oír: ${m.logs}")
        m.manda("solo0", listOf(0), 0); assertTrue(waitFor { "solo0" in m.got }, "y llega lo suyo: ${m.got}")
        assertEquals(0, JSONArray(m.relay.ask("PUBS", "PUBS ")).getJSONObject(0).getInt("no"), "nada rechazado")
    }
}
