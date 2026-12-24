package com.nexo.ble

/**
 * F-155 (segunda parte de F-154): quién maneja la escucha de internet cuando corre sin la app, y su relevo. [cerrojo] es el de NetBgHome, que
 * otro hilo puede tener segundos (lee archivos y el Keystore, arranca la escucha). Sin Android: se prueba en JVM (RelevoNetTest).
 */
class RelevoNet(private val cerrojo: Any, private val hayApp: () -> Boolean) {
    /** La escucha la arrancó el servicio, sin la app. Se cambia con [cerrojo] tomado. */
    @Volatile var sinApp = false

    /** La app cargó en este proceso: la maneja ella. */
    fun tomaLaApp(hecho: () -> Unit) {
        synchronized(cerrojo) { if (sinApp) { sinApp = false; hecho() } }
    }

    /** El servicio se paró ([sigueParado]: aún es verdad). */
    fun para(sigueParado: () -> Boolean, hecho: () -> Unit) {
        synchronized(cerrojo) { if (sinApp && !hayApp()) { sinApp = false; hecho() } }
    }
}
