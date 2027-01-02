package com.nexo.ble

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.io.File

/**
 * FCM «despertador» tipo WhatsApp (#87). Google (FCM) despierta NEXO aunque esté CERRADA o el fabricante (Vivo,
 * Samsung…) la congele, igual que a WhatsApp. Por Google SOLO pasa un "toque" (unos bytes, sin contenido); el mensaje
 * sigue por el camino normal de NEXO (Bluetooth/Wi-Fi o el buzón del relé), cifrado de punta a punta. Ver docs/FCM.md.
 *
 * Fase 1 (esto): RECIBIR.
 *  - onNewToken: guarda el token de este teléfono (su "dirección" para despertarlo) y lo deja en el diagnóstico.
 *  - onMessageReceived: al llegar un "toque", arranca el servicio de NEXO (que ya baja el buzón por NetBg) y deja un
 *    aviso para que se vea que despertó.
 * La Fase 2 (enviar) comparte el token cifrado con los contactos y dispara el "toque" al mandar a uno que no está
 * en línea (el enviador —Cloud Function— guarda la llave de Google y llama a la API de FCM).
 *
 * Todo defensivo: si Firebase/Play Services no está o algo falla, no se cae; solo deja constancia en el registro nativo.
 */
class NexoFcmService : FirebaseMessagingService() {

    companion object {
        const val PREFS = "nexo_fcm"
        const val PREF_TOKEN = "token"
        // 14A (dueño 23-11): el SELLO del toque (s1.…: el token cifrado por el enviador) y para qué token es. Lo que se comparte con
        // los contactos es el sello: sin él nadie puede mandar toques a este teléfono cuando el enviador los exija sellados.
        const val PREF_SEALED = "sealed"
        const val PREF_SEALED_FOR = "sealed_for"
        // SEG-1 (07-12): la llave de boletos (llega con el sello, solo a este teléfono): con ella la app da a cada contacto su boleto
        const val PREF_SEAL_K = "seal_k"
        fun sealKeyOk(k: String?): Boolean = k != null && k.length in 40..64 && k.all { it.isLetterOrDigit() || it == '-' || it == '_' }
        const val PREF_TOQUE_OK = "toque_ok" // F-161: el último toque con el que despertó bien
        @Volatile private var ultimoN = 0L // el mayor número de toque que llegó en este proceso
        /** La app viva atendió el toque n (lo dice ella un rato después, si oyó a un relé). */
        fun oido(ctx: Context, n: Long) {
            val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE); val hecho = p.getLong(PREF_TOQUE_OK, 0L)
            val v = FcmWakePolicy.oidoPorLaApp(n, ultimoN, hecho); if (v != hecho) p.edit().putLong(PREF_TOQUE_OK, v).apply()
        }
        const val PREF_DEG_AT = "deg_at"; const val PREF_OK_AT = "ok_at"
        // ¿Los toques de este teléfono llegan degradados? (el último toque de alta prioridad llegó normal, hace < 7 días)
        fun degradado(ctx: Context): Boolean = try {
            val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            RutaCalendario.degradadoVigente(p.getLong(PREF_DEG_AT, 0L), p.getLong(PREF_OK_AT, 0L), System.currentTimeMillis())
        } catch (e: Exception) { false }
        /** Un sello válido para guardar: prefijo y tamaño razonables (lo genera el enviador; aquí no se abre). */
        fun sealOk(s: String?): Boolean = s != null && s.startsWith("s1.") && s.length in 40..6000 && s.all { it.isLetterOrDigit() || it == '-' || it == '_' || it == '.' }
        const val WAKE_NOTIF_ID = 4600
        private const val TAG = "NEXO_FCM"
    }

    // Registro nativo persistente (NativeLog.kt), el MISMO archivo que lee el diagnóstico (NexoBlePlugin.readNativeLog).
    // Este servicio puede correr con la app cerrada, sin el WebView; así el dueño ve en el diagnóstico que FCM despertó.
    private fun nlog(message: String, level: String = "INFO") {
        try { NativeLog(File(filesDir, "nexo_native_log.txt")).add(level, "FCM", message) } catch (e: Exception) { }
        Log.i(TAG, message)
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        // 14A: el sello del token viejo ya no sirve (la app pide uno nuevo al ver que falta)
        try { getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(PREF_TOKEN, token).remove(PREF_SEALED).remove(PREF_SEALED_FOR).remove(PREF_SEAL_K).apply() } catch (e: Exception) { }
        // SEC-3 (03-11): el token es la "dirección" para despertar ESTE teléfono. La Fase 1 ya se probó, así que al
        // diagnóstico va SOLO un prefijo + largo (no el token entero), para que un diagnóstico compartido no deje a nadie
        // despertar este teléfono. El token completo sí se comparte con los contactos, cifrado, por el camino normal.
        try { BuscaHome.sinTimbres(applicationContext ?: this) } catch (e: Exception) { }
        nlog("Token FCM nuevo: ${token.take(12)}... (${token.length} car.)")
    }

    override fun onMessageReceived(message: RemoteMessage) {
        CrashLog.install(this) // 3120: el proceso puede arrancar por un aviso de FCM sin pantalla ni servicio
        super.onMessageReceived(message)
        // 14A: el sello del toque (lo manda el enviador SOLO a este teléfono): se guarda y no se despierta nada
        if (message.data["t"] == "seal") {
            val sealed = message.data["s"]
            if (sealOk(sealed)) try {
                val prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                val k = message.data["k"]
                prefs.edit().putString(PREF_SEALED, sealed).putString(PREF_SEALED_FOR, prefs.getString(PREF_TOKEN, "") ?: "")
                    .putString(PREF_SEAL_K, if (sealKeyOk(k)) k else "").apply()
                nlog("Sello del toque recibido (${sealed!!.length} car.): los contactos lo usarán para despertarme")
            } catch (e: Exception) { }
            else nlog("Sello del toque no válido: ignorado", "WARN")
            return
        }
        // F-161: el toque guardado que ya se atendió no despierta otra vez ni deja línea; los demás dicen cuánto los tuvo Google
        val prefsT = try { getSharedPreferences(PREFS, Context.MODE_PRIVATE) } catch (e: Exception) { null }
        if (FcmWakePolicy.yaAtendido(message.data["g"], prefsT?.getLong(PREF_TOQUE_OK, 0L) ?: 0L)) return
        nlog(FcmWakePolicy.linea(message.sentTime, System.currentTimeMillis(), message.data["g"] != null, message.priority, message.originalPriority))
        // Fase 1 (contrato B.5.6): ¿Android degradó el toque (pedido ALTA, entregado NORMAL)? Se anota; la app lo anuncia en el saludo y los
        // contactos solo tocan para llamadas y el primer pendiente (cada toque de más gasta el cupo de FCM y empeora los siguientes).
        try {
            if (message.originalPriority == 1) {
                val deg = RutaCalendario.toqueDegradado(message.priority, message.originalPriority)
                getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong(if (deg) PREF_DEG_AT else PREF_OK_AT, System.currentTimeMillis()).apply()
                if (deg) nlog("Toque FCM DEGRADADO por Android (pedido alta, llegó normal): se avisa a los contactos para que toquen menos", "WARN")
            }
        } catch (e: Exception) { }

        // 1) Arrancar el servicio de NEXO para que empiece a bajar el buzón (NetBg) y el Bluetooth. Un "toque" de ALTA
        //    prioridad de FCM da permiso temporal para arrancar un servicio en primer plano desde segundo plano (como
        //    WhatsApp). Defensivo: si el sistema no lo permite, el aviso de abajo igual despierta al dueño.
        var started = false
        if (!FcmWakePolicy.startOnWake(NexoRestartReceiver.userOff(applicationContext ?: this))) nlog("Despierta: Nexbeat apagado por el usuario, no se arranca el servicio")
        else try {
            val svc = Intent(this, BleService::class.java).putExtra(NetBgHome.EXTRA_FCM, true) // 3192: el motivo, para el registro
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(svc) else startService(svc)
            started = true
        } catch (e: Throwable) { nlog("No se pudo arrancar el servicio al despertar: ${e.message}", "WARN") }
        // 3192 (#87, dueño 17-11 «Ok» a guardar cifrada la configuración): con el proceso recién nacido (NEXO cerrada del todo) el
        // servicio solo no escuchaba internet. La escucha arranca aquí, desde lo guardado y cifrado (NetBgHome; con la app viva no hace
        // nada: la maneja ella). Sin servicio no: sin él el proceso se congela.
        val canListen = started && try { NetBgHome.startWithoutApp(applicationContext ?: this, "un toque FCM") } catch (e: Throwable) { false }
        // 3334 (diag. vivo 24-11 22:27, adjunto atorado en 589/601 ~43 min): con la app viva pero oculta, el toque solo arrancaba el
        // servicio y la escucha nativa (que no recibe trozos de archivo) y la app no se enteraba: sus relés llevaban rato callados (sin
        // comprobarlos en segundo plano) y el archivo no avanzaba. Ahora la app recibe el toque y comprueba/repide a sus relés.
        val n = message.data["n"]?.toLongOrNull() ?: 0L
        if (n > ultimoN) ultimoN = n
        try { NexoBlePlugin.live?.wakeTouchToApp(n) } catch (e: Throwable) { }

        if (message.data["b"] != null && started) try { BuscaHome.toque(applicationContext ?: this) } catch (e: Throwable) { } // F-165: alguien me busca por mi correo o mi número

        // 2) 3076 (dueño 14-11: «notificaciones fantasmas… la de cuando recibo un diagnóstico me aparece como notificación»): ANTES
        //    cada toque ponía un aviso «NEXO · Mensaje nuevo», hubiera o no un mensaje: el toque no dice nada (solo despierta) y
        //    se manda también por cosas que no se leen (diagnósticos, estados) o al abrir un chat (3073). Ahora el toque solo
        //    despierta; el aviso lo pone el mensaje DE VERDAD cuando llega (NetBg/Bluetooth: uno por mensaje, sin repetir).
        //    Solo si el servicio no pudo arrancar (sin él no baja nada) queda un aviso que no promete un mensaje.
        //    3192: y si nadie puede escuchar internet (sin configuración guardada o no arrancó): tampoco bajaría nada.
        if (FcmWakePolicy.noticeAfterWake(started, canListen)) try { wakeNotice() } catch (e: Throwable) { nlog("Aviso de despertar: ${e.message}", "WARN") }
        // F-161: atendido solo si 15 s después sigue vivo y con algún relé conectado (si el fabricante lo mata antes, el guardado lo despierta)
        if (n > 0 && canListen && prefsT != null) try {
            android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                try { if (NetBgHome.peek()?.openUrls()?.isNotEmpty() == true && n > prefsT.getLong(PREF_TOQUE_OK, 0L)) prefsT.edit().putLong(PREF_TOQUE_OK, n).apply() } catch (e: Exception) { }
            }, 15000)
        } catch (e: Exception) { }
    }

    private fun wakeNotice() {
        // MsgNotifier.get crea los canales si no existen (init): reutilizamos el canal de mensajes, no uno nuevo.
        // 2995: acción propia (llega siempre al plugin) + marca «despertar»: la app abre el chat si solo hay uno con mensajes sin leer
        MsgNotifier.get(this).maybeNew()?.let { nlog("$it: despertó sin aviso", "WARN") }
    }
}
