import com.nexo.ble.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.DataInputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import kotlin.concurrent.thread

/** F-102: relé local para los cortes. Cada conexión por separado: la que nace «parada» no lee ni contesta (la red se la tragó, o va muy lenta)
 *  hasta [Con.sigue]. Guarda lo que le llega y lo entrega a quien se lo pide, como uno de verdad. */
class ReleCorte(vararg paradas: Int) {
    class Con(val n: Int, val c: Socket, parada: Boolean) {
        private val lee = CountDownLatch(if (parada) 1 else 0); val evs = CopyOnWriteArrayList<JSONObject>()
        @Volatile var sub = ""; @Volatile var fuera = false; @Volatile var oye = !parada
        fun sigue() { oye = true; lee.countDown() }
        internal fun espera() = lee.await()
        fun manda(op: Int, b: ByteArray) = try { synchronized(c) { val o = c.getOutputStream()
            o.write((if (b.size < 65536) byteArrayOf((0x80 or op).toByte(), 126, (b.size shr 8).toByte(), b.size.toByte()) else byteArrayOf((0x80 or op).toByte(), 127, 0, 0, 0, 0, (b.size shr 24).toByte(), (b.size shr 16).toByte(), (b.size shr 8).toByte(), b.size.toByte())) + b); o.flush() } } catch (e: Exception) { }
        fun dice(vararg x: Any) = manda(1, JSONArray(x.toList()).toString().toByteArray())
    }
    private val s = ServerSocket().also { it.receiveBufferSize = 4096; it.bind(java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 20) }
    val cons = CopyOnWriteArrayList<Con>(); val guardado = CopyOnWriteArrayList<JSONObject>(); @Volatile var rechaza = false; @Volatile var rechazadas = 0
    @Volatile var pararSiguientes = false; @Volatile var calla = false // calla: lo guarda y no dice que lo tiene
    init { thread(isDaemon = true) { try { while (true) { val c = s.accept(); if (rechaza) { rechazadas++; c.close(); continue }
        val k = Con(cons.size, c, cons.size in paradas || pararSiguientes); cons.add(k); thread(isDaemon = true) { try { atiende(k) } catch (e: Exception) { } finally { k.fuera = true } } } } catch (e: Exception) { } } }
    private fun atiende(k: Con) {
        val i = DataInputStream(k.c.getInputStream().buffered()); var key = ""
        while (true) { val b = StringBuilder(); while (true) { val ch = i.read(); if (ch < 0 || ch == '\n'.code) break; if (ch != '\r'.code) b.append(ch.toChar()) }; if (b.isEmpty()) break; if (b.startsWith("Sec-WebSocket-Key: ")) key = b.substring(19) }
        val acc = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray()))
        k.c.getOutputStream().write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: $acc\r\n\r\n".toByteArray())
        k.espera()
        while (true) {
            val h0 = i.readUnsignedByte(); val h1 = i.readUnsignedByte() and 0x7f
            val n = if (h1 == 126) i.readUnsignedShort() else if (h1 == 127) i.readLong().toInt() else h1
            val m = ByteArray(4); i.readFully(m); val d = ByteArray(n); i.readFully(d); for (x in d.indices) d[x] = (d[x].toInt() xor m[x % 4].toInt()).toByte()
            if (h0 and 0x0f == 9) k.manda(10, d); if (h0 and 0x0f == 8) return
            if (h0 and 0x0f != 1) continue
            val a = JSONArray(String(d))
            when (a.optString(0)) {
                "REQ" -> synchronized(guardado) { k.sub = a.getString(1); guardado.forEach { k.dice("EVENT", k.sub, it) }; k.dice("EOSE", k.sub) }
                "EVENT" -> { val e = a.getJSONObject(1); k.evs.add(e); if (!calla) k.dice("OK", e.getString("id"), true, "") }
            }
        }
    }
    /** Alguien publica para este teléfono: a las conexiones que oyen, y guardado para las que vengan. */
    fun entra(ev: JSONObject) = synchronized(guardado) { guardado.add(ev); cons.forEach { if (it.oye && !it.fuera && it.sub.isNotEmpty()) it.dice("EVENT", it.sub, ev) } }
    fun vivas() = cons.count { !it.fuera && !it.c.isClosed }
    fun evs() = cons.flatMap { it.evs }
    fun url() = "ws://127.0.0.1:${s.localPort}"
    fun fin() { s.close(); cons.forEach { it.sigue(); try { it.c.close() } catch (e: Exception) { } } }
}
