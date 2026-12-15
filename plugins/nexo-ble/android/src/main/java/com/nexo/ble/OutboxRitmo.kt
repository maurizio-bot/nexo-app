package com.nexo.ble

/**
 * F6 r1 (dueño 15-12 13:03, gravedad alta: «lo que no llega se reintenta al reabrir y sale todo de golpe»): ritmo y disparos de la
 * bandeja de salida nativa (NetBg), que manda con la app cerrada. Puro (sin Android) para probarlo en la JVM.
 * - Pase: como mucho [TOPE_PASE] sobres por repaso, reparto justo entre contactos (uno de cada uno por vuelta) y FIFO dentro de
 *   cada contacto; el cupo por relé (RelayPolicy.cabePrio, PRESENCIA_RELES) sigue mandando dentro del pase.
 * - Disparos (internet validado, Bluetooth encendido, alarma): antirrebote de [KICK_MIN_MS] y nada si la bandeja está vacía.
 * Competencia: WorkManager/JobScheduler de Signal y WhatsApp (reintento con restricción de red + backoff), AWS «full jitter».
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

    class Antirrebote {
        private var ultimo = Long.MIN_VALUE / 2
        @Synchronized fun deja(now: Long, vacia: Boolean): Boolean {
            if (vacia || now - ultimo < KICK_MIN_MS) return false
            ultimo = now; return true
        }
    }
}
