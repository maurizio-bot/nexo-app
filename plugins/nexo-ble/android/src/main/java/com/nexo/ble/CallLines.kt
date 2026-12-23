package com.nexo.ble

/**
 * F-29 (22-12, dueño: segunda llamada con la app cerrada): las llamadas que NEXO tiene registradas en el sistema (Telecom), una por contacto.
 * Antes era una sola: la segunda pisaba a la primera, que ya nadie cerraba y quedaba abierta en el sistema. Todo lo que sale de aquí se
 * cierra. Sin dependencias de Android: se prueba en JVM (CallLinesTest).
 */
class CallLines<T : Any>(private val close: (T) -> Unit) {
    private val lines = LinkedHashMap<String, T>()

    @Synchronized private fun swap(from: String, v: T?): T? = if (v == null) lines.remove(from.lowercase()) else lines.put(from.lowercase(), v)
    /** Registrada; si ese contacto ya tenía otra, la vieja se cierra. */
    fun put(from: String, v: T) { val old = swap(from, v); if (old != null && old !== v) close(old) }
    @Synchronized fun get(from: String): T? = lines[from.lowercase()]
    @Synchronized fun all(): List<T> = lines.values.toList()
    /** Se cierra la de ese contacto; sin contacto, todas. */
    fun end(from: String = "") {
        if (from.isNotEmpty()) { swap(from, null)?.let(close); return }
        val v = synchronized(this) { lines.values.toList().also { lines.clear() } }
        v.forEach(close)
    }
    /** Ya la cerró el sistema: solo se olvida, y solo si es ésa. */
    @Synchronized fun forget(from: String, v: T) { if (lines[from.lowercase()] === v) lines.remove(from.lowercase()) }
}
