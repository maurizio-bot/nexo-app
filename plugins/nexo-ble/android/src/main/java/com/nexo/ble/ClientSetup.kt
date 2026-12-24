package com.nexo.ble

/**
 * F-133: el último paso de la puesta en marcha de un enlace que abrí yo, suscribirme a los avisos del otro. Sin esto el otro no puede
 * contestar nada (ni quién es) y la máquina corta el enlace a los T_SETUP_MS («a_medias»).
 *
 * Android hace UNA operación a la vez por enlace. PORQUÉ: antes se pedía una sola vez sin mirar si la aceptaba; si aún esperaba el
 * tamaño de paquete (a los 2 s se sigue sin él) la rechazaba, nadie la repetía y el enlace, sano, se cortaba a los 6 s. Ahora se repite
 * hasta que la acepta, y lo que espera para escribirse no sale antes: le quitaría el sitio otra vez.
 *
 * Decisión pura (sin Android), probada en JVM (ClientSetupTest). Todo en el hilo principal.
 */
class ClientSetup(
    /** Pide la suscripción a Android: true = aceptada, false = ocupado o rechazada, null = no hay a qué suscribirse. */
    private val ask: () -> Boolean?,
    private val later: (Long, () -> Unit) -> Unit,
    /** ¿Sigue siendo este el enlace? */
    private val alive: () -> Boolean,
    /** Ya se puede escribir por el enlace (una sola vez). */
    private val open: () -> Unit,
) {
    private var started = false
    private var opened = false
    private var busy = 0
    private var refused = 0

    fun start() {
        if (started) return
        started = true
        attempt()
    }

    private fun attempt() {
        if (!alive()) return
        if (ask() != false) { openOnce(); return }
        busy++
        if (busy >= BUSY_MAX) openOnce() else later(STEP_MS) { attempt() }
    }

    /** Android contestó a la suscripción. */
    fun answered(ok: Boolean) {
        if (ok || !started) return
        refused++
        if (refused < REFUSED_MAX) later(STEP_MS) { attempt() }
    }

    private fun openOnce() { if (!opened) { opened = true; open() } }

    companion object {
        const val STEP_MS = 100L
        const val BUSY_MAX = 40     // 4 s, como WriteRetry.SETUP_WAIT_MAX_MS: después, lo que espera sale igual
        const val REFUSED_MAX = 3
    }
}
