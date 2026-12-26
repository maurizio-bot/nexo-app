package com.nexo.ble

/**
 * F-32 (batería en segundo plano, S24 del dueño: 11,6 %/h): Android no le dice a una app cuánto gasta ELLA; esto cuenta lo que Nexbeat
 * tiene tomado —cada candado de CPU por su nombre, la Wi-Fi despierta, el escaneo Bluetooth— y la pantalla encendida, para saber qué parte
 * del gasto es nuestra. Solo tiempos y veces, desde que arrancó el proceso; usage_power.js resta entre muestras. No cambia nada de lo que mide.
 * Puro (sin Android) para probarlo en la JVM: MedidaBatTest. Los tiempos son de SystemClock.elapsedRealtime (sigue con el teléfono dormido).
 */
internal class MedidaBat {
    private class Uno(val candado: Boolean) { var fin = 0L; var ms = 0L; var n = 0L }
    private val m = LinkedHashMap<String, Uno>()
    private val todos = Uno(false) // la unión de los candados: dos a la vez cuentan una
    private var ult = 0L

    private fun avanza(now: Long) {
        if (now <= ult) return
        var union = ult
        for (u in m.values) if (u.fin > ult) { val h = minOf(u.fin, now); u.ms += h - ult; if (u.candado && h > union) union = h }
        todos.ms += union - ult; ult = now
    }
    /** Candado de CPU tomado con plazo. El mismo candado otra vez: vale el plazo nuevo (así lo hace Android); `aparte` = es otro candado con el mismo nombre. */
    @Synchronized fun candado(k: String, ms: Long, now: Long, aparte: Boolean = false) {
        avanza(now); val u = m.getOrPut(k) { Uno(true) }
        u.fin = if (aparte) maxOf(u.fin, now + ms) else now + ms; u.n++; todos.n++
    }
    /** El mismo candado, ahora le quedan ms (sin otra toma). */
    @Synchronized fun queda(k: String, ms: Long, now: Long) { avanza(now); m[k]?.let { if (it.fin > now) it.fin = now + ms } }
    @Synchronized fun suelta(k: String, now: Long) { avanza(now); m[k]?.let { if (it.fin > now) it.fin = now } }
    /** Algo encendido hasta que se apague (Wi-Fi, escaneo, pantalla). Repetir lo mismo no cuenta otra vez. */
    @Synchronized fun marca(k: String, on: Boolean, now: Long) {
        avanza(now); val u = m.getOrPut(k) { Uno(false) }
        if (on) { if (u.fin <= now) { u.fin = Long.MAX_VALUE; u.n++ } } else if (u.fin > now) u.fin = now
    }
    /** nombre → [ms, veces] hasta ahora; «candados» = el tiempo con alguno tomado. */
    @Synchronized fun foto(now: Long): Map<String, LongArray> {
        avanza(now); val r = LinkedHashMap<String, LongArray>()
        for ((k, u) in m) r[k] = longArrayOf(u.ms, u.n)
        r["candados"] = longArrayOf(todos.ms, todos.n)
        return r
    }
    companion object { val shared = MedidaBat() } // una para todo el proceso
}
