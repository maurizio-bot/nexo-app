package com.nexo.ble

import java.util.concurrent.ConcurrentHashMap

/**
 * F-259 (Vivo y S24 pegados, 28-12 02:56): el Vivo cortó porque el S24 no contestaba la prueba de vida, y el S24 no dejó escrito si la había
 * recibido. Por enlace: cuándo se oyó al otro, cuándo salió lo último nuestro y desde cuándo se le debe una respuesta. Al caer el enlace va
 * con el aviso a la app (línea ENL-). Solo se lee para el diagnóstico: no decide nada. Sin Android: EnlaceHablaTest.
 * El reloj es el que cuenta también con el teléfono dormido: una respuesta que esperó a que despertara se ve.
 */
object EnlaceHabla {
    private class Uno { @Volatile var oido = 0L; @Volatile var salio = 0L; @Volatile var debe = 0L }
    private const val MAX = 200
    private val m = ConcurrentHashMap<String, Uno>()
    private fun de(mac: String): Uno { if (m.size > MAX) m.clear(); return m.computeIfAbsent(mac) { Uno() } }

    fun oido(mac: String, now: Long) { de(mac).oido = now }
    /** Llegó una pregunta suya (`lp`) que hay que contestar. Si ya se le debía otra, cuenta desde la primera. */
    fun pregunta(mac: String, now: Long) { val u = de(mac); if (u.debe == 0L) u.debe = now }
    /** Android aceptó un trozo nuestro; [trozo] = su texto: la respuesta (`lpa`) salda lo que se debía. */
    fun salio(mac: String, trozo: String, now: Long) { val u = de(mac); u.salio = now; if (u.debe != 0L && trozo.contains("\"type\":\"lpa\"")) u.debe = 0L }
    /** Segundos desde cada cosa, y se olvida: el enlace cayó. Lo que no consta no sale. */
    fun alCaer(mac: String, now: Long): Map<String, Long> {
        val u = m.remove(mac) ?: return emptyMap()
        return listOf("oidoS" to u.oido, "salioS" to u.salio, "debeS" to u.debe).filter { it.second > 0L }.associate { (k, t) -> k to (now - t).coerceAtLeast(0L) / 1000 }
    }
}
