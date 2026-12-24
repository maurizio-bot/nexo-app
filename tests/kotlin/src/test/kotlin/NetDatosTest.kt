import com.nexo.ble.NetBg
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetBgVida
import com.nexo.ble.NetDatos
import com.nexo.ble.TorRoute
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * F-86 (dueño 23-12): Wi-Fi conectado sin internet → lo de internet por datos móviles, con la app detrás o cerrada.
 * Reglas (N1–N6) con un teléfono y un reloj de mentira; y de punta a punta (N7) con la escucha nativa REAL: sus relés cuelgan por el Wi-Fi y
 * solo responden por la red de datos.
 */
class NetDatosTest {
    private open class Tel : NetDatos.Telefono {
        val pasos = CopyOnWriteArrayList<String>(); var t = 1_000_000L; var hayWifi = true; var miradas = 0
        val cola = ArrayList<Pair<Long, () -> Unit>>()
        lateinit var d: NetDatos
        var puede = true; var usan = true
        override fun quiere() = usan
        override fun pide(): Boolean { pasos.add("pide"); return puede }
        override fun suelta() { pasos.add("suelta") }
        override fun responde(): Boolean { miradas++; return activa.isEmpty() || hayWifi }
        override fun cambio(datos: Boolean) { pasos.add(if (datos) "datos" else "wifi") }
        override fun luego(ms: Long, f: () -> Unit) { cola.add(Pair(t + ms, f)) }
        override fun fondo(f: () -> Unit) { f() }
        override fun ahora() = t
        val dicho = CopyOnWriteArrayList<String>()
        override fun log(m: String) { dicho.add(m) }
        // F-146: el teléfono de verdad (NetDatosHome.Tel): sin red que usar no se puede comprobar nada y responde() da true
        var activa = "w1"; val redes = CopyOnWriteArrayList(listOf("w1")); var avisa = true
        override fun activa() = activa
        override fun existe(id: String) = id in redes
        override fun avisaBloqueo() = avisa
        override fun motivo() = "ahorro de batería sí"
        override fun uso(ms: Long) { pasos.add(if (d.cortada()) "cortada" else "libre") }
        // F-88
        val celular = object : NetDatos.Salida { override fun conecta(s: Socket, host: String, port: Int, ms: Int) { }; override fun abre(u: URL): HttpURLConnection = throw IllegalStateException() }
        var dbm = -60; var hayCel = true
        override fun salidaDe(id: String): NetDatos.Salida? = if (hayCel && id.startsWith("c")) celular else null
        override fun senal() = dbm
        override fun sigue(datos: Boolean) { pasos.add(if (datos) "sigue" else "igual") }
        fun bloquea() { activa = ""; if (avisa) d.bloqueo(true) }
        fun abre(id: String = "w1") { activa = id; if (avisa) d.bloqueo(false) }
        fun pasa(ms: Long) { val fin = t + ms; while (true) { val x = cola.filter { it.first <= fin }.minByOrNull { it.first } ?: break; cola.remove(x); t = x.first; x.second() }; t = fin }
    }
    private val nada = object : NetDatos.Salida { override fun conecta(s: Socket, host: String, port: Int, ms: Int) { }; override fun abre(u: URL): HttpURLConnection = throw IllegalStateException() }
    private fun mesa(): Tel = Tel().also { it.d = NetDatos(it) }
    @BeforeTest fun antes() { TorRoute.always = false }
    @AfterTest fun limpia() { TorRoute.always = false; mesa().d.let { it.red("x", "wifi", false, true); it.red("x", "wifi", false, false); it.movil("m1", nada, true); it.red("x", "wifi", false, true) }; assertNull(NetDatos.salida()) }

    @Test fun n1_mandaAndroidYSinSondear() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); assertTrue(m.pasos.isEmpty())
        m.d.red("w1", "wifi", false, false); assertEquals(listOf("pide"), m.pasos.toList(), "tenía internet y lo perdió: ya")
        m.d.movil("m1", nada, true); assertSame(nada, NetDatos.salida())
        m.d.red("w1", "wifi", false, false); m.pasa(3_600_000); m.d.sospecha("un mensaje no sale")
        assertEquals(0, m.miradas, "Android dice que no hay internet: el Wi-Fi no se sondea")
        assertEquals(listOf("pide", "datos"), m.pasos.toList(), "sin ir y venir")
        m.d.red("w1", "wifi", false, true); assertNull(NetDatos.salida())
        assertEquals(listOf("pide", "datos", "wifi", "suelta"), m.pasos.toList(), "Android avisa: se vuelve y se suelta")
    }
    @Test fun n2_recienConectadoTieneSuMargen() {
        val m = mesa(); m.d.red("w1", "wifi", false, false); m.pasa(1000); m.d.red("w1", "wifi", false, true); m.pasa(60_000)
        assertTrue(m.pasos.isEmpty(), "validó en 1 s: ${m.pasos}")
        m.d.red("w2", "wifi", false, false); m.d.red("w2", "wifi", false, false); m.pasa(NetDatos.MARGEN_MS + 1); assertEquals(listOf("pide"), m.pasos.toList(), "al abrir la app con un Wi-Fi sin internet")
    }
    @Test fun n3_comprobacionPropiaSoloSiAndroidDiceQueSi() {
        val m = mesa(); m.d.red("w1", "wifi", false, true)
        m.d.sospecha("x"); m.d.sospecha("x"); assertEquals(1, m.miradas, "una, con freno"); assertTrue(m.pasos.isEmpty(), "responde: es lento o es otra cosa")
        m.pasa(NetDatos.CADA_MS); m.hayWifi = false; m.d.sospecha("x"); assertEquals(listOf("pide"), m.pasos.toList()); m.d.movil("m1", nada, true)
        // Android repite que sí (cambio de señal): no es un aviso de vuelta
        m.d.red("w1", "wifi", false, true); assertSame(nada, NetDatos.salida())
        // lo confirma: manda él, y ya no se comprueba nada
        m.d.red("w1", "wifi", false, false); val n = m.miradas; m.pasa(3_600_000); assertEquals(n, m.miradas); assertSame(nada, NetDatos.salida())
        m.d.red("w1", "wifi", false, true); assertNull(NetDatos.salida())
    }
    @Test fun n4_siAndroidInsisteNoSeQuedaEnDatosParaSiempre() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.hayWifi = false; m.d.sospecha("x"); m.d.movil("m1", nada, true)
        m.pasa(3_600_000); assertTrue(m.miradas in 5..8, "cada vez más separadas: ${m.miradas}"); assertSame(nada, NetDatos.salida())
        m.hayWifi = true; m.pasa(NetDatos.REVISA_MAX_MS + 1); assertNull(NetDatos.salida(), "vuelve a responder")
    }
    @Test fun n5_niConTorSiempreNiConVpn() {
        val m = mesa(); TorRoute.always = true
        m.d.red("w1", "wifi", false, true); m.d.red("w1", "wifi", false, false); m.pasa(60_000); m.hayWifi = false; m.d.red("w1", "wifi", false, true); m.d.sospecha("x")
        assertTrue(m.pasos.isEmpty() && m.miradas == 0, "Tor siempre: ${m.pasos}")
        TorRoute.always = false; m.d.red("v", "wifi", true, true); m.d.red("v", "wifi", true, false); m.pasa(60_000); assertTrue(m.pasos.isEmpty(), "VPN: ${m.pasos}")
        // Tor se activa con los datos ya abiertos: nada más sale por ellos
        m.d.red("w1", "wifi", false, true); m.d.red("w1", "wifi", false, false); m.d.movil("m1", nada, true); assertSame(nada, NetDatos.salida())
        TorRoute.always = true; assertNull(NetDatos.salida())
    }
    @Test fun n6_elTelefonoCambiaSoloYLosDatosSePierden() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.d.red("w1", "wifi", false, false); m.d.movil("m1", nada, true)
        m.d.movilFuera("m1"); assertNull(NetDatos.salida()); m.d.movil("m1", nada, true); assertSame(nada, NetDatos.salida(), "vuelve la cobertura")
        m.d.red("c1", "cell", false, true); assertNull(NetDatos.salida()); assertEquals("suelta", m.pasos.last(), "Android ya pasó a datos: se suelta la petición")
    }

    // ---- F-88: de datos a Wi-Fi solo cuando el Wi-Fi está estable ----
    private fun entra(m: Tel, valida: Boolean = true) { m.d.red("c1", "cell", false, true); m.d.red("w1", "wifi", false, valida) }
    @Test fun e1_treintaSegundosEstableYSeCambiaUnaVez() {
        val m = mesa(); entra(m)
        assertEquals(listOf("pide", "sigue"), m.pasos.toList(), "nada que reabrir"); assertSame(m.celular, NetDatos.salida()); assertTrue(m.d.estabiliza())
        m.d.movil("c1", nada, true); assertSame(m.celular, NetDatos.salida(), "es la misma red de datos: no se reabre")
        m.pasa(29_000); assertFalse("wifi" in m.pasos, "aún no: ${m.pasos}")
        m.pasa(1_001); assertNull(NetDatos.salida()); assertFalse(m.d.estabiliza())
        m.pasa(3_600_000); assertEquals(listOf("pide", "sigue", "wifi", "suelta"), m.pasos.toList(), "un solo cambio")
    }
    @Test fun e2_seisVecesEnTresMinutosUnSoloCambio() {
        val m = mesa(); m.d.red("c1", "cell", false, true)
        repeat(6) { m.d.red("w$it", "wifi", false, true); m.pasa(14_000); m.d.red("c1", "cell", false, true); assertNull(NetDatos.salida()); m.pasa(16_000) }
        assertEquals(0, m.pasos.count { it == "wifi" || it == "datos" }, "entrar y salir no reabre nada: ${m.pasos}")
        m.d.red("w9", "wifi", false, true); m.pasa(600_000); assertEquals(1, m.pasos.count { it == "wifi" }); assertEquals(m.pasos.count { it == "pide" }, m.pasos.count { it == "suelta" }, "la radio no se queda pedida")
    }
    @Test fun e3_laSenalQueSeMueveEmpiezaDeCero() {
        val m = mesa(); m.dbm = -63; entra(m); m.pasa(14_000); m.dbm = -74; m.pasa(16_500); assertSame(m.celular, NetDatos.salida(), "se aleja")
        m.dbm = -78; m.pasa(14_000); assertSame(m.celular, NetDatos.salida(), "la tercera toca a los 45 s, van 44,5")
        m.pasa(1_000); assertNull(NetDatos.salida(), "tres dentro de 6 dB: -74, -74, -78")
    }
    @Test fun e4_flojoPeroEstableSiCambia() { val m = mesa(); m.dbm = -84; entra(m); m.pasa(30_001); assertNull(NetDatos.salida()) }
    @Test fun e5_sinInternetNoSeCambiaNiSeLee() {
        val m = mesa(); entra(m, valida = false); m.pasa(3_600_000); assertSame(m.celular, NetDatos.salida()); assertEquals(listOf("pide", "sigue"), m.pasos.toList()); assertTrue(m.cola.isEmpty(), "sin reloj puesto")
        m.d.red("w1", "wifi", false, true); m.pasa(20_000); m.d.red("w1", "wifi", false, false); m.pasa(60_000); assertSame(m.celular, NetDatos.salida(), "lo perdió a los 20 s")
        m.d.red("w1", "wifi", false, true); m.pasa(29_000); assertSame(m.celular, NetDatos.salida(), "de cero"); m.pasa(1_001); assertNull(NetDatos.salida())
    }
    @Test fun e6_conLaSenalBailandoNoSeQuedaEnDatosSinFin() {
        val m = mesa(); entra(m); var k = 0
        while (m.d.estabiliza() && k < 100) { m.dbm = if (k++ % 2 == 0) -50 else -70; m.pasa(NetDatos.LEE_MS) }
        assertEquals((NetDatos.ESTABLE_TOPE_MS / NetDatos.LEE_MS).toInt(), k); assertEquals(1, m.pasos.count { it == "wifi" })
    }
    @Test fun e7_siLosDatosSeVanAlWifiYa() { val m = mesa(); entra(m); m.pasa(5_000); m.d.movilFuera("c1"); assertNull(NetDatos.salida()); assertEquals(listOf("pide", "sigue", "wifi", "suelta"), m.pasos.toList()) }
    @Test fun e8_conElRelojParadoValenLosAvisosDeAndroid() {
        val m = mesa(); entra(m); m.cola.clear() // teléfono dormido
        repeat(2) { m.t += 16_000; m.d.red("w1", "wifi", false, true) }; assertNull(NetDatos.salida())
    }
    @Test fun e9_cuandoNoSePuedeSeCambiaComoSiempre() {
        val m = mesa(); m.hayCel = false; entra(m); assertTrue(m.pasos.isEmpty(), "la red de datos ya no está")
        val n = mesa(); n.puede = false; entra(n); assertFalse(n.d.estabiliza()); assertNull(NetDatos.salida())
        val s = mesa(); s.usan = false; entra(s); assertTrue(s.pasos.isEmpty(), "nadie usa internet")
        val v = mesa(); v.d.red("c1", "cell", false, true); v.d.red("v", "wifi", true, true); assertTrue(v.pasos.isEmpty(), "VPN")
        TorRoute.always = true; val t = mesa(); entra(t); assertTrue(t.pasos.isEmpty(), "Tor siempre")
    }
    @Test fun e11_losDatosSiguenPuestosUnRatoTrasElCambio() {
        val m = mesa(); entra(m); m.pasa(30_001); assertNull(NetDatos.salida(), "lo nuevo, por el Wi-Fi"); assertTrue(m.d.solapa()); assertEquals("wifi", m.pasos.last(), "aún no se sueltan: ${m.pasos}")
        m.pasa(NetDatos.SOLAPA_MS - 2); assertTrue(m.d.solapa()); m.pasa(2); assertFalse(m.d.solapa()); assertEquals("suelta", m.pasos.last())
        // el Wi-Fi se cae en ese rato: se suelta y se vuelve a pedir, sin que el reloj de antes suelte lo nuevo
        val n = mesa(); entra(n); n.pasa(30_001); n.d.red("w1", "wifi", false, false); assertEquals(listOf("pide", "sigue", "wifi", "suelta", "pide"), n.pasos.toList()); n.pasa(NetDatos.SOLAPA_MS + 1); assertEquals("pide", n.pasos.last()); n.d.red("w1", "wifi", false, true)
        // teléfono dormido: vale el siguiente aviso de Android
        val s = mesa(); entra(s); s.pasa(30_001); s.cola.clear(); s.t += 60_000; s.d.red("w1", "wifi", false, true); assertEquals("suelta", s.pasos.last())
        // si los datos se fueron solos no hay nada que solapar (e7)
    }
    @Test fun e10_unWifiQueSePierdeDespuesSigueComoEnF86() {
        val m = mesa(); entra(m); m.pasa(30_001 + NetDatos.SOLAPA_MS); m.pasos.clear(); m.d.red("w1", "wifi", false, false); assertEquals(listOf("pide"), m.pasos.toList(), "tenía internet y lo perdió: ya")
        m.d.red("w1", "wifi", false, true)
    }

    // Lectura en frío
    @Test fun n8_losDatosSoloSiTienenInternetYSiCambiaLaRedALaNueva() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.d.red("w1", "wifi", false, false)
        m.d.movil("m1", nada, false); assertNull(NetDatos.salida(), "sin saldo o con portal: no se cambia"); assertEquals(listOf("pide"), m.pasos.toList())
        m.d.movil("m1", nada, true); m.d.movil("m1", nada, true); assertEquals(1, m.pasos.count { it == "datos" }, "repetir el aviso no reabre")
        val otra = object : NetDatos.Salida by nada { }
        m.d.movil("m2", otra, true); assertSame(otra, NetDatos.salida()); m.d.movilFuera("m1"); assertSame(otra, NetDatos.salida(), "la vieja se va tarde")
        m.d.movil("m2", otra, false); assertNull(NetDatos.salida()); assertEquals("wifi", m.pasos.last())
        m.d.red("w1", "wifi", false, true)
    }
    @Test fun n9_ponerYQuitarTorSiempre() {
        val dir = java.nio.file.Files.createTempDirectory("tor").toFile(); val m = mesa(); TorRoute.alCambiar = { m.d.revisa() }
        try {
            TorRoute.save(dir, true); m.d.red("w1", "wifi", false, false); m.pasa(60_000); assertTrue(m.pasos.isEmpty())
            TorRoute.save(dir, false); m.pasa(NetDatos.MARGEN_MS + 1); assertEquals(listOf("pide"), m.pasos.toList(), "al quitarlo")
            m.d.movil("m1", nada, true); TorRoute.save(dir, true); assertNull(NetDatos.salida()); assertEquals("suelta", m.pasos.last(), "al ponerlo se suelta la petición")
        } finally { TorRoute.alCambiar = null; dir.deleteRecursively() }
    }
    @Test fun n10_siNoSePudoPedirSeReintentaConCalma() {
        val m = mesa(); m.puede = false; m.d.red("w1", "wifi", false, true); m.d.red("w1", "wifi", false, false)
        m.pasa(NetDatos.REVISA_MS * 3 + 1); assertEquals(4, m.pasos.size, "una por minuto"); m.puede = true; m.pasa(NetDatos.REVISA_MS); m.pasa(3_600_000); assertEquals(5, m.pasos.size)
        m.d.red("w1", "wifi", false, true)
    }
    @Test fun n11_cortarNoEsperaAUnEnvioAtascado() {
        ServerSocket(0, 5, java.net.InetAddress.getByName("127.0.0.1")).use { srv ->
            Thread { try { val s = srv.accept(); val i = s.getInputStream().bufferedReader(); while (i.readLine().isNotEmpty()) { }; s.getOutputStream().write("HTTP/1.1 101 x\r\n\r\n".toByteArray()); Thread.sleep(20_000) } catch (e: Exception) { } }.apply { isDaemon = true }.start()
            val ws = com.nexo.ble.WsClient("ws://127.0.0.1:${srv.localPort}", { }, { }); ws.connect()
            val fin = java.util.concurrent.atomic.AtomicBoolean(false)
            val h = Thread { val g = "x".repeat(3_000_000); try { repeat(10) { ws.send(g) } } catch (e: Exception) { }; fin.set(true) }; h.isDaemon = true; h.start()
            Thread.sleep(700); assertFalse(fin.get(), "el envío está atascado: el otro lado no lee")
            val t0 = System.currentTimeMillis(); ws.corta(); assertTrue(System.currentTimeMillis() - t0 < 500, "corta al momento")
            assertTrue(waitFor(3000) { fin.get() }, "y suelta el envío")
        }
    }

    // Segunda lectura en frío
    @Test fun n12_sinNadieQueUseInternetNoSePidenDatos() {
        val m = mesa(); m.usan = false; m.d.red("w1", "wifi", false, true); m.d.red("w1", "wifi", false, false); m.pasa(60_000)
        assertTrue(m.pasos.isEmpty(), "sin app ni escucha: ${m.pasos}")
        m.usan = true; m.d.revisa(); m.pasa(NetDatos.MARGEN_MS + 1); assertEquals(listOf("pide"), m.pasos.toList(), "arranca la escucha")
        m.d.movil("m1", nada, true); m.usan = false; m.d.revisa(); assertNull(NetDatos.salida()); assertEquals("suelta", m.pasos.last(), "se paró: la radio se suelta")
        m.usan = true; m.d.red("w1", "wifi", false, true)
    }
    @Test fun n13_otroCorteHorasDespuesNoEmpiezaCon30Min() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.hayWifi = false; m.d.sospecha("x"); m.d.movil("m1", nada, true); m.pasa(3 * 3_600_000)
        m.hayWifi = true; m.pasa(NetDatos.REVISA_MAX_MS + 1); assertNull(NetDatos.salida())
        m.pasa(2 * 3_600_000); m.hayWifi = false; m.d.sospecha("x"); m.d.movil("m1", nada, true); assertSame(nada, NetDatos.salida())
        m.hayWifi = true; m.pasa(NetDatos.REVISA_MS + 1); assertNull(NetDatos.salida(), "un corte breve: al minuto")
    }

    // ---- F-146 (S24, 24-12): con la app detrás, 31 min sin internet y ni una línea de por qué no se pedían los datos ----
    @Test fun n14_bloqueadaSeDiceYNoSePidenDatos() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.bloquea()
        assertTrue(m.d.cortada()); assertEquals(listOf("cortada"), m.pasos.toList()); assertTrue(m.dicho.any { "bloqueada" in it && "ahorro de batería sí" in it }, "se dice por qué: ${m.dicho}")
        m.d.sospecha("ningún relé abre"); m.d.red("w1", "wifi", false, false); m.pasa(10 * 60_000L); assertEquals(listOf("cortada"), m.pasos.toList(), "bloqueada: los datos tampoco servirían"); assertEquals(1, m.dicho.size, "una vez: ${m.dicho}")
        m.d.red("w1", "wifi", false, true); m.abre(); assertFalse(m.d.cortada()); assertEquals("libre", m.pasos.last())
        // se quedó sin internet mientras estaba bloqueada: al abrirse, a datos ya
        m.bloquea(); m.d.red("w1", "wifi", false, false); m.abre(); assertEquals("pide", m.pasos.last()); m.d.red("w1", "wifi", false, true)
    }
    @Test fun n15_bloqueadaSinQueAndroidAvise() {
        val m = mesa(); m.avisa = false; m.d.red("w1", "wifi", false, true); m.bloquea(); m.d.sospecha("ningún relé abre")
        assertTrue(m.d.cortada(), "${m.dicho}"); assertTrue(m.dicho.any { "bloqueada" in it }); assertFalse("pide" in m.pasos)
        m.pasa(5 * 60_000L); assertTrue(m.d.cortada()); m.abre(); m.pasa(NetDatos.REVISA_MS + 1); assertFalse(m.d.cortada(), "sin aviso de vuelta: se mira cada minuto"); assertEquals("libre", m.pasos.last())
        assertTrue(m.cola.isEmpty(), "abierta: no se sigue mirando")
    }
    @Test fun n16_sinNingunaRedAunqueAndroidNoLoDijera() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.activa = ""; m.redes.clear(); m.d.sospecha("ningún relé abre")
        assertTrue(m.d.cortada(), "${m.dicho}"); assertTrue(m.dicho.any { "ninguna red" in it }, "${m.dicho}"); assertFalse("pide" in m.pasos)
        m.activa = "c1"; m.redes.add("c1"); m.d.red("c1", "cell", false, true); assertFalse(m.d.cortada(), "red nueva: al momento"); assertEquals("libre", m.pasos.last())
    }
    @Test fun n17_hayWifiPeroAndroidNoLoDa_sePidenDatos() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.activa = ""; m.d.sospecha("ningún relé abre")
        assertEquals(listOf("pide"), m.pasos.toList(), "ni bloqueada ni perdida: a datos"); m.d.movil("m1", nada, true); assertSame(nada, NetDatos.salida())
        m.d.red("w1", "wifi", false, false); m.activa = "w1"; m.d.red("w1", "wifi", false, true); assertNull(NetDatos.salida())
    }
    @Test fun n18_bloqueadaYaEnDatosSueltaLaRadioYAlAbrirseSigueEnDatos() {
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.hayWifi = false; m.d.sospecha("x"); m.d.movil("m1", nada, true); assertSame(nada, NetDatos.salida())
        m.bloquea(); assertTrue("suelta" in m.pasos, "bloqueada: la radio no se queda pedida: ${m.pasos}"); val n = m.pasos.size; m.pasa(3 * 3_600_000L); assertEquals(n, m.pasos.size, "y nada más: ${m.pasos}")
        m.abre(); assertEquals("pide", m.pasos.last(), "se abre: a datos ya, sin esperar"); m.d.movil("m1", nada, true); assertSame(nada, NetDatos.salida())
        m.hayWifi = true; m.pasa(NetDatos.REVISA_MAX_MS + 1); assertNull(NetDatos.salida(), "y se sigue comprobando el Wi-Fi")
        // lo mismo cuando es Android quien dice que el Wi-Fi no tiene internet
        m.d.red("w1", "wifi", false, false); m.d.movil("m1", nada, true); m.bloquea(); assertNull(NetDatos.salida()); m.abre(); assertEquals("pide", m.pasos.last()); m.d.red("w1", "wifi", false, true)
    }
    @Test fun n20_elBloqueoLlegaTardeODuranteLaMirada() {
        // la mirada ve la red vacía antes que el aviso de bloqueo: lo pedido se suelta, y al abrirse no se piden datos por eso
        val m = mesa(); m.d.red("w1", "wifi", false, true); m.activa = ""; m.d.sospecha("x"); assertEquals("pide", m.pasos.last()); m.d.bloqueo(true); assertTrue("suelta" in m.pasos, "${m.pasos}")
        m.abre(); assertEquals("libre", m.pasos.last(), "nunca llegó a usar datos: ${m.pasos}")
        // Android 8 y 9: se abre justo mientras se miraba: no se da por cortada
        val k = object : Tel() { var veces = 0; override fun activa() = if (veces++ == 0) "" else "w1" }; k.d = NetDatos(k); k.avisa = false; k.d.red("w1", "wifi", false, true)
        k.d.sospecha("x"); assertFalse(k.d.cortada(), "${k.dicho}")
        // y una pregunta que falla no deja de repetirse
        val f = object : Tel() { var rota = false; override fun activa() = if (rota) throw IllegalStateException() else super.activa() }; f.d = NetDatos(f); f.d.red("w1", "wifi", false, true); f.bloquea(); f.rota = true
        try { f.pasa(NetDatos.REVISA_MS + 1) } catch (e: IllegalStateException) { }; f.rota = false; f.activa = "w1"; f.pasa(NetDatos.REVISA_MS + 1); assertFalse(f.d.cortada(), "se sigue mirando")
    }

    // ---- N7: la escucha nativa de verdad ----
    private class Proc(val p: Process) {
        val lines = CopyOnWriteArrayList<String>()
        private val w: BufferedWriter = p.outputStream.bufferedWriter()
        init { val rd = BufferedReader(InputStreamReader(p.inputStream)); Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        fun send(s: String) { w.write(s + "\n"); w.flush() }
        fun await(prefix: String, from: Int = 0, ms: Long = 20000): String {
            val t0 = System.currentTimeMillis()
            while (System.currentTimeMillis() - t0 < ms) { for (i in from until lines.size) { val l = lines[i]; if (l.startsWith(prefix)) return l.removePrefix(prefix).trim() }; Thread.sleep(50) }
            fail("no llegó «$prefix»: $lines")
        }
        fun ask(cmd: String, prefix: String): String { val n = lines.size; send(cmd); return await(prefix, n) }
        fun close() { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
    private fun node(vararg args: String) = Proc(ProcessBuilder(listOf("node", File("netbg_helper.mjs").absolutePath) + args).redirectError(ProcessBuilder.Redirect.INHERIT).start())
    private fun waitFor(ms: Long, ok: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (!ok() && System.currentTimeMillis() - t0 < ms) Thread.sleep(50); return ok() }

    /** F-88 (3): al pasar al Wi-Fi, las conexiones nuevas tardan en abrir (aquí, no abren): lo que llega en ese rato entra por las de antes. */
    @Test fun e12_elRelevoNoDejaDeEscuchar() = conEscucha(true, relevo = true)
    private fun conEscucha(androidDice: Boolean, relevo: Boolean = false) {
        val relay = node("multi", "2"); val peer = node("peer")
        // el Wi-Fi sin internet: acepta la conexión y no contesta nunca (como un camino que se traga los datos)
        val muertos = List(2) { ServerSocket(0, 50, java.net.InetAddress.getByName("127.0.0.1")) }
        var bg: NetBg? = null
        try {
            val A = "nxaaaaaaaa"; val B = "nxbbbbbbbb"
            val buenos = JSONArray(relay.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
            val malos = muertos.map { "ws://127.0.0.1:${it.localPort}" }
            val puerto = malos.indices.associate { muertos[it].localPort to URL(buenos[it].replace("ws:", "http:")).port }
            val pkA = relay.ask("PK", "PK "); val pkB = peer.await("PK ")
            val porDatos = CopyOnWriteArrayList<Int>()
            val movil = object : NetDatos.Salida {
                override fun conecta(s: Socket, host: String, port: Int, ms: Int) { porDatos.add(port); s.connect(InetSocketAddress(host, puerto[port]!!), ms) }
                override fun abre(u: URL): HttpURLConnection = throw IllegalStateException()
            }
            val got = CopyOnWriteArrayList<String>(); val logs = CopyOnWriteArrayList<String>()
            val tel = object : Tel() {
                override fun pide(): Boolean { Thread { Thread.sleep(200); d.movil("m1", movil, true) }.start(); return super.pide() }
                override fun cambio(datos: Boolean) { super.cambio(datos); bg!!.setNet(if (datos) "cell" else "wifi"); bg!!.reabre(relevo && !datos) }
                override fun responde(): Boolean { miradas++; return false }
                override fun fondo(f: () -> Unit) { Thread(f).start() }
                override fun ahora() = System.currentTimeMillis()
            }
            tel.d = NetDatos(tel)
            bg = NetBg({ _, _, id, _, _, _ -> got.add(id) }, { logs.add(it) }, onNoInternet = { tel.d.sospecha("ningún relé abre") })
            val n0 = peer.lines.size
            peer.send(JSONObject().put("cfg", JSONObject().put("me", B).put("relays", JSONArray(malos)).put("lastSeen", System.currentTimeMillis() - 3_600_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0))); peer.await("ACK ", n0)
            NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgSaved.configFrom(NetBgSaved.configJson(cfg))!!, HashMap()))
            relay.ask(JSONObject().put("send", JSONObject().put("from", A).put("to", B).put("toPk", pkB).put("ago", 30).put("p", JSONObject().put("type", "chat").put("msgId", "dm1").put("content", "hola").toString())).toString(), "PUBLISHED ")
            tel.d.red("w1", "wifi", false, true)
            bg.setNet("wifi"); bg.start(); val t0 = System.currentTimeMillis()
            if (androidDice) { Thread.sleep(1500); tel.d.red("w1", "wifi", false, false) }
            assertTrue(waitFor(if (androidDice) 6000 else 25000) { "dm1" in got }, "llega por datos: $got ${tel.pasos}\n${logs.joinToString("\n")}")
            println("N7 android=$androidDice: llegó a los ${System.currentTimeMillis() - t0} ms")
            assertEquals(if (androidDice) 0 else 1, tel.miradas, "comprobaciones propias")
            assertEquals(2, porDatos.toSet().size, "los dos relés por la red de datos: $porDatos")
            assertEquals(listOf("pide", "datos"), tel.pasos.toList())
            if (relevo) {
                Thread.sleep(1500); tel.d.red("w1", "wifi", false, true); assertNull(NetDatos.salida()); Thread.sleep(300)
                relay.ask(JSONObject().put("send", JSONObject().put("from", A).put("to", B).put("toPk", pkB).put("ago", 0).put("p", JSONObject().put("type", "chat").put("msgId", "dm2").put("content", "en pleno cambio").toString())).toString(), "PUBLISHED ")
                assertTrue(waitFor(4000) { "dm2" in got }, "por la conexión de antes: $got\n${logs.joinToString("\n")}"); assertEquals(1, got.count { it == "dm2" }); return
            }
            // F-85 paso 1: la escucha real deja medidas sus conexiones, y al pararse, por qué se cortaron
            fun med(k: String) = JSONObject(com.nexo.ble.MedidaRed.texto()).getJSONArray(k).let { a -> (0 until a.length()).map { a.getJSONArray(it) } }
            assertTrue(med("k").size >= 2 && med("k").all { it.getString(3) == "nativo" }, "abiertas: ${med("k")}")
            bg.stop(); assertTrue(med("k").isEmpty() && med("c").count { it.getString(5) == "app" } >= 2, "al volver la app: ${med("c")}")
        } finally { try { bg?.stop() } catch (e: Exception) { }; relay.close(); peer.close(); muertos.forEach { it.close() } }
    }
    /** F-146, de punta a punta: la red se bloquea con la escucha abierta (los relés se cortan y no abren) y se abre 22 s después. */
    @Test fun n19_escuchaConLaRedBloqueadaYLibre() = bloqueada(true)
    /** El bloqueo no cierra las conexiones: siguen «abiertas» y mudas, también al abrirse. */
    @Test fun n21_escuchaBloqueadaConLasConexionesMudas() = bloqueada(false)
    // Lo último del relé llega DESPUÉS de empezar el corte (iba en camino): la conexión no deja por eso de estar muerta
    @Test fun n22_escuchaBloqueadaConUnPaqueteQueYaVenia() = bloqueada(false, true)
    private fun bloqueada(corta: Boolean, cola: Boolean = false) {
        val relay = node("multi", "1"); val peer = node("peer"); var bg: NetBg? = null; var puerta: ServerSocket? = null
        try {
            val A = "nxaaaaaaaa"; val B = "nxbbbbbbbb"
            val bueno = URL(JSONArray(relay.await("URLS ")).getString(0).replace("ws:", "http:")).port
            val pkA = relay.ask("PK", "PK "); val pkB = peer.await("PK ")
            // la puerta hace de red del teléfono: bloqueada, corta lo abierto y lo nuevo
            val abierta = java.util.concurrent.atomic.AtomicBoolean(true); val vivos = CopyOnWriteArrayList<Socket>(); val mudas = CopyOnWriteArrayList<java.util.concurrent.atomic.AtomicBoolean>()
            val pu = ServerSocket(0, 50, java.net.InetAddress.getByName("127.0.0.1")); puerta = pu
            fun pasa(de: Socket, a: Socket, muda: java.util.concurrent.atomic.AtomicBoolean) = Thread { try { de.getInputStream().copyTo(a.getOutputStream().let { o -> object : java.io.OutputStream() { override fun write(b: Int) { o.write(b) }; override fun write(b: ByteArray, f: Int, n: Int) { if (!muda.get()) { o.write(b, f, n); o.flush() } } } }) } catch (e: Exception) { } finally { try { a.close() } catch (e: Exception) { } } }.apply { isDaemon = true }.start()
            Thread { try { while (true) { val s = pu.accept(); if (!abierta.get()) { s.close(); continue }; val r = Socket("127.0.0.1", bueno); vivos.add(s); vivos.add(r); val q = java.util.concurrent.atomic.AtomicBoolean(false); mudas.add(q); pasa(s, r, q); pasa(r, s, q) } } catch (e: Exception) { } }.apply { isDaemon = true }.start()
            val got = CopyOnWriteArrayList<String>(); val logs = CopyOnWriteArrayList<String>()
            val tel = object : Tel() {
                override fun uso(ms: Long) { super.uso(ms); bg!!.setNet(if (d.cortada()) "none" else "wifi"); if (!d.cortada()) NetBgVida.trasCorte(bg!!, ms) } // lo que hace NetBgHome.redUso
                override fun fondo(f: () -> Unit) { Thread(f).start() }
                override fun ahora() = System.currentTimeMillis()
            }
            tel.d = NetDatos(tel)
            bg = NetBg({ _, _, id, _, _, _ -> got.add(id) }, { logs.add(it) }, onNoInternet = { tel.d.sospecha("ningún relé abre") })
            val n0 = peer.lines.size
            peer.send(JSONObject().put("cfg", JSONObject().put("me", B).put("relays", JSONArray(listOf("ws://127.0.0.1:${pu.localPort}"))).put("lastSeen", System.currentTimeMillis() - 3_600_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0))); peer.await("ACK ", n0)
            NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgSaved.configFrom(NetBgSaved.configJson(cfg))!!, HashMap()))
            fun manda(id: String) = relay.ask(JSONObject().put("send", JSONObject().put("from", A).put("to", B).put("toPk", pkB).put("ago", 30).put("p", JSONObject().put("type", "chat").put("msgId", id).put("content", "hola").toString())).toString(), "PUBLISHED ")
            manda("dm1"); tel.d.red("w1", "wifi", false, true); bg.setNet("wifi"); bg.start()
            assertTrue(waitFor(15000) { "dm1" in got }, "antes del corte: ${logs.joinToString("\n")}")
            abierta.set(false); tel.bloquea(); if (cola) { manda("cola"); assertTrue(waitFor(5000) { "cola" in got }, "el paquete que ya venía") }; if (corta) vivos.forEach { try { it.close() } catch (e: Exception) { } } else mudas.forEach { it.set(true) }; manda("dm2")
            Thread.sleep(if (corta) 22_000 else 3_000)
            assertFalse(logs.any { "Wi-Fi sin internet" in it || "se comprueba la red" in it }, "no es el Wi-Fi: ${logs.joinToString("\n")}"); assertFalse("pide" in tel.pasos); assertFalse("dm2" in got)
            abierta.set(true); tel.abre(); val t0 = System.currentTimeMillis()
            assertTrue(waitFor(6000) { "dm2" in got }, "en cuanto se abre (${System.currentTimeMillis() - t0} ms): ${logs.joinToString("\n")}")
        } finally { try { bg?.stop() } catch (e: Exception) { }; relay.close(); peer.close(); try { puerta?.close() } catch (e: Exception) { } }
    }
    @Test fun n7_escuchaConAndroidAvisando() = conEscucha(true)
    @Test fun n7b_escuchaSinQueAndroidAvise() = conEscucha(false)
}
