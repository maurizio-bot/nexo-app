package com.nexo.ble

import android.content.Context
import android.content.Intent
import android.telecom.Connection
import android.telecom.DisconnectCause
import android.util.Log

/**
 * Build 2880: una llamada entrante de NEXO vista por Telecom (self-managed). Reutiliza EXACTAMENTE el mismo camino que
 * el aviso CallStyle: «Contestar» apunta la oferta y abre NEXO (MsgNotifier.pendingAnswer); «Rechazar/Colgar» avisa a
 * la lógica de llamadas (NexoBlePlugin.declinedFromNotification). Así el estado nunca se desincroniza del de siempre.
 */
class NexoConnection(
    private val ctx: Context,
    private val from: String,
    private val name: String,
    private val video: Boolean,
    private val offer: String
) : Connection() {

    // 3134 (Jhonnatan 15-11, Xiaomi, en moto con manos libres Bluetooth: «no pudo contestar directo, se tuvo que parar»): lo que
    // hace el sistema con la llamada queda en el registro nativo, que va al diagnóstico: aviso mostrado, contestar (y si NEXO se
    // pudo abrir), rechazar, colgar y por dónde suena (auricular, altavoz, Bluetooth). Antes solo iba a logcat y no se veía nada.
    private fun nl(level: String, msg: String) {
        Log.i("NexoConnection", msg)
        try {
            val l = NexoBlePlugin.nativeLogShared ?: synchronized(NexoBlePlugin::class.java) {
                NexoBlePlugin.nativeLogShared ?: NativeLog(java.io.File(ctx.filesDir, NexoBlePlugin.NATIVE_LOG_FILE)).also { NexoBlePlugin.nativeLogShared = it }
            }
            l.add(level, "TELECOM", msg)
        } catch (e: Throwable) {}
    }
    private fun who(): String = from.takeLast(4)

    // self-managed: la app pone su propia UI de llamada entrante → el aviso CallStyle probado.
    override fun onShowIncomingCallUi() {
        nl("INFO", "Llamada entrante de …${who()}: aviso de llamada del sistema")
        try { MsgNotifier.get(ctx).postCallFromTelecom(from, name, video, offer) } catch (e: Throwable) { nl("WARN", "Aviso de llamada: ${e.message}") }
    }

    @Suppress("DEPRECATION")
    override fun onCallAudioStateChanged(st: android.telecom.CallAudioState?) {
        val s = st ?: return
        val r = when (s.route) {
            android.telecom.CallAudioState.ROUTE_BLUETOOTH -> "Bluetooth"; android.telecom.CallAudioState.ROUTE_SPEAKER -> "altavoz"
            android.telecom.CallAudioState.ROUTE_WIRED_HEADSET -> "cascos"; android.telecom.CallAudioState.ROUTE_EARPIECE -> "auricular"
            else -> "otro (${s.route})"
        }
        val bt = (s.supportedRouteMask and android.telecom.CallAudioState.ROUTE_BLUETOOTH) != 0
        nl("INFO", "Llamada …${who()}: suena por $r" + (if (bt && r != "Bluetooth") " (hay Bluetooth)" else ""))
    }

    override fun onAnswer() {
        nl("INFO", "Contestar desde el sistema (aviso, manos libres o reloj): …${who()}")
        try {
            setActive()
            // Igual que tocar «Contestar» en el aviso (MsgNotifier.incomingCall / checkNotificationIntent).
            MsgNotifier.pendingAnswer = CallTap(from.lowercase(), System.currentTimeMillis(), offer)
            val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
            if (launch != null) {
                launch.putExtra(MsgNotifier.EXTRA_ANSWER, from)
                    .putExtra(MsgNotifier.EXTRA_CALL_OFFER, offer)
                    .putExtra(MsgNotifier.EXTRA_CALL_TOKEN, MsgNotifier.callIntentToken)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                ctx.startActivity(launch)
                nl("INFO", "Contestada: se abre NEXO")
            } else nl("WARN", "Contestada pero no se pudo abrir NEXO (sin actividad)")
            try { MsgNotifier.get(ctx).cancelCall(from) } catch (e: Throwable) {}
        } catch (e: Throwable) { nl("WARN", "Contestar falló: ${e.message} (Xiaomi: «ventanas emergentes en segundo plano»)") }
    }

    override fun onReject() { nl("INFO", "Rechazada desde el sistema: …${who()}"); declineAndClose() }
    override fun onReject(replyMessage: String?) { nl("INFO", "Rechazada desde el sistema: …${who()}"); declineAndClose() }
    // Build 2882 (parte 2): mientras SUENA una entrante, colgar desde el sistema = rechazar (camino de siempre, parte 1,
    // que el JS solo aplica mientras suena). Ya activa, o una SALIENTE (marcando / en curso): el usuario colgó/canceló
    // desde el coche, los auriculares, el reloj o la pantalla de bloqueo → avisar a NEXO para que termine por su lado.
    override fun onDisconnect() { nl("INFO", "Colgar desde el sistema (${stateName()}): …${who()}"); if (state == Connection.STATE_RINGING) declineAndClose() else systemEnd() }
    override fun onAbort() { nl("INFO", "Llamada cortada por el sistema (${stateName()}): …${who()}"); if (state == Connection.STATE_RINGING) declineAndClose() else systemEnd() }
    private fun stateName(): String = when (state) {
        Connection.STATE_RINGING -> "sonando"; Connection.STATE_DIALING -> "marcando"; Connection.STATE_ACTIVE -> "en curso"
        Connection.STATE_HOLDING -> "en espera"; else -> "estado $state"
    }

    /** El sistema (coche/auriculares/reloj) pidió colgar una llamada activa o saliente: NEXO la termina por su lado. */
    private fun systemEnd() {
        try { NexoBlePlugin.telecomEnded(from.lowercase()) } catch (e: Throwable) {}
        closeCall()
    }

    private fun declineAndClose() {
        try {
            val tap = CallTap(from.lowercase(), System.currentTimeMillis(), offer)
            MsgNotifier.pendingDecline = tap
            NexoBlePlugin.declinedFromNotification(tap)
            try { MsgNotifier.get(ctx).cancelCall(from); CallFront.finSinApp(ctx) } catch (e: Throwable) {}
        } catch (e: Throwable) {}
        closeCall()
    }

    /** Cerrar la llamada Telecom (colgar/rechazar/caducar, o cuando NEXO termina la llamada). Idempotente. */
    fun closeCall() {
        try { setDisconnected(DisconnectCause(DisconnectCause.LOCAL)); destroy() } catch (e: Throwable) {}
        CallTelecom.lines.forget(from, this)
    }
}
