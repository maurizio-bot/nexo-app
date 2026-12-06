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
