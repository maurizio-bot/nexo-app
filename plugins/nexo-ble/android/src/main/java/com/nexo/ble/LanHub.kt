package com.nexo.ble

import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import org.json.JSONObject

/**
 * Wi-Fi normal (misma red): conexiones TCP entre teléfonos NEXO. Sin dependencias de Android (se prueba en JVM,
 * tests/kotlin); el descubrimiento (NSD) y los avisos a la app los pone NexoBlePlugin.
 *
 * Cada mensaje es un marco [longitud int32][texto UTF-8] con el mismo JSON que viaja por Bluetooth (ya cifrado de
 * extremo a extremo por la app). El primer marco de cada lado es el saludo {"h":1,"nx":"<NEXO ID>"}: la conexión
 * queda asociada a ese NEXO ID. La app no la usa hasta comprobarla con el cifrado (solo el contacto de verdad puede
 * responder), así que un saludo falso no sirve para leer ni para suplantar.
 * Si los dos se conectan a la vez queda una sola conexión: la que abrió el de NEXO ID menor.
 * Latido nativo (v2728+1): cada pingMs un {"h":0,"ts":…} que el otro contesta {"h":2,"ts":…} desde su hilo nativo
 * (no depende de que la app esté en primer plano: en segundo plano Android no ejecuta su JavaScript). Mide el tiempo
 * de ida y vuelta (calidad del Wi-Fi) y cierra la conexión si en deadMs no llega nada.
 * Tor (ronda 2735): la misma pieza sirve para hablar por Tor: proxy = el SOCKS de Tor (las direcciones .onion se
 * resuelven dentro de Tor) y bindHost = 127.0.0.1 (solo Tor entra por el servicio oculto).
 * F-191 (b) 2: con la app detrás y nada en curso el latido se espacia (ver toca).
 * Ronda 2772 (pantalla apagada): los tiempos se miden con clock (en Android, elapsedRealtime: sigue contando con el
 * teléfono dormido y no salta si se cambia la hora) y el latido sabe que el teléfono durmió (ver tick).
 */
class LanHub(private val myId: () -> String, private val listener: Listener,
             private val pingMs: Long = 4000L, private val deadMs: Long = 30000L,
             private val proxy: Proxy? = null, private val bindHost: InetAddress? = null,
             private val clock: () -> Long = { System.nanoTime() / 1_000_000L },
             private val autoPing: Boolean = true, // (autoPing = false: sin hilo del latido; las pruebas llaman a tick)
             // 3272: antes de conectar, quien lo usa puede preparar el socket (en el teléfono: atarlo a la red Wi-Fi aunque la red por
             // defecto sean los datos móviles, que es lo que pasa con un Wi-Fi sin internet). Si falla, se conecta como siempre.
             private val prepare: ((Socket) -> Unit)? = null,
             // Decisión del dueño 23-11 (12A, auditoría T-W1): ¿es mi contacto? (true / false / null = no se sabe aún). Una conexión
             // ENTRANTE ya no recibe mi saludo (con mi NEXO ID fijo) hasta que diga quién es y sea mi contacto: antes cualquiera de la
             // misma Wi-Fi abría el puerto y se llevaba el NEXO ID de todos (y los seguía de red en red).
             private val knows: ((String) -> Boolean?)? = null,
             // F-26: el servicio sin la app (LanSinApp): siempre está «dormido» y allí nadie comprueba conexiones; lo dice al conectar
             private val siempreDuerme: Boolean = false,
             private val red: CuentaRed = CuentaRed.shared,
             // F-252: cómo está mi Wi-Fi (banda y señal), para el registro de un fallo
             private val miWifi: (() -> String)? = null) {
    interface Listener {
        fun onUp(nx: String)
        fun onDown(nx: String)
        // F8: con el motivo del cierre; por defecto lo ignora (los oyentes viejos y las pruebas no cambian)
        fun onDown(nx: String, motivo: String) { onDown(nx) }
        fun onMessage(nx: String, text: String)
        fun onLog(level: String, message: String) {}
    }

    companion object {
        // F-38: comprobaciones y avisos de fondo de la app (rutas, calidad, claves): no son uso (CONTROL de aware_enlace.js, igual)
        private val FONDO = setOf("lp", "lv", "lw", "oc", "or", "rt", "rk", "rq", "rp", "cq", "kx")
        fun fondo(t: String): Boolean {
            if (!t.startsWith("{")) return false
            val i = t.substring(0, minOf(t.length, 100)).indexOf("\"type\":\"")
            return i >= 0 && t.length > i + 10 && t[i + 10] == '"' && t.substring(i + 8, i + 10) in FONDO
        }
        const val ENLACE_QUIETO_MS = 90_000L // F-38: respaldo del cierre por falta de uso (la app lo hace a los 60 s)
        const val MAX_FRAME = 48 * 1024 * 1024
        // F1 E4 (#28/#36): tope duro del plazo para un par que avisó que se duerme, y su latido espaciado (no despertarlo cada 4 s)
        const val DOZE_DEAD_MS = 10 * 60_000L
        const val DOZE_PING_MS = 60_000L
        // F-191 (b) 2: con la app detrás y nada en curso (ver toca): la señal se vuelve a medir cada tanto, y una lenta se mide como siempre
        const val MEDIR_MS = 30_000L
        // F-210: eran 250 ms, y el Wi-Fi de un teléfono dormido contesta en 300-900 (S23, 26-12): al que más dormía se le preguntaba cada 4 s.
        // Hasta 1 s se espacia igual: los plazos cuentan desde lo último que se oyó, no desde la pregunta. Más de 1 s, cada vuelta
        const val RTT_SANO_MS = 1_000L
        const val RTT_LENTO_MS = 250L // desde aquí pregunta también el que espera, una vuelta antes: así su respuesta tardía no pasa de los 12 s de la app
        private const val READ_BLOCK = 64 * 1024
        private const val TROZO = 16 * 1024 // los trozos de archivo por Wi-Fi son de 24 KB (LAN_FILE_CHUNK)
        // Auditoría (ronda 2774): el saludo es un JSON diminuto ({"h":1,"nx":"nx········"}, unas decenas de bytes). Se
        // lee con este tope, no con MAX_FRAME: así alguien de la misma red no puede decir que su saludo mide 48 MB para
        // que el teléfono reserve esa memoria de golpe (con varias conexiones así, la app se quedaba sin memoria).
        const val HELLO_MAX = 8192
        // Tope de conexiones a medio saludar (aún sin comprobar quién es). Más de esto = avalancha: se cierra la más
        // vieja sin saludar para dejar sitio (un contacto de verdad saluda en el acto y no se queda en esta cola).
        const val MAX_PREAUTH = 64
        // Auditoría 23-11 (T-D2): tras un saludo (que cualquiera de la red puede inventar), cada marco reservaba hasta 48 MB de golpe
        // con solo mandar 4 bytes. Hasta que la app compruebe con el cifrado que es el contacto (markVerified), los marcos son de
        // como mucho 512 KB (un mensaje normal y la comprobación caben de sobra) y hay como mucho MAX_UNVERIFIED conexiones así: si
        // llega otra, se cierra la más vieja sin comprobar (un contacto de verdad se comprueba en cuanto su app despierta).
        const val UNVERIFIED_FRAME = 512 * 1024
        const val MAX_UNVERIFIED = 16
        const val CONNECT_TIMEOUT_MS = 5000
        const val CRUCE_MS = 3_000L
        // F-252: por qué no se pudo: EHOSTUNREACH en la misma red = nadie contestó a la pregunta de «quién tiene esa dirección»
        fun porQue(m: String): String = when {
            m.contains("EHOSTUNREACH") -> "nadie contestó por esa dirección"
            m.contains("ECONNREFUSED") || m.contains("refused", true) -> "rechazó la conexión"
            m.contains("ENETUNREACH") -> "sin red"
            m.contains("ENETDOWN") -> "sin red"
            m.contains("ETIMEDOUT") -> "sin respuesta"
            Regex("E[A-Z]{3,}").containsMatchIn(m) -> "otro" // otro código de Android (el plazo «after N ms» va en todos)
            m.contains("after") || m.contains("timed out", true) -> "sin respuesta"
            else -> "otro"
        }
        const val TOR_CONNECT_TIMEOUT_MS = 90000 // un circuito hasta un .onion puede tardar
        const val HELLO_TIMEOUT_MS = 8000
        const val WAKE_GRACE_MS = 8000L // ronda 2772: al despertar, margen para que el otro conteste antes de cerrar
    }

    // F-191 (b): el latido (y el aviso de sueño) aparte de los mensajes; por Tor no: no es la red local
    private val cuenta = proxy == null && bindHost == null
    private fun nota(t: String, sale: Boolean, bytes: Int) { red.nota(if (!cuenta) "tor" else if (t.startsWith("{\"h\":")) "latido" else "local", sale, bytes + 4) } // bytes: lo que viaja · F-226: lo de Tor, aparte

    private inner class Conn(val socket: Socket, val outbound: Boolean) {
        val out = DataOutputStream(BufferedOutputStream(socket.getOutputStream(), 65536))
        @Volatile var nx: String? = null
        @Volatile var lastRx = 0L
        @Volatile var usoAt = 0L // F-38: último mensaje de la app, de ida o de vuelta (sin el latido)
        @Volatile var graceUntil = 0L
        @Volatile var rtt = -1L
        @Volatile var ida = 0L // F-210: la última ida y vuelta, sin media: una muy lenta se vuelve a medir ya
        @Volatile var verified = false
        @Volatile var corto = false // F-210: entiende las llamadas en binario (LanCorto), lo dijo en su saludo
        @Volatile var leidos = 0 // bytes del último marco (solo su hilo de lectura)
        @Volatile var adoptedAt = 0L
        // F1 E4 (#28/#36): el otro avisó que se duerme ({"h":3,"z":1}, solo tras comprobar la conexión): plazo largo (DOZE_DEAD_MS)
        @Volatile var peerDoze = false
        @Volatile var pendingDoze = false // CAMBIOS (b): su z:1 llegó antes de comprobarlo; cuenta al comprobarlo (markVerified)
        @Volatile var lastPing = 0L
        // F-252: desde cuándo una pregunta mía espera respuesta (0 = contestada). Oír al otro no prueba que lo mío le llegue
        @Volatile var ecoDesde = 0L
        @Volatile var grandeAt = -1L // último trozo de archivo, de ida o de vuelta: la pregunta o su respuesta van detrás en la cola
        @Volatile var orden = 0L // F-252: el número de quien abre; el mayor es el último que abrió (0 = versión sin él)
        // se apunta antes de escribir: la respuesta puede llegar antes de volver de la escritura
        fun late(now: Long): Boolean {
            val nueva = ecoDesde == 0L; if (nueva) ecoDesde = now
            if (tryWrite("{\"h\":0,\"ts\":$now}")) { lastPing = now; return true }
            if (nueva) ecoDesde = 0L
            return false
        }
        @Volatile var oidoPing = -1L // F-226: cuándo preguntó él por última vez
        @Volatile var lastTx = 0L // F-191 (b) 2: último mensaje mandado; sin oír nada después = hay algo en curso
        @Volatile var escribeDesde = 0L // F-26: desde cuándo hay una escritura en curso (hora del hub; 0 = ninguna)
        @Volatile var reloj: () -> Long = { 0L }
        private val lock = java.util.concurrent.locks.ReentrantLock()
        fun write(text: String) {
            val b = (if (corto) LanCorto.mete(text) else null) ?: text.toByteArray(Charsets.UTF_8)
            lock.lock(); try { escribeDesde = reloj(); out.writeInt(b.size); out.write(b); out.flush() } finally { escribeDesde = 0L; lock.unlock() }
            if (b.size >= TROZO) grandeAt = reloj()
            nota(text, true, b.size) // ya suelto el candado: contado = se puede volver a escribir
        }
        // F1 E4: el latido no espera detrás de una escritura grande (si hay una en curso, ya salen bytes): false = no se mandó
        fun tryWrite(text: String): Boolean {
            if (!lock.tryLock()) return false
            val b = text.toByteArray(Charsets.UTF_8)
            try { out.writeInt(b.size); out.write(b); out.flush() } finally { lock.unlock() }
            nota(text, true, b.size); return true
        }
        fun close() { try { socket.close() } catch (e: Exception) {} }
    }

    private var server: ServerSocket? = null
    private val conns = ConcurrentHashMap<String, Conn>() // NEXO ID → conexión en uso
    private val preAuth = java.util.concurrent.ConcurrentLinkedQueue<Conn>() // a medio saludar (aún sin NEXO ID); se acota
    @Volatile private var running = false

    val port: Int get() = server?.localPort ?: 0

    @Synchronized
    fun start(): Int {
        server?.let { return it.localPort }
        val s = if (bindHost != null) ServerSocket(0, 50, bindHost) else ServerSocket(0)
        server = s
        running = true
        if (autoPing) Thread({
            var last = clock()
            while (running) {
                try { Thread.sleep(pingMs) } catch (e: InterruptedException) { break }
                val now = clock()
                tick(now, now - last)
                last = now
            }
        }, "nexo-lan-ping").apply { isDaemon = true }.start()
        Thread({
            while (running && !s.isClosed) {
                try { val sock = s.accept(); handle(Conn(sock, false)) } catch (e: Exception) { if (running) listener.onLog("WARN", "accept: ${e.message}") }
            }
        }, "nexo-lan-accept").apply { isDaemon = true }.start()
        return s.localPort
    }

    private val ultimoOrden = java.util.concurrent.atomic.AtomicLong(0)
    // la hora, para que tras reiniciar la app siga siendo mayor que los de antes
    private fun nuevoOrden(): Long = ultimoOrden.updateAndGet { maxOf(it + 1, System.currentTimeMillis()) }
    // F-252: ms que lo mío lleva sin contestar (0 si contesta, o si hay algo grande de por medio)
    private fun sinEco(c: Conn, now: Long): Long = if (c.ecoDesde == 0L || c.escribeDesde > 0L || c.grandeAt >= 0 && now - c.grandeAt < pingMs * 3) 0L else now - c.ecoDesde
    private val intentando = ConcurrentHashMap.newKeySet<String>()
    fun connect(host: String, port: Int) {
        // F-252: uno a la vez al mismo sitio (cada aviso de «está en la red» abría otro, y al entrar juntos se cerraban entre sí)
        val sitio = "$host:$port"
        if (proxy == null && !intentando.add(sitio)) return // por Tor no: un circuito colgado cerraría el paso 90 s
        Thread({
            try {
                // Por Tor: la dirección no se resuelve aquí (createUnresolved): el SOCKS de Tor la lleva al .onion
                val sock = if (proxy != null) Socket(proxy) else Socket()
                if (proxy == null) try { prepare?.invoke(sock) } catch (e: Exception) { }
                val addr = if (proxy != null) InetSocketAddress.createUnresolved(host, port) else InetSocketAddress(host, port)
                sock.connect(addr, if (proxy != null) TOR_CONNECT_TIMEOUT_MS else CONNECT_TIMEOUT_MS)
                handle(Conn(sock, true))
            } catch (e: Exception) { listener.onLog("WARN", "conectar $host:$port: ${e.message}" + if (proxy == null) " [${porQue(e.message ?: "")}; mi Wi-Fi ${miWifi?.invoke() ?: "?"}]" else "") }
            finally { intentando.remove(sitio) }
        }, "nexo-lan-connect").apply { isDaemon = true }.start()
    }

    /**
     * F-38: conectar por una red concreta (Wi-Fi Aware), no por el Wi-Fi: `ata` pone el socket en ella y, si no puede, no se conecta (por
     * otra red esa dirección no lleva a nadie). `fin`: si se abrió, y si no por qué. Lo demás, como cualquier conexión.
     */
    fun connectPor(addr: InetAddress, port: Int, ata: (Socket) -> Unit, fin: (Boolean, String) -> Unit) {
        Thread({
            val sock = Socket()
            try {
                ata(sock)
                sock.connect(InetSocketAddress(addr, port), CONNECT_TIMEOUT_MS)
                handle(Conn(sock, true))
            } catch (e: Exception) { try { sock.close() } catch (x: Exception) {}; fin(false, e.message ?: e.javaClass.simpleName); return@Thread }
            fin(true, "")
        }, "nexo-lan-connect").apply { isDaemon = true }.start()
    }
    @Volatile var cuentaUso = false // F-38: solo mientras hay enlace Aware
    private fun connSi(nx: String, addr: InetAddress): Conn? = conns[nx.lowercase()]?.takeIf { it.socket.inetAddress == addr }
    /** F-38: cierra la conexión con ese contacto solo si va por esa dirección. */
    fun closeSi(nx: String, addr: InetAddress): Boolean { drop(connSi(nx, addr) ?: return false, "cierre propio"); return true }
    /** F-38: ms sin mensajes de la app en la conexión que va por esa dirección (-1: no hay). */
    fun quietoSi(nx: String, addr: InetAddress): Long { val c = connSi(nx, addr) ?: return -1L; return clock() - maxOf(c.usoAt, c.adoptedAt) }

    /**
     * Una vuelta del latido (la hace el hilo del latido cada pingMs; las pruebas la llaman con horas simuladas): cierra lo
     * que lleva deadMs sin recibir nada y manda un ping a lo demás. Ronda 2772: con la pantalla apagada el teléfono
     * duerme y este hilo no corre (Thread.sleep no avanza dormido), pero clock sí; la vuelta llega mucho más tarde de lo
     * normal (gap) y el silencio puede ser solo eso: antes de cerrar se manda un ping y se espera un margen a que el otro
     * conteste. Antes se cerraban enlaces sanos al despertar.
     */
    fun tick(now: Long, gap: Long) {
        val slept = gap > pingMs * 3
        val grace = maxOf(WAKE_GRACE_MS, pingMs * 2)
        // F1 E4: primero los plazos de TODAS las conexiones, luego los pings (sin esperar a una escritura grande: tryWrite)
        val vivos = conns.values.toList().filter { c ->
            val eco = if (c.peerDoze) 0L else sinEco(c, now)
            val quiet = maxOf(now - c.lastRx, eco)
            // F-26: con una escritura atascada no hay plazo largo: ese hilo manda también a los demás contactos
            val atascada = c.escribeDesde.let { it > 0L && now - it > deadMs }
            val dead = if (c.peerDoze && !atascada) DOZE_DEAD_MS else deadMs
            if (slept && quiet > dead - grace) c.graceUntil = maxOf(c.graceUntil, now + grace)
            if (quiet > dead && now >= c.graceUntil) { listener.onLog("INFO", "${c.nx} sin respuesta en ${quiet / 1000} s${if (c.peerDoze) " (dormido)" else ""}${if (eco > dead) " (se le oye, pero no contesta a lo mío)" else ""}: se cierra [ida y vuelta ${c.rtt} ms, la última ${c.ida} ms; mi Wi-Fi ${miWifi?.invoke() ?: "?"}]"); drop(c, "silencio ${quiet / 1000} s"); false } else true
        }
        if (cuenta && vivos.isNotEmpty()) { red.late("v"); vivos.forEach { apunta(it, now) } }
        vivos.forEach { c ->
            // F-26: mientras conteste (oculto pero despierto), el latido de siempre; callado, cada minuto (no despertarlo cada 4 s)
            if (c.peerDoze && now - c.lastRx > deadMs && now - c.lastPing < DOZE_PING_MS) return@forEach
            if (!toca(c, now)) return@forEach
            try { c.late(now) } catch (e: Exception) { drop(c, "escritura: ${e.message}") }
        }
    }

    /**
     * F-191 (b) 2: ¿se pregunta en esta vuelta? A la vista, en cada una (4 s), como siempre. Detrás, cada 4 s eran 105 paquetes por minuto y
     * contacto (151 mil al día); con el enlace sano y nada en curso basta con oír algo cada ~8 s, venga de quien venga: pregunta quien abrió la
     * conexión y el otro espera a oírlo. Los plazos no cambian (12 s la app, 30 s el cierre, siempre desde lo último que se oyó), así que si el
     * contacto se va se nota igual de pronto. Una versión vieja sigue preguntando cada 4 s y se le contesta: no corta.
     */
    private fun espaciado(c: Conn): Boolean = ((dozing || c.peerDoze) && c.verified || siempreDuerme) && c.rtt in 0..RTT_SANO_MS && c.ida <= RTT_SANO_MS && c.lastTx <= c.lastRx // (en el servicio sin la app nadie comprueba)
    // F-226: solo cuenta. esp = espaciado; si no, el porqué: vista (los dos a la vista), sinver (sin comprobar), sinmed (sin medir aún), lento (más de 1 s),
    // curso (algo mandado y sin oír nada después); callado = dormido que no contesta, cada minuto
    private fun apunta(c: Conn, now: Long) {
        red.late("n"); if (c.peerDoze) red.late("dorm"); if (dozing) red.late("yo")
        if (c.rtt >= 0) { red.late("rn"); red.late("rt", c.rtt); if (c.ida > RTT_LENTO_MS) red.late("r250") }
        red.late(when {
            c.peerDoze && now - c.lastRx > deadMs -> "callado"
            espaciado(c) -> "esp"
            !dozing && !c.peerDoze && !siempreDuerme -> "vista"
            !c.verified && !siempreDuerme -> "sinver"
            c.rtt < 0 -> "sinmed"
            c.rtt > RTT_SANO_MS || c.ida > RTT_SANO_MS -> "lento"
            else -> "curso"
        })
    }
    private fun toca(c: Conn, now: Long): Boolean {
        if (!espaciado(c)) return true
        // F-210: a la vista y el otro dormido, cada pregunta lo despierta y él no puede preguntar: una vuelta sí y otra no
        // F-226: con uno lento preguntaban los dos (33 marcos por minuto en vez de 19, medido): mientras el que abrió ya pregunte, el que espera no
        val lento = (c.rtt > RTT_LENTO_MS || c.ida > RTT_LENTO_MS) && !(c.oidoPing >= 0 && now - c.oidoPing <= pingMs * 3)
        return now - c.lastRx >= (if (!dozing && !siempreDuerme || c.outbound || lento) pingMs * 3 / 2 else pingMs * 2) || now - c.lastPing >= MEDIR_MS
    }

    // F1 E4 (#28/#36): este teléfono pasa a segundo plano (z = true) o vuelve (false). Con la CPU dormida el latido no sale y el otro
    // cortaba a los 31 s («silencio_31_s» + EOF al despertar): se le avisa para que use el plazo largo. En un hilo: nunca red en el principal.
    @Volatile var dozing = false
        private set
    // abrir y ocultar deprisa son dos hilos: cada uno manda cómo está AHORA, de uno en uno (el último aviso siempre es el bueno)
    private fun avisaDoze(c: Conn) = synchronized(c) { c.write("{\"h\":3,\"z\":${if (dozing) 1 else 0}}") }
    fun setDozing(z: Boolean) {
        dozing = z
        val cs = conns.values.filter { it.verified }
        if (cs.isEmpty()) return
        // F-191 (b) 2: al volver a la app se pregunta ya (detrás el latido va espaciado)
        Thread({ cs.forEach { c -> try { avisaDoze(c); if (!z) { c.late(clock()) } } catch (e: Exception) { } } }, "nexo-lan-doze").apply { isDaemon = true }.start()
    }

    /** Manda un mensaje al contacto. false si no hay conexión (o se acaba de caer). */
    fun send(nx: String, text: String): Boolean {
        val c = conns[nx.lowercase()] ?: return false
        return try { c.lastTx = clock(); if (cuentaUso && !fondo(text)) c.usoAt = c.lastTx; c.write(text); c.lastTx = clock(); true } catch (e: Exception) { drop(c, "escritura: ${e.message}"); false }
    }

    /** Cierra la conexión con ese contacto (la app dejó de recibir de él: Wi-Fi caído sin aviso). */
    fun close(nx: String) { conns[nx.lowercase()]?.let { drop(it, "cierre propio") } }

    fun isUp(nx: String): Boolean = conns.containsKey(nx.lowercase())
    // F1 E4 (condición 1 revisora / e2 validador): SIN keepalive TCP (en Android sondea a las ~2 h, y TCP_KEEPIDLE no está en todas las API):
    // un par dormido que de verdad se fue se cubre con e1 (no es camino listo: lo nuevo va por BT/NET) + el tope de 10 min sin byte real.
    // F1 E4 (e1 del validador) + F-26: un par que avisó que se duerme y lleva callado más de deadMs NO es camino listo (un socket medio abierto
    // acepta escrituras en el búfer sin fallar): lo nuevo sale por BT/NET. Oculto pero contestando el latido sí lo es: por el Wi-Fi local
    // también recibe con la app oculta o cerrada (F-69) y puede ser el único camino. Al preguntar por uno callado se le manda un latido (en
    // un hilo): si contesta, en el siguiente repaso de la bandeja vuelve a estar listo. Así no se cierra este camino.
    fun isDozing(nx: String): Boolean = conns[nx.lowercase()]?.peerDoze == true
    fun isReady(nx: String): Boolean {
        val c = conns[nx.lowercase()] ?: return false
        val t = clock()
        if (!c.peerDoze || t - c.lastRx <= deadMs && sinEco(c, t) <= deadMs) return true
        if (t - c.lastPing >= pingMs) { c.lastPing = t; Thread({ try { c.late(t) } catch (e: Exception) { } }, "nexo-lan-doze").apply { isDaemon = true }.start() }
        return false
    }

    /** Calidad de cada conexión: NEXO ID, tiempo de ida y vuelta medio (ms, -1 si aún no hay) y ms sin recibir nada. */
    fun quality(): List<Triple<String, Long, Long>> {
        val now = clock()
        return conns.entries.map { Triple(it.key, it.value.rtt, now - it.value.lastRx) } // un dormido callado sale «sin recibir» N s: la app lo da por malo (último recurso)
    }
    /** F-191 (b) 2: ms sin oír que cuentan para la señal. Con el latido espaciado, callar entre dos preguntas es lo esperado y no pasa de una vuelta;
     *  si la última pregunta lleva más de 1 s sin respuesta o ya son 3 vueltas (12 s, el límite de la app), el silencio de verdad. */
    fun idleApp(nx: String): Long {
        val c = conns[nx.lowercase()] ?: return -1L
        val now = clock(); val eco = sinEco(c, now); val idle = maxOf(now - c.lastRx, if (eco > pingMs * 5) eco else 0L) // 5 vueltas: una respuesta lenta no es que no llegue
        val sinContestar = c.lastPing > c.lastRx && now - c.lastPing > 1_000L
        return if (idle <= pingMs || !espaciado(c) || sinContestar || idle > pingMs * 3) idle else pingMs
    }
    fun peers(): List<String> = conns.keys().toList()
    // Dirección del contacto en la red (archivos grandes: BigFile va por un socket aparte, no por esta conexión)
    fun address(nx: String): InetAddress? = conns[nx.lowercase()]?.socket?.inetAddress

    @Synchronized
    fun stop() {
        running = false
        try { server?.close() } catch (e: Exception) {}
        server = null
        // Se vacía con poll() (no iterando): los hilos de lectura pueden quitar de la cola a la vez y un iterador
        // sobre ella lanzaría NoSuchElementException (visto en CI).
        while (true) { (preAuth.poll() ?: break).close() }
        conns.values.toList().forEach { drop(it, "parada") }
    }

    private fun handle(c: Conn) {
        c.reloj = clock
        c.lastRx = clock()
        // Mientras no haya saludado va a esta cola acotada. Una avalancha de conexiones que no saludan cierra a las más
        // viejas (antes había un hilo de lectura por conexión, sin tope: miles de conexiones = la app sin memoria).
        preAuth.add(c)
        var evicted = 0
        while (preAuth.size > MAX_PREAUTH) {
            val old = preAuth.poll() ?: break
            if (old === c) { preAuth.add(c); break }
            old.close(); evicted++
        }
        if (evicted > 0) listener.onLog("WARN", "Wi-Fi: $evicted conexión(es) sin saludar cerradas (tope $MAX_PREAUTH)")
        var motivo = "fin de la lectura" // F8: lo que ve onDown si el bucle acaba sin excepción (el otro cerró limpio)
        Thread({
            try {
                c.socket.tcpNoDelay = true
                c.socket.soTimeout = if (proxy != null || bindHost != null) HELLO_TIMEOUT_MS * 6 else HELLO_TIMEOUT_MS
                if (c.outbound) c.orden = nuevoOrden()
                val myHello = JSONObject().put("h", 1).put("nx", myId()).toString().dropLast(1) + ",\"b\":1" + (if (c.outbound) ",\"o\":${c.orden}" else "") + "}" // «h» siempre primero (nota)
                if (c.outbound) c.write(myHello) // quien conecta (ya reconoció la marca de su contacto) saluda primero
                val input = DataInputStream(BufferedInputStream(c.socket.getInputStream(), 65536))
                val helloStr = readFrame(input, HELLO_MAX)
                if (SafeJson.reject(helloStr)) throw Exception("saludo descomunal") // no dejar que un saludo muy anidado tumbe el analizador
                val hello = JSONObject(helloStr)
                val nx = hello.optString("nx").lowercase()
                if (hello.optInt("h") != 1 || !Regex("^nx[0-9a-z]{8}$").matches(nx) || nx == myId().lowercase()) throw Exception("saludo no válido")
                if (!c.outbound) {
                    if (knows?.invoke(nx) == false) throw Exception("saludo de quien no es contacto")
                    c.write(myHello)
                }
                c.corto = hello.optInt("b") == 1; if (!c.outbound) c.orden = hello.optLong("o", 0L)
                c.nx = nx
                c.socket.soTimeout = 0
                preAuth.remove(c)
                if (!adopt(nx, c)) { c.close(); return@Thread }
                listener.onUp(nx)
                if (siempreDuerme) c.write("{\"h\":3,\"z\":1}")
                while (true) {
                    // El tope se mira al llegar el marco. Uno grande de una conexión aún sin comprobar se lee y se tira por partes, sin
                    // reservarlo ni cortar la conexión: la app tampoco lo usaría (lan.js no acepta nada hasta comprobarla).
                    val antes = c.lastRx
                    val f = readFrame(input, true, { n -> c.lastRx = clock(); if (n >= TROZO) c.grandeAt = c.lastRx }, { c.leidos = it }) { if (c.verified) MAX_FRAME else UNVERIFIED_FRAME }
                    if (f == null) { listener.onLog("INFO", "Wi-Fi: marco grande de ${c.nx} antes de comprobar la conexión: descartado"); continue }
                    c.lastRx = clock(); nota(f, false, c.leidos)
                    if (f.startsWith("{\"h\":0,")) { c.oidoPing = c.lastRx; c.write("{\"h\":2," + f.substring(7)); continue }
                    // F1 E4: aviso de sueño del otro; solo cuenta de una conexión ya comprobada (un extraño de la red no alarga plazos)
                    // e3: el aviso no es vida (z:1 repetido no alarga el tope de 10 min desde el último byte real); es por socket (Conn)
                    if (f.startsWith("{\"h\":3,")) {
                        c.lastRx = antes; val z = f.contains("\"z\":1")
                        // CAMBIOS 2.ª (3): bajo el candado de la conexión, para no cruzarse con markVerified (pendiente perdido)
                        synchronized(c) { if (c.verified) { c.peerDoze = z; if (!z) { c.lastRx = clock(); c.ecoDesde = 0L } } else c.pendingDoze = z }
                        continue
                    }
                    if (f.startsWith("{\"h\":2,")) {
                        val ts = f.substringAfter("\"ts\":").trimEnd('}').toLongOrNull()
                        c.ecoDesde = 0L
                        if (ts != null && c.lastRx - ts <= deadMs) { val r = c.lastRx - ts; c.ida = r; c.rtt = if (c.rtt < 0) r else (c.rtt * 3 + r) / 4 }
                        continue // F-26: lo contestado al despertar (> deadMs) no mide la señal
                    }
                    // F-26: un mensaje suyo no lo da por despierto: con la app cerrada también los manda su nativo (✓✓, F-69) y vuelve a dormirse.
                    // Lo despierta su z:0 (por TCP llega, o la conexión ya cayó)
                    if (cuentaUso && !fondo(f)) c.usoAt = c.lastRx
                    listener.onMessage(nx, f)
                }
            } catch (e: Exception) {
                motivo = "lectura: ${e.javaClass.simpleName} ${e.message ?: ""}".trim()
                if (c.nx != null) listener.onLog("INFO", "conexión con ${c.nx} cerrada: ${e.message}")
            } catch (t: Throwable) {
                // Auditoría (ronda 2774): un fallo grave al leer (p. ej. StackOverflowError por un JSON muy anidado que se
                // colara) cierra solo esta conexión; antes mataba toda la app (un Error se escapa de catch(Exception)).
                motivo = "fallo grave: ${t.javaClass.simpleName}"
                listener.onLog("WARN", "conexión cerrada por un fallo grave: ${t.message}")
            } finally {
                preAuth.remove(c)
                drop(c, motivo)
            }
        }, "nexo-lan-read").apply { isDaemon = true }.start()
    }

    // ¿Esta conexión es la que se queda? Con dos a la vez, la que abrió el de NEXO ID menor
    @Synchronized
    private fun adopt(nx: String, c: Conn): Boolean {
        val old = conns[nx]
        if (old != null && old !== c && !old.socket.isClosed) {
            // F-26: un dormido callado puede haber vuelto con otra dirección: la vieja, muda, no le cierra la puerta (la nueva se comprueba igual)
            // y quien perdió el Wi-Fi sin que aquí se supiera, tampoco: tras 3 latidos callada (la app ya la da por floja), no a los 30 s del cierre
            // F-252: dos abiertas por el mismo pueden llegar en distinto orden a cada teléfono, y cada uno se quedaba con una: manda el número de
            // quien abre. Solo recién abiertas: ese número no está comprobado y nadie debe poder dejar fuera al contacto de verdad con él
            val cruzadas = c.outbound == old.outbound && c.orden > 0L && old.orden > 0L && clock() - old.adoptedAt < CRUCE_MS
            val keepNew = if (cruzadas) c.orden > old.orden else
                (c.outbound == (myId().lowercase() < nx)) || clock() - old.lastRx > (if (old.peerDoze) deadMs else pingMs * 3)
            if (!keepNew) return false
            conns[nx] = c
            c.adoptedAt = clock()
            old.close()
            return true
        }
        conns[nx] = c
        c.adoptedAt = clock()
        evictUnverified(c)
        return true
    }

    // T-D2: como mucho MAX_UNVERIFIED conexiones sin comprobar (se cierran las más viejas; la recién llegada se queda)
    private fun evictUnverified(keep: Conn) {
        val un = conns.values.filter { !it.verified && it !== keep }.sortedBy { it.adoptedAt }
        val extra = un.size + 1 - MAX_UNVERIFIED
        if (extra <= 0) return
        un.take(extra).forEach { listener.onLog("WARN", "Wi-Fi: conexión sin comprobar con ${it.nx} cerrada (tope $MAX_UNVERIFIED)"); it.close() }
    }

    /** La app comprobó con el cifrado que la conexión es del contacto: ya puede mandar marcos grandes. */
    fun markVerified(nx: String) {
        val c = conns[nx.lowercase()] ?: return
        val nuevo = synchronized(c) {
            val n = !c.verified; c.verified = true
            if (n && c.pendingDoze) { c.peerDoze = true; c.pendingDoze = false }
            n
        }
        if (nuevo && dozing) Thread({ try { avisaDoze(c) } catch (e: Exception) { } }, "nexo-lan-doze").apply { isDaemon = true }.start()
    }
    fun isVerified(nx: String): Boolean = conns[nx.lowercase()]?.verified == true

    // F8 (diag 3513): el MOTIVO del cierre viaja hasta el diagnóstico (silencio N s | escritura | lectura | cierre propio | parada | otra conexión)
    private fun drop(c: Conn, motivo: String) {
        c.close()
        val nx = c.nx ?: return
        val removed = synchronized(this) { if (conns[nx] === c) { conns.remove(nx); true } else false }
        if (removed) listener.onDown(nx, motivo)
    }

    private fun readFrame(input: DataInputStream, max: Int = MAX_FRAME): String =
        readFrame(input, false, null, null) { max }!!
    // skip = true: un marco que pasa del tope (pero no del máximo absoluto) se lee y se tira sin reservarlo (null); si no, se cierra
    // vida: F1 E4 — cada bloque leído del cuerpo cuenta como «oído» (un marco grande por Wi-Fi lento no es silencio)
    private fun readFrame(input: DataInputStream, skip: Boolean, vida: ((Int) -> Unit)?, leidos: ((Int) -> Unit)?, maxOf: () -> Int): String? {
        val len = input.readInt()
        val max = maxOf()
        if (len < 0 || len > MAX_FRAME || (len > max && !skip)) throw Exception("marco de $len bytes")
        if (len > max) { var left = len; while (left > 0) { val k = input.skipBytes(minOf(left, READ_BLOCK)); if (k <= 0) { input.readByte(); left-- } else left -= k; vida?.invoke(k) }; return null }
        val b = ByteArray(len)
        var off = 0
        while (off < len) { val n = minOf(READ_BLOCK, len - off); input.readFully(b, off, n); off += n; vida?.invoke(n) }
        leidos?.invoke(len)
        return LanCorto.saca(b)
    }
}
