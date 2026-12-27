import com.nexo.ble.LanHub
import java.net.Socket
import java.io.DataOutputStream
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

// F1 E4 (#28/#36, B35 20-12; docs/diseños_grandes/F1_oir_al_otro.md «E4»): el teléfono con la pantalla apagada deja de latir
// (Thread.sleep sin WakeLock) y el otro lo cortaba a los 31 s («silencio_31_s») → EOF del dormido al despertar.
// R1–R6 del diseño, con reloj falso. ROJA ANTES: hoy R1, R5 y R6 fallan.
class LanHubDozeTest {
    class Rec : LanHub.Listener {
        val up = CopyOnWriteArrayList<String>(); val down = CopyOnWriteArrayList<String>()
        override fun onUp(nx: String) { up.add(nx) }
        override fun onDown(nx: String) { down.add(nx) }
        override fun onMessage(nx: String, text: String) {}
    }
    private fun waitFor(ms: Long = 5000, f: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (System.currentTimeMillis() - t0 < ms) { if (f()) return true; Thread.sleep(10) }; return f() }
    private fun frame(out: DataOutputStream, s: String) { val b = s.toByteArray(); out.writeInt(b.size); out.write(b); out.flush() }
    private fun peer(port: Int, nx: String): Pair<Socket, DataOutputStream> {
        val s = Socket("127.0.0.1", port); val out = DataOutputStream(s.getOutputStream()); frame(out, """{"h":1,"nx":"$nx"}"""); return s to out
    }
    private fun hub(r: Rec, clock: () -> Long) = LanHub({ "nxaaaaaaaa" }, r, pingMs = 4_000L, deadMs = 30_000L, clock = clock, autoPing = false)

    // R1: el par avisa que se duerme (h:3 z:1) y calla 31 s → NO se corta (hoy: «silencio 31 s»)
    @Test fun r1DormidoAvisadoNoSeCortaA31s() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(out, """{"h":3,"z":1}"""); Thread.sleep(200)
        t += 31_000; a.tick(t, 4_000)
        assertTrue(a.isUp("nxbbbbbbbb") && ra.down.isEmpty(), "dormido avisado: plazo largo, no se corta")
        s.close(); a.stop()
    }

    // R2: dormido avisado pero 10 min + 1 s sin nada → se corta (tope duro)
    @Test fun r2DormidoAvisadoTopeDiezMinutos() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(out, """{"h":3,"z":1}"""); Thread.sleep(200)
        t += 10 * 60_000L + 1_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "pasado el tope de 10 min se corta")
        s.close(); a.stop()
    }

    // R3: sin aviso, conducta de hoy (31 s → se corta)
    @Test fun r3SinAvisoSeCortaComoHoy() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, _) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        t += 31_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "sin aviso: 31 s y se corta")
        s.close(); a.stop()
    }

    // R4: aviso de una conexión AÚN SIN COMPROBAR no alarga nada (un extraño de la red no retiene sockets)
    @Test fun r4AvisoSinComprobarSeIgnora() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxcccccccc")
        assertTrue(waitFor { a.isUp("nxcccccccc") })
        frame(out, """{"h":3,"z":1}"""); Thread.sleep(200)
        t += 31_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxcccccccc") }, "sin comprobar: el aviso no cuenta")
        s.close(); a.stop()
    }

    // R4b: z:0 (despertó) devuelve el plazo normal
    @Test fun r4bDespiertoVuelveAlPlazoNormal() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(out, """{"h":3,"z":1}"""); frame(out, """{"h":3,"z":0}"""); Thread.sleep(200)
        t += 31_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "despierto: plazo de 30 s")
        s.close(); a.stop()
    }

    // R5: un marco grande que llega a trozos durante 40 s cuenta como vida (hoy lastRx solo avanza al terminarlo)
    @Test fun r5MarcoGrandeATrozosEsVida() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        val len = 1_000_000; out.writeInt(len)
        val part = ByteArray(100_000) { 'x'.code.toByte() }
        repeat(9) { out.write(part); out.flush(); Thread.sleep(100); t += 4_500; a.tick(t, 4_500) } // 40,5 s con bytes llegando
        assertTrue(a.isUp("nxbbbbbbbb") && ra.down.isEmpty(), "bytes llegando: no es silencio")
        s.close(); a.stop()
    }

    // R6: una escritura grande atascada (el otro no lee) no bloquea el latido: el tick vuelve y vigila las demás conexiones
    @Test fun r6EscrituraAtascadaNoBloqueaElTick() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val pa = a.start()
        val (s1, o1) = peer(pa, "nxbbbbbbbb"); val (s2, _) = peer(pa, "nxdddddddd")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") && a.isUp("nxdddddddd") }); a.markVerified("nxbbbbbbbb"); a.markVerified("nxdddddddd")
        frame(o1, """{"h":3,"z":1}"""); Thread.sleep(200) // b dormido avisado: no se corta y el tick le intenta el ping
        Thread({ a.send("nxbbbbbbbb", "y".repeat(16_000_000)) }, "atasco").apply { isDaemon = true }.start() // s1 nunca lee
        Thread.sleep(500)
        t += 31_000
        val done = java.util.concurrent.CountDownLatch(1)
        Thread({ a.tick(t, 4_000); done.countDown() }, "tick").apply { isDaemon = true }.start()
        assertTrue(done.await(2, java.util.concurrent.TimeUnit.SECONDS), "el tick no se queda esperando la escritura grande")
        assertTrue(waitFor { ra.down.contains("nxdddddddd") }, "la conexión muda de al lado se vigila igual")
        s1.close(); s2.close(); a.stop()
    }

    // R2b (e3 del validador): z:1 repetido cada 5 min sin otro byte no reinicia el tope → cae a los 10 min del último byte real
    @Test fun r2bAvisoRepetidoNoAlargaElTope() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(out, """{"h":3,"z":1}"""); Thread.sleep(200)
        t += 5 * 60_000L; frame(out, """{"h":3,"z":1}"""); Thread.sleep(200); a.tick(t, 4_000)
        assertTrue(a.isUp("nxbbbbbbbb"), "a los 5 min sigue")
        t += 5 * 60_000L + 1_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "10 min sin byte real: cae aunque repita el aviso")
        s.close(); a.stop()
    }

    // R2c (condición 2 de la revisora): el «dormido» es del SOCKET: al reconectar el mismo par por otro socket, plazo normal
    @Test fun r2cDormidoNoPasaAOtroSocket() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val pa = a.start()
        val (s1, o1) = peer(pa, "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(o1, """{"h":3,"z":1}"""); Thread.sleep(200)
        s1.close(); assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") })
        val (s2, _) = peer(pa, "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb"); ra.down.clear()
        t += 31_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "socket nuevo sin aviso: 31 s y cae")
        s2.close(); a.stop()
    }

    // R7 (F-26): dormido avisado y callado > 30 s: no es camino listo (lo nuevo sale por BT/NET), pero al pedirlo se le manda un latido y, si
    // contesta, vuelve a serlo. Oculto pero contestando: listo y con su calidad de verdad (recibe con la app oculta, F-69)
    @Test fun r7DormidoCalladoNoEsCaminoListoYElQueContestaSi() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb"); val inp = java.io.DataInputStream(s.getInputStream())
        fun lee(): String { val b = ByteArray(inp.readInt()); inp.readFully(b); return String(b) }
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb"); lee() // su saludo
        frame(out, """{"h":2,"ts":${t - 20}}"""); frame(out, """{"h":3,"z":1}"""); Thread.sleep(200)
        val q = a.quality().single { it.first == "nxbbbbbbbb" }
        assertEquals(20L, q.second); assertEquals(0L, q.third, "calidad medida, no inventada")
        assertTrue(a.isReady("nxbbbbbbbb"), "oculto pero contesta: camino")
        t += 31_000
        assertEquals(31_000L, a.quality().single { it.first == "nxbbbbbbbb" }.third, "callado: la app lo ve")
        assertFalse(a.isReady("nxbbbbbbbb"), "callado: la bandeja nativa no lo elige")
        s.soTimeout = 3_000; val p = lee(); assertTrue(p.startsWith("{\"h\":0,"), "y se le pregunta: $p")
        frame(out, "{\"h\":2," + p.substring(7)); assertTrue(waitFor { a.isReady("nxbbbbbbbb") }, "contestó: vuelve a ser camino")
        // lo que contesta al despertar no cuenta como mala señal
        frame(out, """{"h":2,"ts":${t - 200_000}}"""); Thread.sleep(200)
        assertTrue(a.quality().single { it.first == "nxbbbbbbbb" }.second < 1_000L)
        s.close(); a.stop()
    }

    // R10 (F-26): dormido con una escritura atascada: a los 30 s se suelta (el hilo que escribe manda también a los demás)
    @Test fun r10DormidoConEscrituraAtascadaCaeALos30s() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb") // nunca lee
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(out, """{"h":3,"z":1}"""); Thread.sleep(200)
        val fin = java.util.concurrent.CountDownLatch(1)
        Thread({ a.send("nxbbbbbbbb", "y".repeat(16_000_000)); fin.countDown() }, "atasco").apply { isDaemon = true }.start()
        Thread.sleep(500); repeat(8) { t += 4_000; a.tick(t, 4_000) }
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "no espera 10 min"); assertTrue(fin.await(3, java.util.concurrent.TimeUnit.SECONDS), "el hilo queda libre")
        s.close(); a.stop()
    }

    // R11 (F-26): el dormido perdió el Wi-Fi sin despedirse y vuelve con otra dirección: su conexión nueva entra aunque a igualdad mandara la mía
    @Test fun r11ElDormidoVuelveConOtraDireccion() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }; val pa = a.start()
        val (s1, o1) = peer(pa, "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(o1, """{"h":3,"z":1}"""); assertTrue(waitFor { a.isDozing("nxbbbbbbbb") })
        t += 31_000
        val (s2, _) = peer(pa, "nxbbbbbbbb")
        assertTrue(waitFor { !a.isDozing("nxbbbbbbbb") && a.isUp("nxbbbbbbbb") }, "entra la nueva")
        assertFalse(a.isVerified("nxbbbbbbbb"), "y se comprueba otra vez")
        s1.close(); s2.close(); a.stop()
    }

    // R9 (F-26): el servicio sin la app avisa él solo a quien conecta (allí nadie comprueba conexiones)
    @Test fun r9SinLaAppAvisaAlConectar() {
        var t = 1_000_000L
        val a = LanHub({ "nxaaaaaaaa" }, Rec(), pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false, siempreDuerme = true)
        val rb = Rec(); val b = LanHub({ "nxbbbbbbbb" }, rb, pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false)
        b.start(); b.connect("127.0.0.1", a.start())
        assertTrue(waitFor { b.isUp("nxaaaaaaaa") }); Thread.sleep(300); b.markVerified("nxaaaaaaaa")
        t += 31_000; b.tick(t, 4_000)
        assertTrue(b.isUp("nxaaaaaaaa") && rb.down.isEmpty(), "su teléfono dormido no se corta a los 31 s")
        b.stop(); a.stop()
    }

    // R8 (condición 4 de la revisora): aunque tryLock falle vuelta tras vuelta (escritura atascada), el plazo de ESA conexión se vigila
    @Test fun r8EscrituraAtascadaSinRespuestaCae() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, _) = peer(a.start(), "nxbbbbbbbb") // nunca lee ni contesta
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        Thread({ a.send("nxbbbbbbbb", "y".repeat(16_000_000)) }, "atasco").apply { isDaemon = true }.start()
        Thread.sleep(500)
        val done = java.util.concurrent.CountDownLatch(1)
        Thread({ repeat(8) { t += 4_000; a.tick(t, 4_000) }; done.countDown() }, "tick").apply { isDaemon = true }.start()
        assertTrue(done.await(3, java.util.concurrent.TimeUnit.SECONDS), "ningún tick se queda esperando")
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "32 s sin nada: cae aunque el ping nunca saliera")
        s.close(); a.stop()
    }

    // F-26: con la app cerrada su nativo manda ✓✓ y contesta el latido: sigue dormido (si no, otra vez el corte a los 31 s); lo despierta su z:0
    @Test fun raLoQueMandaDormidoNoQuitaElPlazoLargo() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        frame(out, """{"h":3,"z":1}"""); frame(out, """{"h":0,"ts":1}"""); frame(out, """{"type":"ack","msgId":"m1"}"""); Thread.sleep(200)
        assertTrue(a.isDozing("nxbbbbbbbb"))
        t += 31_000; a.tick(t, 4_000); assertTrue(a.isUp("nxbbbbbbbb") && ra.down.isEmpty(), "no se corta a los 31 s")
        frame(out, """{"h":3,"z":0}"""); assertTrue(waitFor { !a.isDozing("nxbbbbbbbb") })
        t += 31_000; a.tick(t, 4_000); assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "despierto: plazo de siempre")
        s.close(); a.stop()
    }

    // CAMBIOS (b): carrera al arrancar en 2.º plano: su z:1 llega ANTES de que lo comprobemos → cuenta al comprobarlo (no se pierde)
    @Test fun rbAvisoAntesDeComprobarCuentaAlComprobar() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val (s, out) = peer(a.start(), "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") })
        frame(out, """{"h":3,"z":1}"""); Thread.sleep(200)
        a.markVerified("nxbbbbbbbb")
        t += 31_000; a.tick(t, 4_000)
        assertTrue(a.isUp("nxbbbbbbbb") && ra.down.isEmpty(), "comprobado después del aviso: plazo largo")
        s.close(); a.stop()
    }

    // F-26: abrir y ocultar la app muy deprisa: al otro le queda el último estado
    @Test fun rcAbrirYOcultarDeprisaQuedaElUltimo() {
        val a = LanHub({ "nxaaaaaaaa" }, Rec(), autoPing = false); val b = LanHub({ "nxbbbbbbbb" }, Rec(), autoPing = false)
        b.start(); b.connect("127.0.0.1", a.start())
        assertTrue(waitFor { b.isUp("nxaaaaaaaa") && a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb"); b.markVerified("nxaaaaaaaa")
        repeat(20) { a.setDozing(true); a.setDozing(false) }; a.setDozing(true)
        Thread.sleep(400); assertTrue(b.isDozing("nxaaaaaaaa"))
        a.setDozing(false); assertTrue(waitFor { !b.isDozing("nxaaaaaaaa") })
        b.stop(); a.stop()
    }

    // CAMBIOS 2.ª (2): el pendiente es del socket: si ese socket se cierra sin comprobar, el socket nuevo del mismo par no lo hereda
    @Test fun rdPendienteNoPasaAOtroSocket() {
        var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }
        val pa = a.start()
        val (s1, o1) = peer(pa, "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") })
        frame(o1, """{"h":3,"z":1}"""); Thread.sleep(200)
        s1.close(); assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") })
        val (s2, _) = peer(pa, "nxbbbbbbbb")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb"); ra.down.clear()
        assertFalse(a.isDozing("nxbbbbbbbb"))
        t += 31_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "socket nuevo sin aviso: 31 s y cae")
        s2.close(); a.stop()
    }

    // R12 (llamada 27-12): perdió el Wi-Fi sin que aquí se supiera (no iba dormido) y vuelve él: si la vieja lleva 3 latidos callada, la nueva
    // entra ya, no a los 30 s. Con la vieja sana, a igualdad sigue mandando la que abrí yo
    @Test fun r12MudoQueVuelveEntraSinEsperarElCierre() {
        val otro = java.net.ServerSocket(0); var t = 1_000_000L; val ra = Rec(); val a = hub(ra) { t }; val puerto = a.start()
        a.connect("127.0.0.1", otro.localPort); val vieja = otro.accept(); frame(DataOutputStream(vieja.getOutputStream()), """{"h":1,"nx":"nxbbbbbbbb"}""")
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") }); a.markVerified("nxbbbbbbbb")
        t += 9_000; val (s1, _) = peer(puerto, "nxbbbbbbbb"); Thread.sleep(300)
        assertEquals(1, ra.up.size, "la vieja aún puede estar sana: se queda")
        t += 4_000; val (s2, _) = peer(puerto, "nxbbbbbbbb")
        assertTrue(waitFor { ra.up.size == 2 }, "13 s callada: entra la nueva"); assertFalse(a.isVerified("nxbbbbbbbb"), "y se comprueba de nuevo")
        listOf(s1, s2, vieja).forEach { it.close() }; otro.close(); a.stop()
    }
}
