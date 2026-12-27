package com.nexo.ble

// 3076 (dueño 14-11: «notificaciones fantasmas»): qué hacer tras un toque FCM. El toque no trae contenido (solo despierta), así que
// no puede prometer un mensaje: el aviso lo pone el mensaje de verdad al llegar (NetBg / Bluetooth). Solo si el servicio no pudo
// arrancar —sin él no se baja nada— se deja un aviso neutro para que la persona abra NEXO. Sin Android: se prueba en JVM.
// 3192 (#87): «el servicio arrancó» no bastaba: con el proceso muerto (la app cerrada del todo, p. ej. tras actualizarse el WebView) el
// servicio solo no escuchaba internet y el toque no dejaba aviso: no bajaba nada y nadie se enteraba. Ahora el toque arranca la escucha
// desde lo guardado (NetBgHome.startWithoutApp); canListen = alguien escucha internet tras el toque (la app viva, la escucha que ya
// estaba o la que acaba de arrancar). Sin servicio, o sin escucha (no hay configuración guardada o no pudo arrancar): el aviso neutro.
object FcmWakePolicy {
    // #91 (dueño 20-12, DECIDIDO): el toque FCM nunca deja aviso propio. «Puede haber mensajes nuevos» era un aviso sin mensaje (fantasma);
    // si no se pudo escuchar, el mensaje llega al abrir NEXO o por otro camino y su aviso lo pone él. Sin aviso en ningún caso.
    @Suppress("UNUSED_PARAMETER")
    fun noticeAfterWake(serviceStarted: Boolean, canListen: Boolean): Boolean = false
    // s20-uoff: con Nexbeat apagado por el usuario (user_off) el toque no arranca el servicio; lo pendiente llega al encender o abrir NEXO
    fun startOnWake(userOff: Boolean): Boolean = !userOff
    // F-161: el toque guardado (g = número del último toque que mandó el servicio) no hace nada si este teléfono ya despertó bien con ese o con
    // uno posterior. Sin g (toque del momento, o servicio de antes) o ante la duda, despierta.
    fun yaAtendido(g: String?, hecho: Long): Boolean { val n = g?.toLongOrNull() ?: return false; return n in 1..hecho }
    // Con la app a la vista escucha ella, no el nativo: el toque n que dice haber atendido cuenta si de verdad llegó aquí (ultimo) y nunca hacia atrás
    fun oidoPorLaApp(n: Long, ultimo: Long, hecho: Long): Long = if (n in 1..ultimo && n > hecho) n else hecho
    fun linea(enviado: Long, ahora: Long, guardado: Boolean, prio: Int, pedida: Int): String =
        "Despierta recibido (" + (if (enviado > 0) "tardó ${(ahora - enviado) / 1000} s, " else "") + (if (guardado) "guardado, " else "") + "prio=$prio/$pedida)"
}
