import com.nexo.ble.WsClient
import java.net.InetAddress
import java.net.ServerSocket
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/** F-226 (el «resto» del Wi-Fi del S23): cada trama a un relé se escribía en dos veces, la cabecera y lo demás: dos paquetes, sus acuses, y el segundo
 *  esperaba al acuse del primero (~40 ms). Aquí, un relé de mentira por TCP de verdad: lo que recibe de cada lectura es la trama entera. */
class WsUnPaqueteTest {
    @Test fun cadaTramaSaleDeUnaVez() = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { srv ->
        val leidas = CopyOnWriteArrayList<Int>(); val veces = 30
        Thread { try { srv.accept().use { s -> val i = s.getInputStream(); val o = s.getOutputStream(); val c = StringBuilder(); while (!c.endsWith("\r\n\r\n")) c.append(i.read().toChar())
            val k = Regex("Sec-WebSocket-Key: (\\S+)").find(c)!!.groupValues[1]; val acc = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((k + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray()))
            o.write("HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: $acc\r\n\r\n".toByteArray()); o.flush()
            val b = ByteArray(65536); while (true) { val n = i.read(b); if (n < 0) break; leidas.add(n) } } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val w = WsClient("ws://127.0.0.1:${srv.localPort}/", { }, { }); w.connect(); val t = "[\"EVENT\",\"" + "x".repeat(850) + "\"]"; val entera = t.length + 8 // cabecera de 4 y máscara de 4
        for (n in 1..veces) { assertTrue(w.send(t)); assertTrue(Hecho.espera { leidas.sum() >= n * entera }, "llega la $n") }
        assertEquals(List(veces) { entera }, leidas.toList(), "cada trama, de una vez"); w.close()
    }
}
