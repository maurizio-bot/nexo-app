package com.nexo.ble

// 3086 (diagnósticos S24 08:09 y vivo 08:49 del 14-11): el aviso de respaldo en segundo plano (backgroundNotify, cuando el sistema
// congela la app y el JS no puede avisar ni confirmar) se saltaba ENTERO si al irse a segundo plano estaba abierto el chat de ese
// remitente (regla del dueño 08-11: no avisar de la persona que tenés en pantalla). Pero también se saltaba la confirmación de
// ENTREGA, y para siempre: el vivo, con el chat del S24 abierto y la app dormida 40 min, recibió dos textos y nunca los confirmó (el
// S24 los reenvió sin fin, «reenvio_sin_fin»). Ahora: la confirmación sale siempre; el aviso solo se calla en un parpadeo a segundo
// plano (menos de OPEN_CHAT_GRACE_MS); pasado eso, nadie está leyendo ese chat y se avisa como a cualquier otro.
object BgNotifyPolicy {
    // F-200 (dueño 26-12, un audio a los 9 s de salir del chat: «Este no me llegó notificación»): eran 15 s y lo callado no avisaba NUNCA. Ahora
    // son 5 y callar es esperar: si al acabar el margen la app sigue detrás, avisa entonces ([faltaMs]); si volvió antes, ya lo está leyendo.
    const val OPEN_CHAT_GRACE_MS = 5000L

    /** Lo que falta para que acabe el margen (con un respiro para que, al mirar otra vez, ya haya acabado). */
    fun faltaMs(bgForMs: Long): Long = (OPEN_CHAT_GRACE_MS - bgForMs).coerceIn(0L, OPEN_CHAT_GRACE_MS) + 50L

    /** Al acabar el margen: ¿sigue detrás desde la misma vez que se calló? */
    fun avisaLuego(detras: Boolean, cerrada: Boolean, desde: Long, ahoraDesde: Long): Boolean = (detras || cerrada) && desde == ahoraDesde

    fun silentForOpenChat(chatOpen: Boolean, bgForMs: Long): Boolean = chatOpen && bgForMs >= 0 && bgForMs < OPEN_CHAT_GRACE_MS

    // 3172 (dueño 17-11, S24 19:57: «teniendo el chat abierto me llegaban notificaciones de los mensajes de ese chat»): el aviso de lo
    // que llega por INTERNET en segundo plano (NetBg) no miraba el chat abierto; solo lo hacía el de Bluetooth/Wi-Fi. En un parpadeo a
    // segundo plano (bajar la barra de avisos: onPause y la escucha de internet arranca) un texto del chat abierto avisaba igual.
    // ¿Este remitente (o su grupo) es el chat que está abierto?
    fun isOpenChat(activeChat: String, from: String, group: String): Boolean {
        val a = activeChat.trim().lowercase()
        if (a.isEmpty()) return false
        return from.trim().lowercase() == a || (group.isNotBlank() && group.trim().lowercase() == a)
    }

    fun silentFor(activeChat: String, from: String, group: String, bgForMs: Long): Boolean =
        silentForOpenChat(isOpenChat(activeChat, from, group), bgForMs)
}
