package com.nexo.ble

// F1 E2b (#48, CAMBIOS revisora 5009bf8): tope del wakelock «nexo:lp». Cada toma dura ≤ HOLD_MS (20 s) y se suelta con la respuesta;
// aun así, un fallo raro (pares que callan en bucle) no debe tener la CPU despierta sin fin: a lo sumo MAX_POR_HORA tomas en una hora
// móvil (≤ 10 min/h en el peor caso imposible de que todas duren el plazo entero; Google Play vigila 2 h/día). Pasado el tope no se
// toma: queda la red de JUMP_MAX (el corte llega en los siguientes despertares). Puro (JVM): el reloj lo pone quien llama.
class LpWakeTope(private val maxPorHora: Int = MAX_POR_HORA) {
    companion object { const val MAX_POR_HORA = 30; const val HORA_MS = 3_600_000L }
    private val tomas = ArrayDeque<Long>()

    /** ¿Se puede tomar ahora? Si sí, cuenta la toma. */
    @Synchronized fun tomar(now: Long): Boolean {
        while (tomas.isNotEmpty() && now - tomas.first() >= HORA_MS) tomas.removeFirst()
        if (tomas.size >= maxPorHora) return false
        tomas.addLast(now); return true
    }
}
