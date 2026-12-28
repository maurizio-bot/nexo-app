package com.nexo.ble

import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.concurrent.ConcurrentHashMap

/**
 * Wi-Fi normal: escaneo activo de la red local (idea del dueño, ronda 2733). Sin dependencias de Android (se prueba
 * en JVM, tests/kotlin); lo arranca NexoBlePlugin junto a LanHub.
 *
 * El anuncio NSD/mDNS (Bonjour) no siempre llega: muchos routers, repetidores y redes en malla filtran el tráfico
 * multicast entre teléfonos. Por eso, al conectarse al Wi-Fi (y cada vez que la app vuelve a buscar), el teléfono
 * pregunta a toda la red "¿hay algún NEXO?":
 *  - un paquete UDP a la dirección de difusión de la red (y a 255.255.255.255), y
 *  - uno a cada dirección de la red (hasta /22, 1022 direcciones), por si el router filtra también la difusión.
 * Pregunta: "NXQ1|<marca del día>|<puerto TCP>"; quien la recibe contesta a quien preguntó "NXA1|<marca>|<puerto>".
 * Los dos avisan a la app (onPeer) con la marca, la dirección y el puerto: la app solo conecta si la marca es de un
 * contacto (la misma marca del día que en NSD) y comprueba la conexión con el cifrado. Nadie más sabe quién es.
 */
class LanBeacon(private val listener: Listener, private val udpPort: Int = PORT, private val clock: () -> Long = { System.currentTimeMillis() },
    private val redes: (() -> List<Triple<Inet4Address, Int, InetAddress?>>)? = null) {
    interface Listener {
        fun onPeer(token: String, host: String, port: Int)
        fun onLog(level: String, message: String) {}
    }

    companion object {
        // Interfaces que no son «la misma Wi-Fi»: datos móviles, túneles/VPN y (auditoría 23-11, punto 6) el grupo de Wi-Fi Direct (p2p-*):
        // barrerlo preguntaba por NEXO a quien estuviera en ese grupo (y decía nuestro token a gente que no está en nuestra red)
        internal fun skipInterface(name: String): Boolean {
            val n = name.lowercase()
            return n.startsWith("rmnet") || n.startsWith("ccmni") || n.startsWith("tun") || n.startsWith("dummy") || n.startsWith("p2p") || n.startsWith("ppp") || n.startsWith("ipsec")
        }

        const val PORT = 47824
        const val MAX_SWEEP_PREFIX = 22
        const val RECIEN_MS = 10_000L      // F-252: ni al entrar en la red, si se acaba de mirar (tres avisos seguidos eran 765 preguntas en 2 s)
        const val BARRE_MS = 300_000L      // F-191: la misma red, una a una, como mucho cada 5 min
        private val TOKEN_RE = Regex("^[0-9a-f]{16}$")
        private val KEY_RE = Regex("^[0-9a-f]{64}$")
        // Auditoría (ronda 2774): topes contra una inundación de preguntas desde la misma red (marcas distintas para
        // saltarse el "no repetir"). Sin esto el mapa crecía sin fin (memoria) y cada paquete disparaba un aviso a la
        // app y una respuesta UDP (tormenta de eventos y reflejo). Una red normal tiene unos pocos NEXO: estos topes
        // sobran para lo normal y cortan el abuso.
        const val MAX_SEEN = 2048          // direcciones recordadas como mucho (lo más viejo se olvida)
        const val WINDOW_MS = 10000L       // ventana del presupuesto
        const val MAX_PER_WINDOW = 256     // preguntas/respuestas atendidas por ventana
    }

    @Volatile private var token = ""
    // Seguridad 07-12 (hueco 3): con llave (v2, hex 64) la marca se calcula aquí por época (cambia cada epochS aunque la app duerma)
    @Volatile private var key = ""
    @Volatile private var epochS = 900L
    @Volatile private var pk = "" // F-69: sin llave, la marca del día sale de mi clave pública (lan.js lanToken): cambia sola a medianoche
    @Volatile private var tcpPort = 0
    private var socket: DatagramSocket? = null
    @Volatile private var running = false
    // "marca|host|puerto" → cuándo se avisó (no repetir). Acotado: al pasar de MAX_SEEN se olvida lo más viejo.
    private val lastSeen = object : LinkedHashMap<String, Long>(512, 0.75f, false) {
        override fun removeEldestEntry(eldest: Map.Entry<String, Long>): Boolean = size > MAX_SEEN
    }
    private var winStart = 0L
    private var winCount = 0

    val localPort: Int get() = socket?.localPort ?: 0

    /** La marca de ahora: con llave, la de la época (RidToken.lanToken); sin ella, la que dio la app (del día). */
    fun currentToken(): String {
        val k = key
        if (!KEY_RE.matches(k)) return if (pk.isEmpty()) token else try { RidToken.lanDayToken(pk, clock()) } catch (e: Exception) { token }
        return try { RidToken.lanToken(k, clock() / 1000 / epochS) } catch (e: Exception) { token }
    }

    @Synchronized
    fun start(token: String, tcpPort: Int, key: String = "", epochS: Long = 900L, pk: String = "") {
        this.token = token
        this.pk = pk
        this.key = if (KEY_RE.matches(key)) key else ""
        this.epochS = epochS.coerceAtLeast(1L)
        this.tcpPort = tcpPort
        if (socket != null) return
        val s = try { DatagramSocket(null).apply { reuseAddress = true; broadcast = true; bind(InetSocketAddress(udpPort)) } }
            catch (e: Exception) { listener.onLog("WARN", "escaneo: puerto $udpPort ocupado (${e.message})"); return }
        socket = s
        running = true
        Thread({
            val buf = ByteArray(256)
            while (running && !s.isClosed) {
                try {
                    val p = DatagramPacket(buf, buf.size)
                    s.receive(p); CuentaRed.shared.nota("busca", false, p.length)
                    handle(String(p.data, 0, p.length, Charsets.UTF_8), p.address, p.port)
                } catch (e: Exception) { if (running) listener.onLog("WARN", "escaneo: ${e.message}") }
            }
        }, "nexo-lan-beacon").apply { isDaemon = true }.start()
    }

    @Synchronized
    fun stop() {
        running = false
        try { socket?.close() } catch (e: Exception) {}
        socket = null
    }

    // F-191: qué red (mi dirección y su tamaño) se miró una a una y cuándo. Cada vuelta a la app repetía las 254 preguntas aunque se acabara de mirar.
    // Quien llega entre medias no espera: pregunta él al entrar en la red (y aquí se le contesta y se le conoce), y la difusión sale siempre
    private var barridaRed = ""
    private var barridaAt = 0L

    /** Pregunta a la red. sweep: también una a una a cada dirección; siempre = false: solo si esa red no se miró así hace < BARRE_MS. */
    fun scan(sweep: Boolean, siempre: Boolean = true) {
        val s = socket ?: return
        val tk = currentToken()
        if (tk.isEmpty()) return
        val msg = "NXQ1|$tk|$tcpPort".toByteArray(Charsets.UTF_8)
        Thread({
            val targets = LinkedHashSet<InetAddress>()
            targets.add(InetAddress.getByName("255.255.255.255"))
            val nets = redes?.invoke() ?: localNets()
            val red = nets.map { "${it.first.hostAddress}/${it.second}" }.sorted().joinToString(",")
            val una = sweep && toma(red, siempre)
            nets.forEach { (addr, prefix, bcast) ->
                bcast?.let { targets.add(it) }
                if (una && prefix >= MAX_SWEEP_PREFIX && prefix <= 30) targets.addAll(hostsOf(addr, prefix))
            }
            var n = 0
            targets.forEach { t ->
                try { s.send(DatagramPacket(msg, msg.size, t, udpPort)); n++; CuentaRed.shared.nota("busca", true, msg.size) } catch (e: Exception) {}
                if (n % 64 == 0) try { Thread.sleep(5) } catch (e: InterruptedException) {}
            }
            if (una && (nets.isEmpty() || n <= nets.size + 1)) synchronized(this) { barridaRed = "" } // no salió: la próxima, sí
            listener.onLog("INFO", "escaneo de la red: $n preguntas (${nets.size} red(es)${if (una) ", una a una" else ""})")
        }, "nexo-lan-scan").apply { isDaemon = true }.start()
    }

    // ¿Toca mirarla una a una? Se apunta ya, antes de preguntar: los que lleguen mientras no la repiten
    private var debe = false // F-252: el de entrada que se saltó por recién hecho pudo ser otra red con las mismas direcciones: sale en la siguiente
    @Synchronized private fun toma(red: String, siempre: Boolean): Boolean {
        if (red == barridaRed && clock() - barridaAt in 0..(if (siempre || debe) RECIEN_MS else BARRE_MS)) { if (siempre) debe = true; return false }
        debe = false; barridaRed = red; barridaAt = clock(); return true
    }

    /** Pregunta a direcciones concretas (pruebas; o una dirección conocida). */
    fun probe(targets: List<InetSocketAddress>) {
        val s = socket ?: return
        val msg = "NXQ1|${currentToken()}|$tcpPort".toByteArray(Charsets.UTF_8)
        targets.forEach { t -> try { s.send(DatagramPacket(msg, msg.size, t)) } catch (e: Exception) {} }
    }

    internal fun handle(text: String, from: InetAddress, fromPort: Int, now: Long = System.currentTimeMillis()) {
        val f = text.split('|')
        if (f.size != 3 || (f[0] != "NXQ1" && f[0] != "NXA1")) return
        val t = f[1]
        val port = f[2].toIntOrNull() ?: return
        val mine = currentToken()
        if (!TOKEN_RE.matches(t) || t == mine || t == token || port !in 1..65535) return
        val host = from.hostAddress ?: return
        // Auditoría (ronda 2774): presupuesto por ventana. Una inundación de preguntas (marcas distintas) se corta aquí
        // para no responder ni avisar a la app miles de veces (tormenta de eventos y reflejo UDP).
        synchronized(lastSeen) {
            if (now - winStart > WINDOW_MS) { winStart = now; winCount = 0 }
            if (++winCount > MAX_PER_WINDOW) return
        }
        // Contestar a una pregunta (aunque ya lo conozcamos: el otro puede haberse reiniciado)
        if (f[0] == "NXQ1" && mine.isNotEmpty()) {
            val reply = "NXA1|$mine|$tcpPort".toByteArray(Charsets.UTF_8)
            try { socket?.send(DatagramPacket(reply, reply.size, from, fromPort)); CuentaRed.shared.nota("busca", true, reply.size) } catch (e: Exception) {}
        }
        val key = "$t|$host|$port"
        val fresh = synchronized(lastSeen) {
            if (now - (lastSeen[key] ?: 0L) < 10000L) return
            lastSeen[key] = now // el mapa se olvida de lo más viejo al pasar de MAX_SEEN (removeEldestEntry)
            true
        }
        if (fresh) listener.onPeer(t, host, port)
    }

    internal fun seenSize(): Int = synchronized(lastSeen) { lastSeen.size }

    // Redes IPv4 locales (Wi-Fi): dirección, prefijo y difusión. Sin las de loopback ni las de datos móviles
    private fun localNets(): List<Triple<Inet4Address, Int, InetAddress?>> {
        val out = ArrayList<Triple<Inet4Address, Int, InetAddress?>>()
        try {
            NetworkInterface.getNetworkInterfaces()?.toList()?.forEach { ni ->
                if (!ni.isUp || ni.isLoopback || ni.isVirtual) return@forEach
                if (skipInterface(ni.name)) return@forEach
                ni.interfaceAddresses.forEach { ia ->
                    val a = ia.address
                    if (a is Inet4Address && a.isSiteLocalAddress) out.add(Triple(a, ia.networkPrefixLength.toInt(), ia.broadcast))
                }
            }
        } catch (e: Exception) {}
        return out
    }

    internal fun hostsOf(addr: Inet4Address, prefix: Int): List<InetAddress> {
        val b = addr.address
        val ip = ((b[0].toInt() and 255) shl 24) or ((b[1].toInt() and 255) shl 16) or ((b[2].toInt() and 255) shl 8) or (b[3].toInt() and 255)
        val mask = if (prefix == 0) 0 else (-1 shl (32 - prefix))
        val net = ip and mask
        val count = (1 shl (32 - prefix)) - 2
        val out = ArrayList<InetAddress>(maxOf(0, count))
        for (i in 1..count) {
            val h = net + i
            if (h == ip) continue
            out.add(InetAddress.getByAddress(byteArrayOf((h ushr 24).toByte(), (h ushr 16).toByte(), (h ushr 8).toByte(), h.toByte())))
        }
        return out
    }
}
