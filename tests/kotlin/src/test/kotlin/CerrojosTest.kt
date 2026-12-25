import com.nexo.ble.*
import java.io.DataInputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.test.*

/** F-157 (24-12, tras el pulpo): nadie se queda esperando para siempre, y el hilo principal no espera a la red ni al disco. */
class CerrojosTest {
    private fun enTiempo(que: String, f: () -> Unit) { val fin = CountDownLatch(1); thread(isDaemon = true) { f(); fin.countDown() }; assertTrue(fin.await(5, TimeUnit.SECONDS), que) }

    // ===== (1) y (6): el modo del Bluetooth (BlePerfil) se pregunta con otros cerrojos puestos =====
    private val enlace = object : OutboxBle.Link { override fun ready(mac: String) = true; override fun send(mac: String, json: String) = true; override fun log(msg: String) {} }
    private fun item(id: String) = NetOutbox.Item(id, "nxaaaaaaaa", """{"v":1,"type":"chat","from":"nxbbbbbbbb","msgId":"$id","payload":{"text":"e2:cifrado"},"ss":1,"dn":"nxaaaaaaaa"}""", 1_000L)
    @BeforeTest fun limpio() = BlePerfil.reinicia()
    @AfterTest fun fin() = BlePerfil.reinicia()

    @Test fun elPluginYLaBandejaDeBluetoothNoSeEsperanElUnoAlOtro() {
        val ob = OutboxBle({ "nxbbbbbbbb" }, { null }, { null }, enlace); val plugin = Any()
        val a = CountDownLatch(1); val b = CountDownLatch(1); val fin = CountDownLatch(2)
        // xferAwakeHold: el plugin, y dentro marca
        thread(isDaemon = true) { synchronized(plugin) { a.countDown(); b.await(5, TimeUnit.SECONDS); BlePerfil.marca(System.currentTimeMillis()) }; fin.countDown() }
        // heard → outboxConfirmed → saveOutbox → atRest(): la bandeja, y dentro el plugin
        thread(isDaemon = true) { synchronized(ob) { b.countDown(); a.await(5, TimeUnit.SECONDS); synchronized(plugin) { } }; fin.countDown() }
        assertTrue(fin.await(5, TimeUnit.SECONDS), "los dos hilos se esperan el uno al otro para siempre")
    }

    // F-150: el puente pregunta de quién es un enlace con SU cerrojo puesto (lo que baja del relé); la bandeja llama al puente con el suyo
    @Test fun elPuentePreguntaDeQuienEsElEnlaceSinEsperarALaBandeja() {
        val ob = OutboxBle({ "nxbbbbbbbb" }, { null }, { ByteArray(32) }, enlace); val gw = GwServe({ "nxbbbbbbbb" }, { emptyList() }, { false }, enlace); ob.gw = gw; ob.seed("aa", "nxaaaaaaaa")
        synchronized(ob) { enTiempo("espera a la bandeja") { assertEquals("nxaaaaaaaa", gw.dueno("aa")) } }
    }

    @Test fun elRetoPendienteSigueSubiendoElModo() {
        var t = 1_000_000L; val clave = ByteArray(32) { 7 }; val a = "nxaaaaaaaa"
        fun conReto(): OutboxBle {
            BlePerfil.reinicia(); val bg = NetBg({ _, _, _, _, _, _ -> }); bg.outboxSet(listOf(item("msg_1")), "", "")
            val ob = OutboxBle({ "nxbbbbbbbb" }, { bg }, { if (it == a) clave else null }, enlace) { t }
            ob.claim("aa", a); ob.heard("aa", """{"v":1,"type":"lp","id":"0000a001","fr":"$a"}"""); assertEquals(1, bg.outbox.size()); bg.outboxDrop("msg_1")
            assertFalse(ob.pending()); return ob
        }
        conReto(); assertTrue(BlePerfil.hayActividad(), "con un reto en el aire, modo alto")
        t += 61_000; assertFalse(BlePerfil.hayActividad(), "pasado el minuto, reposo")
        val ob = conReto(); assertTrue(BlePerfil.hayActividad()); ob.closed("aa"); assertFalse(BlePerfil.hayActividad(), "el enlace se cerró")
    }

    @Test fun laListaNuevaDeLaAppSubeElModo_sinElCerrojoDeLaBandeja() {
        val bg = NetBg({ _, _, _, _, _, _ -> }); val con = LinkedBlockingQueue<Boolean>()
        BlePerfil.alCambiar { con.add(Thread.holdsLock(bg.outbox)) }
        bg.outboxSet(listOf(item("msg_1")), "", ""); assertEquals(false, con.poll(5, TimeUnit.SECONDS), "sube ya, y sin el cerrojo de la bandeja puesto")
    }

    // ===== (2): cerrar la conexión a un relé =====
    /** Un relé en esta máquina: acepta y saluda. [lee] = false: no lee nada más (como una red muerta). */
    private inner class Rele(private val lee: Boolean) {
        val s = ServerSocket(0, 5, InetAddress.getByName("127.0.0.1")).also { it.receiveBufferSize = 4096 }
        val tramas = LinkedBlockingQueue<Pair<Int, Int>>(); var con: Socket? = null
        init { thread(isDaemon = true) { try {
            val c = s.accept(); con = c; val i = DataInputStream(c.getInputStream()); var key = ""
            while (true) { val b = StringBuilder(); while (true) { val ch = i.read(); if (ch < 0 || ch == '\n'.code) break; if (ch != '\r'.code) b.append(ch.toChar()) }; if (b.isEmpty()) break; if (b.startsWith("Sec-WebSocket-Key: ")) key = b.substring(19) }
            val acc = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray()))
            c.getOutputStream().write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: $acc\r\n\r\n".toByteArray())
            while (lee) {
                val h0 = i.readUnsignedByte(); val h1 = i.readUnsignedByte() and 0x7f
                val n = if (h1 == 126) i.readUnsignedShort() else if (h1 == 127) i.readLong().toInt() else h1
                i.readFully(ByteArray(4)); i.readFully(ByteArray(n)); tramas.add((h0 and 0x0f) to n)
            }
        } catch (e: Exception) { tramas.add(-1 to 0) } } }
        fun url() = "ws://127.0.0.1:${s.localPort}"
        fun fin() { try { con?.close() } catch (e: Exception) { }; s.close() }
    }

    @Test fun cerrarConUnEnvioParadoEnUnaRedMuerta_vuelveEnseguidaYLoSuelta() {
        val r = Rele(false); val ws = WsClient(r.url(), { }, { }); ws.connect()
        try {
            val grande = "x".repeat(3_900_000); val sale = CountDownLatch(1); val empezo = CountDownLatch(1)
            val h = thread(isDaemon = true) { empezo.countDown(); repeat(20) { if (!ws.send(grande)) return@repeat }; sale.countDown() }
            empezo.await()
            // hasta que el envío está de verdad parado, escribiendo en la red (con el cerrojo de escribir cogido)
            val t0 = System.currentTimeMillis(); var quieto = 0
            while (quieto < 10 && System.currentTimeMillis() - t0 < 20_000) { Thread.sleep(50); quieto = if (h.stackTrace.any { "ocket" in it.className && "rite" in it.methodName }) quieto + 1 else 0 }
            assertTrue(quieto >= 10, "el envío no llegó a pararse")
            enTiempo("cerrar esperó al envío parado") { ws.close() }
            assertTrue(sale.await(25, TimeUnit.SECONDS), "el envío parado se suelta solo"); assertFalse(ws.open)
        } finally { r.fin() }
    }

    @Test fun conLaRedBien_loQueSalioLlegaAntesYSeDespide() {
        val r = Rele(true); val ws = WsClient(r.url(), { }, { }); ws.connect()
        try {
            assertTrue(ws.send("hola")); assertTrue(ws.send("a".repeat(300_000))); ws.close(); assertFalse(ws.send("tarde"))
            assertEquals(1 to 4, r.tramas.poll(5, TimeUnit.SECONDS)); assertEquals(1 to 300_000, r.tramas.poll(5, TimeUnit.SECONDS))
            assertEquals(8 to 0, r.tramas.poll(5, TimeUnit.SECONDS), "la despedida"); assertEquals(-1 to 0, r.tramas.poll(5, TimeUnit.SECONDS), "y la conexión se cierra")
        } finally { r.fin() }
    }

    // ===== (4): lo guardado se lee en otro hilo =====
    @Test fun loQueLlegaAntesDeLeerEspera_yNoSePierdeNiSeRepite() {
        var leido = false; val suelta = CountDownLatch(1); val hechos = LinkedBlockingQueue<String>(); val lecturas = java.util.concurrent.atomic.AtomicInteger()
        val p = PrimeroLee({ leido }) { lecturas.incrementAndGet(); suelta.await(); leido = true }
        enTiempo("esperó a la lectura") { p.cuando("a") { hechos.add("a1") }; p.cuando("b") { hechos.add("b") }; p.cuando("a") { hechos.add("a2") } }
        assertNull(hechos.poll(100, TimeUnit.MILLISECONDS)); suelta.countDown()
        assertEquals("b", hechos.poll(5, TimeUnit.SECONDS)); assertEquals("a2", hechos.poll(5, TimeUnit.SECONDS)); assertEquals(1, lecturas.get())
        p.cuando("c") { hechos.add("c") }; assertEquals("c", hechos.poll(5, TimeUnit.SECONDS)); assertEquals(1, lecturas.get())
    }

    @Test fun siNoSePudoLeer_seVuelveAIntentarConLoSiguiente() {
        var leido = false; val fallo = CountDownLatch(1); val hechos = LinkedBlockingQueue<String>(); var n = 0
        val p = PrimeroLee({ leido }) { if (n++ == 0) { fallo.countDown(); throw java.io.IOException("Keystore") }; leido = true }
        p.cuando("a") { hechos.add("a") }; assertTrue(fallo.await(5, TimeUnit.SECONDS)); assertNull(hechos.poll(200, TimeUnit.MILLISECONDS))
        p.cuando("b") { hechos.add("b") }
        assertEquals("a", hechos.poll(5, TimeUnit.SECONDS)); assertEquals("b", hechos.poll(5, TimeUnit.SECONDS))
    }

    // ===== (5): el puente a internet escribe en su hilo =====
    @Test fun elPuenteNoEsperaALaRed_ordenIntacto_yLoPedidoSaleAntesDeCerrar() {
        val suelta = CountDownLatch(1); val sale = LinkedBlockingQueue<String>()
        val g = GwCola(object : GwServe.Sock {
            override fun send(text: String): Boolean { suelta.await(); sale.add(text); return true }
            override fun close() { sale.add("cerrada") }
        })
        enTiempo("mandar esperó a la red") { (1..20).forEach { assertTrue(g.send("m$it")) }; g.close() }
        assertFalse(g.send("tarde")); suelta.countDown()
        assertEquals((1..20).map { "m$it" } + "cerrada", (1..21).map { sale.poll(5, TimeUnit.SECONDS) })
    }

    @Test fun conLaRedParada_elPuenteDiceQueNoAlLlenarse() {
        val suelta = CountDownLatch(1)
        val g = GwCola(object : GwServe.Sock { override fun send(text: String): Boolean { suelta.await(); return true }; override fun close() { } })
        val x = "x".repeat(1_000_000); assertEquals(4, (1..6).count { g.send(x) }); suelta.countDown(); g.close()
    }
}
