import com.nexo.ble.LanHub
import java.net.Socket
import java.io.DataOutputStream
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.CountDownLatch
import kotlin.test.*

class LanHubTest {
    class Rec : LanHub.Listener {
        val up = CopyOnWriteArrayList<String>(); val down = CopyOnWriteArrayList<String>(); val msgs = CopyOnWriteArrayList<Pair<String, String>>()
        override fun onUp(nx: String) { up.add(nx) }
        override fun onDown(nx: String) { down.add(nx) }
        override fun onMessage(nx: String, text: String) { msgs.add(nx to text) }
    }
    private fun waitFor(ms: Long = 5000, f: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (System.currentTimeMillis() - t0 < ms) { if (f()) return true; Thread.sleep(10) }; return f() }

    @Test fun conectaSaludaYMandaEnLosDosSentidos() {
        val ra = Rec(); val rb = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra); val b = LanHub({ "nxbbbbbbbb" }, rb)
        a.start(); val pb = b.start()
        a.connect("127.0.0.1", pb)
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
        assertEquals(listOf("nxbbbbbbbb"), ra.up); assertEquals(listOf("nxaaaaaaaa"), rb.up)
        assertTrue(a.send("nxbbbbbbbb", """{"v":1,"t":"x","d":"hola ñ €"}"""))
        assertTrue(b.send("nxaaaaaaaa", "respuesta"))
        assertTrue(waitFor { rb.msgs.size == 1 && ra.msgs.size == 1 })
        assertEquals("nxaaaaaaaa" to """{"v":1,"t":"x","d":"hola ñ €"}""", rb.msgs[0])
        assertEquals("nxbbbbbbbb" to "respuesta", ra.msgs[0])
        a.stop(); b.stop()
    }

    @Test fun mensajesGrandesYMuchosEnOrden() {
        val ra = Rec(); val rb = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra); val b = LanHub({ "nxbbbbbbbb" }, rb)
        a.start(); a.connect("127.0.0.1", b.start())
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
        b.markVerified("nxaaaaaaaa") // auditoría 23-11 (T-D2): los marcos grandes, solo de una conexión ya comprobada por la app
        val big = "B".repeat(8_000_000)
        val t0 = System.currentTimeMillis()
        assertTrue(a.send("nxbbbbbbbb", big))
        repeat(500) { assertTrue(a.send("nxbbbbbbbb", "m$it")) }
        assertTrue(waitFor(20000) { rb.msgs.size == 501 })
        println("8 MB + 500 mensajes por Wi-Fi (local) en ${System.currentTimeMillis() - t0} ms")
        assertEquals(big, rb.msgs[0].second)
        assertEquals((0 until 500).map { "m$it" }, rb.msgs.drop(1).map { it.second })
        a.stop(); b.stop()
    }

    @Test fun conexionSimultaneaQuedaUna() {
        repeat(5) {
            val ra = Rec(); val rb = Rec()
            val a = LanHub({ "nxaaaaaaaa" }, ra); val b = LanHub({ "nxbbbbbbbb" }, rb)
            val pa = a.start(); val pb = b.start()
            a.connect("127.0.0.1", pb); b.connect("127.0.0.1", pa)
            assertTrue(waitFor { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
            Thread.sleep(300)
            // Sigue habiendo una conexión que funciona en los dos sentidos
            assertTrue(a.send("nxbbbbbbbb", "x$it")); assertTrue(b.send("nxaaaaaaaa", "y$it"))
            assertTrue(waitFor { rb.msgs.any { m -> m.second == "x$it" } && ra.msgs.any { m -> m.second == "y$it" } }, "intento $it")
            assertTrue(a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa"))
            a.stop(); b.stop()
        }
    }

    @Test fun caidaAvisaYEnviarDevuelveFalse() {
        val ra = Rec(); val rb = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra); val b = LanHub({ "nxbbbbbbbb" }, rb)
        a.start(); a.connect("127.0.0.1", b.start())
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") })
        b.stop()
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") }, "A se entera de que B se fue")
        assertFalse(a.send("nxbbbbbbbb", "nadie"))
        a.stop()
    }

    @Test fun cerrarUnContactoAvisaALosDos() {
        val ra = Rec(); val rb = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra); val b = LanHub({ "nxbbbbbbbb" }, rb)
        a.start(); a.connect("127.0.0.1", b.start())
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
        a.close("nxbbbbbbbb")
        assertTrue(waitFor { ra.down.contains("nxbbbbbbbb") && rb.down.contains("nxaaaaaaaa") })
        assertFalse(a.isUp("nxbbbbbbbb"))
        a.stop(); b.stop()
    }

    // La app en segundo plano no manda nada: el latido nativo mantiene la conexión y mide la calidad
    @Test fun latidoNativoMantieneLaConexionSinMensajesDeLaApp() {
        val ra = Rec(); val rb = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra, pingMs = 100, deadMs = 600); val b = LanHub({ "nxbbbbbbbb" }, rb, pingMs = 100, deadMs = 600)
        a.start(); a.connect("127.0.0.1", b.start())
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
        Thread.sleep(2500) // 4 veces el tiempo de corte, sin ningún mensaje de la app
        assertTrue(a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa"), "sigue conectado")
        assertTrue(ra.down.isEmpty() && rb.down.isEmpty())
        assertTrue(ra.msgs.isEmpty() && rb.msgs.isEmpty(), "los latidos no llegan a la app")
        val q = a.quality().single()
        println("calidad: ${q.first} ida y vuelta ${q.second} ms, sin recibir ${q.third} ms")
        assertEquals("nxbbbbbbbb", q.first); assertTrue(q.second in 0..200); assertTrue(q.third < 600)
        a.stop(); b.stop()
    }

    // El otro deja de contestar sin cerrar (Wi-Fi perdido): se detecta por el latido
    @Test fun otroMudoSeDetecta() {
        val ra = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra, pingMs = 100, deadMs = 600)
        val pa = a.start()
        val s = Socket("127.0.0.1", pa)
        val out = DataOutputStream(s.getOutputStream()); val h = """{"h":1,"nx":"nxcccccccc"}""".toByteArray(); out.writeInt(h.size); out.write(h); out.flush()
        assertTrue(waitFor { a.isUp("nxcccccccc") })
        assertTrue(waitFor(3000) { ra.down.contains("nxcccccccc") }, "detectado sin respuesta")
        s.close(); a.stop()
    }

    // Ronda 2772 (pantalla apagada): el teléfono durmió más que el tiempo de corte (el hilo del latido no corrió, el reloj
    // sí). Al despertar no cierra un enlace sano sin preguntar: manda un ping y, si el otro contesta, sigue
    @Test fun alDespertarPreguntaAntesDeCerrar() {
        var t = 1_000_000L
        val ra = Rec(); val rb = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra, pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false)
        val b = LanHub({ "nxbbbbbbbb" }, rb, pingMs = 4_000L, deadMs = 30_000L, autoPing = false)
        a.start(); a.connect("127.0.0.1", b.start())
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
        t += 60_000 // A durmió 60 s sin recibir nada
        a.tick(t, 60_000)
        assertTrue(a.isUp("nxbbbbbbbb"), "no cierra sin preguntar")
        assertTrue(waitFor { a.quality().single().third < 1000 }, "el otro contesta al ping")
        t += 4_000; a.tick(t, 4_000)
        assertTrue(a.isUp("nxbbbbbbbb") && ra.down.isEmpty(), "sigue conectado")
        a.stop(); b.stop()
    }

    // Ronda 2772: al despertar, si el otro no contesta dentro del margen, se cierra
    @Test fun alDespertarSiNoContestaCierra() {
        var t = 1_000_000L
        val ra = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra, pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false)
        val pa = a.start()
        val s = Socket("127.0.0.1", pa) // saluda y no contesta nada más
        val out = DataOutputStream(s.getOutputStream()); val h = """{"h":1,"nx":"nxcccccccc"}""".toByteArray(); out.writeInt(h.size); out.write(h); out.flush()
        assertTrue(waitFor { a.isUp("nxcccccccc") })
        t += 60_000; a.tick(t, 60_000)
        assertTrue(a.isUp("nxcccccccc"), "primero pregunta")
        t += 4_000; a.tick(t, 4_000)
        assertTrue(a.isUp("nxcccccccc"), "dentro del margen sigue")
        t += 5_000; a.tick(t, 4_000)
        assertTrue(waitFor { ra.down.contains("nxcccccccc") }, "sin respuesta tras el margen: se cierra")
        s.close(); a.stop()
    }

    // Despierto (sin dormir), lo de antes: el que no contesta en deadMs se cierra en la primera vuelta que lo ve
    @Test fun despiertoSinRespuestaCierraEnSeguida() {
        var t = 1_000_000L
        val ra = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra, pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false)
        val pa = a.start()
        val s = Socket("127.0.0.1", pa)
        val out = DataOutputStream(s.getOutputStream()); val h = """{"h":1,"nx":"nxdddddddd"}""".toByteArray(); out.writeInt(h.size); out.write(h); out.flush()
        assertTrue(waitFor { a.isUp("nxdddddddd") })
        repeat(8) { t += 4_000; a.tick(t, 4_000) } // 32 s despierto, cada 4 s, sin respuesta
        assertTrue(waitFor { ra.down.contains("nxdddddddd") }, "cerrado sin margen")
        s.close(); a.stop()
    }

    @Test fun saludoFalsoOPropioSeRechaza() {
        val ra = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra)
        val pa = a.start()
        for (hello in listOf("""{"h":1,"nx":"nxaaaaaaaa"}""", """{"h":1,"nx":"pepe"}""", """{"x":1}""")) {
            Socket("127.0.0.1", pa).use { s ->
                val out = DataOutputStream(s.getOutputStream()); val b = hello.toByteArray(); out.writeInt(b.size); out.write(b); out.flush()
                Thread.sleep(300)
            }
        }
        // Basura: longitud absurda
        Socket("127.0.0.1", pa).use { s -> DataOutputStream(s.getOutputStream()).apply { writeInt(Int.MAX_VALUE); flush() }; Thread.sleep(200) }
        assertTrue(ra.up.isEmpty(), "ninguna conexión aceptada: ${ra.up}")
        a.stop()
    }

    // F-252 (28-12 02:43:27-41 y 02:49:33-35): cada aviso de «está en la red» abría otro intento al mismo sitio con el anterior aún esperando; al
    // abrirse la red entraban los tres juntos y se cerraban entre sí
    @Test fun unIntentoALaVezAlMismoSitio() {
        val puerta = CountDownLatch(1); val van = java.util.concurrent.atomic.AtomicInteger(0)
        val ra = Rec(); val rb = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra, prepare = { van.incrementAndGet(); puerta.await(5, TimeUnit.SECONDS) }); val b = LanHub({ "nxbbbbbbbb" }, rb)
        a.start(); val pb = b.start()
        repeat(3) { a.connect("127.0.0.1", pb) }
        assertTrue(waitFor { van.get() >= 1 }); Thread.sleep(300)
        assertEquals(1, van.get())
        puerta.countDown()
        assertTrue(waitFor { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") }); Thread.sleep(300)
        assertEquals(1, rb.up.size); assertEquals(0, ra.down.size + rb.down.size)
        b.close("nxaaaaaaaa"); assertTrue(waitFor { !a.isUp("nxbbbbbbbb") })
        a.connect("127.0.0.1", pb); assertTrue(waitFor { a.isUp("nxbbbbbbbb") }, "acabado el primero, se puede otra vez")
        a.stop(); b.stop()
    }
    // F-252: el fallo dice por qué y cómo está mi Wi-Fi: sin eso no se sabía si el otro no contestaba ni a la pregunta de su dirección
    @Test fun elFalloDiceSiLaDireccionSeResolvioYMiWifi() {
        val logs = CopyOnWriteArrayList<String>()
        val r = object : LanHub.Listener { override fun onUp(nx: String) {}; override fun onDown(nx: String) {}; override fun onMessage(nx: String, text: String) {}; override fun onLog(level: String, message: String) { logs.add(message) } }
        val libre = java.net.ServerSocket(0).use { it.localPort }
        val a = LanHub({ "nxaaaaaaaa" }, r, miWifi = { "5785 MHz, -47 dBm" })
        a.connect("127.0.0.1", libre)
        assertTrue(waitFor { logs.any { it.contains("conectar") && it.contains("[rechazó la conexión") && it.contains("mi Wi-Fi 5785 MHz, -47 dBm") } }, "$logs")
        assertEquals("nadie contestó por esa dirección", LanHub.porQue("isConnected failed: EHOSTUNREACH (No route to host)"))
        assertEquals("sin respuesta", LanHub.porQue("failed to connect to /192.168.100.31 (port 34369) after 5000ms"))
        assertEquals("sin red", LanHub.porQue("failed to connect to /192.168.100.31 (port 1) after 5000ms: isConnected failed: ENETDOWN (Network is down)"))
        assertEquals("sin respuesta", LanHub.porQue("connect failed: ETIMEDOUT (Connection timed out)"))
        assertEquals("otro", LanHub.porQue("failed to connect to /192.168.100.31 (port 1) after 5000ms: connect failed: EPERM (Operation not permitted)"))
        a.stop()
    }

    // Un teléfono de mentira por TCP: saluda y luego hace lo que diga la prueba
    private class Falso(val s: Socket) {
        val out = DataOutputStream(s.getOutputStream()); val inp = java.io.DataInputStream(s.getInputStream())
        fun di(t: String) { val b = t.toByteArray(); synchronized(out) { out.writeInt(b.size); out.write(b); out.flush() } }
        fun oye(): String { val b = ByteArray(inp.readInt()); inp.readFully(b); return String(b) }
        fun vivo(): Boolean = try { di("""{"h":0,"ts":7}"""); s.soTimeout = 1500; var r = oye(); while (!r.startsWith("{\"h\":2")) r = oye(); true } catch (e: Exception) { false }
    }
    // F-252 (28-12 02:49:43-02:50:14): el S24 oía 31 s de silencio y el Vivo daba el enlace por bueno: a él sí le llegaba lo del S24. Si lo mío no
    // se contesta, el enlace no sirve aunque se le oiga: la app lo sabe a los 20 s y a los 30 s se cierra (como «silencio», para que se reintente)
    @Test fun siLoMioNoLlegaNoVale() {
        var t = 1_000_000L; val motivos = CopyOnWriteArrayList<String>()
        val l = object : LanHub.Listener { override fun onUp(nx: String) {}; override fun onDown(nx: String) {}; override fun onDown(nx: String, motivo: String) { motivos.add(motivo) }; override fun onMessage(nx: String, text: String) {} }
        val a = LanHub({ "nxaaaaaaaa" }, l, pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false)
        val f = Falso(Socket("127.0.0.1", a.start())); f.di("""{"h":1,"nx":"nxcccccccc"}"""); f.oye()
        assertTrue(waitFor { a.isUp("nxcccccccc") })
        fun vuelta(contesta: Boolean) { t += 4_000; f.di("""{"h":0,"ts":1}"""); if (contesta) f.di("""{"h":2,"ts":${t - 100}}"""); assertTrue(waitFor { a.quality().firstOrNull()?.third == 0L }); if (contesta) Thread.sleep(50); a.tick(t, 4_000) }
        repeat(12) { vuelta(true) }
        assertTrue(a.idleApp("nxcccccccc") < 12_000, "contesta: bueno"); assertTrue(motivos.isEmpty())
        repeat(4) { vuelta(false) }
        assertTrue(a.idleApp("nxcccccccc") < 12_000, "una respuesta lenta no lo tira")
        repeat(3) { vuelta(false) }
        assertTrue(a.idleApp("nxcccccccc") > 12_000, "se le oye, pero lo mío no llega: ${a.idleApp("nxcccccccc")}")
        repeat(4) { if (a.isUp("nxcccccccc")) vuelta(false) }
        assertTrue(waitFor { motivos.isNotEmpty() }, "se cierra"); assertTrue(motivos[0].startsWith("silencio"), motivos[0])
        a.stop()
    }
    // F-252: con dos conexiones abiertas por el mismo, cada teléfono se quedaba con la última que ÉL adoptaba; si llegaban cruzadas, con una
    // distinta cada uno, y se cerraban las dos. Manda el número que pone quien abre
    @Test fun dosDelMismoCruzadasLosDosSeQuedanConLaMisma() {
        val rb = Rec(); val b = LanHub({ "nxbbbbbbbb" }, rb); val pb = b.start()
        val s1 = Falso(Socket("127.0.0.1", pb)); val s2 = Falso(Socket("127.0.0.1", pb)) // quien recibe: la 2 entra antes que la 1
        s2.di("""{"h":1,"nx":"nxaaaaaaaa","b":1,"o":2}"""); assertTrue(waitFor { rb.up.size == 1 })
        s1.di("""{"h":1,"nx":"nxaaaaaaaa","b":1,"o":1}"""); s1.oye(); Thread.sleep(300)
        assertTrue(s2.vivo(), "la última que abrió sigue"); assertFalse(s1.vivo(), "la vieja no la quita"); b.stop()
        // quien abre: le contestan antes a la segunda
        val ra = Rec(); val a = LanHub({ "nxaaaaaaaa" }, ra); val sv = java.net.ServerSocket(0)
        a.connect("127.0.0.1", sv.localPort); val c1 = Falso(sv.accept()); val h1 = c1.oye(); Thread.sleep(100)
        a.connect("127.0.0.1", sv.localPort); val c2 = Falso(sv.accept()); val h2 = c2.oye()
        val n = { h: String -> org.json.JSONObject(h).getLong("o") }; assertTrue(n(h2) > n(h1), "$h1 $h2")
        c2.di("""{"h":1,"nx":"nxbbbbbbbb","b":1}"""); assertTrue(waitFor { ra.up.size == 1 })
        c1.di("""{"h":1,"nx":"nxbbbbbbbb","b":1}"""); Thread.sleep(300)
        assertTrue(c2.vivo()); assertFalse(c1.vivo()); a.stop(); sv.close()
    }
    // Y sin bajar la guardia: un número enorme de quien aún no se ha comprobado no deja fuera al de verdad más que un momento
    @Test fun unNumeroEnormeNoDejaFueraAlDeVerdad() {
        var t = 1_000_000L; val rb = Rec(); val b = LanHub({ "nxbbbbbbbb" }, rb, clock = { t }, autoPing = false); val pb = b.start()
        val malo = Falso(Socket("127.0.0.1", pb)); malo.di("""{"h":1,"nx":"nxaaaaaaaa","o":9007199254740991}"""); assertTrue(waitFor { rb.up.size == 1 })
        t += 3_500; malo.di("""{"h":0,"ts":1}"""); Thread.sleep(200)
        val bueno = Falso(Socket("127.0.0.1", pb)); bueno.di("""{"h":1,"nx":"nxaaaaaaaa","o":5}"""); assertTrue(waitFor { rb.up.size == 2 })
        assertTrue(bueno.vivo()); assertFalse(malo.vivo()); b.stop()
    }
    // F-252: también cuando abre el de número mayor (a ese se le guardaba la primera que llegaba a cada uno)
    @Test fun dosDelMayorCruzadasSeQuedaLaUltimaQueAbrio() {
        val ra = Rec(); val a = LanHub({ "nxaaaaaaaa" }, ra); val pa = a.start()
        val s1 = Falso(Socket("127.0.0.1", pa)); val s2 = Falso(Socket("127.0.0.1", pa))
        s1.di("""{"h":1,"nx":"nxbbbbbbbb","b":1,"o":1}"""); assertTrue(waitFor { ra.up.size == 1 })
        s2.di("""{"h":1,"nx":"nxbbbbbbbb","b":1,"o":2}"""); s2.oye(); assertTrue(waitFor { ra.up.size == 2 }, "la segunda entra")
        assertTrue(s2.vivo()); assertFalse(s1.vivo()); a.stop()
    }
    // F-252: el que despierta no se cierra por lo que no contestó dormido, ni quien está recibiendo un archivo por un Wi-Fi lento
    @Test fun niElQueDespiertaNiElArchivoLentoSeCierran() {
        var t = 1_000_000L; val ra = Rec()
        val a = LanHub({ "nxaaaaaaaa" }, ra, pingMs = 4_000L, deadMs = 30_000L, clock = { t }, autoPing = false)
        val f = Falso(Socket("127.0.0.1", a.start())); f.di("""{"h":1,"nx":"nxcccccccc"}"""); f.oye()
        assertTrue(waitFor { a.isUp("nxcccccccc") }); a.markVerified("nxcccccccc")
        f.di("""{"h":3,"z":1}"""); assertTrue(waitFor { a.isDozing("nxcccccccc") })
        repeat(30) { t += 4_000; a.tick(t, 4_000) } // 2 min dormido, sin contestar
        f.di("""{"h":3,"z":0}"""); assertTrue(waitFor { !a.isDozing("nxcccccccc") })
        a.tick(t, 4_000); assertTrue(a.isUp("nxcccccccc"), "recién despierto")
        val trozo = "x".repeat(24_000)
        repeat(12) { t += 4_000; if (it % 2 == 0) f.di(trozo) else a.send("nxcccccccc", trozo); f.di("""{"h":0,"ts":1}"""); assertTrue(waitFor { a.quality().firstOrNull()?.third == 0L }); a.tick(t, 4_000) }
        assertTrue(a.isUp("nxcccccccc") && ra.down.isEmpty(), "con un archivo en marcha"); assertTrue(a.idleApp("nxcccccccc") < 12_000)
        a.stop()
    }
}
