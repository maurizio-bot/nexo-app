package com.nexo.ble

import java.util.concurrent.atomic.AtomicBoolean

/**
 * D-8: un aviso cuyo texto se lee en otro hilo sale UNA vez: con su texto, o sin él si leerlo falla o tarda más de TOPE_MS. No sale si al
 * ponerlo ya sobra (la app está a la vista, o el chat se silenció entretanto). Sin Android: se prueba en JVM (AvisoTurnoTest).
 * fallo = el tipo del error al ponerlo (nunca su mensaje: podría llevar el texto).
 */
class AvisoTurno(private val hilo: (() -> Unit) -> Unit, private val luego: (Long, () -> Unit) -> Unit, private val fallo: (String) -> Unit) {
    fun pon(sobra: () -> Boolean, lee: () -> String, pon: (String) -> Unit) {
        val puesto = AtomicBoolean(false)
        val una = { t: String ->
            if (puesto.compareAndSet(false, true)) try { if (!sobra()) pon(t) } catch (e: Throwable) { fallo(e.javaClass.simpleName) }
        }
        luego(TOPE_MS) { una("") }
        try {
            hilo { if (!puesto.get()) una(try { lee() } catch (e: Throwable) { "" }) } // vencido el tope, no se lee para nada
        } catch (e: Throwable) { una("") }
    }
    companion object { const val TOPE_MS = 3000L }
}
