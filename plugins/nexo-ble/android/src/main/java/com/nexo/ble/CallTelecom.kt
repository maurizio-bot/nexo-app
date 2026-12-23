package com.nexo.ble

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.telecom.PhoneAccount
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager
import android.util.Log

/**
 * Build 2880 (#dueño: ConnectionService «tipo WhatsApp»). Presenta las llamadas entrantes de NEXO como llamadas de
 * VERDAD a través de la API Telecom de Android en modo AUTOGESTIONADO (self-managed), como WhatsApp/Signal/Telegram.
 *
 * Qué aporta: el sistema trata la llamada como real → mejor foco de audio, convivencia con una llamada del teléfono,
 * auriculares/coche Bluetooth, y más prioridad con la pantalla apagada/Doze. Es GRATIS (parte de Android) y privado
 * (self-managed NO entra en el registro de llamadas del sistema ni pasa por la operadora).
 *
 * MUY IMPORTANTE (diseño conservador): NO sustituye al aviso CallStyle. El aviso de siempre se sigue mostrando igual
 * (MsgNotifier.postCallNotification), así que si Telecom no está, falla o el fabricante lo trata raro, la llamada
 * SUENA exactamente como hasta ahora (cero regresión). Esto es puramente ADITIVO y todo va envuelto en try/catch.
 *
 * minSdk del proyecto = 26, justo el mínimo del modo self-managed, así que no hacen falta guardas de versión.
 */
object CallTelecom {
    private const val TAG = "NexoCallTelecom"
    const val EX_FROM = "nx_from"
    const val EX_NAME = "nx_name"
    const val EX_VIDEO = "nx_video"
    const val EX_OFFER = "nx_offer"
    private const val RING_MS = 46000L  // red de seguridad: cerrar la llamada Telecom si nadie la atiende (> timbre 45 s)

    val lines = CallLines<NexoConnection> { it.closeCall() } // F-29: una por contacto (hasta dos llamadas a la vez)
    @Volatile private var registered = false
    private val main = Handler(Looper.getMainLooper())
    private val endTimers = java.util.concurrent.ConcurrentHashMap<String, Runnable>()

    private fun handle(ctx: Context): PhoneAccountHandle =
        PhoneAccountHandle(ComponentName(ctx.applicationContext, NexoConnectionService::class.java), "nexo_self")

    /** Registra la cuenta de llamada autogestionada una sola vez. Devuelve false si no se pudo (→ respaldo). */
    private fun ensureAccount(ctx: Context): Boolean {
        if (registered) return true
        return try {
            val tm = ctx.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager ?: return false
            val acc = PhoneAccount.builder(handle(ctx), "Nexbeat")
                .setCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED)
                .build()
            tm.registerPhoneAccount(acc)
            registered = true
            Log.i(TAG, "Cuenta de llamada NEXO (self-managed) registrada")
            true
        } catch (e: Throwable) { Log.w(TAG, "No se pudo registrar la cuenta de llamada: ${e.message}"); false }
    }

    /**
     * Intenta registrar la llamada entrante en Telecom. Best-effort: devuelve true si el sistema la aceptó (entonces
     * el framework llamará a NexoConnection.onShowIncomingCallUi). Cualquier fallo → false y el llamador ya tiene el
     * aviso de siempre puesto. NO lanza.
     */
    fun startIncoming(ctx: Context, from: String, name: String, video: Boolean, offer: String): Boolean {
        return try {
            if (!ensureAccount(ctx)) return false
            val tm = ctx.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager ?: return false
            val h = handle(ctx)
            if (!tm.isIncomingCallPermitted(h)) { Log.i(TAG, "Telecom no permite la llamada entrante ahora"); return false }
            val inner = Bundle().apply {
                putString(EX_FROM, from); putString(EX_NAME, name); putBoolean(EX_VIDEO, video); putString(EX_OFFER, offer)
            }
            val extras = Bundle().apply {
                putParcelable(TelecomManager.EXTRA_INCOMING_CALL_ADDRESS, Uri.fromParts("nexo", from, null))
                putBundle(TelecomManager.EXTRA_INCOMING_CALL_EXTRAS, inner)
            }
            tm.addNewIncomingCall(h, extras)
            armEndTimer(from)
            true
        } catch (e: Throwable) { Log.w(TAG, "addNewIncomingCall falló (sigue el aviso normal): ${e.message}"); false }
    }

    private fun armEndTimer(from: String) {
        cancelEndTimer(from)
        val r = Runnable { end(from) }
        endTimers[from.lowercase()] = r
        main.postDelayed(r, RING_MS)
    }
    private fun cancelEndTimer(from: String) {
        val k = if (from.isEmpty()) endTimers.keys.toList() else listOf(from.lowercase())
        k.forEach { endTimers.remove(it)?.let { r -> try { main.removeCallbacks(r) } catch (e: Throwable) {} } }
    }

    /**
     * Build 2882 (parte 2): llamada SALIENTE por Telecom (self-managed), igual que la entrante pero al revés. Presenta la
     * llamada que YO hago como una llamada de verdad del sistema → foco de audio, convivencia con una llamada del teléfono,
     * y mandos del coche/auriculares/reloj (colgar/cancelar). Best-effort: si el sistema no la permite ahora
     * (isOutgoingCallPermitted=false, p.ej. ya hay una llamada telefónica) o algo falla, devuelve false y NEXO sigue
     * llamando EXACTAMENTE como hasta ahora (la llamada NEXO no depende de esto). NO lanza.
     */
    fun startOutgoing(ctx: Context, to: String, name: String, video: Boolean): Boolean {
        return try {
            if (!ensureAccount(ctx)) return false
            val tm = ctx.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager ?: return false
            val h = handle(ctx)
            if (!tm.isOutgoingCallPermitted(h)) { Log.i(TAG, "Telecom no permite la llamada saliente ahora"); return false }
            val inner = Bundle().apply {
                putString(EX_FROM, to); putString(EX_NAME, name); putBoolean(EX_VIDEO, video); putString(EX_OFFER, "")
            }
            val extras = Bundle().apply {
                putParcelable(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, h)
                if (video) putInt(TelecomManager.EXTRA_START_CALL_WITH_VIDEO_STATE, android.telecom.VideoProfile.STATE_BIDIRECTIONAL)
                putBundle(TelecomManager.EXTRA_OUTGOING_CALL_EXTRAS, inner)
            }
            // self-managed + esquema propio «nexo:» → el sistema NO marca ningún número; enruta a NexoConnectionService
            // (onCreateOutgoingConnection). Requiere MANAGE_OWN_CALLS (declarado); para self-managed no hace falta CALL_PHONE.
            tm.placeCall(Uri.fromParts("nexo", to, null), extras)
            true
        } catch (e: Throwable) { Log.w(TAG, "placeCall falló (sigue la llamada normal): ${e.message}"); false }
    }

    /** NEXO dice que la llamada ya está en curso (el otro contestó / se enlazó): pasar la conexión Telecom a activa. */
    fun setActive(from: String) {
        cancelEndTimer(from)
        (if (from.isEmpty()) lines.all() else listOfNotNull(lines.get(from))).forEach { try { it.setActive() } catch (e: Throwable) {} }
    }

    /** Cierra la llamada Telecom de ese contacto (al colgar/rechazar/caducar o cuando NEXO cierra la llamada); sin contacto, todas. Idempotente. */
    fun end(from: String = "") {
        cancelEndTimer(from)
        lines.end(from)
    }
}
