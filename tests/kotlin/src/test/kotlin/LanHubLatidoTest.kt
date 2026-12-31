import com.nexo.ble.CuentaRed
import com.nexo.ble.LanHub
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.Socket
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

// F-191 (b) 2: con la app detrás y nada en curso, el latido del Wi-Fi local se espacia (hoy: cada 4 s por lado, 105 paquetes por minuto y
// contacto). Lo que no cambia: si el contacto se va, se nota igual de pronto (12 s para la app, 30 s para cerrar) y las versiones viejas, que
// laten cada 4 s y cortan a los 30 s sin oír, siguen conectadas. Reloj simulado; se espera al hecho, no a un tiempo.
class LanHubLatidoTest {
    class Rec : LanHub.Listener {
        val down = CopyOnWriteArrayList<String>()
        override fun onUp(nx: String) {}
        override fun onDown(nx: String) { down.add(nx) }
        override fun onMessage(nx: String, text: String) {}
    }
    private fun espera(que: String, f: () -> Boolean) { val t0 = System.nanoTime(); while (!f()) { if (System.nanoTime() - t0 > 10_000_000_000L) fail("no llegó: $que"); Thread.sleep(1) } }
    private var t = 1_000_000L
    private fun hub(id: String, red: CuentaRed, r: Rec = Rec()) = LanHub({ id }, r, pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false, red = red)

    /** El otro teléfono, a mano: contesta cuando la prueba lo dice, así que no hay carreras. */
    private inner class Otro(val s: Socket, val nx: String = "nxbbbbbbbb") {
        val out = DataOutputStream(s.getOutputStream()); val inp = DataInputStream(s.getInputStream())
        init { s.soTimeout = 10_000; manda("""{"h":1,"nx":"$nx"}"""); lee() }
        fun manda(x: String) { val b = x.toByteArray(); out.writeInt(b.size); out.write(b); out.flush() }
        fun lee(): String { val b = ByteArray(inp.readInt()); inp.readFully(b); return String(b) }
    }
    private fun latidos(c: CuentaRed, i: Int) = c.foto()["latido"]?.get(i) ?: 0L // 0 = mandados, 2 = recibidos
    /** Una vuelta del latido; dice si preguntó. Si preguntó y el otro sigue ahí, contesta con esa ida y vuelta. */
    private fun vuelta(a: LanHub, c: CuentaRed, o: Otro, contesta: Boolean = true, ida: Long = 0): Boolean {
        val antes = latidos(c, 0); a.tick(t, 4_000)
        if (latidos(c, 0) == antes) return false
        val p = o.lee(); assertTrue(p.startsWith("{\"h\":0,"), p)
        if (contesta) { val r = latidos(c, 2); t += ida; o.manda("{\"h\":2," + p.substring(7)); espera("su respuesta") { latidos(c, 2) > r && a.quality().single().second >= 0 }; t -= ida }
        return true
    }
    private fun listo(detras: Boolean, abre: Boolean = false): Triple<LanHub, CuentaRed, Pair<Otro, Rec>> { // abre: la conexión la abre este teléfono
        val c = CuentaRed(); val r = Rec(); val a = hub("nxaaaaaaaa", c, r); val puerto = a.start()
        val o = if (!abre) Otro(Socket("127.0.0.1", puerto)) else java.net.ServerSocket(0, 1, java.net.InetAddress.getByName("127.0.0.1")).use { srv -> a.connect("127.0.0.1", srv.localPort); srv.soTimeout = 10_000; Otro(srv.accept()) }
        espera("conexión") { a.isUp(o.nx) }; a.markVerified(o.nx)
        if (detras) { a.setDozing(true); assertEquals("""{"h":3,"z":1}""", o.lee()); espera("aviso contado") { latidos(c, 0) >= 2 } } // saludo y aviso
        return Triple(a, c, o to r)
    }

    // Los dos teléfonos de verdad, con la app detrás y sin mensajes: cuántos marcos por minuto (hoy 60: 105 paquetes con los acuses de la red)
    @Test fun detrasYSinNadaEnCursoLateMuchoMenos() {
        for (fase in listOf(500L, 2_000L, 3_500L)) {
            val c = CuentaRed(); val ra = Rec(); val rb = Rec(); val a = hub("nxaaaaaaaa", c, ra); val b = hub("nxbbbbbbbb", c, rb)
            b.start(); a.connect("127.0.0.1", b.start())
            espera("conexión") { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") }; a.markVerified("nxbbbbbbbb"); b.markVerified("nxaaaaaaaa")
            a.setDozing(true); b.setDozing(true)
            espera("avisos") { a.isDozing("nxbbbbbbbb") && b.isDozing("nxaaaaaaaa") && latidos(c, 0) == 4L && latidos(c, 2) == 2L }
            val base = latidos(c, 0)
            // (los dos saludos se cuentan al mandarlos, no al leerlos) quieto = todo lo mandado se recibió y cada pregunta tiene su respuesta
            fun quieto() = espera("respuestas") { val f = c.foto()["latido"]!!; f[0] == f[2] + 2 && (f[0] - base) % 2 == 0L }
            var peor = 0L
            repeat(60) { // 4 minutos
                t += fase; peor = maxOf(peor, b.quality().single().third); b.tick(t, 4_000); quieto()
                t += 4_000 - fase; peor = maxOf(peor, a.quality().single().third); a.tick(t, 4_000); quieto()
            }
            val porMin = (latidos(c, 0) - base) / 4.0
            println("F-191 (b) 2: desfase $fase ms: $porMin marcos de latido por minuto; lo más callado, $peor ms")
            assertTrue(porMin <= 20.0, "$porMin marcos por minuto (hoy 60)")
            assertTrue(peor <= 12_000L, "sano, nunca más de 12 s callado (la app lo daría por malo): $peor ms")
            assertTrue(ra.down.isEmpty() && rb.down.isEmpty()); a.stop(); b.stop()
        }
    }

    // F-226 (dueño 27-12: «Busca en qué se va esa tercera parte del Wi-Fi»): el diagnóstico dice si el latido va espaciado y, si no, por qué
    @Test fun diceSiVaEspaciadoYPorQueNo() {
        val (a, c, p) = conDormido(false); val (o, _) = p; fun n(k: String) = c.latido()[k] ?: 0L
        vuelta(a, c, o, ida = 500); assertEquals(1L, n("sinmed")); t += 4_000; vuelta(a, c, o); assertEquals(1L, n("esp"))
        t += 1_000; a.send(o.nx, "{}"); o.lee(); t += 3_000; vuelta(a, c, o, ida = 1_500); assertEquals(1L, n("curso")); t += 4_000; vuelta(a, c, o, ida = 40); assertEquals(1L, n("lento"))
        o.manda("""{"h":3,"z":0}"""); espera("despertó") { !a.isDozing(o.nx) }; t += 4_000; vuelta(a, c, o); assertEquals(1L, n("vista"))
        assertEquals(5L, n("v")); assertEquals(5L, n("n")); assertEquals(4L, n("dorm")); assertEquals(4L, n("rn")); assertTrue(n("rt") in 2_000L..4_000L, "ida y vuelta: ${n("rt")}"); o.s.close(); a.stop()
    }
    // F-226: lo de Tor (con proxy o solo para dentro del teléfono) no se contaba: aparte, y no como red local
    @Test fun loDeTorSeCuentaAparte() {
        val c = CuentaRed(); val lo = java.net.InetAddress.getByName("127.0.0.1"); val a = LanHub({ "nxaaaaaaaa" }, Rec(), 4_000L, 30_000L, null, lo, clock = { t }, autoPing = false, red = c)
        val o = Otro(Socket(lo, a.start())); espera("conexión") { a.isUp(o.nx) }; a.markVerified(o.nx); a.tick(t, 4_000); o.lee()
        assertTrue((c.foto()["tor"]?.get(0) ?: 0L) >= 2L, "${c.foto().keys}"); assertNull(c.foto()["latido"]); assertTrue(c.latido().isEmpty()); o.s.close(); a.stop()
    }

    // F-226 (banco con dos teléfonos dormidos, 27-12): con el que contesta en 300-800 ms preguntaban LOS DOS, y salían 33 marcos por minuto en vez de 19.
    // Si el que abrió la conexión ya pregunta, el que espera no pregunta también; si deja de preguntar, se nota igual de pronto
    @Test fun conUnDormidoLentoNoPreguntanLosDos() {
        val (a, c, p) = listo(true); val (o, r) = p; vuelta(a, c, o, ida = 500); var preguntas = 0; var peor = 0L
        fun pregunta() { val x = latidos(c, 2); o.manda("""{"h":0,"ts":$t}"""); assertEquals("""{"h":2,"ts":$t}""", o.lee()); espera("contado") { latidos(c, 2) > x } }
        repeat(37) { pregunta(); repeat(2) { t += if (it == 0) 2_500 else 4_000; peor = maxOf(peor, a.quality().single().third); if (vuelta(a, c, o, ida = 300L + 100 * (preguntas % 6))) preguntas++ }; t += 1_500; peor = maxOf(peor, a.quality().single().third) } // 5 minutos: él, cada 8 s
        println("F-226: contesta en 300-800 ms y ya pregunta él: $preguntas preguntas de más en 5 min; lo más callado, $peor ms"); assertTrue(preguntas <= 12, "$preguntas preguntas de más en 5 min"); assertTrue(peor <= 12_000L)
        // deja de preguntar pero sigue ahí (se durmió del todo): se le pregunta antes de los 12 s; y si se fue, malo a los 12 s y cerrado a los 30, como siempre
        pregunta(); val seFue = t; var primera = -1L; var malo = -1L; t -= 1_500
        while (r.down.isEmpty()) { t += 4_000; if (vuelta(a, c, o, contesta = false) && primera < 0) primera = t - seFue; if (malo < 0 && a.idleApp(o.nx) > 12_000L) malo = t - seFue; if (t - seFue > 11 * 60_000L) fail("no se cierra") }
        assertTrue(primera in 1..12_000L, "primera pregunta a los $primera ms"); assertTrue(malo in 12_000L..16_000L, "malo a los $malo ms"); println("F-226: se va: se le pregunta a los $primera ms, malo a los $malo, cerrado a los ${t - seFue}"); o.s.close(); a.stop()
    }

    // El contacto se va del Wi-Fi: a la vista (hoy) y detrás, con la misma vuelta; se vaya cuando se vaya, detrás no se nota más tarde
    // F-38 (dueño 27-12): por la red de Wi-Fi Aware, el mismo latido espaciado
    @Test fun porWifiAwareTambienSeEspacia() {
        val c = CuentaRed(); val a = hub("nxaaaaaaaa", c, Rec()); val b = hub("nxbbbbbbbb", c, Rec()); a.start(); val p = b.start()
        a.connectPor(java.net.InetAddress.getByName("127.0.0.1"), p, {}) { _, _ -> }
        espera("conexión") { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") }; a.markVerified("nxbbbbbbbb"); b.markVerified("nxaaaaaaaa")
        a.setDozing(true); b.setDozing(true); espera("avisos") { a.isDozing("nxbbbbbbbb") && b.isDozing("nxaaaaaaaa") && latidos(c, 0) == 4L && latidos(c, 2) == 2L }
        val base = latidos(c, 0)
        fun quieto() = espera("respuestas") { val f = c.foto()["latido"]!!; f[0] == f[2] + 2 && (f[0] - base) % 2 == 0L }
        repeat(60) { t += 2_000; b.tick(t, 4_000); quieto(); t += 2_000; a.tick(t, 4_000); quieto() } // 4 minutos
        val porMin = (latidos(c, 0) - base) / 4.0; assertTrue(porMin <= 20.0, "$porMin marcos por minuto"); assertTrue(a.isUp("nxbbbbbbbb")); a.stop(); b.stop()
    }
    @Test fun siSeVaSeNotaIgualDePronto() = siSeVa(abre = false)
    @Test fun siSeVaYLaAbrioEsteTelefonoSeNotaIgualDePronto() = siSeVa(abre = true)
    @Test fun siSeVaUnDormidoQueContestaTardeSeNotaIgualDePronto() { siSeVa(abre = false, ida = 700); siSeVa(abre = true, ida = 700) }

    // F-210: el Wi-Fi de un teléfono dormido guarda lo que le llega y contesta tarde (S23, 26-12: 376, 471, 719, 917 ms). Con más de 250 ms el
    // latido dejaba de espaciarse y volvía a los 4 s: el teléfono que más dormía era al que más se le preguntaba
    @Test fun elQueContestaTardePorDormirTambienSeEspacia() {
        for (abre in listOf(false, true)) {
            val (a, c, p) = listo(true, abre); val (o, r) = p; var preguntas = 0; var peor = 0L; var app = 0L; var i = 0
            val idas = longArrayOf(376, 52, 471, 280, 719, 324, 917, 125)
            repeat(75) { t += 4_000; peor = maxOf(peor, a.quality().single().third); app = maxOf(app, a.idleApp(o.nx)); if (vuelta(a, c, o, ida = idas[i % idas.size])) { preguntas++; i++ } } // 5 minutos
            println("F-210: contesta en 52-917 ms, ${if (abre) "la abrió este" else "la abrió el otro"}: $preguntas preguntas en 5 min; lo más callado, $peor ms (la app ve $app)")
            assertTrue(preguntas <= 40, "$preguntas preguntas en 5 min (sin espaciar, 75)")
            assertTrue(peor <= 12_000L && app <= 4_000L, "sano: ni callado de más ni mala señal en la app: $peor, $app")
            assertTrue(r.down.isEmpty()); o.s.close(); a.stop()
        }
    }
    // Una sola respuesta de más de 1 s basta para volver a medir cada 4 s (no se espera a que suba la media)
    @Test fun unaRespuestaMuyLentaSeMideCadaVuelta() {
        val (a, c, p) = listo(true); val (o, _) = p; vuelta(a, c, o, ida = 50); t += 12_000; assertTrue(vuelta(a, c, o, ida = 1_500))
        repeat(3) { t += 4_000; assertTrue(vuelta(a, c, o, ida = 1_500), "vuelta ${it + 1}") }
        o.s.close(); a.stop()
    }
    // F-210 (el teléfono dormido): este a la vista y el otro con la app detrás, sin nada en curso. Cada pregunta despierta al que duerme
    private fun conDormido(abre: Boolean) = listo(false, abre).also { (a, _, p) -> p.first.manda("""{"h":3,"z":1}"""); espera("aviso") { a.isDozing(p.first.nx) } }
    @Test fun alQueDuermeSeLeDespiertaLaMitad() {
        for (abre in listOf(false, true)) for (idas in listOf(longArrayOf(40, 90), longArrayOf(376, 52, 471, 280, 719, 324, 917, 125))) {
            t = 1_000_000L; val (a, c, p) = conDormido(abre); val (o, r) = p; var preguntas = 0; var peor = 0L; var app = 0L
            repeat(75) { t += 4_000; peor = maxOf(peor, a.quality().single().third); app = maxOf(app, a.idleApp(o.nx)); if (vuelta(a, c, o, ida = idas[preguntas % idas.size])) preguntas++ } // 5 minutos
            println("F-210: a la vista con uno que duerme (contesta en ${idas.min()}-${idas.max()} ms): $preguntas veces despierto en 5 min; lo más callado, $peor ms (la app ve $app)")
            assertTrue(preguntas <= 40, "$preguntas veces en 5 min (antes 75)")
            assertTrue(peor <= 8_000L && app <= 4_000L, "sano: ni callado de más ni mala señal en la app: $peor, $app")
            assertTrue(r.down.isEmpty()); o.s.close(); a.stop()
        }
    }
    @Test fun siElQueDuermeSeVaSeNotaIgualDePronto() {
        for (abre in listOf(false, true)) for (vueltas in 1..9) {
            fun malo(duerme: Boolean): Long {
                t = 1_000_000L; val (a, c, p) = if (duerme) conDormido(abre) else listo(false, abre); val (o, _) = p
                vuelta(a, c, o, ida = 700); repeat(vueltas) { t += 4_000; vuelta(a, c, o, ida = 700) }; val seFue = t
                while (a.idleApp(o.nx) <= 12_000L) { t += 1_000; if ((t - seFue) % 4_000L == 0L) vuelta(a, c, o, contesta = false); if (t - seFue > 60_000) fail("no se nota") }
                o.s.close(); a.stop(); return t - seFue
            }
            val hoy = malo(false); val ahora = malo(true); assertTrue(ahora <= hoy, "tras $vueltas vueltas la app lo nota más tarde: $hoy → $ahora")
        }
    }
    @Test fun conElQueDuermeYAlgoEnCursoCadaVuelta() {
        val (a, c, p) = conDormido(false); val (o, _) = p; vuelta(a, c, o); t += 1_000; assertTrue(a.send(o.nx, """{"type":"x"}""")); o.lee()
        t += 3_000; assertTrue(vuelta(a, c, o, contesta = false), "mandado y sin oír nada después"); t += 4_000; assertTrue(vuelta(a, c, o))
        o.manda("""{"h":3,"z":0}"""); espera("despertó") { !a.isDozing(o.nx) }; repeat(3) { t += 4_000; assertTrue(vuelta(a, c, o), "despierto: como siempre") }
        o.s.close(); a.stop()
    }
    private fun siSeVa(abre: Boolean, ida: Long = 0) {
        for (vueltas in 1..9) {
            val tiempos = listOf(false, true).map { detras ->
                t = 1_000_000L; val (a, c, p) = listo(detras, abre); val (o, r) = p
                vuelta(a, c, o, ida = ida); repeat(vueltas) { t += 4_000; vuelta(a, c, o, ida = ida) }
                val seFue = t; var malo = -1L; var cae = -1L
                while (cae < 0) {
                    t += 1_000
                    if (malo < 0 && a.quality().single().third > 12_000L) malo = t - seFue
                    if ((t - seFue) % 4_000L == 0L) {
                        vuelta(a, c, o, contesta = false)
                        if (a.quality().isEmpty()) espera("aviso del cierre") { r.down.isNotEmpty() } // al cerrar, el hilo que lee puede quitarla antes que tick y avisar un instante después (rojo de rev/f2fff36)
                        if (r.down.isNotEmpty()) cae = t - seFue
                    }
                    if (t - seFue > 11 * 60_000L) fail("no se cierra")
                }
                o.s.close(); a.stop(); malo to cae
            }
            val (hoy, ahora) = tiempos
            println("F-191 (b) 2: ${if (abre) "la abrió este" else "la abrió el otro"}: se va tras $vueltas vueltas: malo a los ${hoy.first / 1000} s → ${ahora.first / 1000} s; cerrado a los ${hoy.second / 1000} s → ${ahora.second / 1000} s")
            assertTrue(ahora.first <= hoy.first, "la app lo nota más tarde: $tiempos")
            assertTrue(ahora.second <= hoy.second, "se cierra más tarde: $tiempos")
        }
    }

    // Una versión vieja: pregunta cada 4 s y corta a los 30 s sin oír nada. Se le contesta siempre, y con oírla basta: casi no se le pregunta
    @Test fun conUnaVersionViejaSigueConectado() {
        val (a, c, p) = listo(true); val (o, r) = p; vuelta(a, c, o); var preguntas = 0
        repeat(75) { // 5 minutos
            t += 2_000; val x = latidos(c, 2); o.manda("""{"h":0,"ts":$t}"""); assertEquals("""{"h":2,"ts":$t}""", o.lee(), "se le contesta en el acto")
            espera("contado") { latidos(c, 2) > x }
            t += 2_000; if (vuelta(a, c, o)) preguntas++
        }
        assertTrue(r.down.isEmpty() && a.isUp(o.nx))
        assertTrue(preguntas in 1..15, "$preguntas preguntas en 5 min (hoy 75)")
        o.s.close(); a.stop()
    }

    // Con algo en curso, como hoy: cada vuelta
    @Test fun conAlgoEnCursoLateComoHoy() {
        val (a, c, p) = listo(true); val (o, _) = p
        assertTrue(vuelta(a, c, o), "sin medida aún: se pregunta")
        t += 4_000; assertFalse(vuelta(a, c, o), "sano y sin nada en curso: se espera")
        t += 1_000; assertTrue(a.send(o.nx, """{"type":"x"}""")); o.lee()
        t += 3_000; assertTrue(vuelta(a, c, o, contesta = false), "mandado y sin oír nada después: se pregunta ya")
        t += 4_000; assertTrue(vuelta(a, c, o), "y otra vez hasta oírlo")
        repeat(8) { t += 4_000; vuelta(a, c, o, ida = 3_000) }
        t += 4_000; assertTrue(vuelta(a, c, o), "señal lenta: se mide cada vuelta")
        o.s.close(); a.stop()
    }

    // Lectura en frío: la app da por «intermedio» un Wi-Fi con más de 5 s sin oír (calidad.js). Callado porque se espació no es callado porque
    // falla: sano, la app ve lo de siempre (≤ 4 s); si no contesta la pregunta, o hay algo mandado sin respuesta, ve el silencio de verdad
    @Test fun elSilencioEsperadoNoEsMalaSenal() {
        val (a, c, p) = listo(true); val (o, _) = p; vuelta(a, c, o)
        t += 7_900; assertEquals(4_000L, a.idleApp(o.nx), "espaciado y sano"); assertEquals(7_900L, a.quality().single().third)
        t += 100; assertTrue(vuelta(a, c, o, contesta = false)); t += 900; assertEquals(4_000L, a.idleApp(o.nx), "recién preguntado")
        t += 200; assertEquals(9_100L, a.idleApp(o.nx), "no contesta: el silencio de verdad")
        o.s.close(); a.stop()
        t = 1_000_000L; val (b, d, q) = listo(true); val (u, _) = q; vuelta(b, d, u)
        t += 1_000; b.send(u.nx, "{}"); t += 5_500; assertEquals(6_500L, b.idleApp(u.nx), "algo mandado sin respuesta: de verdad")
        u.s.close(); b.stop()
        t = 1_000_000L; val (v, e, w) = listo(false); val (x, _) = w; vuelta(v, e, x)
        t += 6_000; assertEquals(6_000L, v.idleApp(x.nx), "a la vista, como hoy"); x.s.close(); v.stop()
    }

    // Al volver a la app se pregunta en el acto (no se espera a la vuelta siguiente), y a la vista late como hoy
    @Test fun alVolverALaAppSePreguntaYa() {
        val (a, c, p) = listo(true); val (o, _) = p; vuelta(a, c, o); t += 5_000
        a.setDozing(false); assertEquals("""{"h":3,"z":0}""", o.lee()); assertTrue(o.lee().startsWith("{\"h\":0,"), "pregunta al volver")
        espera("contado") { latidos(c, 0) >= 5 }
        repeat(3) { t += 4_000; assertTrue(vuelta(a, c, o), "a la vista, cada vuelta") }
        o.s.close(); a.stop()
    }
}
