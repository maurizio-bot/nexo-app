package com.nexo.ble

/**
 * E1 del cambio de caminos por calidad (docs/CAMBIO_CAMINOS_PLAN.md §1): la señal del Bluetooth CON EL ENLACE ABIERTO.
 * El cliente GATT ya la lee cada 10 s (`startKeepAlive` → `readRemoteRssi`) y hasta aquí el valor se tiraba; el RSSI que se
 * guardaba era el del escaneo, que con el enlace abierto casi no se actualiza. Aquí, por dirección: media móvil (α 0,3) y
 * PENDIENTE en dB por cada 10 s sobre las últimas lecturas (≤ 60 s). PORQUÉ de la pendiente: deja ver venir el alejamiento
 * antes de que el enlace se caiga (rango «intermedio» del dueño, DECISIONES_30-11 §7). Puro y sin Android: lo prueba la JVM.
 */
internal object LinkRssi {
    const val ALFA = 0.3
    const val VENTANA_MS = 60_000L
    const val MAX_LECTURAS = 8

    data class Lectura(val rssi: Int, val media: Int, val pendiente10s: Double, val n: Int)

    private class Estado { var media = 0.0; val t = ArrayList<Long>(); val v = ArrayList<Int>() }
    private val porMac = HashMap<String, Estado>()

    /** Valores fuera de lo que da una radio (0, > 0 o < −127) no cuentan: Android devuelve 0 en algunos fallos de lectura. */
    @Synchronized fun anotar(mac: String, rssi: Int, now: Long): Lectura? {
        if (rssi >= 0 || rssi < -127) return null
        val e = porMac.getOrPut(mac) { Estado() }
        // un hueco largo (enlace nuevo o vuelto a abrir) empieza de cero: la media vieja no habla de este enlace
        if (e.t.isNotEmpty() && now - e.t.last() > VENTANA_MS) { e.t.clear(); e.v.clear() }
        e.media = if (e.t.isEmpty()) rssi.toDouble() else e.media * (1 - ALFA) + rssi * ALFA
        e.t.add(now); e.v.add(rssi)
        while (e.t.size > MAX_LECTURAS || (e.t.size > 1 && now - e.t.first() > VENTANA_MS)) { e.t.removeAt(0); e.v.removeAt(0) }
        return Lectura(rssi, Math.round(e.media).toInt(), pendiente(e.t, e.v), e.t.size)
    }

    @Synchronized fun olvidar(mac: String) { porMac.remove(mac) }

    /** Recta de mínimos cuadrados (dB por 10 s); 0 con menos de 3 lecturas (dos puntos son ruido). */
    internal fun pendiente(t: List<Long>, v: List<Int>): Double {
        val n = t.size
        if (n < 3) return 0.0
        val t0 = t[0]
        var sx = 0.0; var sy = 0.0; var sxx = 0.0; var sxy = 0.0
        for (i in 0 until n) { val x = (t[i] - t0) / 10_000.0; val y = v[i].toDouble(); sx += x; sy += y; sxx += x * x; sxy += x * y }
        val d = n * sxx - sx * sx
        if (d <= 1e-9) return 0.0
        return Math.round(((n * sxy - sx * sy) / d) * 10.0) / 10.0
    }
}
