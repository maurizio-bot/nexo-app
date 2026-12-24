package com.nexo.ble

/**
 * F-155 (segunda parte de F-154): quién maneja la escucha de internet cuando corre sin la app, y su relevo. [cerrojo] es el de NetBgHome, que
 * otro hilo puede tener segundos (lee archivos y el Keystore, arranca la escucha). PORQUÉ en un hilo: load(), onStartCommand y onDestroy corren
 * en el principal, y esperando ahí la app se queda en la pantalla de carga. Como llega más tarde, vuelve a mirar si sigue siendo verdad. Sin
 * Android: se prueba en JVM (RelevoNetTest).
 */
class RelevoNet(private val cerrojo: Any, private val hayApp: () -> Boolean) {
    /** La escucha la arrancó el servicio, sin la app. Se cambia con [cerrojo] tomado. */
    @Volatile var sinApp = false

    /** La app cargó en este proceso: la maneja ella. */
    fun tomaLaApp(hecho: () -> Unit) = enHilo("nexo-netbg-relevo") {
        synchronized(cerrojo) { if (sinApp && hayApp()) { sinApp = false; hecho() } }
    }

    /** El servicio se paró ([sigueParado]: aún es verdad). */
    fun para(sigueParado: () -> Boolean, hecho: () -> Unit) = enHilo("nexo-netbg-para") {
        synchronized(cerrojo) { if (sinApp && !hayApp() && sigueParado()) { sinApp = false; hecho() } }
    }

    private fun enHilo(nombre: String, f: () -> Unit) { Thread({ try { f() } catch (e: Throwable) { } }, nombre).start() }
}
