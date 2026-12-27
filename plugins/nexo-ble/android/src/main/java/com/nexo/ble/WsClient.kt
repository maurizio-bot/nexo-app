package com.nexo.ble

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.security.SecureRandom
import java.util.Base64
import javax.net.ssl.SNIHostName
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

// Cliente WebSocket mínimo (RFC 6455) para hablar con los relés desde la parte nativa (NetBg): conectar (wss://; ws:// solo a
// esta misma máquina, para las pruebas), mandar texto, recibir texto, contestar pings. Un hilo lector por conexión; los avisos
// llegan en ese hilo.
// Auditoría 23-11 (S-A3, T-S1, S-D5): plazo de HANDSHAKE_MS en el TLS y el saludo HTTP (antes un relé colgado dejaba el hilo de la
// escucha parado para siempre), tope a las líneas de cabecera y al mensaje que se junta con tramas de continuación (antes sin tope:
// OutOfMemory), se captura Throwable en el hilo lector, close() cierra también el socket que está conectando, y nada en claro
// (ws://) hacia fuera. proxy (decisión 13A): el SOCKS de Tor con «Usar Tor siempre» (TorRoute); null = directo.
// red (F-86): la red concreta por la que se abre (datos móviles con un Wi-Fi sin internet); null = la del teléfono. Con proxy no cuenta.
class WsClient(
    private val url: String,
    private val onText: (String) -> Unit,
    private val onClose: (String) -> Unit,
    private val connectTimeoutMs: Int = 15000,
    private val proxy: java.net.Proxy? = null,
    private val red: NetDatos.Salida? = null,
    private val causa: String? = "rele", // F-191 (b): a qué se apuntan sus paquetes; null = los cuenta otro
) {
    companion object {
        const val HANDSHAKE_MS = 15000
        const val DESPEDIDA_MS = 10000L       // al cerrar, lo que pueden tardar en salir el envío a medias y la despedida (nadie los espera)
        const val MAX_LINE = 8192             // una línea de la respuesta HTTP
        const val MAX_HEADERS = 100           // líneas de cabecera
        const val MAX_MESSAGE = 4_000_000     // un mensaje entero (todas sus tramas): lo mismo que una trama sola
        @Volatile var alDarHora: ((Long) -> Unit)? = null // GwRecipHome.horaRele
        fun urlOk(url: String): Boolean = try {
            val u = URI(url)
            u.scheme == "wss" || (u.scheme == "ws" && (u.host == "127.0.0.1" || u.host == "localhost" || u.host == "[::1]"))
        } catch (e: Exception) { false }
    }
    @Volatile private var sock: Socket? = null
    @Volatile private var connecting: Socket? = null
    @Volatile private var closed = false
    @Volatile private var crudo: Socket? = null   // la conexión TCP de debajo
    @Volatile private var out: OutputStream? = null
    @Volatile var open = false; private set
    @Volatile var vida = System.currentTimeMillis(); private set   // F-85: última trama del relé (también su respuesta al latido); solo para medir
    private val rnd = SecureRandom()
    private val wlock = Any()

    fun connect() {
        if (!urlOk(url)) throw IllegalArgumentException("solo wss:// (relé en claro rechazado)")
        val u = URI(url)
        val secure = u.scheme == "wss"
        val host = u.host
        val port = if (u.port > 0) u.port else if (secure) 443 else 80
        val raw = if (proxy != null) Socket(proxy) else Socket()
        connecting = raw; crudo = raw
        if (closed) { try { raw.close() } catch (e: Exception) { }; throw IllegalStateException("cerrada") }
        try { connectOn(raw, u, secure, host, port) } catch (e: Throwable) { try { raw.close() } catch (x: Exception) { }; connecting = null; throw e }
    }

    private fun connectOn(raw: Socket, u: URI, secure: Boolean, host: String, port: Int) {
        // Por Tor el nombre lo resuelve Tor (sin fuga de DNS)
        if (proxy == null && red != null) red.conecta(raw, host, port, connectTimeoutMs)
        else raw.connect(if (proxy != null) InetSocketAddress.createUnresolved(host, port) else InetSocketAddress(host, port), connectTimeoutMs)
        raw.soTimeout = HANDSHAKE_MS   // S-A3: TLS y saludo con plazo
        val s: Socket = if (secure) {
            (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(raw, host, port, true).also {
                connecting = it
                val ssl = it as SSLSocket
                val p = ssl.sslParameters; p.serverNames = listOf(SNIHostName(host)); p.endpointIdentificationAlgorithm = "HTTPS"; ssl.sslParameters = p
                ssl.soTimeout = HANDSHAKE_MS
                ssl.startHandshake()
            }
        } else raw
        val key = ByteArray(16).also { rnd.nextBytes(it) }.let { Base64.getEncoder().encodeToString(it) }
        val path = (u.rawPath ?: "").ifEmpty { "/" } + (if (u.rawQuery != null) "?" + u.rawQuery else "")
        val req = "GET $path HTTP/1.1\r\nHost: $host${if (u.port > 0) ":$port" else ""}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
            "Sec-WebSocket-Key: $key\r\nSec-WebSocket-Version: 13\r\nUser-Agent: NEXO\r\n\r\n"
        val o = s.getOutputStream(); o.write(req.toByteArray()); o.flush()
        val inp = BufferedInputStream(s.getInputStream())
        val status = readLine(inp)
        if (!status.startsWith("HTTP/1.1 101")) { try { s.close() } catch (e: Exception) { }; throw IllegalStateException("el relé no aceptó: ${status.take(80)}") }
        var n = 0; var fecha = 0L
        while (true) { val l = readLine(inp); if (l.isEmpty()) break; if (++n > MAX_HEADERS) throw IllegalStateException("demasiadas cabeceras"); if (fecha == 0L) fecha = GwHora.cabecera(l) }
        if (fecha > 0L && secure) alDarHora?.invoke(fecha) // F-150: su hora
        s.soTimeout = 0
        if (closed) { try { s.close() } catch (e: Exception) { }; throw IllegalStateException("cerrada") }
        sock = s; out = o; open = true; connecting = null
        Thread({ readLoop(inp) }, "nexo-ws").apply { isDaemon = true }.start()
    }

    private fun readLine(i: InputStream): String {
        val b = ByteArrayOutputStream()
        while (true) {
            val c = i.read()
            if (c < 0) throw IllegalStateException("conexión cerrada")
            if (c == '\n'.code) break
            if (c != '\r'.code) b.write(c)
            if (b.size() > MAX_LINE) throw IllegalStateException("línea de cabecera demasiado larga")
        }
        return b.toString("UTF-8")
    }

    private fun readFully(i: InputStream, n: Int): ByteArray {
        val b = ByteArray(n); var off = 0
        while (off < n) { val r = i.read(b, off, n - off); if (r < 0) throw IllegalStateException("conexión cerrada"); off += r }
        return b
    }

    private fun readLoop(i: InputStream) {
        var why = "cerrada"
        val msg = ByteArrayOutputStream()
        try {
            while (open) {
                val h0 = i.read(); if (h0 < 0) break
                val h1 = i.read(); if (h1 < 0) break
                vida = System.currentTimeMillis()
                val fin = (h0 and 0x80) != 0; val op = h0 and 0x0f
                var len = (h1 and 0x7f).toLong()
                if (len == 126L) { val e = readFully(i, 2); len = ((e[0].toInt() and 0xff) shl 8 or (e[1].toInt() and 0xff)).toLong() }
                else if (len == 127L) { val e = readFully(i, 8); len = 0; for (x in e) len = (len shl 8) or (x.toLong() and 0xff) }
                if (len > 4_000_000) throw IllegalStateException("trama demasiado grande")
                val mask = if ((h1 and 0x80) != 0) readFully(i, 4) else null
                val data = readFully(i, len.toInt())
                causa?.let { CuentaRed.shared.nota(it, false, data.size + 6) }
                if (mask != null) for (k in data.indices) data[k] = (data[k].toInt() xor mask[k % 4].toInt()).toByte()
                when (op) {
                    0x1, 0x0 -> { if (msg.size() + data.size > MAX_MESSAGE) throw IllegalStateException("mensaje demasiado grande"); msg.write(data); if (fin) { val t = msg.toString("UTF-8"); msg.reset(); try { onText(t) } catch (e: Exception) { } } }
                    0x8 -> { why = "el relé cerró"; break }
                    0x9 -> cola.chico(0xA, data) ?: frame(0xA, data)
                    0xA -> if (data.isNotEmpty()) { carga.contesta(data, System.currentTimeMillis()); cola.sigue() }
                    else -> { }
                }
            }
        } catch (e: Throwable) { why = e.message ?: e.javaClass.simpleName }   // también OutOfMemoryError: el hilo no muere sin avisar
        close()
        onClose(why)
    }

    private fun frame(op: Int, payload: ByteArray, o: OutputStream? = out): Boolean {
        if (o == null) return false
        synchronized(wlock) {
            try {
                val hdr = ByteArrayOutputStream()
                hdr.write(0x80 or op)
                val n = payload.size
                when {
                    n < 126 -> hdr.write(0x80 or n)
                    n < 65536 -> { hdr.write(0x80 or 126); hdr.write(n shr 8); hdr.write(n and 0xff) }
                    else -> { hdr.write(0x80 or 127); for (k in 7 downTo 0) hdr.write(((n.toLong() shr (8 * k)) and 0xff).toInt()) }
                }
                val mask = ByteArray(4).also { rnd.nextBytes(it) }
                hdr.write(mask)
                // F-226: la cabecera y lo demás, de una sola vez. En dos eran dos paquetes con su acuse, y el segundo esperaba al acuse del primero (~40 ms)
                val cab = hdr.toByteArray(); val todo = cab.copyOf(cab.size + n); for (k in 0 until n) todo[cab.size + k] = (payload[k].toInt() xor mask[k % 4].toInt()).toByte()
                o.write(todo); o.flush()
                causa?.let { CuentaRed.shared.nota(it, true, n + 10) }
                return true
            } catch (e: Exception) { return false }
        }
    }

    fun send(text: String): Boolean = open && chico(0x1, text.toByteArray(Charsets.UTF_8)).also { if (it) causa?.let { c -> CuentaRed.shared.sale(c, text) } }
    fun ping(): Boolean = open && chico(0x9, ByteArray(0))
    private fun chico(op: Int, b: ByteArray): Boolean = cola.chico(op, b) ?: frame(op, b)
    // F-102: algo grande ([de] = su id), con un latido detrás para saber cuándo lo tiene el relé (WsCarga)
    private val carga = WsCarga(); private val cola = WsCola(carga) { op, b -> frame(op, b) }
    /** ¿Tiene algo grande sin llegar? (un texto va mejor por otra) */
    internal val ocupada get() = cola.ocupada()
    /** [lee] lo da cuando le toca salir (null = ya no hace falta): lo que espera su turno no ocupa memoria. */
    internal fun sendGrande(de: String, bytes: Int, lee: () -> String?): Boolean = open && cola.grande(de, bytes) { lee()?.also { t -> causa?.let { c -> CuentaRed.shared.sale(c, t) } }?.toByteArray(Charsets.UTF_8) }
    internal fun sigue(de: String, t: Long): Boolean = open && (carga.sigue(de, t) || (cola.espera(de) && carga.saliendo(t)))
    internal fun sube(t: Long): Boolean = open && carga.sube(t)
    /** F-102: los sobres que aún hacían cola detrás de lo grande, para que salgan por la conexión que la releva. [cierra]: por aquí ya no entra ninguno más. */
    internal fun sueltaCola(cierra: Boolean = false): List<String> { if (cierra) cola.cierra(); return cola.suelta().filter { it.first == 0x1 }.map { String(it.second, Charsets.UTF_8) }.filter { it.startsWith("[\"EVENT\"") } }

    /** F-86: cortar ya, sin despedirse: en una red muerta un envío a medias tiene cogido el cerrojo de escribir y close() lo esperaría minutos. */
    fun corta() { closed = true; open = false; cola.cierra(); try { crudo?.close() } catch (e: Exception) { } }

    /** No espera a la red (F-157: lo llama el hilo principal, con cerrojos puestos): la despedida va en su hilo, detrás de lo que esté saliendo;
     *  si en DESPEDIDA_MS no pudo salir (red muerta), se corta, y con eso se suelta también el envío parado. */
    fun close() {
        closed = true
        connecting?.let { try { it.close() } catch (e: Exception) { } }   // S-A3: el que está conectando también (parar no espera 15 s)
        connecting = null
        if (!open && sock == null) return
        open = false
        val s = sock; val o = out; sock = null; out = null; val falta = cola.cierra()
        val sale = Thread({ try { falta.forEach { frame(it.first, it.second, o) }; frame(0x8, ByteArray(0), o) } catch (e: Throwable) { }; try { s?.close() } catch (e: Throwable) { } }, "nexo-ws-adios").apply { isDaemon = true }
        Thread({ try { sale.start(); sale.join(DESPEDIDA_MS) } catch (e: Throwable) { }; try { crudo?.close() } catch (e: Throwable) { } }, "nexo-ws-cierra").apply { isDaemon = true }.start()
    }
}
