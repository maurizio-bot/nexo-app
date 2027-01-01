import com.nexo.ble.NetBg
import com.nexo.ble.NetBgOido
import com.nexo.ble.NetBgRele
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

    private inner class Mesa(val n: Int, libre: Boolean = false) : AutoCloseable {
        val relay = Proc("multi", "$n", if (libre) "libre" else ""); val app = Proc("app")
        val urls = JSONArray(relay.ask(null, "URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
        val pkA = relay.ask("PK", "PK "); val pkB = app.ask(null, "PK ")
        val dir: File = java.nio.file.Files.createTempDirectory("f215").toFile()
        val avisos = CopyOnWriteArrayList<String>(); val dadas = CopyOnWriteArrayList<Map<String, Long>>() // las marcas que el teléfono dio a la app
        var guardada: NetBgSaved.Config? = null; @Volatile var disco: String? = null // lo que está en el disco del teléfono (NetBgHome)
        val vales = CopyOnWriteArrayList<String>() // los relés que la app dio por oídos
        private fun vale(a: JSONArray) = bg.vale((0 until a.length()).map { a.getString(it) })
        fun dice(): JSONObject = bg.escucha.listos().let { JSONObject().put("corre", bg.running).put("listos", it.size).put("urls", JSONArray(it)).put("llamada", false) }
        private fun nueva() = NetBg({ _, _, id, _, _, _ -> avisos.add(id) }, { }).also { it.keep = NetForApp(File(dir, "red")); it.oido.discoMs = 0; it.oido.guarda = { t -> disco = t }; it.oido.retoma(NetBgOido.deDisco(disco)) }
        var bg = nueva()
        /** Android mata el proceso (o se instala una versión): otra escucha, con lo que haya en disco. [sola]: el servicio la arranca sin la app. */
        fun muere(sola: Boolean) { bg.stop(); val c = NetBgSaved.configFrom(NetBgSaved.configJson(guardada!!))!!; bg = nueva(); if (sola) { NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgOido.alDia(c, bg.oido.disco()), HashMap())); bg.setNet("wifi"); bg.start() } }
        val t0 = System.currentTimeMillis() // las fechas se cuentan desde aquí
        init { Thread { try { while (true) { val q = app.pide.take(); app.send(JSONObject().put("n", q.getInt("n")).put("r", plugin(q.getString("m"), q.getJSONObject("x"))).toString()) } } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        // Lo que hace el plugin (netBgConfigImpl, netBgDrainImpl y PluginRelevo)
        private fun plugin(m: String, x: JSONObject): JSONObject = when (m) {
            "config" -> { val c = NetBgSaved.fromApp(x); guardada = c; NetBgSaved.apply(bg, NetBgSaved.Saved(c, HashMap())); JSONObject() }
            "drain" -> NetBgOido.paraApp(bg).let { e -> dadas.add(e.oido); JSONObject().put("events", JSONArray(e.tanda.evs)).put("gaps", JSONObject(e.gaps)).put("oido", JSONObject(e.oido)) }
            "escucha" -> { x.optJSONArray("vale")?.let { a -> vales.addAll((0 until a.length()).map { a.getString(it) }); vale(a) }; dice() }
            else -> { bg.stop(); JSONObject().put("seguia", true) }
        }
        fun abre(haceMin: Int, lagS: Int = 0) { app.ask(JSONObject().put("abre", JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", t0 - haceMin * 60_000L).put("oye", true).put("lagS", lagS)
            .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString(), "ABIERTA") }
        fun est() = JSONObject(app.ask("{\"est\":1}", "EST "))
        fun got(): List<String> = est().getJSONArray("got").let { a -> (0 until a.length()).map { a.getString(it) } }
        fun appOye(k: Int) = assertTrue(Hecho.espera { est().let { it.getInt("vivos") >= k && it.getInt("va") == 0 } }, "la app oye $k: ${est()}")
        fun oculta(k: Int) { app.ask("{\"oculta\":1}", "OCULTA"); bg.setNet("wifi"); bg.start(); assertTrue(Hecho.escucha(bg, k), "el teléfono oye $k") }
        fun vuelve(k: Int) { bg.relevo = true; app.ask("{\"vuelve\":1}", "VUELVE"); appOye(k) }
        fun manda(id: String, haceS: Int, en: List<Int>, hola: Boolean = false) { val ago = haceS + (System.currentTimeMillis() - t0) / 1000
            val o = JSONObject().apply { if (hola) put("hola", id) }.put("from", A).put("to", B).put("toPk", pkB).put("ago", ago).put("hoy", true).put("only", JSONArray(en)).put("p", JSONObject().put("type", "chat").put("msgId", id).put("content", "hola $id " + "x".repeat(400)).toString())
            assertEquals(en.size, JSONArray(relay.ask(JSONObject().put("send", o).toString(), "PUBLISHED ")).length(), id) }
        fun sirvio(): Pair<Int, Int> = JSONArray(relay.ask("STATS", "STATS ")).let { a -> (0 until a.length()).map { a.getJSONObject(it) }.let { l -> Pair(l.sumOf { it.getInt("ev") }, l.sumOf { it.getInt("by") }) } }
        fun delAtraso(): Int = JSONArray(relay.ask("STATS", "STATS ")).let { a -> (0 until a.length()).sumOf { a.getJSONObject(it).getInt("at") } } // lo que se pidió aparte por tener A el reloj atrasado
        fun quieto() { var a = sirvio(); Hecho.espera { Thread.sleep(250); val b = sirvio(); (a == b).also { a = b } } } // el otro relé también acabó de mandar
        fun entra(id: String, que: String) = assertTrue(Hecho.espera(20_000) { id in got() }, "$que: ${got()}")
        fun avisa(id: String) = assertTrue(Hecho.espera(20_000) { id in avisos }, "el teléfono avisa de $id: $avisos")
        fun fecha(haceS: Int) = t0 - haceS * 1000L
        override fun close() { try { bg.stop() } catch (e: Exception) { }; relay.close(); app.close(); dir.deleteRecursively() }
    }

    // R1: 5 pasos con 3 relés; el 3.º, caído hace 3 h. Cada sobre baja una vez por relé (el que lo oye en vivo); al cambiar de manos, solo el margen
    @Test fun r1_noSeVuelveABajarLoMismo() = Mesa(3).use { m ->
        NetBgRele.largoMs = 0L; try { r1(m) } finally { NetBgRele.largoMs = 8_000L }
    }
    private fun r1(m: Mesa) {
        val dos = listOf(0, 1); val todos = ArrayList<String>()
        m.manda("solo2", 9500, listOf(2)); m.relay.ask("{\"down\":2}", "DOWN ")
        for (i in 0 until 14) m.manda("viejo$i".also { todos.add(it) }, 10_600 - i * 100, dos)
        m.abre(180); m.appOye(2); assertTrue(Hecho.espera { m.got().containsAll(todos) }, "lo guardado entra"); m.quieto()
        val rep = ArrayList<Pair<Int, Int>>(); val atr = ArrayList<Int>()
        for (p in 0 until 5) {
            val (e0, b0) = m.sirvio(); val a0 = m.delAtraso()
            m.oculta(2)
            val nuevos = (0 until 10).map { "p${p}n$it" }; nuevos.forEachIndexed { i, id -> m.manda(id, 7800 - p * 1200 - i * 100, dos) }
            assertTrue(Hecho.espera { m.avisos.containsAll(nuevos) }, "el teléfono avisa: ${m.avisos}")
            assertTrue(Hecho.espera(20_000) { Hecho.reles(m.bg).none { it.debeLargo() } }, "pidió lo del margen") // F-266: entre paso y paso van 20 min; aquí, segundos
            m.vuelve(2); assertTrue(Hecho.espera { m.got().containsAll(nuevos) }, "lo del teléfono entra"); todos.addAll(nuevos); m.quieto()
            val (e1, b1) = m.sirvio(); val utiles = nuevos.size * 2
            rep.add(Pair(e1 - e0 - utiles, (b1 - b0) * (e1 - e0 - utiles) / maxOf(1, e1 - e0))); atr.add(m.delAtraso() - a0)
        }
        println("F215 repetidos por paso (sobres, bytes): $rep; por el reloj atrasado: $atr")
        // el relé que volvió se pone al día una vez
        m.relay.ask("{\"up\":2}", "UP "); m.oculta(3); assertTrue(Hecho.espera { "solo2" in m.avisos }, "lo que solo tenía el caído"); m.vuelve(3)
        assertTrue(Hecho.espera { "solo2" in m.got() }, "y entra en la app"); todos.add("solo2")
        assertEquals(todos.sorted(), m.got().filter { !it.startsWith("saludo") }.sorted(), "todo, una vez")
        assertEquals(m.avisos.distinct(), m.avisos.toList(), "sin avisos repetidos")
        // margen de 2 min y un sobre cada 100 s: como mucho 2 por relé en cada cambio de manos (ida y vuelta): 8 por paso.
        // Si un relé acepta la primera etiqueta mientras el teléfono aún se identifica, le sirve esos 2 otra vez: según la carga de la máquina. Antes del arreglo, 24 a 36
        assertTrue(rep.all { it.first <= 12 } && rep.sumOf { it.first } <= 50, "sobres repetidos por paso: $rep")
        // Con fechas de hace horas, A es aquí un contacto con el reloj atrasado: al oírle, lo suyo se pide aparte (la primera vez, sin saber hasta dónde se le oyó)
        assertTrue(atr.drop(1).all { it <= 8 } && atr[0] <= 40, "sobres pedidos aparte por paso: $atr")
    }

    private val dos = listOf(0, 1)
    private fun mesa(lagS: Int = 0, f: (Mesa) -> Unit) = Mesa(2).use { m -> m.manda("a", 6000, dos); m.abre(110, lagS); m.appOye(2); m.entra("a", "lo guardado"); f(m) }

    // R2: el saludo lo contesta el teléfono, pero trae dónde lee, su ficha, su clave o su toque: también le llega a la app
    @Test fun r2_elSaludoTambienLlegaALaApp() = mesa { m ->
        m.oculta(2); m.manda("s1", 400, dos, hola = true); m.manda("b", 100, dos); m.avisa("b"); m.vuelve(2); m.entra("b", "lo del teléfono"); m.entra("saludo:s1", "el saludo")
    }
    // R3: con el disco lleno lo que llega queda solo en memoria: ninguna marca pasa de ahí, así que la app lo vuelve a pedir si algo falla
    @Test fun r3_conElDiscoLlenoNoSubeLaMarca() = mesa { m ->
        m.bg.keep = NetForApp(File(m.dir, "lleno"), 2)
        m.oculta(2); for (i in 0 until 5) m.manda("d$i", 3000 - i * 300, dos)
        m.avisa("d4"); m.vuelve(2); for (i in 0 until 5) m.entra("d$i", "todo entra")
        val max = m.dadas.flatMap { it.values }.maxOrNull(); assertNotNull(max, "da marcas"); assertTrue(max <= m.fecha(2400) + 1000, "la marca se queda en lo que no se guardó: $max > ${m.fecha(2400)}")
    }
    // R4: la conexión del teléfono con un relé murió callada: lo que ese relé guardaba no se da por oído aunque otro entregue después
    @Test fun r4_laConexionMudaDelTelefono() = mesa { m ->
        m.oculta(2); m.manda("b", 4000, dos); m.avisa("b"); m.quieto()
        m.relay.ask("{\"muda\":0}", "MUDA "); val ws = Hecho.reles(m.bg).first { it.url == m.urls[0] }.ws!!
        ws.javaClass.getDeclaredField("vida").let { it.isAccessible = true; it.setLong(ws, m.fecha(3500)) } // las fechas hacen de reloj
        m.manda("solo0", 3000, listOf(0)); m.manda("c", 1000, listOf(1)); m.avisa("c"); m.vuelve(2); m.entra("solo0", "lo que solo tenía el relé mudo")
    }
    // R5: y si la que murió era la de la app, lo pide el teléfono al ocultarse ella
    @Test fun r5_laConexionMudaDeLaApp() = mesa { m ->
        m.relay.ask("{\"muda\":0}", "MUDA "); m.manda("solo0", 3000, listOf(0)); m.manda("c", 1000, listOf(1)); m.entra("c", "en vivo")
        m.oculta(2); m.avisa("solo0"); m.vuelve(2); m.entra("solo0", "y entra en la app")
    }
    // R6: un relé que abre y no contesta: no se da por oído
    @Test fun r6_unReleQueNoContesta() = mesa { m ->
        m.relay.ask("{\"calla\":0,\"si\":true}", "CALLA "); m.oculta(1); m.manda("solo0", 3000, listOf(0)); m.manda("c", 1000, listOf(1)); m.avisa("c")
        m.relay.ask("{\"calla\":0,\"si\":false}", "CALLA "); m.vuelve(2); m.entra("solo0", "lo que solo tenía el que callaba")
    }
    // R7: un contacto con el reloj 5 min atrás escribe justo en el cambio de manos: el margen aprendido vale también para el teléfono
    @Test fun r7_relojAtrasadoEnElCambioDeManos() = mesa(lagS = 300) { m ->
        m.manda("b", 2000, dos); m.entra("b", "en vivo")
        m.app.ask("{\"oculta\":1}", "OCULTA"); m.manda("tarde", 2290, dos); m.bg.setNet("wifi"); m.bg.start(); m.avisa("tarde"); m.vuelve(2); m.entra("tarde", "y entra en la app")
    }
    // R8: la escucha arranca sin una configuración nueva de la app (Android la congeló antes): no sabe desde dónde empezó y no da marcas
    @Test fun r8_sinConfiguracionNuevaNoHayMarcas() = mesa { m ->
        m.oculta(2); m.manda("b", 4000, dos); m.avisa("b"); m.vuelve(2); m.entra("b", "lo del teléfono"); assertTrue(m.dadas.any { it.isNotEmpty() }, "con ella, sí")
        assertTrue(Hecho.espera { !m.bg.running }); NetBgOido.paraApp(m.bg)
        m.bg.start(); assertTrue(Hecho.escucha(m.bg, 2)); assertTrue(NetBgOido.paraApp(m.bg).oido.isEmpty(), "sin ella, ninguna"); m.bg.stop(); assertTrue(NetBgOido.paraApp(m.bg).oido.isEmpty(), "ni al parar")
    }
    // R9: con la marca ya al día, un contacto con el reloj 10 min atrás (y del que no se sabía) escribe al teléfono y luego a la app: en vivo, a los dos
    @Test fun r9_relojAtrasadoEnVivo() = mesa { m ->
        m.manda("b", 5, dos); m.entra("b", "en vivo"); m.oculta(2); m.manda("lento1", 600, dos); m.avisa("lento1")
        m.vuelve(2); m.entra("lento1", "lo del teléfono"); m.manda("lento2", 595, dos); m.entra("lento2", "a la app, en vivo")
    }
    // R10: escribe con nadie escuchando (el cambio de manos), a un solo relé: llega en cuanto se le oye cualquier cosa (aquí, su saludo)
    @Test fun r10_relojAtrasadoEnElCambioDeManos() = mesa { m ->
        m.manda("b", 5, dos); m.entra("b", "en vivo"); m.app.ask("{\"oculta\":1}", "OCULTA"); m.manda("hueco1", 600, listOf(1))
        m.bg.setNet("wifi"); m.bg.start(); assertTrue(Hecho.escucha(m.bg, 2)); m.manda("s1", 595, listOf(0), hola = true); m.avisa("hueco1")
        m.vuelve(2); m.entra("hueco1", "y entra en la app")
        assertEquals(m.avisos.distinct(), m.avisos.toList(), "sin avisos repetidos"); assertEquals(1, m.got().count { it == "hueco1" }, "una vez")
    }
    // R11: de quien ya se sabe que va atrasado, lo del cambio de manos entra sin que vuelva a escribir
    @Test fun r11_deUnAtrasadoConocidoNoHaceFaltaOirleOtraVez() = mesa { m ->
        m.manda("b", 5, dos); m.entra("b", "en vivo"); m.app.ask("{\"oculta\":1}", "OCULTA"); m.bg.atraso.deLaApp(mapOf(A to com.nexo.ble.NetBgAtraso.De(System.currentTimeMillis() - 600_000L, 600_000L, System.currentTimeMillis())))
        m.manda("hueco1", 600, listOf(1)); m.bg.setNet("wifi"); m.bg.start(); m.avisa("hueco1")
    }

    // F-226 (161 MB de datos móviles en un día): Android mataba el proceso y la escucha nueva pedía a cada relé todo desde que la app se ocultó.
    private fun Mesa.oyeDiez(p: String): List<String> { val l = (0 until 10).map { "$p$it" }; l.forEachIndexed { i, id -> manda(id, 5000 - i * 300, dos) }; l.forEach { avisa(it) }; quieto()
        assertTrue(Hecho.espera { disco?.let { NetBgOido.deDisco(it)!!.m.let { m -> m.size == 2 && m.values.all { t -> t >= fecha(2300 + 5) } } } == true }, "la marca queda en disco: $disco"); return l }
    @Test fun r12_siAndroidMataElProcesoNoSeVuelveABajar() = mesa { m ->
        m.oculta(2); m.oyeDiez("n"); val (e0, _) = m.sirvio()
        m.muere(true); assertTrue(Hecho.escucha(m.bg, 2)); m.manda("solo1", 2200, listOf(1)); m.avisa("solo1"); m.quieto()
        val rep = m.sirvio().first - e0 - 1; println("F226 repetidos tras morir el proceso: $rep"); assertTrue(rep <= 6, "sobres servidos otra vez: $rep (antes, los 20)")
        m.vuelve(2); m.entra("solo1", "lo de la escucha nueva"); for (i in 0 until 10) m.entra("n$i", "y lo de la que murió"); assertEquals(m.got().distinct(), m.got(), "todo, una vez")
    }
    // Lo mismo si quien abre es la app: lo oído está en el disco del teléfono y los relés no lo mandan otra vez
    @Test fun r13_laAppAbreTrasMorirElProceso() = mesa { m ->
        m.oculta(2); m.oyeDiez("n"); val (e0, _) = m.sirvio()
        m.muere(false); m.manda("hueco", 1500, listOf(0)); m.vuelve(2); m.entra("hueco", "lo de cuando no escuchaba nadie"); for (i in 0 until 10) m.entra("n$i", "lo del teléfono"); m.quieto()
        val rep = m.sirvio().first - e0 - 1; println("F226 repetidos al abrir la app: $rep"); assertTrue(rep <= 6, "sobres servidos otra vez: $rep (antes, los 20)")
    }
    // Lo que no quedó guardado no se da por oído tampoco en disco
    @Test fun r14_loQueNoSeGuardoBajaLaMarcaDelDisco() = mesa { m ->
        m.oculta(2); m.oyeDiez("n"); m.bg.keep = NetForApp(File(m.dir, "lleno"), 0); m.manda("perdido", 2100, dos); m.avisa("perdido")
        assertTrue(NetBgOido.deDisco(m.disco)!!.let { d -> d.since <= m.fecha(2100) + 1000 && d.m.values.all { it <= m.fecha(2100) + 1000 } }, "${m.disco}")
        m.bg.keep = NetForApp(File(m.dir, "red")); m.muere(true); m.vuelve(2); m.entra("perdido", "se vuelve a pedir")
    }
    // La configuración de la app más nueva que las marcas manda; de otra cuenta, no valen
    @Test fun r15_cuandoNoValenLasMarcasDelDisco() { val now = System.currentTimeMillis(); val c = NetBgSaved.Config("nxbbbbbbbb", listOf("ws://127.0.0.1:1", "ws://127.0.0.1:2"), now - 9_000_000, emptyList(), sb = mapOf("ws://127.0.0.1:1" to now - 9_900_000), at = now - 9_000_000)
        fun d(me: String = "nxbbbbbbbb", at: Long = now - 60_000) = NetBgOido.Disco(me, at, now - 100_000, mapOf("ws://127.0.0.1:1" to now - 100_000))
        NetBgOido.alDia(c, d()).let { assertEquals(now - 100_000, it.since); assertEquals(mapOf("ws://127.0.0.1:1" to now - 160_000, "ws://127.0.0.1:2" to now - 9_000_000), it.sb, "el que no tiene marca, desde donde estaba") }
        assertSame(c, NetBgOido.alDia(c, d(me = "nxcccccccc"))); assertSame(c, NetBgOido.alDia(c, d(at = now - 9_100_000))); assertSame(c, NetBgOido.alDia(c, d(at = now + 3_600_000)), "con el reloj cambiado"); assertSame(c, NetBgOido.alDia(c, null)); assertNull(NetBgOido.deDisco("{roto"))
    }
    // F-226: un relé que limitó mis identificaciones debía lo de su espera; tras oírlo el teléfono, la app se lo volvía a pedir entero
    @Test fun r16_elReleQueLimitoTampocoLoRepite() = Mesa(2).use { m ->
        m.manda("a", 6000, dos); m.relay.ask("{\"authlim\":0,\"ms\":1500}", "AUTHLIM "); m.abre(110); m.appOye(1); m.entra("a", "lo guardado")
        m.oculta(2); val l = (0 until 10).map { "n$it" }; l.forEachIndexed { i, id -> m.manda(id, 5000 - i * 300, dos) }; l.forEach { m.avisa(it) }; m.quieto(); val (e0, _) = m.sirvio()
        m.vuelve(1); l.forEach { m.entra(it, "lo del teléfono") }; m.appOye(2); m.quieto()
        val rep = m.sirvio().first - e0; println("F226 repetidos del relé que limitó: $rep"); assertTrue(rep <= 5, "sobres servidos otra vez: $rep (antes, 10 más)")
    }
    // F-226: a un relé que no pide identificarse, el primer OK a algo mío (la ✓✓) le volvía a pedir todo. Y lo repetido se cuenta aparte, en bytes
    @Test fun r17_unOkNoVuelveAPedirYLoRepetidoSeCuenta() = Mesa(2, libre = true).use { m ->
        fun reqs() = JSONArray(m.relay.ask("STATS", "STATS ")).let { a -> (0 until a.length()).map { a.getJSONObject(it).getInt("reqs") } }
        fun cop() = com.nexo.ble.CuentaRed.shared.foto().let { f -> (f["rele_cop"]?.get(3) ?: 0L) + (f["rele_rep"]?.get(3) ?: 0L) }
        m.manda("a", 6000, dos); m.abre(110); m.appOye(2); m.entra("a", "lo guardado"); m.oculta(2); m.quieto(); val q0 = reqs(); val c0 = cop()
        m.manda("b", 5, dos); m.avisa("b"); fun oks() = JSONArray(m.relay.ask("PUBS", "PUBS ")).let { a -> (0 until a.length()).all { a.getJSONObject(it).getInt("ok") >= 3 } }
        assertTrue(Hecho.espera { oks() }, "la ✓✓ en los dos relés (a, b y ella)"); assertTrue(Hecho.espera { cop() - c0 >= 600 }, "la copia del otro relé, contada: ${cop() - c0}")
        assertTrue(Hecho.espera { Hecho.reles(m.bg).all { it.authed } }, "el OK llegó"); m.quieto(); assertEquals(q0, reqs(), "ninguna petición más")
    }

    // F-266 (30-12: 5,2 MB en 2.943 sobres que la app ya tenía): cada vez que la app se ocultaba, el teléfono pedía a cada relé los 2 min anteriores,
    // aunque ella siguiera viva y oyéndolos. Ahora pide desde lo último y, lo de antes, solo si la app no demuestra que su conexión seguía viva
    private fun Mesa.reciente(k: Int = 20): List<String> { val l = (0 until k).map { "r$it" }; l.forEachIndexed { i, id -> manda(id, 105 - i * 5, dos) }; l.forEach { entra(it, "en vivo, a la app") }; quieto(); return l }
    private fun Mesa.detras() { app.ask("{\"detras\":1}", "DETRAS"); bg.escucha.alCambiar = { Thread { app.send(JSONObject().put("dice", dice()).toString()) }.start() }; bg.setNet("wifi"); bg.start(); assertTrue(Hecho.escucha(bg, 2), "el teléfono oye") }
    @Test fun r18_conLaAppVivaNoSeBajaOtraVez() = mesa { m ->
        m.reciente(); val e0 = m.sirvio().first + m.delAtraso(); m.detras()
        Thread.sleep(12_000); m.quieto()
        val rep = m.sirvio().first + m.delAtraso() - e0; println("F266 repetidos al ocultarse: $rep"); assertTrue(rep <= 8, "sobres servidos otra vez: $rep (antes, los 40)")
        assertEquals(m.urls.toSet(), m.vales.toSet(), "la app dice que los oyó")
        m.manda("nuevo", 0, dos); m.avisa("nuevo"); assertTrue(m.avisos.none { it.startsWith("r") }, "sin avisos de lo ya visto: ${m.avisos}")
    }
    // R19: la conexión de la app con un relé estaba muerta: no lo demuestra, y lo que solo tenía ese relé, de un reloj 1 min atrás, se pide igual
    @Test fun r19_conLaConexionDeLaAppMuertaSePideTodo() = mesa { m ->
        m.manda("b", 2, dos); m.entra("b", "en vivo"); m.quieto(); m.relay.ask("{\"muda\":0}", "MUDA "); m.manda("solo0", 60, listOf(0)); m.detras()
        m.avisa("solo0"); assertFalse(m.urls[0] in m.vales, "no lo da por oído: ${m.vales}")
    }
    // R20: Android congela la app en cuanto se oculta: nadie demuestra nada, y se pide igual
    @Test fun r20_conLaAppCongeladaSePideTodo() = mesa { m ->
        m.manda("b", 2, dos); m.entra("b", "en vivo"); m.app.ask("{\"oculta\":1}", "OCULTA"); m.manda("hueco", 60, listOf(1)); m.bg.setNet("wifi"); m.bg.start(); m.avisa("hueco"); m.vuelve(2); m.entra("hueco", "y entra en la app")
    }
    // R21: y si Android mata el proceso antes de saberlo, la escucha nueva lo pide desde el margen entero
    @Test fun r21_enElDiscoQuedaElMargenEntero() = mesa { m ->
        m.manda("b", 2, dos); m.entra("b", "en vivo"); m.app.ask("{\"oculta\":1}", "OCULTA"); m.manda("hueco", 60, listOf(1)); m.muere(true); m.avisa("hueco")
    }
}
