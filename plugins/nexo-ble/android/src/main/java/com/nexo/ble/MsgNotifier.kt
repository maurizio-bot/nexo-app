package com.nexo.ble

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

// Notificaciones de mensajes: una por chat con el número de mensajes sin leer (el icono de la app muestra la suma
// en los lanzadores que lo admiten). Tocarla abre ese chat (extra nexo_chat_device_id). En la pantalla de bloqueo
// solo se ve "Mensaje nuevo"; sin texto (bloqueo de la app activado o contenido aún cifrado) dice "Mensaje nuevo".
class MsgNotifier(private val ctx: Context) {
    companion object {
        const val CHANNEL_ID = "nexo_messages_2" // F-71: el 2 vibra (CanalAviso)
        private const val OLD_CHANNEL_ID = "nexo_messages"
        const val EXTRA_CHAT = "nexo_chat_device_id"
        // Ronda 2765: encender la pantalla con un mensaje nuevo (Perfil → Avisos con la pantalla apagada)
        const val PREFS = "nexo_prefs"
        const val PREF_WAKE = "wake_on_msg"
        const val PREF_RINGTONE = "call_ringtone" // URI del tono de llamada/videollamada elegido ("" = el del teléfono)
        // Ronda 2763: llamada entrante como una llamada del teléfono (tono, pantalla completa, Contestar / Rechazar)
        const val CALL_CHANNEL_ID = "nexo_calls"
        const val EXTRA_ANSWER = "nexo_call_answer"
        const val EXTRA_CALL_FROM = "nexo_call_from"
        const val EXTRA_CALL_OFFER = "nexo_call_offer"
        // Auditoría (ronda 2774): la pantalla principal está exportada (es el lanzador). Sin esto, otra app del teléfono
        // podía abrirla con el extra "contestar" y descolgar sola una llamada que estuviera sonando (micrófono/cámara
        // abiertos sin tocar nada). Este testigo va solo dentro de nuestros PendingIntent (otras apps no pueden leerlo);
        // al abrir por el aviso se comprueba que coincide antes de hacer caso a "contestar"/"abrir llamada".
        const val EXTRA_CALL_TOKEN = "nexo_call_token"
        @JvmStatic val callIntentToken: String = java.util.UUID.randomUUID().toString()
        private const val CALL_NOTIF_ID = 3999 // F-29: un aviso por llamada que suena, con etiqueta = su contacto (se encuentra aunque el proceso sea otro)
        private const val MISSED_NOTIF_ID = 3998
        private const val PROG_NOTIF_ID = 3897 // D-5 (con la etiqueta del chat: uno por chat)
        // 2995: los avisos de mensaje y de actualización abren la pantalla con una acción PROPIA (no MAIN/LAUNCHER): un intent igual al
        // de arranque del icono puede hacer que Android solo traiga la app al frente SIN entregar los extras (onNewIntent), y entonces
        // tocar el aviso no abría el chat. Con acción propia (y componente explícito) siempre llega al plugin.
        const val EXTRA_WAKE_TAP = "nexo_wake_tap"
        const val ACTION_OPEN_FROM_NOTIF = "com.nexo.ble.OPEN_FROM_NOTIFICATION"
        @JvmStatic fun notifLaunchIntent(ctx: Context): Intent? {
            val l = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
            // (removeCategory devuelve Unit: por eso apply, no cadena)
            // N-D (auditoría 23-11): con el testigo de avisos; sin él, el plugin no abre el chat ni hace caso a «despertar»
            return Intent(l).apply { action = ACTION_OPEN_FROM_NOTIF; removeCategory(Intent.CATEGORY_LAUNCHER); putExtra(TapToken.EXTRA, TapToken.get(ctx)) }
        }
        // 2994 (pedido del dueño 10-11): aviso de «versión nueva de NEXO» con botón «Actualizar». Mismo testigo que las llamadas
        // (la pantalla principal está exportada; solo se hace caso al botón si el intent trae el testigo de nuestro PendingIntent).
        const val UPDATE_CHANNEL_ID = "nexo_updates"
        const val EXTRA_UPDATE_INSTALL = "nexo_update_install"
        private const val UPDATE_NOTIF_ID = 3997
        // 3190: solicitudes de contacto (contactRequest): canal propio, destino al tocar (la app abre «Solicitudes para ti») e ids
        // (3900–3963 uno por remitente; 3899 el agrupado; los de mensajes empiezan en 4000)
        const val REQ_CHANNEL_ID = "nexo_requests_2" // F-71
        private const val OLD_REQ_CHANNEL_ID = "nexo_requests"
        const val REQ_TARGET = "nexo_requests"
        private const val REQ_GROUP_NOTIF_ID = 3899
        internal fun notifId(chatId: String) = 4000 + (chatId.hashCode() and 0x7ffff)
        private fun reqNotifId(from: String) = 3900 + (from.lowercase().hashCode() and 0x3f)
        // Lo que el dueño tocó en el aviso; la app lo recoge al abrirse (NexoBlePlugin.callAction). Ronda 2768: con la
        // oferta a la que se refiere (si no, valía para la siguiente llamada de ese contacto y se contestaba sola)
        @Volatile var pendingAnswer: CallTap? = null
        // F-29: rechazadas las dos con la app cerrada, el primer rechazo no se pierde
        @Volatile var pendingDecline2: CallTap? = null
        @Volatile var pendingDecline: CallTap? = null
            set(v) { pendingDecline2 = if (v == null) null else field?.takeIf { it.from != v.from } ?: pendingDecline2; field = v }
        private const val GROUP = "nexo_msgs"
        private const val TAG = "NexoMsgNotifier"
        @Volatile private var shared: MsgNotifier? = null
        // Una sola instancia por proceso (la usan el plugin y la escucha de internet en segundo plano)
        fun get(ctx: Context): MsgNotifier = shared ?: synchronized(this) { shared ?: MsgNotifier(ctx.applicationContext).also { shared = it } }
        // Icono del aviso de mensaje (build 2834, elección del dueño): vector propio ic_stat_message (burbuja + N),
        // resuelto por nombre porque el drawable vive en el módulo de la app (no en el del plugin). Si no está, cae al
        // genérico de siempre, así el aviso nunca se queda sin icono.
        @JvmStatic fun msgIcon(ctx: Context): Int = try {
            ctx.resources.getIdentifier("ic_stat_message", "drawable", ctx.packageName).takeIf { it != 0 } ?: android.R.drawable.stat_notify_chat
        } catch (e: Exception) { android.R.drawable.stat_notify_chat }
    }

    val book = UnreadBook()
    private val calls = CallDedupe()

    init {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            avisoChannel(CHANNEL_ID, OLD_CHANNEL_ID, "ch_messages")
            createCallChannel(ctx)
        }
    }

    // F-71: canal de mensajes o de solicitudes, con vibración; si había uno viejo, el nuevo nace con lo que el usuario cambió en él
    private fun avisoChannel(id: String, oldId: String, key: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        val old = try { nm.getNotificationChannel(oldId) } catch (e: Exception) { null }
        val n = CanalAviso.nace(old?.let { CanalAviso.Viejo(it.importance, it.sound != null, it.shouldVibrate()) })
        val ch = NotificationChannel(id, NativeLang.t(ctx, key), n.importance)
        ch.description = NativeLang.t(ctx, key + "_desc")
        ch.setShowBadge(old?.canShowBadge() ?: true)
        if (old != null) { ch.setSound(old.sound, old.audioAttributes); ch.lockscreenVisibility = old.lockscreenVisibility; ch.enableLights(old.shouldShowLights()) }
        ch.enableVibration(n.vibrates)
        nm.createNotificationChannel(ch) // si ya existe, Android conserva los ajustes del usuario
        if (old == null) return
        val enBarra = try { nm.activeNotifications.map { it.notification.channelId } } catch (e: Exception) { null }
        if (CanalAviso.borraViejo(enBarra, oldId)) try { nm.deleteNotificationChannel(oldId) } catch (e: Exception) { }
    }

    // Canal de llamadas y videollamadas (mismo canal para las dos: el tono vale para ambas). El tono es el que el dueño
    // haya elegido (Perfil) o, por defecto, el tono de llamada actual del teléfono. Android fija el sonido al CREAR el
    // canal y no deja cambiarlo luego, así que para cambiar el tono se borra y se vuelve a crear (setCallRingtone).
    private fun createCallChannel(ctx: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val cc = NotificationChannel(CALL_CHANNEL_ID, NativeLang.t(ctx, "ch_calls"), NotificationManager.IMPORTANCE_HIGH)
        cc.description = NativeLang.t(ctx, "ch_calls_desc")
        cc.setSound(callRingtoneUri(ctx),
            AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        cc.enableVibration(true); cc.vibrationPattern = longArrayOf(0, 900, 700, 900)
        cc.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        ctx.getSystemService(NotificationManager::class.java)?.createNotificationChannel(cc)
    }

    // Tono guardado (Perfil) o, si no hay, el de llamada actual del teléfono
    fun callRingtoneUri(ctx: Context): android.net.Uri {
        val saved = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(PREF_RINGTONE, null)
        if (!saved.isNullOrEmpty()) { try { return android.net.Uri.parse(saved) } catch (e: Exception) {} }
        return RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
    }
    // Nombre del tono actual (para enseñarlo en Perfil)
    fun callRingtoneTitle(ctx: Context): String = try {
        RingtoneManager.getRingtone(ctx, callRingtoneUri(ctx))?.getTitle(ctx) ?: "Tono del teléfono"
    } catch (e: Exception) { "Tono del teléfono" }
    // El dueño eligió un tono (uri null/"" = volver al del teléfono): se guarda y se recrea el canal para que valga ya
    fun setCallRingtone(ctx: Context, uri: String?) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(PREF_RINGTONE, uri ?: "").apply()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try { ctx.getSystemService(NotificationManager::class.java)?.deleteNotificationChannel(CALL_CHANNEL_ID) } catch (e: Exception) {}
            createCallChannel(ctx)
        }
    }


    // Aviso de actualización disponible: tocarlo abre NEXO; «Actualizar» abre NEXO e inicia la descarga + instalador (el sistema pide
    // su confirmación; Android no deja instalar sin ese toque). Un solo aviso (id fijo): si llega otro número, sustituye al anterior.
    fun updateAvailable(build: Int, sizeBytes: Long, notes: String = "") {
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) { Log.w(TAG, "Notificaciones desactivadas: sin aviso de actualización"); return }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(UPDATE_CHANNEL_ID, NativeLang.t(ctx, "ch_updates"), NotificationManager.IMPORTANCE_DEFAULT)
            ch.description = NativeLang.t(ctx, "ch_updates_desc")
            ctx.getSystemService(NotificationManager::class.java)?.createNotificationChannel(ch)
        }
        val launch = notifLaunchIntent(ctx) ?: return
        val fl = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        val pf = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val openPi = PendingIntent.getActivity(ctx, 3996, Intent(launch).addFlags(fl), pf)
        val installPi = PendingIntent.getActivity(ctx, 3995, Intent(launch).putExtra(EXTRA_UPDATE_INSTALL, build).putExtra(EXTRA_CALL_TOKEN, callIntentToken).addFlags(fl), pf)
        val mb = if (sizeBytes > 0) " (" + maxOf(1L, sizeBytes / 1048576L) + " MB)" else ""
        val b = NotificationCompat.Builder(ctx, UPDATE_CHANNEL_ID)
            .setSmallIcon(msgIcon(ctx))
            .setContentTitle(NativeLang.t(ctx, "upd_title", "b" to build))
            .setContentText(NativeLang.t(ctx, "upd_text", "mb" to mb))
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            // 3107 (dueño 15-11: «donde está el botón de actualizar, lo que se tocó y lo que se actualizó»): al desplegar el aviso, las
            // novedades de esa versión (ya en el idioma de la app; las manda la parte web, recortadas)
            .apply { val nt = notes.trim().take(1500); if (nt.isNotEmpty()) setStyle(NotificationCompat.BigTextStyle().bigText(NativeLang.t(ctx, "upd_text", "mb" to mb) + "\n\n$nt")) }
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPi)
            .addAction(0, NativeLang.t(ctx, "upd_action"), installPi)
        try { nm.notify(UPDATE_NOTIF_ID, b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones") }
    }

    // 3008 (dueño 11-11): la actualización YA ESTÁ BAJADA en el teléfono. El único botón es «Instalar» (abre NEXO y el instalador del
    // sistema con lo ya bajado, sin volver a descargar). Mismo id que el aviso de «versión nueva»: lo sustituye.
    fun updateReady(build: Int) {
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) { Log.w(TAG, "Notificaciones desactivadas: sin aviso de actualización bajada"); return }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(UPDATE_CHANNEL_ID, NativeLang.t(ctx, "ch_updates"), NotificationManager.IMPORTANCE_DEFAULT)
            ch.description = NativeLang.t(ctx, "ch_updates_desc")
            ctx.getSystemService(NotificationManager::class.java)?.createNotificationChannel(ch)
        }
        val launch = notifLaunchIntent(ctx) ?: return
        val fl = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        val pf = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val installPi = PendingIntent.getActivity(ctx, 3995, Intent(launch).putExtra(EXTRA_UPDATE_INSTALL, build).putExtra(EXTRA_CALL_TOKEN, callIntentToken).addFlags(fl), pf)
        val b = NotificationCompat.Builder(ctx, UPDATE_CHANNEL_ID)
            .setSmallIcon(msgIcon(ctx))
            .setContentTitle(NativeLang.t(ctx, "upd_ready_title", "b" to build))
            .setContentText(NativeLang.t(ctx, "upd_ready_text"))
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(installPi)
            .addAction(0, NativeLang.t(ctx, "upd_install"), installPi)
        try { nm.notify(UPDATE_NOTIF_ID, b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones") }
    }

    fun cancelUpdate() { try { NotificationManagerCompat.from(ctx).cancel(UPDATE_NOTIF_ID) } catch (e: Exception) { } }

    // 3190 (dueño 17-11: «hay que poner esa notificación: hay un contacto que te quiere agregar»): solicitud de contacto con la app en
    // segundo plano o cerrada (la decide NetBgHome.requestNotify con su freno). Canal propio (se puede silenciar aparte de los
    // mensajes). Un aviso por remitente; en la pantalla de bloqueo solo «Solicitud de contacto». Tocarlo abre NEXO en «Agregar» →
    // «Solicitudes para ti» (destino REQ_TARGET, el mismo extra que abre un chat). false = notificaciones desactivadas.
    private fun reqChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        avisoChannel(REQ_CHANNEL_ID, OLD_REQ_CHANNEL_ID, "ch_requests")
    }
    private fun reqBuilder(id: Int, text: String): NotificationCompat.Builder? {
        val launch = notifLaunchIntent(ctx) ?: return null
        launch.putExtra(EXTRA_CHAT, REQ_TARGET)
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pi = PendingIntent.getActivity(ctx, id, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val title = NativeLang.t(ctx, "req_title")
        val pub = NotificationCompat.Builder(ctx, REQ_CHANNEL_ID).setSmallIcon(msgIcon(ctx)).setContentTitle("Nexbeat").setContentText(title).build()
        return NotificationCompat.Builder(ctx, REQ_CHANNEL_ID)
            .setSmallIcon(msgIcon(ctx))
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setCategory(NotificationCompat.CATEGORY_SOCIAL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(pub)
            .setAutoCancel(true)
            .setContentIntent(pi)
    }
    /**
     * D-11: ¿es de un chat oculto y cerrado? Entonces no sale nada: ni aviso, ni timbre, ni su nombre. En el aviso común («nexo_jump») se mira
     * a quien lo manda. Con [msgId] y la vibración elegida, un toque por mensaje. Al registro, nunca de quién.
     */
    fun callaOculto(chat: String, from: String, msgId: String = ""): Boolean {
        NetBgHome.loadMuted(ctx)
        val id = if (chat == "nexo_jump") from else chat
        if (!MutedChats.ocultoCallado(id, AvisoLector.aLaVista())) return false
        if (msgId.isNotEmpty() && MutedChats.ocultoVibra(id) && synchronized(tocados) { tocados.add("${from.ifEmpty { id }.lowercase()}|$msgId").also { if (tocados.size > 200) tocados.remove(tocados.first()) } }) toque()
        logNative("INFO", "Sin aviso: así lo pide su chat")
        return true
    }
    private val tocados = LinkedHashSet<String>()
    // Como la vibración de un aviso cualquiera: con No molestar o el teléfono en silencio, manda el sistema
    private fun toque() {
        try {
            @Suppress("DEPRECATION") val v = ctx.getSystemService(Context.VIBRATOR_SERVICE) as android.os.Vibrator
            val ef = if (Build.VERSION.SDK_INT >= 26) android.os.VibrationEffect.createOneShot(200, android.os.VibrationEffect.DEFAULT_AMPLITUDE) else null
            val uso = android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION).build()
            when {
                Build.VERSION.SDK_INT >= 33 -> v.vibrate(ef!!, android.os.VibrationAttributes.createForUsage(android.os.VibrationAttributes.USAGE_NOTIFICATION))
                ef != null -> @Suppress("DEPRECATION") v.vibrate(ef, uso)
                else -> @Suppress("DEPRECATION") v.vibrate(200, uso)
            }
        } catch (e: Throwable) { Log.w(TAG, "Sin vibración: ${e.message}") }
    }
    fun contactRequest(from: String, text: String): Boolean {
        if (callaOculto(from, from)) return false
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) { Log.w(TAG, "Notificaciones desactivadas: sin aviso de solicitud"); return false }
        reqChannel()
        val id = reqNotifId(from)
        val b = reqBuilder(id, text) ?: return false
        try { nm.notify(from.lowercase(), id, b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones"); return false } // F-104: con quién la manda, para quitar solo la suya
        return true
    }
    // Pasado el tope: un solo aviso agrupado, CALLADO (sin sonido ni vibración), que se actualiza con el número de personas
    fun contactRequestsGrouped(text: String) {
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) return
        reqChannel()
        val b = reqBuilder(REQ_GROUP_NOTIF_ID, text) ?: return
        b.setSilent(true).setOnlyAlertOnce(true)
        try { nm.notify(REQ_GROUP_NOTIF_ID, b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones") }
    }

    // 3008: TELEFONO en los avisos que da el NATIVO con la app cerrada (internet/Bluetooth): si el mensaje ya estaba en el
    // teléfono (SeenMsgs), es un reenvío de algo que ya llegó → sin aviso. Los que pide la app (notifyMessage) ya vienen filtrados.
    // En el aviso común, lo que dice ser de alguien se cuenta con quién lo dice: con el id de un mensaje de otro no toca el aviso de ese otro
    fun message(chatId: String, name: String, msgId: String, text: String, v: AvisoBotones.Viene = AvisoBotones.Viene.APP, from: String = "", dudoso: Boolean = false, grupo: String = ""): Int =
        mensaje(chatId, name, msgId, if (chatId == "nexo_jump" && from.isNotEmpty()) "${from.lowercase()}|$msgId" else msgId, text, v, from, dudoso, grupo)
    private fun mensaje(chatId: String, name: String, idReal: String, msgId: String, text: String, v: AvisoBotones.Viene, from: String, dudoso: Boolean, grupo: String): Int {
        if (v == AvisoBotones.Viene.TELEFONO && SeenMsgs.has(ctx, idReal, from)) { Log.i(TAG, "Sin aviso: el mensaje ya estaba en el teléfono (reenvío)"); return book.get(chatId)?.count ?: 0 }
        if (callaOculto(chatId, from, idReal)) return 0
        // SEG-M5b: con quien lo manda; un aviso de la app para un grupo no lo trae (la app ya lo anotó: markMsgsSeen)
        val de = from.ifEmpty { if (chatId == "nexo_jump") "" else chatId }
        if (from.isNotEmpty() || !chatId.startsWith("gr", true)) try { SeenMsgs.add(ctx, listOf(SeenMsgs.clave(de, idReal))) } catch (e: Exception) { }
        // Ronda 2760: si ya se avisó en otro chat (el nativo, con quien lo manda), pasa a este (el grupo)
        book.takeFromOthers(chatId, msgId).forEach { other ->
            if (book.get(other) == null) quitaLeido(other)
            else post(other, alert = false)
        }
        if (!book.add(chatId, name, msgId, text, AvisoBotones.duda(chatId, idReal, grupo, dudoso, v))) { // F-196
            val claro = v == AvisoBotones.Viene.APP && book.aclara(chatId, msgId)
            if (book.refreshText(chatId, msgId, text) || claro) post(chatId.lowercase(), alert = false)
            return book.get(chatId)?.count ?: 0
        }
        val suena = (chatId != "nexo_jump" && !dudoso) || SobreOculto.avisos.pasa(if (de.isEmpty()) idReal else "$de|$idReal") // sin saber de quién es: no suena una y otra vez
        post(chatId.lowercase(), alert = suena, callado = !suena)
        return book.get(chatId)?.count ?: 0
    }

    /** D-8b: el texto de un mensaje cuyo aviso ya está puesto: lo cambia sin sonar. Si la persona ya lo quitó, no vuelve a salir. */
    fun texto(chatId: String, msgId: String, text: String) {
        val id = chatId.lowercase()
        if (!book.refreshText(id, msgId, text)) return
        val puesto = try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager).activeNotifications.any { it.id == notifId(id) } } catch (e: Throwable) { true }
        if (puesto) post(id, alert = false)
    }

    // Llamada entrante: suena con el tono de llamada hasta contestar, rechazar o 45 s; a pantalla completa si el sistema
    // lo permite (si no, aviso grande arriba). Contestar abre NEXO y contesta; Rechazar quita el aviso y, al abrirse
    // NEXO, la llamada se rechaza. Ronda 2768: offerId = id del mensaje de la oferta; un aviso por oferta (CallDedupe).
    // 3087: la llamada que suena ahora (para que «colgar» del que llama la quite: cancelCallFor)
    private val ringing = CallMiss()
    // D-11: con un grupo mío a la vista, la llamada es de ese grupo: si quien llama está oculto suena igual, con el nombre del grupo y no el suyo
    private val deGrupo = java.util.concurrent.ConcurrentHashMap<String, String>() // quien llama|oferta → su grupo
    private fun callaLlamada(from: String, grupo: String): Boolean {
        NetBgHome.loadMuted(ctx)
        val quien = MutedChats.mandaLlamada(from, grupo, NetBgHome.groupNameOf(ctx, grupo) != null)
        return quien.isNotEmpty() && callaOculto(quien, from)
    }
    fun incomingCall(from: String, nombre: String, video: Boolean, offerId: String = "", grupo: String = "") {
        NetBgHome.loadMuted(ctx)
        val g = grupo.lowercase().ifEmpty { MutedChats.grupoDeLlamada(offerId, SobreOculto.claveDe(from), NetBgHome.gruposMios(ctx)) }
        if (callaLlamada(from, g)) return
        val delGrupo = if (MutedChats.esOculto(from) && !MutedChats.esOculto(g)) NetBgHome.groupNameOf(ctx, g) else null
        val name = delGrupo ?: nombre
        if (delGrupo != null) { if (deGrupo.size > 50) deGrupo.clear(); deGrupo["${from.lowercase()}|$offerId"] = g }
        if (!calls.first(from, offerId)) { Log.i(TAG, "Oferta de llamada ya avisada: sin aviso nuevo"); return }
        if (ringing.yaColgada(from, offerId)) { if (ringing.offerOf(from) == null) callMissed(from, name, video, offerId, true); return } // F-197: colgó antes de sonar: queda perdida, una vez
        ringing.ring(from, name, video, offerId, android.os.SystemClock.elapsedRealtime())?.let { quitaAviso(it.from); postMissed(it) }
        val nm = NotificationManagerCompat.from(ctx)
        val avisos = nm.areNotificationsEnabled() // F-132: sin ellos no hay aviso, pero con «sobre otras aplicaciones» la llamada se abre igual
        if (!avisos && !CallFront.sobreOtras(ctx)) { Log.w(TAG, "Notificaciones desactivadas: llamada sin aviso"); return }
        // El aviso CallStyle probado se muestra SIEMPRE (cero regresión si Telecom no está / falla / lo trata raro un
        // fabricante). La dedup por oferta (CallDedupe) ya se aplicó arriba, así que postCallNotification no la repite.
        // F-132: a toda la pantalla. Antes del aviso, la ventana queda lista para verse sobre el bloqueo; en otra app se abre sola (con permiso)
        // y el aviso va callado: el tono lo pone la app, y si no llega a abrirse, el aviso suena como siempre
        val modo = CallFront.alSonar(ctx, from, name, NativeLang.t(ctx, if (video) "vcall_in_nexo" else "call_in_nexo"), avisos)
        postCallNotification(from, name, video, offerId, callado = modo == CallFrontPlan.Modo.ABRE)
        CallFront.trasAviso(ctx, modo, { ringing.offerOf(from) == offerId }, { callIntent(from, offerId)?.let { ctx.startActivity(it) } },
            { postCallNotification(from, name, video, offerId) })
        // Build 2880 (#dueño: ConnectionService «tipo WhatsApp»). ADEMÁS, best-effort, registrar la llamada en Telecom
        // (self-managed) para que el sistema le dé trato de llamada REAL: foco de audio, prioridad con pantalla apagada/
        // Doze, auriculares/coche Bluetooth, convivencia con una llamada del teléfono. Gratis y privado (no entra en el
        // registro de llamadas del sistema). Si falla, ya está el aviso de arriba (no lanza).
        try { CallTelecom.startIncoming(ctx, from, delGrupo ?: MutedChats.nombre(from, name), video, offerId) } catch (e: Throwable) { Log.w(TAG, "Telecom no disponible: ${e.message}") }
    }

    // El aviso de llamada entrante (CallStyle, build 2785), extraído para reutilizarlo desde incomingCall y desde
    // NexoConnection.onShowIncomingCallUi (camino Telecom). NO aplica la dedup (quien llama ya decidió mostrarlo).
    // F-132: el sistema (Telecom) pide el aviso de una llamada que ya lo tiene: reponerlo no abre la pantalla y corta la que se está abriendo
    fun postCallFromTelecom(from: String, name: String, video: Boolean, offerId: String) { if (puesto[from.lowercase()] != offerId) postCallNotification(from, name, video, offerId) }
    private val puesto = java.util.concurrent.ConcurrentHashMap<String, String>() // contacto → oferta con su aviso puesto
    private fun callIntent(from: String, offerId: String): Intent? = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.putExtra(EXTRA_CALL_FROM, from)
        ?.putExtra(EXTRA_CALL_OFFER, offerId)?.putExtra(EXTRA_CALL_TOKEN, callIntentToken)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    fun suenaAlguna(): Boolean = ringing.alguna(android.os.SystemClock.elapsedRealtime())

    fun postCallNotification(from: String, name: String, video: Boolean, offerId: String = "", callado: Boolean = false) {
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) return
        if (!suena(from)) return // F-29: ya contestada, rechazada o cortada (el sistema lo pide después de incomingCall): no vuelve a sonar
        val pc = CallMiss.botones(from) // cada contacto, sus botones: los de otro aviso que siga puesto no cambian de llamada
        val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return
        val fl = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        val pf = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val openPi = PendingIntent.getActivity(ctx, pc, callIntent(from, offerId) ?: return, pf)
        val answerPi = PendingIntent.getActivity(ctx, pc + 1, Intent(launch).putExtra(EXTRA_ANSWER, from).putExtra(EXTRA_CALL_OFFER, offerId).putExtra(EXTRA_CALL_TOKEN, callIntentToken).addFlags(fl), pf)
        val declinePi = PendingIntent.getBroadcast(ctx, pc + 2, Intent(ctx, CallDeclineReceiver::class.java).putExtra(EXTRA_CALL_FROM, from).putExtra(EXTRA_CALL_OFFER, offerId), pf)
        // F-67: a los 45 s el sistema quita el aviso y avisa aquí (aunque el proceso haya muerto): queda «Llamada perdida»
        val missPi = PendingIntent.getBroadcast(ctx, pc + 3, Intent(ctx, CallMissReceiver::class.java).putExtra(EXTRA_CALL_FROM, from).putExtra(EXTRA_CALL_OFFER, offerId)
            .putExtra("name", name).putExtra("grupo", deGrupo["${from.lowercase()}|$offerId"] ?: "").putExtra("video", video).putExtra("at", android.os.SystemClock.elapsedRealtime()), pf)
        // Ronda 2785 (#1 del dueño: "solo aparece la notificación, no la pantalla completa con Contestar/Rechazar"):
        // estilo de LLAMADA (CallStyle). Antes era un aviso normal con dos botones; el sistema (sobre todo Samsung One UI
        // y Android 14) no lo trataba como llamada y lo bajaba a aviso pequeño. CallStyle.forIncomingCall lo pinta como la
        // pantalla de llamada real (Contestar/Rechazar grandes) y, con la pantalla bloqueada y el permiso de pantalla
        // completa concedido (Perfil → Avisos lo pide, #81), sale a pantalla completa. androidx.core 1.12 lo admite.
        // Si por lo que sea CallStyle fallara en algún teléfono, se cae a un aviso de llamada normal con los dos botones
        // (no se pierde la llamada ni se cierra el hilo de fondo).
        val n: Notification = try {
            val person = androidx.core.app.Person.Builder().setName(name.ifBlank { "Nexbeat" }).setImportant(true).build()
            NotificationCompat.Builder(ctx, CALL_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_phone_call)
                .setContentText(NativeLang.t(ctx, if (video) "vcall_in_nexo" else "call_in_nexo"))
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setTimeoutAfter(CallMiss.RING_MS)
                .setDeleteIntent(missPi)
                .setContentIntent(openPi)
                .setFullScreenIntent(openPi, true)
                .setSilent(callado)
                .setStyle(NotificationCompat.CallStyle.forIncomingCall(person, declinePi, answerPi))
                .build()
        } catch (e: Throwable) {
            Log.w(TAG, "CallStyle no disponible, aviso de llamada normal: ${e.message}")
            NotificationCompat.Builder(ctx, CALL_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_phone_call)
                .setContentTitle(name.ifBlank { "Nexbeat" })
                .setContentText(NativeLang.t(ctx, if (video) "vcall_in_nexo" else "call_in_nexo"))
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setTimeoutAfter(CallMiss.RING_MS)
                .setDeleteIntent(missPi)
                .setContentIntent(openPi)
                .setFullScreenIntent(openPi, true)
                .setSilent(callado)
                .addAction(0, NativeLang.t(ctx, "call_decline"), declinePi)
                .addAction(0, NativeLang.t(ctx, "call_answer"), answerPi)
                .build()
        }
        if (!callado) n.flags = n.flags or Notification.FLAG_INSISTENT // el tono se repite hasta que se atiende
        try { nm.notify(from.lowercase(), CALL_NOTIF_ID, n); puesto[from.lowercase()] = offerId } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones") }
    }

    // 3087: el que llama colgó (marca ce): si es la llamada que suena, deja de sonar ya (antes, hasta 45 s con la app cerrada)
    fun cancelCallFor(from: String, offerId: String): Boolean {
        if (BgInbox.CALL_ID.matches(offerId)) ringing.colgo(from, offerId) // F-197: aunque aún no suene
        val offer = ringing.offerOf(from) ?: return false
        if (!BgInbox.endsRinging(from.lowercase(), offer, from, offerId)) return false
        callMissed(from, "", false, "", false)
        return true
    }

    // F-67: terminó sin atender (la app la da por perdida, o colgó el que llama): fuera SU aviso y queda «Llamada perdida» (null: ya avisada,
    // o no toca). La de otra persona que suene a la vez sigue (F-29)
    fun callMissed(from: String, name: String, video: Boolean, offer: String, hidden: Boolean) {
        val c = ringing.missed(from, name, video, offer, hidden)
        if (from.isNotEmpty()) quitaAviso(from)
        c?.let { postMissed(it) }
        CallFront.finSinApp(ctx)
    }
    // Se acabó el timbre: el sistema ya quitó el aviso (CallMissReceiver)
    fun callExpired(from: String, name: String, video: Boolean, offer: String, shownMs: Long, grupo: String = "") {
        if (grupo.isNotEmpty()) deGrupo["${from.lowercase()}|$offer"] = grupo
        ringing.expired(from, name, video, offer, shownMs)?.let { postMissed(it) }; puesto.remove(from.lowercase()); CallFront.finSinApp(ctx)
    }

    // Uno por contacto (etiqueta = su NEXO ID), callado: el teléfono ya sonó. En la pantalla de bloqueo, sin el nombre si el usuario oculta
    // lo privado. Tocarlo abre su chat; se va al abrir ese chat (clear).
    private fun postMissed(c: CallMiss.Call) {
        val g = deGrupo.remove("${c.from}|${c.offer}") ?: "" // de una llamada de grupo que sonó con el nombre del grupo: la perdida, igual, y abre el grupo
        if (callaLlamada(c.from, g)) return
        val chat = if (MutedChats.esOculto(c.from)) g.ifEmpty { c.from } else c.from
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) return
        val launch = notifLaunchIntent(ctx)?.putExtra(EXTRA_CHAT, chat)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP) ?: return
        val pi = PendingIntent.getActivity(ctx, notifId(chat) xor 0x40000000, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val text = NativeLang.t(ctx, if (c.video) "vcall_missed" else "call_missed")
        fun base(title: String) = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_notify_missed_call)
            .setContentTitle(title)
            .setContentText(text)
        val b = base(c.name.ifBlank { "Nexbeat" })
            .setCategory("missed_call")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(base("Nexbeat").build())
            .setSilent(true)
            .setAutoCancel(true)
            .setContentIntent(pi)
        avatarBitmap(chat)?.let { b.setLargeIcon(it) }
        try { nm.notify(chat, MISSED_NOTIF_ID, b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones"); return }
        logNative("INFO", "Llamada perdida de …${chat.takeLast(4)}: aviso puesto")
    }

    /** D-5: un mensaje programado que no salió a su hora (Nexbeat cerrada): tocarlo abre su chat y se manda. false = sin notificaciones. */
    fun programado(chat: String, name: String): Boolean {
        if (callaOculto(chat, chat)) return false
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) return false
        val launch = notifLaunchIntent(ctx)?.putExtra(EXTRA_CHAT, chat)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP) ?: return false
        val pi = PendingIntent.getActivity(ctx, notifId(chat) xor 0x20000000, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        fun base(title: String) = NotificationCompat.Builder(ctx, CHANNEL_ID).setSmallIcon(msgIcon(ctx)).setContentTitle(title).setContentText(NativeLang.t(ctx, "prog_due"))
        val b = base(name.ifBlank { "Nexbeat" }).setCategory(NotificationCompat.CATEGORY_REMINDER).setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(base("Nexbeat").build()).setAutoCancel(true).setContentIntent(pi)
        avatarBitmap(chat)?.let { b.setLargeIcon(it) }
        return try { nm.notify(chat, PROG_NOTIF_ID, b.build()); true } catch (e: SecurityException) { false }
    }
    fun quitaProgramado(chat: String) { try { NotificationManagerCompat.from(ctx).cancel(chat, PROG_NOTIF_ID) } catch (e: Exception) { } }

    // Contestada o rechazada: fuera su aviso. F-29: solo la de ese contacto (con dos sonando, la otra sigue); sin contacto, todas.
    fun cancelCall(from: String = "") {
        ringing.attended(from)
        quitaAviso(from)
    }
    /** ¿Sigue sonando la llamada de ese contacto? */
    fun suena(from: String): Boolean = ringing.slot(from) >= 0
    private fun quitaAviso(from: String) {
        if (from.isEmpty()) puesto.clear() else puesto.remove(from.lowercase())
        try {
            if (from.isNotEmpty()) NotificationManagerCompat.from(ctx).cancel(from.lowercase(), CALL_NOTIF_ID)
            else (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).let { nm -> nm.activeNotifications.filter { it.id == CALL_NOTIF_ID }.forEach { nm.cancel(it.tag, it.id) } }
        } catch (e: Exception) { }
        // Build 2880: cerrar también la llamada Telecom (si la hubo), para que el sistema suelte el foco de audio.
        try { CallTelecom.end(from) } catch (e: Throwable) { }
    }

    // Ronda 2765 (pedido del dueño: con la pantalla apagada, que llegue y se encienda): Android no enciende la pantalla
    // por un aviso; se enciende unos segundos (un mensaje: si no se quitó en Perfil; una llamada: siempre)
    // Ronda 2789 (informe del dueño: "al llegar un mensaje se prende toda la pantalla; solo debería aparecer la
    // notificación"). Por defecto AHORA es NO encender la pantalla con un mensaje: solo se postea la notificación y la
    // muestra el sistema (pantalla ambiente/bloqueo) sin forzar el brillo. Quien quiera que se encienda, lo activa en
    // Perfil (setWakeOnMessage). Las LLAMADAS siguen encendiendo la pantalla siempre (es otro camino, incomingCall).
    // Aviso que no promete un mensaje («Puede haber mensajes nuevos: abre Nexbeat»): al tocarlo la app abre el chat del último sin leer.
    // Lo pone el despertar de FCM sin escucha (NexoFcmService) y, SEG-5 (07-12), un sobre de grupo sin firma de su etiqueta (NetBg:
    // build anterior o falso: sin nombre de grupo ni de persona). Devuelve el motivo si no salió, o null.
    fun maybeNew(): String? {
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) return "Avisos desactivados"
        val launch = notifLaunchIntent(ctx)?.putExtra(EXTRA_WAKE_TAP, "1")
        val pi = if (launch != null) PendingIntent.getActivity(ctx, NexoFcmService.WAKE_NOTIF_ID,
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) else null
        val b = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(msgIcon(ctx))
            .setContentTitle("Nexbeat")
            .setContentText(NativeLang.t(ctx, "fcm_maybe"))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
        if (pi != null) b.setContentIntent(pi)
        try { nm.notify(NexoFcmService.WAKE_NOTIF_ID, b.build()) } catch (e: SecurityException) { return "Sin permiso de avisos" }
        try { if (wakeOnMsg()) wakeScreen(5000) } catch (e: Throwable) { }
        return null
    }
    fun wakeOnMsg(): Boolean = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(PREF_WAKE, false)
    fun setWakeOnMsg(on: Boolean) { ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(PREF_WAKE, on).apply() }
    fun wakeScreen(ms: Long) {
        try {
            val pm = ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
            if (pm.isInteractive) return
            @Suppress("DEPRECATION")
            val wl = pm.newWakeLock(android.os.PowerManager.SCREEN_BRIGHT_WAKE_LOCK or android.os.PowerManager.ACQUIRE_CAUSES_WAKEUP or
                android.os.PowerManager.ON_AFTER_RELEASE, "nexo:aviso")
            wl.acquire(ms)
            Log.i(TAG, "Pantalla encendida por un aviso")
        } catch (e: Exception) { Log.w(TAG, "No se pudo encender la pantalla: ${e.message}") }
    }

    // 06-12: la app dice que este msgId no era un mensaje (control/oculto, ya descifrado): no vuelve a avisar (SeenMsgs: el aviso que
    // el nativo da a los 4 s con el JS dormido tampoco sale) y se quita de su chat: sin mensajes que mostrar, el aviso se va; si
    // quedan otros, se actualiza sin sonar. true si había aviso de ese msgId.
    fun drop(msgId: String, from: String = ""): Boolean {
        if (msgId.isEmpty()) return false
        try { SeenMsgs.add(ctx, listOf(SeenMsgs.clave(from, msgId))) } catch (e: Exception) { }
        if (from.isNotEmpty() && !book.esDe(msgId, from)) return false
        val chat = book.drop(msgId) ?: return false
        if (book.get(chat) == null) quitaLeido(chat)
        else post(chat, alert = false)
        Log.i(TAG, "Aviso de un sobre de control quitado (no era un mensaje)")
        return true
    }

    fun clear(chatId: String) {
        book.clear(chatId); AvisoBotonesHome.libro(ctx).nuevo(chatId.lowercase())
        try { NotificationManagerCompat.from(ctx).run { cancel(notifId(chatId.lowercase())); cancel(chatId.lowercase(), MISSED_NOTIF_ID); cancel(chatId.lowercase(), reqNotifId(chatId)) } } catch (e: Exception) { }
    }

    fun sync(counts: Map<String, Int>) {
        val (remove, update) = book.sync(counts)
        val nm = NotificationManagerCompat.from(ctx)
        // 3076: el aviso genérico del toque FCM (builds anteriores: «NEXO · Mensaje nuevo» en cada despertar) no es de ningún chat:
        // los contadores de la app mandan, así que al sincronizar se quita (si había mensajes, ya tienen su propio aviso)
        try { nm.cancel(NexoFcmService.WAKE_NOTIF_ID) } catch (e: Exception) { }
        remove.forEach { quitaLeido(it) }
        update.forEach { post(it, alert = false) }
        if (AvisoLector.aLaVista()) AvisoBotonesHome.libro(ctx).aLaVista() // F-196
    }

    private fun avatarBitmap(chatId: String): android.graphics.Bitmap? {
        val bytes = NotifAvatars.get(chatId) ?: return null
        return try {
            val src = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
            val side = minOf(src.width, src.height).coerceAtLeast(1)
            val out = android.graphics.Bitmap.createBitmap(side, side, android.graphics.Bitmap.Config.ARGB_8888)
            val cv = android.graphics.Canvas(out)
            val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
            cv.drawCircle(side / 2f, side / 2f, side / 2f, paint)
            paint.xfermode = android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.SRC_IN)
            cv.drawBitmap(src, ((side - src.width) / 2f), ((side - src.height) / 2f), paint)
            out
        } catch (e: Exception) { Log.w(TAG, "Foto del aviso ilegible: ${e.message}"); null }
    }

    // F-196: el aviso de un chat después de tocar un botón: lo que ya enseñaba, lo contestado (o «Silenciado 8 horas») y una nota. Nunca suena.
    internal fun quitaAvisoDe(chatId: String) { try { NotificationManagerCompat.from(ctx).cancel(notifId(chatId)) } catch (e: Exception) { } }
    internal fun repinta(chatId: String) { if (book.get(chatId) == null) quitaAvisoDe(chatId) else post(chatId, alert = false) }
    internal fun avisoDe(p: AvisoLibro.Puesto, mas: (NotificationCompat.Builder) -> Unit): Boolean { // false = Android no lo enseña
        val chatId = p.chat; val name = p.nombre; val nota = if (p.nota.isEmpty()) "" else NativeLang.t(ctx, p.nota); val lineas = AvisoBotones.caben(p.lineas, nota)
        val launch = notifLaunchIntent(ctx)?.putExtra(EXTRA_CHAT, chatId)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP) ?: return false
        fun base(texto: String) = NotificationCompat.Builder(ctx, CHANNEL_ID).setSmallIcon(msgIcon(ctx)).setContentText(texto)
        val b = base(nota.ifEmpty { lineas.lastOrNull() ?: "" }).setContentTitle(name.ifBlank { "Nexbeat" })
            .setStyle(NotificationCompat.BigTextStyle().bigText((lineas + listOf(nota).filter { it.isNotEmpty() }).joinToString("\n")))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE).setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(base("").setContentTitle("Nexbeat").build())
            .setGroup(GROUP).setAutoCancel(true).setOnlyAlertOnce(true).setSilent(true)
            .setContentIntent(PendingIntent.getActivity(ctx, notifId(chatId), launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        AvisoBotonesHome.apunta(b, p); avatarBitmap(chatId)?.let { b.setLargeIcon(it) }
        mas(b)
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled() || (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL_ID)?.importance == NotificationManager.IMPORTANCE_NONE)) return false
        return try { nm.notify(notifId(chatId), b.build()); true } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones"); false }
    }

    // con el cerrojo del libro: si otro hilo lo está poniendo, se quita después
    private fun quitaLeido(chatId: String) = AvisoBotonesHome.fueraDeLaPantalla(ctx) { AvisoBotonesHome.libro(ctx).quita(chatId.lowercase()) { if (book.get(chatId) == null) quitaAvisoDe(chatId) } }

    private fun post(chatId: String, alert: Boolean, callado: Boolean = false) = AvisoBotonesHome.fueraDeLaPantalla(ctx) { ponlo(chatId, alert, callado) }
    private fun ponlo(chatId: String, alert: Boolean, callado: Boolean) {
        if (book.get(chatId) == null) return
        var puesto = false; AvisoBotonesHome.libro(ctx).pone(chatId, alert) { puesto = postYa(chatId, alert, callado) } // F-196: con su cerrojo, para no tapar lo que se acaba de contestar
        if (puesto && alert) { logAlert(chatId); if (wakeOnMsg()) wakeScreen(5000) }
    }
    private fun postYa(chatId: String, alert: Boolean, callado: Boolean): Boolean {
        val c = book.get(chatId) ?: return false
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) { Log.w(TAG, "Notificaciones desactivadas por el usuario"); if (alert) logNative("WARN", "Aviso NO publicado: las notificaciones de NEXO están apagadas en el teléfono"); return false }
        val n = c.count
        val text = if (n > 1) NativeLang.t(ctx, "msg_new_n", "n" to n) else c.last.ifBlank { NativeLang.t(ctx, "msg_new") }
        val launch = notifLaunchIntent(ctx) ?: return false
        launch.putExtra(EXTRA_CHAT, chatId)
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pi = PendingIntent.getActivity(ctx, notifId(chatId), launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val pub = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(msgIcon(ctx))
            .setContentTitle("Nexbeat")
            .setContentText(if (n > 1) NativeLang.t(ctx, "msg_new_n", "n" to n) else NativeLang.t(ctx, "msg_new"))
            .build()
        val b = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(msgIcon(ctx))
            .setContentTitle(c.name.ifBlank { "Nexbeat" })
            .setContentText(text)
            .setNumber(n)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(pub)
            .setGroup(GROUP)
            .setAutoCancel(true)
            .setOnlyAlertOnce(!alert).setSilent(callado)
            .setContentIntent(pi)
        // 3094: la foto del contacto (la que la app le pasó, solo en memoria), redonda; sin foto, como antes
        val av = avatarBitmap(chatId)
        av?.let { b.setLargeIcon(it) }
        // 03-12 (dueño: «solo aparece el primer mensaje… que se vean los que llegan, hasta unos 10»): con 2 o más, el aviso es una
        // conversación con los últimos (hasta 10) en orden; cerrado dice el último. Si la app oculta el contenido, el texto ya viene
        // genérico («Mensaje nuevo»), así que nada se filtra por aquí.
        val lines = book.lines(chatId)
        if (lines.size > 1) try {
            val me = androidx.core.app.Person.Builder().setName(NativeLang.t(ctx, "me")).build()
            val who = androidx.core.app.Person.Builder().setName(c.name.ifBlank { "Nexbeat" }).apply {
                av?.let { setIcon(androidx.core.graphics.drawable.IconCompat.createWithBitmap(it)) } }.build()
            val st = NotificationCompat.MessagingStyle(me)
            lines.forEach { (t, x) -> st.addMessage(x.ifBlank { NativeLang.t(ctx, "msg_new") }, t, who) }
            if (n > lines.size) st.setConversationTitle(c.name.ifBlank { "Nexbeat" } + " · " + NativeLang.t(ctx, "msg_new_n", "n" to n))
            b.setStyle(st).setContentText(lines.last().second.ifBlank { NativeLang.t(ctx, "msg_new") })
        } catch (e: Throwable) { Log.w(TAG, "Aviso con varios mensajes: ${e.message}") }
        AvisoBotonesHome.apunta(b, AvisoLibro.Puesto(chatId, c.name, lines.map { it.second.ifBlank { NativeLang.t(ctx, "msg_new") } }.ifEmpty { listOf(text) }, book.ids(chatId) ?: emptyList(), dudoso = book.dudoso(chatId))) // F-196
        AvisoBotonesHome.pon(ctx, b, chatId, c.name, book.dudoso(chatId))
        try { nm.notify(notifId(chatId), b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones"); logNative("WARN", "Aviso NO publicado: sin permiso de notificaciones"); return false }
        return true
    }

    // 23-11 (COLA 23): al publicar un aviso que debe sonar se apunta en el registro nativo (el del diagnóstico) cómo lo va a tratar
    // el teléfono: pantalla encendida o apagada, «No molestar», el canal (apagado / sin sonido), teléfono en silencio o vibración, y
    // si el sistema de verdad lo dejó publicado. Un «llegó pero no sonó» se explica solo (SilencedPolicy.alertVerdict).
    private fun logAlert(chatId: String) {
        try {
            val sys = ctx.getSystemService(NotificationManager::class.java)
            val pm = ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
            val am = ctx.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
            var chState = SilencedPolicy.OK
            var bypass = false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) sys?.getNotificationChannel(CHANNEL_ID)?.let { ch ->
                chState = SilencedPolicy.channelState(ch.importance, ch.sound != null, false, false)
                bypass = ch.canBypassDnd()
            }
            val filter = try { sys?.currentInterruptionFilter ?: SilencedPolicy.FILTER_ALL } catch (e: Exception) { SilencedPolicy.FILTER_ALL }
            val id = notifId(chatId)
            val timbre = am.ringerMode; val pantalla = if (pm.isInteractive) "encendida" else "apagada" // como estaban al publicarlo
            SilencedPolicy.quedo({ ms, f -> android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ try { f() } catch (e: Throwable) { } }, ms) },
                { try { sys?.activeNotifications?.any { it.id == id } } catch (e: Exception) { null } }, { book.get(chatId) != null }) { active ->
                val verdict = SilencedPolicy.alertVerdict(chState, filter, bypass, timbre, active)
                logNative(if (verdict == "suena") "INFO" else "WARN", "Aviso de mensaje publicado (pantalla $pantalla): $verdict")
            }
        } catch (e: Throwable) { }
    }
    internal fun logNative(level: String, msg: String) {
        Log.i(TAG, msg)
        try {
            val l = NexoBlePlugin.nativeLogShared ?: synchronized(NexoBlePlugin::class.java) {
                NexoBlePlugin.nativeLogShared ?: NativeLog(java.io.File(ctx.filesDir, NexoBlePlugin.NATIVE_LOG_FILE)).also { NexoBlePlugin.nativeLogShared = it }
            }
            l.add(level, "AVISO", msg)
        } catch (e: Throwable) { }
    }
}

// Lo tocado en el aviso de llamada: de quién, cuándo y de qué oferta (vacío: build anterior de la app)
class CallTap(val from: String, val at: Long, val offer: String)

// "Rechazar" en el aviso de llamada (sin abrir la app): se quita el aviso y se apunta para rechazarla al abrir NEXO.
// Ronda 2768: si la app sigue viva en segundo plano, se le dice ya (rechaza cifrado y el que llama lo ve al momento).
/** 03-12: «Colgar» del aviso de la llamada en curso (BleService.callNotification): la app cuelga la llamada NEXO (1-a-1 o de grupo). */
class CallHangupReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) { NexoBlePlugin.telecomEnded("") }
}

/** F-67: el aviso que suena se fue sin que NEXO lo quitara (deleteIntent): por tiempo = llamada perdida. */
class CallMissReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val from = intent.getStringExtra(MsgNotifier.EXTRA_CALL_FROM) ?: return
        MsgNotifier.get(ctx).callExpired(from, intent.getStringExtra("name") ?: "", intent.getBooleanExtra("video", false),
            intent.getStringExtra(MsgNotifier.EXTRA_CALL_OFFER) ?: "", android.os.SystemClock.elapsedRealtime() - intent.getLongExtra("at", 0L), intent.getStringExtra("grupo") ?: "")
    }
}

class CallDeclineReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val from = intent.getStringExtra(MsgNotifier.EXTRA_CALL_FROM) ?: return
        val tap = CallTap(from.lowercase(), System.currentTimeMillis(), intent.getStringExtra(MsgNotifier.EXTRA_CALL_OFFER) ?: "")
        MsgNotifier.pendingDecline = tap
        MsgNotifier.get(ctx).cancelCall(from); CallFront.finSinApp(ctx)
        NexoBlePlugin.declinedFromNotification(tap)
    }
}
