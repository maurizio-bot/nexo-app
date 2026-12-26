package com.nexo.ble

import android.telecom.Connection
import android.telecom.ConnectionRequest
import android.telecom.ConnectionService
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager
import android.util.Log

/**
 * Build 2880: servicio Telecom autogestionado de NEXO. El sistema lo invoca cuando CallTelecom.startIncoming registra
 * una llamada entrante; aquí se crea la NexoConnection (que muestra el aviso CallStyle y enruta contestar/rechazar al
 * mismo flujo de siempre). Declarado en AndroidManifest con BIND_TELECOM_CONNECTION_SERVICE.
 */
class NexoConnectionService : ConnectionService() {

    override fun onCreateIncomingConnection(handle: PhoneAccountHandle?, request: ConnectionRequest?): Connection {
        val ctx = applicationContext
        val inner = request?.extras?.getBundle(TelecomManager.EXTRA_INCOMING_CALL_EXTRAS)
        val from = inner?.getString(CallTelecom.EX_FROM) ?: ""
        val name = inner?.getString(CallTelecom.EX_NAME) ?: "Nexbeat" // D-11: ya viene sin el nombre de un oculto (MsgNotifier.incomingCall)
        val video = inner?.getBoolean(CallTelecom.EX_VIDEO) ?: false
        val offer = inner?.getString(CallTelecom.EX_OFFER) ?: ""
        // F-29: atendida o cortada mientras el sistema la registraba: no se abre (nadie la cerraría)
        if (!MsgNotifier.get(ctx).suena(from)) { Log.i("NexoConnSvc", "Entrante ya terminada: no se registra"); return Connection.createCanceledConnection() }
        val conn = NexoConnection(ctx, from, name, video, offer)
        try {
            conn.connectionProperties = Connection.PROPERTY_SELF_MANAGED
            conn.audioModeIsVoip = true
            conn.setCallerDisplayName(name.ifBlank { "Nexbeat" }, TelecomManager.PRESENTATION_ALLOWED)
            conn.setRinging()
        } catch (e: Throwable) { Log.w("NexoConnSvc", "config conn: ${e.message}") }
        CallTelecom.lines.put(from, conn)
        Log.i("NexoConnSvc", "Conexión entrante creada")
        return conn
    }

    // Build 2882 (parte 2): la llamada SALIENTE que NEXO hace (CallTelecom.startOutgoing → placeCall). Simétrica a la
    // entrante pero arranca en «marcando» (setDialing); NEXO la pasa a activa (CallTelecom.setActive) cuando el otro
    // contesta. Si el usuario cuelga/cancela desde el coche o los auriculares, NexoConnection.onDisconnect avisa a NEXO.
    override fun onCreateOutgoingConnection(handle: PhoneAccountHandle?, request: ConnectionRequest?): Connection {
        val ctx = applicationContext
        val inner = request?.extras?.getBundle(TelecomManager.EXTRA_OUTGOING_CALL_EXTRAS)
        val to = inner?.getString(CallTelecom.EX_FROM) ?: (request?.address?.schemeSpecificPart ?: "")
        val name = MutedChats.nombre(to, inner?.getString(CallTelecom.EX_NAME) ?: "Nexbeat")
        val video = inner?.getBoolean(CallTelecom.EX_VIDEO) ?: false
        val conn = NexoConnection(ctx, to, name, video, "")
        try {
            conn.connectionProperties = Connection.PROPERTY_SELF_MANAGED
            conn.audioModeIsVoip = true
            conn.setCallerDisplayName(name.ifBlank { "Nexbeat" }, TelecomManager.PRESENTATION_ALLOWED)
            conn.setDialing()
        } catch (e: Throwable) { Log.w("NexoConnSvc", "config conn saliente: ${e.message}") }
        CallTelecom.lines.put(to, conn)
        Log.i("NexoConnSvc", "Conexión saliente creada")
        return conn
    }

    override fun onCreateOutgoingConnectionFailed(handle: PhoneAccountHandle?, request: ConnectionRequest?) {
        // Telecom rechazó la saliente: no pasa nada, NEXO llama por su camino de siempre (F-29: no se creó
        // ninguna conexión, así que no hay nada que soltar; la otra llamada sigue registrada).
    }

    override fun onCreateIncomingConnectionFailed(handle: PhoneAccountHandle?, request: ConnectionRequest?) {
        // Telecom rechazó la llamada: respaldo = el aviso de siempre (si no se mostró ya).
        try {
            val inner = request?.extras?.getBundle(TelecomManager.EXTRA_INCOMING_CALL_EXTRAS) ?: return
            val from = inner.getString(CallTelecom.EX_FROM) ?: return
            MsgNotifier.get(applicationContext).postCallNotification(
                from, inner.getString(CallTelecom.EX_NAME) ?: "Nexbeat",
                inner.getBoolean(CallTelecom.EX_VIDEO), inner.getString(CallTelecom.EX_OFFER) ?: ""
            )
        } catch (e: Throwable) {}
    }
}
