package com.nexo.ble

import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import org.json.JSONObject

// Auditoría 23-11 (T-L1, T-F8, T-E1): recepción de lo MEDIANO (lo que la app tiene en memoria, ya cifrado de punta a punta) por
// el canal rápido del Bluetooth (L2CAP, PluginFiles.l2PayloadHost) y por Wi-Fi Direct (PluginWifiDirect.wdReceive). Sin Android:
// se prueba en la JVM (tests/kotlin PayloadNetTest).
//  - Se aceptan conexiones EN BUCLE hasta la buena (como BigNet.serve): una conexión ajena (sin el token, otro id, otro tamaño,
//    basura o nada en HEADER_MS) se cierra y se sigue esperando. Antes la primera conexión, fuera de quien fuera, se llevaba la
//    espera: alguien cerca hacía caer el archivo a trozos.
//  - Cabecera { id, tk, len }: el token (16 bytes al azar, nuevo en cada archivo) lo pone quien recibe y viaja en la respuesta
//    («la», o cifrado en las credenciales de Wi-Fi Direct); `len` tiene que ser EXACTAMENTE el tamaño que se anunció en la oferta.
//  - El contenido se lee por partes (el búfer crece con lo que llega): nada de reservar 40 MB por una cabecera de 4 bytes.
//  - El byte de «recibido» (la entrega para quien envía) sale SOLO cuando la app confirma que lo pudo descifrar (Acks.put), como
//    los trozos desde la 2767. Si no lo confirma a tiempo o dice que no, se cierra sin él: quien envía sigue por el camino de siempre.
object PayloadNet {
    const val HEADER_MS = 5000          // una conexión tiene esto para mandar su cabecera
    const val ACK_WAIT_MS = 20000L      // lo que se espera a que la app lo descifre (JS: l2_fast ACK_WAIT_MS / WD_ACK_WAIT_MS)

    // Una conexión aceptada (socket TCP o canal L2CAP): `limit` pone el plazo de lectura (TCP: soTimeout; L2CAP: un vigilante
    // que cierra el canal, porque un BluetoothSocket no tiene plazo propio)
    interface Conn {
        val input: InputStream
        val output: OutputStream
        fun limit(ms: Int)
        fun close()
    }

    // La cabecera de una conexión: el tamaño si es la esperada; null si no (otra transferencia, sin token, tamaño distinto, basura)
    fun header(input: DataInputStream, id: String, token: String, expect: Long, max: Long): Long? = head(input, id, token, expect, max, 0L)?.len

    /** M10d: la cabecera con `from` = desde qué byte manda (reanudación); solo vale si quien recibe ya tiene esos bytes (`have`). */
    class Head(val len: Long, val from: Long)
    fun head(input: DataInputStream, id: String, token: String, expect: Long, max: Long, have: Long): Head? {
        val h = try { JSONObject(input.readUTF()) } catch (e: Exception) { return null }
        if (id.isEmpty() || h.optString("id") != id) return null
        if (token.length < 16 || h.optString("tk") != token) return null
        val len = h.optLong("len", -1)
        if (len <= 0 || len > max) return null
        if (expect > 0 && len != expect) return null
        val from = h.optLong("from", 0L)
        if (from < 0 || from >= len || from > have) return null
        return Head(len, from)
    }

    /**
     * M10d (03-12; CALIDAD_CAMINOS «avance y reanudación nativos del L2CAP»): lo que ya llegó de un archivo cuyo canal se cortó a la
     * mitad. Quien recibe lo guarda (por id, 10 min, como mucho 4) y al reintentar dice cuánto tiene; quien envía manda solo el resto.
     * PORQUÉ: un archivo mediano cortado al 80 % volvía a empezar (y, tras el fallo, en trozos a ~17 KB/s). El contenido va cifrado de
     * punta a punta: si lo guardado no casara con lo nuevo, la app no lo descifra, no confirma y quien envía sigue por lo de siempre.
     */
    object Partials {
        const val TTL_MS = 10 * 60_000L
        private val m = LinkedHashMap<String, Pair<ByteArray, Long>>()
        @Synchronized fun put(id: String, b: ByteArray, now: Long = System.currentTimeMillis()) { if (b.isEmpty()) return; m.remove(id); m[id] = b to now; while (m.size > 4) m.remove(m.keys.first()) }
        @Synchronized fun get(id: String, now: Long = System.currentTimeMillis()): ByteArray? { val p = m[id] ?: return null; if (now - p.second > TTL_MS) { m.remove(id); return null }; return p.first }
        @Synchronized fun have(id: String, now: Long = System.currentTimeMillis()): Long = get(id, now)?.size?.toLong() ?: 0L
        @Synchronized fun drop(id: String) { m.remove(id) }
        @Synchronized fun clear() { m.clear() }
    }

    // Lee exactamente `len` bytes por partes
    fun readBody(input: InputStream, len: Long): ByteArray {
        val out = ByteArrayOutputStream(minOf(len, 1L shl 20).toInt())
        readInto(input, len, out)
        return out.toByteArray()
    }
    // Igual, dejando en `out` lo que llegó aunque se corte (M10d: eso es lo que se guarda para reanudar)
    fun readInto(input: InputStream, len: Long, out: ByteArrayOutputStream) {
        val buf = ByteArray(1 shl 16)
        var got = 0L
        while (got < len) {
            val r = input.read(buf, 0, minOf(buf.size.toLong(), len - got).toInt())
            if (r < 0) throw java.io.IOException("conexión cortada ($got de $len bytes)")
            out.write(buf, 0, r); got += r
        }
    }

    // Confirmaciones de la app (transferId → buzón de un solo uso)
    class AckBox {
        private val q = ArrayBlockingQueue<Boolean>(1)
        fun put(ok: Boolean) { q.offer(ok) }
        fun await(ms: Long): Boolean = try { q.poll(ms, TimeUnit.MILLISECONDS) ?: false } catch (e: InterruptedException) { false }
    }
    val acks = ConcurrentHashMap<String, AckBox>()
    // La app dice si lo pudo leer; false si no había nada esperando esa confirmación
    fun ack(id: String, ok: Boolean): Boolean { val b = acks[id] ?: return false; b.put(ok); return true }

    class Result(val delivered: Boolean, val bytes: Long, val readMs: Long, val rejected: Int)

    // Espera la conexión buena. accept(msQueQuedan) da la siguiente conexión (o lanza al vencer el plazo / cerrarse la espera).
    // deliver(datos, msDeLectura) pasa el contenido a la app; luego se espera su confirmación. Lanza si no llegó ninguna buena.
    // resume = M10d: guarda lo que llegue si se corta y acepta `from` contra lo guardado (L2CAP sí; Wi-Fi Direct aún no lo pide).
    fun serve(accept: (Long) -> Conn, windowMs: Long, id: String, token: String, expect: Long, max: Long, bodyMs: Int,
              deliver: (ByteArray, Long) -> Unit, ackWaitMs: Long = ACK_WAIT_MS, now: () -> Long = System::currentTimeMillis, resume: Boolean = false): Result {
        val until = now() + windowMs
        var rejected = 0
        while (true) {
            val left = until - now()
            if (left <= 0) throw java.io.IOException("Accept timed out ($rejected conexiones ajenas)")
            val c = accept(left)
            var hd: Head? = null
            val prev = if (resume) Partials.get(id, now()) else null
            try {
                c.limit(HEADER_MS)
                hd = head(DataInputStream(c.input), id, token, expect, max, prev?.size?.toLong() ?: 0L)
            } catch (e: Exception) { hd = null }
            if (hd == null) { rejected++; try { c.close() } catch (e: Exception) {}; continue }
            val len = hd.len
            // Desde aquí es quien tiene el token: lo que pase con esta conexión decide
            val box = AckBox()
            acks[id] = box
            try {
                c.limit(bodyMs)
                val t0 = now()
                val acc = ByteArrayOutputStream(minOf(len, 1L shl 20).toInt())
                if (hd.from > 0 && prev != null) acc.write(prev, 0, hd.from.toInt())
                try { readInto(c.input, len - hd.from, acc) } catch (e: Exception) {
                    if (resume && acc.size() > 0) Partials.put(id, acc.toByteArray(), now())   // lo que llegó queda para el reintento
                    throw e
                }
                if (resume) Partials.drop(id)
                val data = acc.toByteArray()
                val readMs = now() - t0
                deliver(data, readMs)
                val ok = box.await(ackWaitMs)
                if (ok) c.output.apply { write(1); flush() }
                return Result(ok, len, readMs, rejected)
            } finally {
                acks.remove(id, box)
                try { c.close() } catch (e: Exception) {}
            }
        }
    }

    // La cabecera que manda quien envía
    fun headerJson(id: String, token: String, len: Int, from: Int = 0): String = JSONObject().put("id", id).put("tk", token).put("len", len).apply { if (from > 0) put("from", from) }.toString()
}
