import com.nexo.ble.*
import org.json.JSONObject
import java.io.File
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.test.*

/** F-213: los candados de recibir y de la bandeja se sueltan al acabar el trabajo; su plazo de siempre es solo el tope. Reloj de mentira. */
class DespiertoTest {
    /** El candado de Android de mentira: apunta cuándo se toma y se suelta, y cuenta con el medidor de verdad (MedidaBat). */
    private class Candado(val pasos: MutableList<String> = CopyOnWriteArrayList()) {
        @Volatile var t = 1_000L; var fin = 0L; val m = MedidaBat()
        val d = Despierto({ t }, { ms, nueva -> fin = t + ms; if (nueva) m.candado("k", ms, t) else m.queda("k", ms, t); pasos.add(if (nueva) "toma" else "acorta") }, { fin = t; m.suelta("k", t); pasos.add("suelta") })
        val tomado get() = fin > t
        fun ms() = m.foto(9_999_999)["k"]!![0]; fun n() = m.foto(9_999_999)["k"]!![1]
    }

    @Test fun seSueltaAlAcabar() {
        val c = Candado(); val a = c.d.abre(15_000); c.t += 40; assertTrue(c.tomado); a.listo()
        assertFalse(c.tomado); assertEquals(40, c.ms(), "el medidor cuenta lo de verdad"); assertEquals(1, c.n())
        a.listo(); assertEquals(1, c.pasos.count { it == "suelta" }, "una sola vez")
    }
    @Test fun dosALaVezHastaElUltimo() {
        val c = Candado(); val a = c.d.abre(15_000); c.t += 10; val b = c.d.abre(15_000); c.t += 10
        b.listo(); assertTrue(c.tomado, "falta el primero"); c.t += 30; a.listo(); assertFalse(c.tomado)
        assertEquals(50, c.ms()); assertEquals(2, c.n(), "acortar no es otra toma")
    }
    @Test fun elQueNoConfirmaLlegaASuTope() {
        val c = Candado(); c.d.abre(15_000); c.t += 14_999; assertTrue(c.tomado); c.t += 1; assertFalse(c.tomado); assertEquals(15_000, c.ms())
        val b = c.d.abre(15_000); c.t += 5; b.listo(); assertFalse(c.tomado, "el vencido no cuenta para el siguiente")
    }
    @Test fun elQueSigueConservaSuTopeEntero() {
        val c = Candado(); c.d.abre(15_000); c.t += 10_000; val b = c.d.abre(15_000); c.t += 100; b.listo()
        c.t = 15_999; assertTrue(c.tomado, "le quedaba hasta sus 15 s"); c.t = 16_000; assertFalse(c.tomado); assertEquals(15_000, c.ms())
    }
    @Test fun unPlazoCortoNoRecortaOtroMasLargo() {
        val c = Candado(); c.d.abre(12_000); c.d.abre(2_000); c.t += 11_999; assertTrue(c.tomado)
    }
    @Test fun conUnaLlamadaSonandoNoSeAcortaNada() {
        val c = Candado(); val rx = RxDespierto(c.d, 15_000, { true }) { it() }
        RxTurno.corre { rx.llega(true) }; c.t += 10_000; RxTurno.corre { rx.llega() }; c.t += 10
        c.t = 1_000 + 24_999; assertTrue(c.tomado, "como siempre: 15 s desde lo último"); assertFalse("suelta" in c.pasos || "acorta" in c.pasos)
    }
    @Test fun fueraDeUnTurnoLlegaAlTope() { val c = Candado(); RxDespierto(c.d, 15_000, { true }) { it() }.llega(); assertFalse("suelta" in c.pasos) }
    @Test fun siProcesarloFallaLlegaAlTope() {
        val c = Candado(); val rx = RxDespierto(c.d, 15_000, { true }) { it() }
        assertFails { RxTurno.corre { rx.llega(); throw IllegalStateException() } }; assertFalse("suelta" in c.pasos)
    }
    @Test fun esperaATodoLoQueFalta() {
        val c = Candado(); val rx = RxDespierto(c.d, 15_000, { true }) { it() }; var hecho = {}
        RxTurno.corre { rx.llega(); hecho = RxTurno.otra(); RxTurno.espera("ev_f213"); hecho(); hecho() }
        assertFalse("suelta" in c.pasos, "falta el relé"); RxTurno.llego("ev_f213"); assertTrue("suelta" in c.pasos)
    }
    @Test fun laBandejaSeSueltaConLoSuyoEntregadoOElEnlaceCerrado() {
        val c = Candado(); val b = BandejaDespierto(c.d); val hay = hashSetOf("nxa", "nxb")
        b.enlace("nxa", 12_000, true); b.enlace("nxb", 12_000, true); c.t += 300
        b.revisa { it in hay }; assertTrue(c.tomado); hay.remove("nxa"); b.revisa { it in hay }; assertTrue(c.tomado, "falta nxb")
        b.cerrado("nxb"); assertFalse(c.tomado); assertEquals(300, c.ms())
        b.enlace("nxc", 12_000, false); b.revisa { false }; assertTrue(c.tomado, "buscado sin nada suyo: no se sabe cuándo acaba")
        c.t += 12_000; val s = b.abre(12_000); c.t += 4_200; s.listo(); assertFalse(c.tomado, "acabó el escaneo")
    }

    // ===== Por el camino real: la escucha (NetBg) contra un relé que contesta cuando se le deja; el aviso, en su hilo, como AvisoLector =====
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val k = ByteArray(32) { 7 }
    private val pasos = CopyOnWriteArrayList<String>(); private val c = Candado(pasos); private val reles = ArrayList<ReleCorte>()
    private val hilo = Executors.newSingleThreadExecutor { r -> Thread(r).apply { isDaemon = true } }
    @Volatile private var aviso = CountDownLatch(0)
    private val rx: RxDespierto = RxDespierto(c.d, 15_000, { bg.quieto() }) { f -> hilo.execute(f) }
    private val bg: NetBg = NetBg({ _, _, id, llama, _, _ -> rx.llega(llama); hilo.execute { aviso.await(); pasos.add("aviso $id") } })
    private val dir: File = Files.createTempDirectory("f213").toFile()
    private fun escucha(vararg rs: ReleCorte, keep: File = File(dir, NetForApp.FILE)) {
        reles.addAll(rs); val l = rs.map { it.url() }; bg.keep = NetForApp(keep); bg.spool = NetChunkSpool(File(dir, "tr"))
        bg.configure(B, l, System.currentTimeMillis() - 60_000, listOf(NetBg.Contact(A, "Ana", k, if (l.size == 1) emptyList() else l))); bg.setNet("wifi"); bg.start()
        assertTrue(Hecho.espera { rs.all { r -> r.cons.any { it.sub.isNotEmpty() } } })
    }
    private fun deAna(id: String, llama: Boolean = false, p: String = """{"v":1,"type":"chat","msgId":"$id"}"""): JSONObject {
        val pub = Secp256k1.hex(Secp256k1.xOnly(NetBg.tagKey(k, B, NetBg.day(0)))); val o = JSONObject().put("t", System.currentTimeMillis()).put("p", p).put("n", id); if (llama) o.put("cl", 1)
        return NetBg.event(NetBg.randomSk(), NetBg.KIND, listOf(listOf("p", pub)), NetBg.seal(k, A, B, o.toString()))
    }
    private fun acuse(r: ReleCorte, id: String) = r.evs().firstOrNull { e -> NetBg.open(k, B, A, e.optString("content"))?.let { """"msgId":"$id"""" in it.optString("p") } == true }
    private fun contesta(r: ReleCorte, id: String) { pasos.add("relé $id"); acuse(r, id)!!.let { e -> r.cons.last { !it.fuera }.dice("OK", e.getString("id"), true, "") } }
    /** Todo lo que el teléfono tenía a medias ya pasó. */
    private fun quieto() { Thread.sleep(150); hilo.submit { }.get(5, TimeUnit.SECONDS) }
    @BeforeTest fun antes() { TorRoute.always = false }
    @AfterTest fun fin() { aviso.countDown(); bg.stop(); reles.forEach { it.fin() }; hilo.shutdownNow(); dir.deleteRecursively() }

    @Test fun unMensaje_guardadoAvisadoYConSuAcuse_yEntoncesSeSuelta() {
        val r = ReleCorte(); r.calla = true; escucha(r); aviso = CountDownLatch(1)
        r.entra(deAna("m1")); assertTrue(Hecho.espera { acuse(r, "m1") != null }); assertEquals(1, NetForApp(File(dir, NetForApp.FILE)).size(), "en disco antes de su ✓✓")
        contesta(r, "m1"); Thread.sleep(150); assertFalse("suelta" in pasos, "sin su aviso puesto, no: $pasos")
        c.t += 80; aviso.countDown(); assertTrue(Hecho.espera(5_000) { "suelta" in pasos }, "se quedó hasta el tope: $pasos")
        assertEquals(listOf("toma", "relé m1", "aviso m1", "suelta"), pasos.toList()); assertEquals(80, c.ms())
    }
    @Test fun seSueltaAlosPocosMsDeTerminar() { // con el reloj de verdad: cuánto dura cada toma
        val r = ReleCorte(); escucha(r); val real = { System.nanoTime() / 1_000_000 }; val t0 = real(); val n = 10
        repeat(n) { i -> r.entra(deAna("m$i")); assertTrue(Hecho.espera(10_000) { c.t = 1_000 + real() - t0; pasos.count { it == "suelta" } == i + 1 }, "$pasos") }
        c.t = 1_000 + real() - t0; val ms = c.ms(); println("F-213: $n mensajes, $n tomas: antes ${n * 15} s despierto; ahora $ms ms en total"); assertEquals(n.toLong(), c.n()); assertTrue(ms < 20_000, "$ms ms")
    }
    @Test fun sinElSiDelReleLlegaAlTope() {
        val r = ReleCorte(); r.calla = true; escucha(r); r.entra(deAna("m1")); assertTrue(Hecho.espera { "aviso m1" in pasos && acuse(r, "m1") != null })
        quieto(); assertFalse("suelta" in pasos); c.t += 14_999; assertTrue(c.tomado); c.t += 1; assertFalse(c.tomado)
    }
    @Test fun dosMensajesHastaElUltimo() {
        val r = ReleCorte(); r.calla = true; escucha(r); r.entra(deAna("m1")); r.entra(deAna("m2")); assertTrue(Hecho.espera { acuse(r, "m1") != null && acuse(r, "m2") != null })
        contesta(r, "m2"); quieto(); assertFalse("suelta" in pasos, "falta m1"); assertTrue(c.tomado)
        contesta(r, "m1"); assertTrue(Hecho.espera(5_000) { "suelta" in pasos }, "$pasos"); assertTrue("aviso m1" in pasos && "aviso m2" in pasos)
    }
    @Test fun conDosReles_esperaALasDosCopiasOALaDeReserva() {
        val l = List(3) { ReleCorte().also { x -> x.calla = true } }; escucha(*l.toTypedArray()); l[0].entra(deAna("m1"))
        assertTrue(Hecho.espera { l.count { acuse(it, "m1") != null } == 2 }); val (a, b) = l.filter { acuse(it, "m1") != null }
        contesta(a, "m1"); quieto(); assertFalse("suelta" in pasos, "aún puede tocar mandar la de reserva")
        contesta(b, "m1"); assertTrue(Hecho.espera(5_000) { "suelta" in pasos }, "$pasos")
    }
    @Test fun unaLlamadaIgualQueSiempre() {
        val r = ReleCorte(); escucha(r); r.entra(deAna("ll1", llama = true)); assertTrue(Hecho.espera { "aviso ll1" in pasos && acuse(r, "ll1") != null })
        quieto(); assertEquals(listOf("toma", "aviso ll1"), pasos.toList()); c.t += 14_999; assertTrue(c.tomado)
    }
    @Test fun sinPoderGuardarloLlegaAlTope() {
        val r = ReleCorte(); val f = File(dir, "f").also { it.writeText("x") }; escucha(r, keep = File(f, "no/" + NetForApp.FILE)); r.entra(deAna("m1"))
        assertTrue(Hecho.espera { "aviso m1" in pasos }); quieto(); assertFalse("suelta" in pasos)
    }
    @Test fun unArchivoAMediasLlegaAlTope() { // los trozos que faltan vienen detrás
        val r = ReleCorte(); escucha(r); r.entra(deAna("f1", p = """{"v":1,"t":"f","m":"f1","i":0,"n":3,"d":"QUJD","a":"aaa"}""")); assertTrue(Hecho.espera { "aviso f1" in pasos })
        quieto(); assertFalse("suelta" in pasos)
    }

    @Test fun trasRehacerLasConexiones_hastaTenerloTodo() { // el repaso de la alarma (OutboxWake.repasoInternet): antes, siempre 12 s
        val r = ReleCorte(); escucha(r); r.cons[0].oye = false; val m = deAna("m1"); r.entra(m) // la conexión se quedó muda
        assertTrue(NetBgVida.repasa(bg, -1, 0)); val t0 = System.nanoTime(); assertTrue(NetBgVida.hastaAlDia(bg, 60_000)); val ms = (System.nanoTime() - t0) / 1_000_000
        assertTrue(Hecho.espera(5_000) { "aviso m1" in pasos }, "lo que faltaba ya había llegado: $pasos"); println("F-213: tras rehacer un relé, antes 12.000 ms; ahora $ms ms")
    }
    @Test fun trasRehacer_conAlgoSinSubirLlegaAlTope() {
        val r = ReleCorte(); r.calla = true; escucha(r); bg.outboxSet(listOf(NetOutbox.Item("txt_1", A, """{"v":1,"type":"chat","msgId":"txt_1"}""", System.currentTimeMillis())), "", "")
        assertFalse(NetBgVida.hastaAlDia(bg, 2_500))
    }

    @Test fun conAlgoPorMandarLlegaAlTope() { // antes aprovechaba esos 15 s para salir
        val r = ReleCorte(); r.calla = true; escucha(r); bg.outboxSet(listOf(NetOutbox.Item("txt_1", A, """{"v":1,"type":"chat","msgId":"txt_1"}""", System.currentTimeMillis())), "", "")
        r.entra(deAna("m1")); assertTrue(Hecho.espera { acuse(r, "m1") != null }); contesta(r, "m1"); quieto(); assertFalse("suelta" in pasos)
    }

    // ===== F-210: el anuncio de rutas repetido de un vecino (Bluetooth o Wi-Fi local), cada 30 s, con la app detrás =====
    private fun rt(ts: Long, r: String = """{"nxcccccccc":1,"nxdddddddd":2}""", mas: String = "") = """{"v":1,"type":"rt","from":"$A","r":$r,"d":["nxcccccccc"],"i":[],"ts":$ts,"l":1,"s":77$mas}"""
    private inner class Vecino(val q: Candado = Candado()) {
        var quieto = true; var cola = false; var dados = 0; val rutas = RxRutas { q.t }
        val rx = RxDespierto(q.d, 15_000, { quieto }) { it() }.also { it.dePaso = { cola } }
        fun llega(j: String, link: String = "aac") = RxTurno.recibe(link, j, rutas, { false }) { dados++; rx.llega() }
        /** ms despierto por un anuncio, 30 s después del anterior */
        fun cuesta(j: String, link: String = "aac"): Long { q.t += 30_000; q.m.foto(q.t); val a = q.m.foto(q.t)["k"]?.get(0) ?: 0L; llega(j, link); q.t += 29_000; val b = q.m.foto(q.t)["k"]!![0]; q.t -= 29_000; return b - a }
    }
    @Test fun rutas_unaHoraConUnVecino() {
        val v = Vecino(); repeat(120) { v.q.t += 30_000; v.llega(rt(it.toLong())) }; v.q.t += 30_000
        val ms = v.q.ms(); println("F-210: una hora con un vecino que repite su anuncio: ${ms / 1000} s despierto (antes 1800 s)")
        assertEquals(120, v.dados, "a la app le llegan todos"); assertTrue(ms <= 300_000, "$ms ms")
    }
    @Test fun rutas_loNuevoComoSiempre() {
        val v = Vecino(); fun llano() { repeat(3) { v.cuesta(rt(1)) }; assertEquals(RxRutas.CORTO_MS, v.cuesta(rt(2)), "repetido") }
        assertEquals(15_000, v.cuesta(rt(1)), "el primero"); assertEquals(15_000, v.cuesta(rt(2)), "la app pudo no tener aún el enlace listo"); llano()
        assertEquals(15_000, v.cuesta(rt(3, r = """{"nxcccccccc":1}""")), "cambió una ruta"); llano()
        assertEquals(15_000, v.cuesta(rt(3, r = """{"nxcccccccc":1,"nxdddddddd":3}""")), "más saltos"); llano()
        assertEquals(15_000, v.cuesta(rt(4, mas = ""","n":1""")), "pide que le repita lo mío"); llano()
        assertEquals(15_000, v.cuesta(rt(4).replace(":77", ":78")), "volvió a abrir su app"); llano()
        assertEquals(15_000, v.cuesta(rt(5), link = "lan:$A"), "por otro enlace"); llano()
        v.q.t += 60_000; assertEquals(15_000, v.cuesta(rt(6)), "90 s sin oírlo: la app pudo borrar sus rutas")
        assertEquals(15_000, v.cuesta("""{"v":1,"type":"cq","from":"$A"}"""), "lo demás, igual que siempre")
    }
    @Test fun rutas_elOrdenNoCuenta() { val v = Vecino(); repeat(3) { v.cuesta(rt(1)) }; assertEquals(RxRutas.CORTO_MS, v.cuesta(rt(2, r = """{"nxdddddddd":2,"nxcccccccc":1}"""))) }
    @Test fun rutas_conAlgoPorMandarODePasoElPlazoEntero() {
        val v = Vecino(); repeat(3) { v.cuesta(rt(1)) }; v.quieto = false; assertEquals(15_000, v.cuesta(rt(1))); v.quieto = true
        v.cola = true; assertEquals(15_000, v.cuesta(rt(1))); v.cola = false; assertEquals(RxRutas.CORTO_MS, v.cuesta(rt(1)))
    }
    @Test fun rutas_noRecortaLoDeUnMensaje() {
        val v = Vecino(); repeat(3) { v.cuesta(rt(1)) }; v.q.t += 30_000; RxTurno.corre { v.rx.llega(); RxTurno.falla() }; v.q.t += 1_000; v.llega(rt(1)); v.q.t += 13_999; assertTrue(v.q.tomado)
    }
    @Test fun rutas_raroNoRompe() { val v = Vecino(); for (j in listOf("""{"type":"rt"}""", """{"type":"rt","r":5,"d":7}""", "\"type\":\"rt\"")) { repeat(4) { v.llega(j) } }; assertEquals(12, v.dados) }
    @Test fun colaDePaso() {
        val f = File(dir, "q.json"); var lee = 0; var txt: String? = null; val c = ColaDePaso(f) { lee++; txt }
        assertFalse(c.hay(), "nunca hubo"); f.writeText("a"); f.setLastModified(10_000); txt = """{"v":1,"queue":[]}"""; assertFalse(c.hay()); c.hay(); assertEquals(1, lee, "sin cambios no se lee")
        f.writeText("bb"); f.setLastModified(20_000); txt = """{"v":1,"queue":[{"id":"x"}]}"""; assertTrue(c.hay())
        f.writeText("ccc"); f.setLastModified(30_000); txt = null; assertTrue(c.hay(), "sin poder leerla, se supone que hay"); txt = "roto"; assertTrue(c.hay())
    }

    // Lo que solo corre en un teléfono: que use esto y en este orden
    private fun lee(f: String) = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/$f").readText()
    @Test fun elTelefonoLoUsa() {
        assertTrue("RxTurno.recibe(macNorm + source, extraction.json, rxRutas" in lee("PluginRx.kt") && "RxTurno.recibe(\"lan:$" in lee("PluginLan.kt"), "F-210")
        assertTrue("rx.dePaso = quedaPorDar(ctx)" in lee("PluginAwake.kt") && "outbox?.conAlgo()" in lee("PluginAwake.kt"), "F-210")
        val avisa = lee("NetBgHome.kt").substringAfter("private fun avisa(").substringBefore("\n    }\n")
        assertTrue(avisa.indexOf("rxWake(app, isCall)") in 0 until avisa.indexOf("notifyMessage("), "tomado antes de avisar, y la llamada marcada")
        assertTrue("rxWake(isCall)" in lee("PluginBackground.kt").substringAfter("fun NexoBlePlugin.netBgOnMessage(").substringBefore("\n}\n"))
        for (f in listOf("NetBgHome.kt", "PluginAwake.kt")) assertTrue("AvisoLector::tras" in lee(f) && "\"nexo:recibir\"" in lee(f), f)
        assertTrue("RxTurno.corre { rxWake(); if (!closedReceive(" in lee("PluginLan.kt") && "hastaAlDia(bg" in lee("OutboxWake.kt"))
        for (f in listOf("BleSinApp.kt", "PluginBackground.kt")) { val x = lee(f).substringAfter("OutboxWake.escanea("); assertTrue(x.indexOf("ialStep()") in 0 until x.indexOf("acabo()"), "$f: primero se mira a quién conectar") }
        assertTrue("OutboxWake.revisa(" in lee("NetBgHome.kt").substringAfter("fun saveOutbox(").substringBefore("\n    }\n"))
    }
}
