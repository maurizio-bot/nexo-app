import com.nexo.ble.PayloadNet
import java.io.DataOutputStream
import java.net.ServerSocket
import java.net.Socket
import kotlin.test.*

// M10d (03-12): un archivo mediano cuyo canal se corta a la mitad no vuelve a empezar. Quien recibe guarda lo que llegó (Partials) y
// al reintentar acepta `from` = lo que tiene; quien envía manda solo el resto. Un `from` mayor que lo guardado no se acepta.
class PayloadResumeTest {
    private val id = "msgResume1"; private val tok = "0123456789abcdef0123456789abcdef"

    private fun serve(server: ServerSocket, expect: Long, got: MutableList<ByteArray>, err: MutableList<String>) = Thread {
        try {
            val r = PayloadNet.serve({ left ->
                server.soTimeout = left.toInt(); val s = server.accept()
                object : PayloadNet.Conn {
                    override val input = s.getInputStream(); override val output = s.getOutputStream()
                    override fun limit(ms: Int) { s.soTimeout = ms }; override fun close() { s.close() }
                }
            }, 6000, id, tok, expect, 40_000_000L, 5000, { b, _ -> got.add(b); Thread { Thread.sleep(50); PayloadNet.ack(id, true) }.start() }, 3000, resume = true)
            got.add(byteArrayOf(if (r.delivered) 1 else 0))
        } catch (e: Exception) { err.add(e.message ?: "error") }
    }

    private fun sendPart(port: Int, data: ByteArray, from: Int, upTo: Int): Int = Socket("127.0.0.1", port).use { s ->
        s.soTimeout = 5000
        val out = DataOutputStream(s.getOutputStream())
        out.writeUTF(PayloadNet.headerJson(id, tok, data.size, from)); out.write(data, from, upTo - from); out.flush()
        if (upTo < data.size) { Thread.sleep(200); return -2 }   // se corta: cierra sin terminar
        try { s.getInputStream().read() } catch (e: Exception) { -1 }
    }

    @Test fun cortadoALaMitadSigueDesdeDondeIba() {
        PayloadNet.Partials.clear()
        val data = ByteArray(200_000) { (it % 97 + 20).toByte() }
        // 1.er intento: llega el 40 % y se corta
        val s1 = ServerSocket(0); val g1 = mutableListOf<ByteArray>(); val e1 = mutableListOf<String>()
        val t1 = serve(s1, data.size.toLong(), g1, e1); t1.start()
        sendPart(s1.localPort, data, 0, 80_000); t1.join(6000); s1.close()
        assertTrue(g1.isEmpty(), "nada entregado"); assertEquals(1, e1.size)
        assertEquals(80_000L, PayloadNet.Partials.have(id), "se guardó lo que llegó")
        // 2.º intento: un `from` mayor que lo guardado no vale (conexión ajena); el bueno manda desde 80 000
        val s2 = ServerSocket(0); val g2 = mutableListOf<ByteArray>(); val e2 = mutableListOf<String>()
        val t2 = serve(s2, data.size.toLong(), g2, e2); t2.start()
        assertEquals(-1, Socket("127.0.0.1", s2.localPort).use { s -> s.soTimeout = 3000; val o = DataOutputStream(s.getOutputStream()); o.writeUTF(PayloadNet.headerJson(id, tok, data.size, 150_000)); o.flush(); try { s.getInputStream().read() } catch (e: Exception) { -1 } })
        assertEquals(1, sendPart(s2.localPort, data, 80_000, data.size), "el resto llega y se confirma")
        t2.join(6000); s2.close()
        assertContentEquals(data, g2[0], "el archivo entero, igual al original")
        assertEquals(0L, PayloadNet.Partials.have(id), "terminado: ya no se guarda")
    }

    @Test fun sinReanudarNoSeGuardaNada() {
        PayloadNet.Partials.clear()
        val data = ByteArray(50_000) { 7 }
        val s = ServerSocket(0); val g = mutableListOf<ByteArray>(); val e = mutableListOf<String>()
        val t = Thread { try { PayloadNet.serve({ left -> s.soTimeout = left.toInt(); val c = s.accept(); object : PayloadNet.Conn {
            override val input = c.getInputStream(); override val output = c.getOutputStream(); override fun limit(ms: Int) { c.soTimeout = ms }; override fun close() { c.close() } } },
            4000, id, tok, data.size.toLong(), 40_000_000L, 3000, { b, _ -> g.add(b) }, 500) } catch (x: Exception) { e.add("x") } }
        t.start(); sendPart(s.localPort, data, 0, 20_000); t.join(5000); s.close()
        assertEquals(0L, PayloadNet.Partials.have(id), "Wi-Fi Direct (sin resume) no guarda")
    }
}
