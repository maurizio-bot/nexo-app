package com.nexo.ble

/**
 * 06-12 (auditoría, hallazgo 6): qué hacer cuando Android contesta «no» al montar o unirse a un grupo de Wi-Fi Direct. PURA (sin Android):
 * la usa PluginWifiDirect y la prueba WdDecideTest en JVM.
 *
 * Antes se reintentaba 3 veces con esperas fijas (700/1500/2500 ms) SEA CUAL FUERA el motivo: un teléfono SIN Wi-Fi Direct (P2P_UNSUPPORTED)
 * esperaba ~5 s para fallar igual, y la oferta del otro quedaba colgada ese rato. Ahora por motivo (WifiP2pManager.ActionListener.onFailure):
 *  - Wi-Fi apagado (se mira aparte): falla ya con WD_WIFI_OFF (no es un fallo de Wi-Fi Direct: la app no castiga).
 *  - P2P_UNSUPPORTED (1): falla ya con WD_UNSUPPORTED (no va a cambiar).
 *  - BUSY (2): Android está con otra operación P2P → se reintenta con espera creciente; en el 2.º, canal nuevo.
 *  - ERROR (0): fallo interno (suele ser el canal con el servicio muerto) → UNA vez con canal nuevo; si no, falla.
 *  - otro: falla ya.
 */
object WdDecide {
    const val ERROR = 0
    const val P2P_UNSUPPORTED = 1
    const val BUSY = 2
    val BUSY_RETRY_MS = longArrayOf(700, 1500, 2500)
    const val ERROR_RETRY_MS = 500L
    /** Tope para que se forme el grupo al unirse (el aviso de Android llega antes casi siempre). */
    const val JOIN_TIMEOUT_MS = 20_000L
    /** Tope para que Android confirme que el grupo anterior se quitó antes de crear el nuevo. */
    const val REMOVE_WAIT_MS = 3_000L
    /**
     * F-31: tope de quien recibe para montar el grupo. Si createGroup o requestGroupInfo no contestan, falla con WD_HOST_TIMEOUT y quien envía
     * sabe el motivo antes de que venza su oferta (25 s). Cabe el peor caso con respuesta: todos los reintentos, cada uno esperando a quitar el anterior.
     */
    const val HOST_WATCH_MS = 18_000L

    sealed class Paso {
        data class Reintentar(val enMs: Long, val canalNuevo: Boolean) : Paso()
        data class Fallar(val code: String) : Paso()
    }

    /** intento = 0 para el primero que falló. */
    fun alFallar(reason: Int, intento: Int, wifiOn: Boolean, codigoFallo: String): Paso = when {
        !wifiOn -> Paso.Fallar("WD_WIFI_OFF")
        reason == P2P_UNSUPPORTED -> Paso.Fallar("WD_UNSUPPORTED")
        reason == BUSY && intento < BUSY_RETRY_MS.size -> Paso.Reintentar(BUSY_RETRY_MS[intento], intento == 1)
        reason == ERROR && intento == 0 -> Paso.Reintentar(ERROR_RETRY_MS, true)
        else -> Paso.Fallar(codigoFallo)
    }
}

/** F-31: un montaje tiene UN desenlace (grupo creado, fallo o tope): lo que llegue después no contesta otra vez ni toca el turno. PURA (WdDecideTest). */
class WdDesenlace {
    private val hecho = java.util.concurrent.atomic.AtomicBoolean(false)
    /** true solo para el primero que llega. */
    fun cerrar(): Boolean = hecho.compareAndSet(false, true)
    val cerrado: Boolean get() = hecho.get()
}

/**
 * 06-12 (auditoría, hallazgo 10): UN turno de Wi-Fi Direct en el nativo, con dueño e id ("in"/"out" + transferencia). Antes, al montar un
 * grupo para una transferencia se cerraba el servidor GLOBAL (wdServer) de la que estuviera en curso y se quitaba su grupo: dos ofertas
 * seguidas se pisaban. Ahora quien no tiene el turno recibe WD_BUSY, y solo lo suelta quien lo tiene (por su clave), al terminar de verdad
 * (fin del socket, error o rechazo). PURA: la prueba WdDecideTest en JVM.
 * `topeMs`: un turno más viejo que esto se da por perdido (un camino que no lo soltó) y se puede tomar; ninguna transferencia dura tanto.
 */
class WdTurno(private val topeMs: Long = 30 * 60_000L, private val reloj: () -> Long = { System.currentTimeMillis() }) {
    private var clave: String? = null
    private var desde = 0L
    @Synchronized fun tomar(dir: String, id: String): Boolean {
        val k = "$dir:$id"
        val c = clave
        if (c != null && c != k && reloj() - desde < topeMs) return false
        clave = k; desde = reloj(); return true
    }
    @Synchronized fun soltar(dir: String, id: String): Boolean {
        if (clave != "$dir:$id") return false
        clave = null; return true
    }
    @Synchronized fun quien(): String? = clave
}

/**
 * 06-12 (auditoría, hallazgo 19): cuántas transferencias grandes van por Wi-Fi local y AVISO al quedar en 0. Antes wdTearDown preguntaba
 * cada 5 s (hasta 30 min) si ya había terminado. Ahora se apunta con alQuedarLibre y se le llama al terminar la última. PURA (WdDecideTest).
 */
class Ocupados {
    private val n = java.util.concurrent.atomic.AtomicInteger(0)
    private val espera = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()
    fun cuantos(): Int = n.get()
    fun empieza() { n.incrementAndGet() }
    fun termina() {
        if (n.decrementAndGet() > 0) return
        if (n.get() < 0) n.set(0)
        val l = espera.toList(); espera.removeAll(l.toSet())
        l.forEach { try { it() } catch (e: Exception) { } }
    }
    /** `f` se llama UNA vez: ya si no hay ninguna, o al terminar la última. */
    fun alQuedarLibre(f: () -> Unit) {
        espera.add(f)
        if (n.get() <= 0 && espera.remove(f)) f()
    }
}

/** F-255 (WdEnlace.kt). PURO (WdDecideTest): ¿las dos direcciones son de la misma red de `bits`? */
object WdEnlaceRed {
    fun misma(a: ByteArray, b: ByteArray, bits: Int): Boolean {
        if (a.size != b.size || bits !in 1..a.size * 8) return false
        for (i in 0 until bits) if (((a[i / 8].toInt() xor b[i / 8].toInt()) shr (7 - i % 8)) and 1 != 0) return false
        return true
    }
}
