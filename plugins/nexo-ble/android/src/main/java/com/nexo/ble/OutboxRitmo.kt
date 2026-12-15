package com.nexo.ble

/**
 * F6 r1 (dueño 15-12 13:03, gravedad alta: «lo que no llega se reintenta al reabrir y sale todo de golpe»): ritmo y disparos de la
 * bandeja de salida nativa (NetBg), que manda con la app cerrada. Puro (sin Android) para probarlo en la JVM.
 * - Pase: como mucho [TOPE_PASE] sobres por repaso, reparto justo entre contactos (uno de cada uno por vuelta) y FIFO dentro de
 *   cada contacto; el cupo por relé (RelayPolicy.cabePrio, PRESENCIA_RELES) sigue mandando dentro del pase.
 * - Disparos (internet validado, Bluetooth encendido, alarma): antirrebote de [KICK_MIN_MS] y nada si la bandeja está vacía.
 * Competencia: WorkManager/JobScheduler de Signal y WhatsApp (reintento con restricción de red + backoff), AWS «equal jitter» (espera al azar entre la mitad y el total: NetBgBackoff.conJitter).
 */
object OutboxRitmo {
    const val TOPE_PASE = 4
    const val KICK_MIN_MS = 5_000L

    fun <T> elegir(due: List<T>, tope: Int = TOPE_PASE, nx: (T) -> String): List<T> {
        val colas = LinkedHashMap<String, ArrayDeque<T>>()
        for (x in due) colas.getOrPut(nx(x)) { ArrayDeque() }.addLast(x)
        val out = ArrayList<T>()
        while (out.size < tope && colas.isNotEmpty()) {
            val it = colas.entries.iterator()
            while (it.hasNext() && out.size < tope) { val e = it.next(); out.add(e.value.removeFirst()); if (e.value.isEmpty()) it.remove() }
        }
        return out
    }

    /** Disparos sin red no valen (BT encendido en modo avión): ni gastan reintentos ni cuentan en el antirrebote. "" = aún no se sabe: sí. */
    fun hayRed(netType: String): Boolean = netType != "none"

    /** Un disparo solo despierta el repaso: la espera (con jitter) de un relé que aún no vence NO se pisa; la vencida queda en 0. */
    fun retryTrasKick(retryAt: Long, now: Long): Long = if (retryAt <= now) 0L else retryAt

    /** Espera por sobre cuyo publish falló (relé cerrado o con límite): sale del pase un rato y crece; así no acapara los [TOPE_PASE] cupos. */
    class Fallos {
        private val hasta = HashMap<String, Long>(); private val n = HashMap<String, Int>()
        @Synchronized fun marcar(id: String, now: Long, rnd: Double) {
            val k = minOf((n[id] ?: 0) + 1, 6); n[id] = k
            hasta[id] = now + NetBgBackoff.conJitter(5_000L * (1L shl k), rnd)
        }
        @Synchronized fun bien(id: String) { hasta.remove(id); n.remove(id) }
        @Synchronized fun <T> libres(due: List<T>, now: Long, id: (T) -> String): List<T> {
            if (hasta.isEmpty()) return due
            val vivos = due.map(id).toSet(); hasta.keys.retainAll(vivos); n.keys.retainAll(vivos)
            // si TODOS están en espera, igual se prueba el que antes vence (nada se queda mudo para siempre)
            val ok = due.filter { (hasta[id(it)] ?: 0L) <= now }
            return if (ok.isEmpty() && due.isNotEmpty()) listOf(due.minByOrNull { hasta[id(it)] ?: 0L }!!) else ok
        }
    }

    /** Antirrebote: 1 disparo por ventana; el que cae dentro de la ventana no se pierde: queda pendiente y [vencido] lo da al cerrarse. */
    class Antirrebote {
        private var ultimo = Long.MIN_VALUE / 2
        private var pendiente = false
        @Synchronized fun deja(now: Long, vacia: Boolean): Boolean {
            if (vacia) return false
            if (now - ultimo < KICK_MIN_MS) { pendiente = true; return false }
            ultimo = now; pendiente = false; return true
        }
        @Synchronized fun vencido(now: Long, vacia: Boolean): Boolean {
            if (!pendiente) return false
            if (vacia) { pendiente = false; return false }
            if (now - ultimo < KICK_MIN_MS) return false
            pendiente = false; ultimo = now; return true
        }
    }
}
