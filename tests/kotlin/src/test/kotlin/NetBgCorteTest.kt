import com.nexo.ble.*
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * F-102 (26-12), app cerrada: la red se corta y vuelve igual mientras sube una foto. No se sabe si la conexión va lenta o quedó muerta: se
 * oye YA por otra al mismo relé y la de antes acaba lo que lleva. Antes, ese relé se quedaba sin oír de 54 a 90 s: ni mensajes ni llamadas.
 */
class NetBgCorteTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val k = ByteArray(32) { 7 }
    private val logs = CopyOnWriteArrayList<String>(); private val avisos = CopyOnWriteArrayList<String>(); private val reles = ArrayList<ReleCorte>()
    private val bg = NetBg({ _, _, id, llama, _, _ -> avisos.add(if (llama) "llama $id" else id) }, { logs.add(it) })
    private fun rele(vararg paradas: Int) = ReleCorte(*paradas).also { reles.add(it) }
    private fun espera(que: String, f: () -> Boolean) { val t0 = System.currentTimeMillis(); while (!f()) { assertTrue(System.currentTimeMillis() - t0 < 30_000, "$que: avisos $avisos; ${logs.joinToString("\n")}"); Thread.sleep(10) } }
    private fun p(id: String) = """{"v":1,"type":"chat","msgId":"$id","payload":{"text":"e2:cifrado"}}"""
    private fun texto(id: String) = NetOutbox.Item(id, A, p(id), System.currentTimeMillis())
    /** Lo que Ana manda a este teléfono. */
    private fun deAna(id: String, llama: Boolean = false): JSONObject {
        val pub = Secp256k1.hex(Secp256k1.xOnly(NetBg.tagKey(k, B, NetBg.day(0)))); val o = JSONObject().put("t", System.currentTimeMillis()).put("p", p(id)).put("n", id); if (llama) o.put("cl", 1)
        return NetBg.event(NetBg.randomSk(), NetBg.KIND, listOf(listOf("p", pub)), NetBg.seal(k, A, B, o.toString()))
    }
    private fun esTrozo(e: JSONObject) = e.getInt("kind") == NetOutbox.CHUNK_KIND
    private fun trozos(r: ReleCorte) = r.evs().filter(::esTrozo).map { it.getString("id") }
    /** Los mensajes de este teléfono a Ana que tiene el relé (por su id de mensaje). */
    private fun textos(r: ReleCorte) = r.evs().filterNot(::esTrozo).mapNotNull { NetBg.open(k, B, A, it.optString("content"))?.optString("n") }.filter { it.isNotEmpty() }
    private fun conFoto(n: Int = 1, vararg rs: ReleCorte) {
        val evs = (0 until n).map { NetBg.event(ByteArray(32) { 9 }, NetOutbox.CHUNK_KIND, listOf(listOf("expiration", (System.currentTimeMillis() / 1000 + 600_000 + it).toString())), "QUJD".repeat(13_000)).toString() }
        val antes = NetOutbox().also { it.set(listOf(NetOutbox.Item("foto_1", A, p("foto_1"), System.currentTimeMillis()).also { x -> x.chunks = NetOutbox.chunksOf(evs)!! })) }
        assertEquals(1, bg.outboxLoad(antes.toJson()) { evs }); val l = rs.map { it.url() }
        bg.configure(B, l, System.currentTimeMillis() / 1000, listOf(NetBg.Contact(A, "Ana", k, if (l.size == 1) emptyList() else l))); bg.setNet("wifi"); bg.start()
        espera("salen los que caben") { bg.openUrls().size == l.size && bg.outbox.get("foto_1")!!.chunks.count { it.tries == 1 } >= minOf(n, 3) }
    }
    private fun manda(vararg ids: String, trozos: Int = 1) { val f = bg.outbox.get("foto_1"); bg.outboxSet(listOfNotNull(f?.let { NetOutbox.Item("foto_1", A, p("foto_1"), System.currentTimeMillis()).also { x -> x.stub = trozos } }) + ids.map(::texto), "", "") }
    private fun corte() = NetBgVida.repasa(bg, -1, 100)
    @BeforeTest fun antes() { TorRoute.always = false }
    @AfterTest fun fin() { NetBgRele.reloj = { System.currentTimeMillis() }; RechazoNet.reloj = { System.currentTimeMillis() }; bg.stop(); reles.forEach { it.fin() } }

    @Test fun trasUnCorteConUnaFotoAMediasSuenaLaLlamada() { // el camino entero, con su espera de verdad
        val r = rele(0); conFoto(1, r); val t0 = System.currentTimeMillis(); r.entra(deAna("llamada_1", true)); r.entra(deAna("txt_a"))
        NetBgVida.trasCorte(bg, 1); espera("suena") { "llama llamada_1" in avisos }; val ms = System.currentTimeMillis() - t0
        println("F-102: vuelve a oír en $ms ms"); espera("y el mensaje") { "txt_a" in avisos }
        assertTrue(ms < 5_000, "$ms ms"); assertFalse(r.cons[0].fuera, "la de antes, sin cortar")
    }
    @Test fun siIbaLentaAcabaLaFotoPorLaDeAntesYNoLaSubeDosVeces() {
        val r = rele(0); conFoto(3, r); corte(); espera("oye por otra") { r.cons.size == 2 && r.cons[1].sub.isNotEmpty() }
        assertFalse(r.cons[0].fuera); assertEquals(0, r.cons[1].evs.count(::esTrozo), "la nueva no la repite")
        r.cons[0].sigue(); espera("la foto y su aviso") { "foto_1" in textos(r) }
        assertEquals(3, trozos(r).size); assertEquals(3, trozos(r).toSet().size)
        espera("y la de antes se cierra") { r.vivas() == 1 }; assertEquals(2, r.cons.size)
    }
    @Test fun siEstabaMuertaSeCierraAlVencerYLaFotoSalePorLaNueva() {
        val r = rele(0); conFoto(3, r); corte(); espera("oye por otra") { r.cons.size == 2 && r.cons[1].sub.isNotEmpty() }
        NetBgRele.reloj = { System.currentTimeMillis() + WsCarga.ESPERA_MAX_MS + 1 }; espera("la foto, por la nueva") { "foto_1" in textos(r) }
        assertEquals(3, r.cons[1].evs.count(::esTrozo)); assertEquals(0, r.cons[0].evs.size); assertEquals(2, r.cons.size)
    }
    @Test fun loCortoQueNoLlegoASalirVaPorLaNueva() {
        val r = rele(0); conFoto(26, r); manda("txt_1", trozos = 26); espera("se apunta") { bg.outbox.get("txt_1")!!.tries == 1 }
        manda("txt_1", "txt_2", trozos = 26); espera("se apunta") { bg.outbox.get("txt_2")!!.tries == 1 }
        corte(); espera("los dos, por la nueva o ya escritos en la de antes") { r.cons.size == 2 && r.cons[1].sub.isNotEmpty() }
        manda("txt_1", "txt_2", "txt_3", trozos = 26); espera("uno nuevo, por la nueva") { "txt_3" in r.cons[1].evs.mapNotNull { NetBg.open(k, B, A, it.optString("content"))?.optString("n") } }
        r.cons[0].sigue(); espera("todos") { textos(r).toSet().containsAll(listOf("txt_1", "txt_2", "txt_3")) }
        assertEquals(textos(r).size, textos(r).toSet().size, "ninguno dos veces: ${textos(r)}")
    }
    @Test fun muchosCortesSeguidosNoAmontonanConexionesNiHilos() {
        val r = rele(0); conFoto(3, r)
        repeat(6) { val n = r.cons.size; r.pararSiguientes = true; corte(); espera("otra") { r.cons.size == n + 1 && bg.openUrls().size == 1 }; assertFalse(r.cons[0].fuera, "la que sube sigue") }
        espera("dos conexiones como mucho") { oyentes() <= 2 }
        espera("hilos") { Thread.getAllStackTraces().keys.count { it.isAlive && (it.name == "nexo-ws-sube" || it.name == "nexo-subida") } <= 2 }
        r.pararSiguientes = false; corte(); val s = r.cons.size; r.cons[0].sigue(); espera("y la foto llega") { "foto_1" in textos(r) }
        assertEquals(3, trozos(r).size); assertTrue(s <= 8)
    }
    @Test fun conDosCortesSeguidosLosTrozosTampocoSeSubenDosVeces() { // lo que ya iba saliendo por la de antes y lo que esperaba detrás
        val r = rele(0); conFoto(3, r); r.pararSiguientes = true; corte(); espera("otra") { r.cons.size == 2 && bg.openUrls().size == 1 }
        bg.outboxKick("prueba"); espera("los demás trozos, en camino") { bg.outbox.get("foto_1")!!.chunks.all { it.tries >= 1 && it.vuela(System.currentTimeMillis()) } }
        r.pararSiguientes = false; corte(); espera("la tercera") { r.cons.size == 3 && r.cons[2].sub.isNotEmpty() }
        r.cons[0].sigue(); r.cons[1].sigue(); espera("la foto y su aviso") { "foto_1" in textos(r) }
        assertEquals(trozos(r).toSet().size, trozos(r).size, "ninguno dos veces: ${r.cons.map { c -> c.evs.count(::esTrozo) }}")
    }
    @Test fun siElReleNoAdmiteOtraSeSigueOyendoPorLaDeAntes() {
        val r = rele(0); conFoto(1, r); r.rechaza = true; corte(); espera("probó") { r.rechazadas > 0 }
        r.cons[0].sigue(); espera("la foto entera") { trozos(r).size == 1 && r.cons[0].sub.isNotEmpty() }
        NetBgRele.reloj = { System.currentTimeMillis() + 60_000 }; val n = r.rechazadas; espera("pasó el repaso y volvió a probar") { r.rechazadas > n }
        r.entra(deAna("txt_a")); espera("la oye") { "txt_a" in avisos }; r.rechaza = false; espera("y al poder, por la nueva") { r.cons.size == 2 && "foto_1" in textos(r) }
        espera("y la de antes se cierra") { r.vivas() == 1 }; assertEquals(1, trozos(r).size); assertEquals(1, avisos.size)
    }
    @Test fun alCambiarDeRedConLaNuevaSinAbrirLaDeAntesSeCierra() {
        val r = rele(0); conFoto(1, r); r.rechaza = true; corte(); espera("probó") { r.rechazadas > 0 }; assertEquals(1, oyentes())
        bg.reabre(); espera("cerrada: iba por la otra red") { oyentes() == 0 }; r.rechaza = false; espera("la foto, por la red nueva") { "foto_1" in textos(r) }
    }
    // El rechazo de una llamada no está en la bandeja: si hacía cola detrás de la foto y su conexión se corta, solo sale si pasa a la siguiente
    private fun rechazos(r: ReleCorte) = r.evs().filterNot(::esTrozo).mapNotNull { NetBg.open(k, B, A, it.optString("content"))?.optString("p") }.count { "\"msgId\":\"llamada_1\"" in it && "\"cr\"" in it }
    private fun rechaza(r: ReleCorte) { bg.setAckKeys(mapOf(A to ByteArray(32) { 3 })); bg.rejectCall(A, "llamada_1"); assertTrue(logs.any { "llamada rechazada" in it }, "queda en cola"); assertEquals(0, rechazos(r), "hace cola detrás de la foto") }
    @Test fun elRechazoQueHaciaColaNoSePierdeSiYaHabiaOtraVieja() {
        val r = rele(0, 1); conFoto(26, r); corte()
        espera("la segunda, también con un trozo a medias") { r.cons.size == 2 && r.cons[1].c.getInputStream().available() > 3000 }
        rechaza(r); corte(); espera("quien llama deja de oír el tono") { rechazos(r) > 0 }; assertEquals(1, rechazos(r)); espera("dos conexiones como mucho") { oyentes() <= 2 }
    }
    @Test fun elRechazoQueHaciaColaNoSePierdeAlCambiarDeRed() {
        val r = rele(0); conFoto(3, r); rechaza(r); bg.reabre()
        espera("quien llama deja de oír el tono") { rechazos(r) > 0 }; assertEquals(1, rechazos(r))
    }
    @Test fun elRechazoQueHaciaColaNoSePierdeSiElReleCierra() {
        val r = rele(0); conFoto(3, r); rechaza(r); r.cons[0].c.close()
        espera("quien llama deja de oír el tono") { rechazos(r) > 0 }; assertEquals(1, rechazos(r))
    }
    @Test fun elRechazoQueHaciaColaSaleSiLaDeAntesCaeConLaNuevaYaAbierta() { // al pasar de datos a Wi-Fi las dos conviven; el repaso de la de antes, parado
        val r = rele(0); conFoto(3, r); rechaza(r); val t = System.currentTimeMillis(); NetBgRele.reloj = { t }
        bg.reabre(true); espera("la nueva") { r.cons.size == 2 && r.cons[1].sub.isNotEmpty() }; assertEquals(0, rechazos(r)); r.cons[0].c.close()
        espera("quien llama deja de oír el tono") { rechazos(r) > 0 }; assertEquals(1, rechazos(r))
    }
    @Test fun elRechazoQueAcaboLaDeAntesNoSaleOtraVezPorLaNueva() {
        val r = rele(0); conFoto(1, r); rechaza(r); r.rechaza = true; corte(); espera("la nueva no abre") { r.rechazadas > 0 }
        r.cons[0].sigue(); espera("llegó por la de antes, y el relé lo dijo") { rechazos(r) == 1 && "foto_1" !in textos(r) && bg.outbox.get("foto_1")!!.chunksLeft() == 0 }
        r.entra(deAna("txt_a")); espera("oye por la de antes") { "txt_a" in avisos } // detrás de aquel OK
        r.rechaza = false; espera("la nueva") { r.cons.size == 2 && "foto_1" in textos(r) }; assertEquals(1, rechazos(r))
    }
    @Test fun elRechazoQueHaciaColaEsperaSiElRelePideParar() { // mandarlo en su pausa era perderlo, y alargarla
        val r = rele(0); conFoto(3, r); rechaza(r); r.cons[0].dice("OK", "a".repeat(64), false, "rate-limited: slow down"); espera("en pausa") { bg.pausesForApp().isNotEmpty() }
        r.cons[0].c.close(); espera("la nueva") { r.cons.size == 2 && r.cons[1].sub.isNotEmpty() }; r.entra(deAna("txt_a")); espera("oye") { "txt_a" in avisos }; assertEquals(0, rechazos(r), "en pausa no")
        NetBgRele.reloj = { System.currentTimeMillis() + RelayPolicy.RATE_COOL_MS + 1 }; espera("quien llama deja de oír el tono") { rechazos(r) > 0 }; assertEquals(1, rechazos(r))
    }
    @Test fun laConfirmacionDeEntregaQueHaciaColaTampocoSePierde() { // Ana escribe por un relé y lee en el otro, el de la foto
        val r = rele(0); val oye = rele(); conFoto(3, r)
        bg.configure(B, listOf(r.url(), oye.url()), System.currentTimeMillis() / 1000, listOf(NetBg.Contact(A, "Ana", k, listOf(r.url())))); espera("el otro") { oye.cons.size == 1 && oye.cons[0].sub.isNotEmpty() }
        oye.entra(deAna("txt_a")); espera("la ✓✓, en cola") { logs.any { "(✓✓) a txt_a" in it } }
        fun acks() = (r.evs() + oye.evs()).filterNot(::esTrozo).mapNotNull { NetBg.open(k, B, A, it.optString("content"))?.optString("p") }.count { "\"msgId\":\"txt_a\"" in it }
        assertEquals(0, acks(), "hace cola detrás de la foto"); bg.reabre(); espera("Ana ve ✓✓") { acks() > 0 }; assertEquals(1, acks())
    }
    // Sin archivo de por medio no hay cola: el rechazo se escribe en la conexión, y si estaba muerta sin que nadie lo sepa, se pierde con ella
    private fun sinFoto(vararg rs: ReleCorte) { val l = rs.map { it.url() }; bg.setAckKeys(mapOf(A to ByteArray(32) { 3 })); bg.configure(B, l, System.currentTimeMillis() / 1000, listOf(NetBg.Contact(A, "Ana", k, l))); bg.setNet("wifi"); bg.start(); espera("abiertas") { bg.openUrls().size == l.size } }
    private fun rechazaDesdeElAviso() = CallReject.insist { bg.rejectCall(A, "llamada_1") } // como NetBgHome.rejectCall
    @Test fun elRechazoEscritoEnConexionesMuertasSaleOtraVezPorUnaNueva() {
        val r = rele(0); val q = rele(0); sinFoto(r, q); assertTrue(rechazaDesdeElAviso(), "un relé lo tiene")
        val evs = r.evs() + q.evs(); assertTrue(rechazos(r) + rechazos(q) > 0); assertEquals(1, evs.map { it.getString("id") }.toSet().size, "siempre el mismo sobre: quien llama lo ve una vez")
        assertTrue(r.cons.size <= 2 && q.cons.size <= 2)
    }
    @Test fun elRechazoConfirmadoNoSeRepite() {
        val r = rele(); sinFoto(r); assertTrue(rechazaDesdeElAviso()); assertTrue(bg.rejectCall(A, "llamada_1")); assertEquals(1, rechazos(r)); assertEquals(1, r.cons.size)
    }
    @Test fun elRechazoQueNadieConfirmaSaleComoMuchoTresVeces() {
        val r = rele(); r.calla = true; sinFoto(r); assertFalse(rechazaDesdeElAviso()); val n = rechazos(r); assertTrue(n in 2..3, "$n"); assertEquals(1, r.cons.size, "contesta al latido: está viva, no se corta")
    }
    // Lectura en frío: sin red no se gastan las tres veces ni se rehace nada (la conexión puede seguir viva al volver)
    @Test fun sinRedNoSeGastanLasVecesNiSeCortaLaConexion() {
        val r = rele(); r.calla = true; sinFoto(r); bg.rejectCall(A, "llamada_1"); espera("la primera") { rechazos(r) == 1 }
        bg.setNet("none"); repeat(4) { RechazoNet.reloj = { System.currentTimeMillis() + 10_000L * (it + 1) }; assertFalse(bg.rejectCall(A, "llamada_1")) }
        Thread.sleep(300); assertEquals(1, rechazos(r), "sin red no se escribe"); assertEquals(1, r.cons.size)
        bg.setNet("wifi"); r.calla = false; RechazoNet.reloj = { System.currentTimeMillis() + 60_000 }; bg.rejectCall(A, "llamada_1"); espera("al volver la red, sale") { bg.rejectCall(A, "llamada_1") }
    }
    private fun oyentes() = Thread.getAllStackTraces().keys.count { it.isAlive && it.name == "nexo-ws" }
}
