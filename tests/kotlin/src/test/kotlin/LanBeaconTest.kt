import com.nexo.ble.LanBeacon
import com.nexo.ble.LanHub
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

// Escaneo activo de la red (LanBeacon) con sockets UDP reales en 127.0.0.1 (puertos distintos por "teléfono")
class LanBeaconTest {
    class Rec : LanBeacon.Listener {
        val peers = CopyOnWriteArrayList<Triple<String, String, Int>>()
        override fun onPeer(token: String, host: String, port: Int) { peers.add(Triple(token, host, port)) }
    }
    private fun waitFor(ms: Long = 3000, f: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (System.currentTimeMillis() - t0 < ms) { if (f()) return true; Thread.sleep(10) }; return f() }
    private val lo = InetAddress.getByName("127.0.0.1")
    private val tA = "0123456789abcdef"; private val tB = "fedcba9876543210"

    @Test fun preguntaYRespuestaSeEncuentranLosDos() {
        val ra = Rec(); val rb = Rec()
        val a = LanBeacon(ra, 47901); val b = LanBeacon(rb, 47902)
        a.start(tA, 5001); b.start(tB, 5002)
        a.probe(listOf(InetSocketAddress(lo, 47902)))
        assertTrue(waitFor { rb.peers.isNotEmpty() && ra.peers.isNotEmpty() })
        assertEquals(Triple(tA, "127.0.0.1", 5001), rb.peers[0]) // B sabe de A por la pregunta
        assertEquals(Triple(tB, "127.0.0.1", 5002), ra.peers[0]) // A sabe de B por la respuesta
        a.stop(); b.stop()
    }

    @Test fun ignoraLoPropioLaBasuraYNoRepite() {
        val ra = Rec()
        val a = LanBeacon(ra, 47903); a.start(tA, 5001)
        val s = DatagramSocket()
        fun send(t: String) { val b = t.toByteArray(); s.send(DatagramPacket(b, b.size, lo, 47903)) }
        send("NXQ1|$tA|5001")            // su propia marca (difusión que vuelve)
        send("hola")                      // basura
        send("NXQ1|<script>|80")          // marca no válida
        send("NXQ1|$tB|99999")            // puerto no válido
        send("NXA1|$tB|5002"); send("NXA1|$tB|5002") // repetida: un solo aviso
        Thread.sleep(400)
        assertEquals(listOf(Triple(tB, "127.0.0.1", 5002)), ra.peers.toList())
        // Contesta a una pregunta ajena con su marca
        send("NXQ1|$tB|5002")
        val buf = ByteArray(100); val p = DatagramPacket(buf, buf.size); s.soTimeout = 2000; s.receive(p)
        assertEquals("NXA1|$tA|5001", String(p.data, 0, p.length))
        s.close(); a.stop()
    }

    @Test fun direccionesDeLaRed() {
        val a = LanBeacon(Rec(), 47904)
        val h24 = a.hostsOf(InetAddress.getByName("192.168.1.37") as Inet4Address, 24)
        assertEquals(253, h24.size) // 254 menos la propia
        assertEquals("192.168.1.1", h24.first().hostAddress); assertEquals("192.168.1.254", h24.last().hostAddress)
        assertFalse(h24.any { it.hostAddress == "192.168.1.37" || it.hostAddress == "192.168.1.255" || it.hostAddress == "192.168.1.0" })
        assertEquals(1021, a.hostsOf(InetAddress.getByName("10.0.5.9") as Inet4Address, 22).size)
    }

    @Test fun deLaRespuestaALaConexionWifi() {
        // Escaneo → dirección y puerto del otro → LanHub conecta: el camino completo sin mDNS
        class H : LanHub.Listener { val up = CopyOnWriteArrayList<String>(); override fun onUp(nx: String) { up.add(nx) }; override fun onDown(nx: String) {}; override fun onMessage(nx: String, text: String) {} }
        val ha = H(); val hb = H()
        val hubA = LanHub({ "nxaaaaaaaa" }, ha); val hubB = LanHub({ "nxbbbbbbbb" }, hb)
        val pa = hubA.start(); val pb = hubB.start()
        val ra = Rec(); val rb = Rec()
        val a = LanBeacon(ra, 47905); val b = LanBeacon(rb, 47906)
        a.start(tA, pa); b.start(tB, pb)
        // La pregunta va por UDP: si sale antes de que el otro escuche, se pierde (servidor de la APK 3051, 14-11: falló así). La app
        // vuelve a preguntar en cada repaso; aquí se repite la pregunta cada 300 ms hasta 6 s
        assertTrue(waitFor(6000) { if (ra.peers.isEmpty()) { a.probe(listOf(InetSocketAddress(lo, 47906))); Thread.sleep(300) }; ra.peers.isNotEmpty() })
        val (_, host, port) = ra.peers[0]
        hubA.connect(host, port)
        assertTrue(waitFor { hubA.isUp("nxbbbbbbbb") && hubB.isUp("nxaaaaaaaa") })
        a.stop(); b.stop(); hubA.stop(); hubB.stop()
    }

    // Seguridad 07-12 (hueco 3): con la llave v2 la marca sale de HMAC(llave, "nexo-lan3|"+época) y el nativo la cambia solo cada época
    // (aunque la app duerma): un observador de la red ya no ve la misma marca todo el día. Misma fórmula que lan.js (ble_rid lanToken3).
    @Test fun marcaRotativaConLlave() {
        val key = "5a".repeat(32)
        var now = 1_700_000_000_000L
        fun ref(e: Long): String {
            val m = javax.crypto.Mac.getInstance("HmacSHA256"); m.init(javax.crypto.spec.SecretKeySpec(ByteArray(32) { 0x5a }, "HmacSHA256"))
            return m.doFinal("nexo-lan3|$e".toByteArray()).take(8).joinToString("") { "%02x".format(it) }
        }
        val rb = Rec()
        val a = LanBeacon(Rec(), 47911, clock = { now }); val b = LanBeacon(rb, 47912)
        a.start(tA, 5001, key, 900); b.start(tB, 5002)
        val e0 = now / 1000 / 900
        assertEquals(ref(e0), a.currentToken(), "la marca de la época, no la que dio la app")
        a.probe(listOf(InetSocketAddress(lo, 47912)))
        assertTrue(waitFor { rb.peers.isNotEmpty() })
        assertEquals(ref(e0), rb.peers[0].first, "lo que se pregunta lleva la marca de ahora")
        now += 900_000L
        assertEquals(ref(e0 + 1), a.currentToken(), "pasada la época, otra marca sin que la app haga nada")
        assertNotEquals(ref(e0), a.currentToken())
        // la propia marca (difusión que vuelve) se sigue ignorando
        a.handle("NXQ1|${a.currentToken()}|5001", lo, 47911)
        a.stop(); b.stop()
        // sin llave (contacto con build vieja): la marca que da la app, como antes
        val c = LanBeacon(Rec(), 47913); c.start(tA, 5003)
        assertEquals(tA, c.currentToken()); c.stop()
    }

    // F-69: con la app cerrada, la marca del día (sin llave) la calcula el teléfono: la misma que la app (lan.js lanToken) y otra al pasar la medianoche UTC
    @Test fun laMarcaDelDiaSaleDeLaClavePublicaSinLaApp() {
        var now = java.time.Instant.parse("2026-12-22T23:59:00Z").toEpochMilli()
        val a = LanBeacon(Rec(), 47914, clock = { now }); a.start("", 5001, "", 900, "BPKprueba")
        assertEquals("ff8a81fc53f68adf", a.currentToken())
        now += 120_000L
        assertNotEquals("ff8a81fc53f68adf", a.currentToken()); a.stop()
    }

    // F-191: cada vuelta a la app volvía a preguntar a las 254 direcciones de una red recién mirada. La difusión sale siempre
    @Test fun volverALaAppNoRepiteElBarridoDeLaMismaRed() {
        val logs = CopyOnWriteArrayList<String>()
        val l = object : LanBeacon.Listener { override fun onPeer(token: String, host: String, port: Int) {}; override fun onLog(level: String, message: String) { if (message.startsWith("escaneo")) logs.add(message) } }
        var ip = "127.0.1.1"; var ahora = 1_800_000_000_000L
        val a = LanBeacon(l, 47921, { ahora }, { listOf(Triple(InetAddress.getByName(ip) as Inet4Address, 28, InetAddress.getByName("127.0.1.15"))) })
        a.start(tA, 5001)
        var van = 0
        fun mira(f: () -> Unit): Boolean { f(); van++; assertTrue(waitFor { logs.size == van }, "sale una búsqueda: $logs"); return logs.last().contains("una a una") }
        val vuelve = { a.scan(true, false) }
        assertTrue(mira(vuelve), "la primera vez, una a una")
        ahora += 60_000; assertFalse(mira(vuelve), "al minuto, misma red: solo la difusión")
        assertFalse(logs.last().contains(": 0 preguntas"), "la difusión sí sale: " + logs.last())
        ip = "127.0.1.2"; assertTrue(mira(vuelve), "otra dirección: otra red")
        ahora += 11_000; assertTrue(mira { a.scan(true) }, "al entrar en una red, siempre (salvo que se acabe de mirar: F-252)")
        ahora += 299_000; assertFalse(mira(vuelve), "aún no pasan 5 min")
        ahora += 2_000; assertTrue(mira(vuelve), "a los 5 min, otra vez")
        ahora -= 3_600_000; assertTrue(mira(vuelve), "con el reloj atrasado no se queda sin barrer")
        a.stop()
    }

    // F-252 (diagnóstico 3996, 28-12 02:43:32-34): al volver a la app salieron tres barridos de 255 preguntas en 2 s a la misma red
    @Test fun tresAvisosSeguidosDeLaMismaRedSonUnBarrido() {
        val logs = CopyOnWriteArrayList<String>()
        val l = object : LanBeacon.Listener { override fun onPeer(token: String, host: String, port: Int) {}; override fun onLog(level: String, message: String) { if (message.startsWith("escaneo")) logs.add(message) } }
        var ahora = 1_800_000_000_000L
        val a = LanBeacon(l, 47922, { ahora }, { listOf(Triple(InetAddress.getByName("127.0.2.1") as Inet4Address, 24, InetAddress.getByName("127.0.2.255"))) })
        a.start(tA, 5001)
        a.scan(true, false); a.scan(true); a.scan(true)
        assertTrue(waitFor { logs.size == 3 }, "las tres preguntan por difusión: $logs")
        assertEquals(1, logs.count { it.contains("una a una") }, "$logs")
        ahora += 11_000; a.scan(true, false) // el barrido de entrada que se saltó (pudo ser otra red con las mismas direcciones) queda debido
        assertTrue(waitFor { logs.size == 4 }); assertTrue(logs.last().contains("una a una"), "el que se saltó: $logs")
        ahora += 11_000; a.scan(true)
        assertTrue(waitFor { logs.size == 5 }); assertTrue(logs.last().contains("una a una"), "al entrar en la red más tarde, sí: $logs")
        a.stop()
    }
}
