import com.nexo.ble.CaminoNuevo
import com.nexo.ble.PayloadNet
import java.net.ServerSocket
import java.net.Socket
import kotlin.test.*

/**
 * B.2.10 (caminos nuevos, 07-12): lo común de Wi-Fi Aware, el punto de acceso local y el Bluetooth clásico (CaminoNuevo.kt).
 *  - Quien envía (`enviar`) y quien recibe (PayloadNet.serve, el de Wi-Fi Direct y el canal rápido) se entienden: llega entero y el byte de
 *    «recibido» sale SOLO si la app lo pudo descifrar.
 *  - Las credenciales que llegan del otro se validan antes de tocar la radio (servicio, contraseña, UUID, token).
 *  - La dirección de quien levantó el punto de acceso sale de la ruta, del DHCP o de la red propia.
 */
class CaminoNuevoTest {
    private val id = "f-camino-1"; private val tok = "0123456789abcdef0123456789abcdef"

    private fun recibir(server: ServerSocket, expect: Long, ackOk: Boolean, got: MutableList<ByteArray>) = Thread {
        try {
            val r = PayloadNet.serve({ left ->
                server.soTimeout = left.toInt()
                val s = server.accept()
                object : PayloadNet.Conn {
                    override val input = s.getInputStream()
                    override val output = s.getOutputStream()
                    override fun limit(ms: Int) { s.soTimeout = ms }
                    override fun close() { s.close() }
                }
            }, 8000, id, tok, expect, CaminoNuevo.MAX_BYTES, 5000, { b, _ -> got.add(b); Thread { Thread.sleep(50); PayloadNet.ack(id, ackOk) }.start() }, 3000)
            got.add(byteArrayOf(if (r.delivered) 1 else 0))
        } catch (e: Exception) {}
    }

    private fun mandar(port: Int, data: ByteArray): Boolean = Socket("127.0.0.1", port).use { s ->
        s.soTimeout = 6000
        try { CaminoNuevo.enviar(s.getInputStream(), s.getOutputStream(), id, tok, data) } catch (e: Exception) { false }
    }

    @Test fun quienEnviaYQuienRecibeSeEntiendenYConfirmaTrasDescifrar() {
        val data = ByteArray(250_000) { (it % 53 + 40).toByte() }
        val server = ServerSocket(0); val got = mutableListOf<ByteArray>()
        val t = recibir(server, data.size.toLong(), true, got); t.start()
        assertTrue(mandar(server.localPort, data), "rojo antes: no había quien mandara por los caminos nuevos")
        t.join(8000); server.close()
        assertContentEquals(data, got[0]); assertEquals(1, got[1][0].toInt())
    }

    @Test fun sinDescifrarQuienEnviaNoLoDaPorEntregado() {
        val data = ByteArray(4000) { 66 }
        val server = ServerSocket(0); val got = mutableListOf<ByteArray>()
        val t = recibir(server, data.size.toLong(), false, got); t.start()
        assertFalse(mandar(server.localPort, data), "sin el byte de «recibido» el archivo sigue por otro camino")
        t.join(8000); server.close()
        assertEquals(0, got[1][0].toInt())
    }

    @Test fun credencialesDelOtroSeValidan() {
        assertTrue(CaminoNuevo.svcOk(CaminoNuevo.SVC_PREFIX + CaminoNuevo.rnd(10)))
        assertFalse(CaminoNuevo.svcOk("otro-servicio-12345"), "solo servicios nuestros")
        assertFalse(CaminoNuevo.svcOk(CaminoNuevo.SVC_PREFIX + "ab;cd/efgh"))
        assertFalse(CaminoNuevo.svcOk(null))
        assertTrue(CaminoNuevo.passOk(CaminoNuevo.rnd(24))); assertFalse(CaminoNuevo.passOk("corta")); assertFalse(CaminoNuevo.passOk("x".repeat(64)))
        assertTrue(CaminoNuevo.uuidOk(java.util.UUID.randomUUID().toString())); assertFalse(CaminoNuevo.uuidOk("no-es-un-uuid"))
        assertTrue(CaminoNuevo.tokenOk(tok)); assertFalse(CaminoNuevo.tokenOk("abc"))
    }

    @Test fun direccionDeQuienLevantoElPuntoDeAcceso() {
        assertEquals("192.168.49.1", CaminoNuevo.hsGateway(listOf("0.0.0.0", "fe80::1", "192.168.49.1"), "192.168.49.9", listOf("192.168.49.20")), "la puerta de la ruta primero")
        assertEquals("10.0.7.1", CaminoNuevo.hsGateway(emptyList(), "10.0.7.1", listOf("10.0.7.33")), "sin ruta: el DHCP")
        assertEquals("192.168.43.1", CaminoNuevo.hsGateway(emptyList(), null, listOf("fe80::abcd", "192.168.43.120")), "sin nada: la .1 de la red propia")
        assertNull(CaminoNuevo.hsGateway(emptyList(), null, listOf("fe80::abcd")))
    }

    @Test fun fallosDelPuntoDeAccesoConCodigoEstable() {
        assertEquals("HS_NO_CHANNEL", CaminoNuevo.hsFallo(1)); assertEquals("HS_INCOMPATIBLE", CaminoNuevo.hsFallo(3))
        assertEquals("HS_DISALLOWED", CaminoNuevo.hsFallo(4)); assertEquals("HS_START", CaminoNuevo.hsFallo(2)); assertEquals("HS_START", CaminoNuevo.hsFallo(99))
    }

    @Test fun unTurnoPorCaminoYNoSeMezclan() {
        assertTrue(CaminoNuevo.turno("aw").tomar("in", "x1"))
        assertFalse(CaminoNuevo.turno("aw").tomar("out", "x2"), "Aware con una transferencia: la segunda espera (otro camino)")
        assertTrue(CaminoNuevo.turno("rf").tomar("out", "x2"), "otro camino, otro turno")
        assertTrue(CaminoNuevo.turno("aw").soltar("in", "x1")); assertTrue(CaminoNuevo.turno("rf").soltar("out", "x2"))
    }

    // F-38: quien busca no pide la red hasta que quien publica pidió la suya (si no, Android la rechaza), la pide una vez y repite una
    @Test fun laCitaDeAwarePideUnaVezYRepiteUna() {
        val a = com.nexo.ble.AwareCita("ae01"); val b = com.nexo.ble.AwareCita("ae01"); val otra = com.nexo.ble.AwareCita("ae02")
        assertTrue(b.esHola(a.hola())); assertTrue(a.esLista(b.lista()))
        assertFalse(b.esHola(otra.hola())); assertFalse(a.esLista(otra.lista())); assertFalse(a.esLista(a.hola()))
        assertTrue(a.pide()); assertFalse(a.pide())             // la respuesta y el plazo a la vez: una sola red
        assertFalse(a.repite(1_000)); assertTrue(a.repite(20_000)); assertFalse(a.repite(20_000))
    }
}
