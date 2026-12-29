package com.nexo.ble

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertisingSet
import android.bluetooth.le.AdvertisingSetCallback
import android.bluetooth.le.AdvertisingSetParameters
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.ParcelUuid
import android.util.Log
import androidx.core.app.NotificationCompat
import java.nio.charset.Charset

class BleService : Service() {

    companion object {
        private const val TAG = "BleService"
        // 3165 (dueño 16-11: «al querer ver una notificación de mensaje, esa [la de NEXO BLE] siempre está por delante»): canal
        // nuevo de importancia MÍNIMA (va a «Silenciosas», plegado, debajo de los mensajes); el viejo (BAJA) se borra
        internal const val CHANNEL_ID = "nexo_ble_quiet" // 3225: Ajustes abre directo esta categoría («Ocultar aviso fijo»)
        private const val OLD_CHANNEL_ID = "nexo_ble_foreground"
        private const val NOTIFICATION_ID = 1001
        // F-262 (dueño 28-12, Samsung): colgada la llamada, la pantalla bloqueada seguía con ella y su tiempo corriendo. Era el aviso del servicio
        // cambiado por dentro, y el teléfono se quedaba con lo primero que vio. Con número propio, Android QUITA el de la llamada al volver al normal
        private const val CALL_NOTIFICATION_ID = 1004
        private const val MANUFACTURER_ID = 0xFFFF
        private const val NEXO_MAGIC_HIGH: Byte = 0x4E
        private const val NEXO_MAGIC_LOW: Byte = 0x58
        // Ronda 2770: el servicio en marcha (para cambiar sus tipos al empezar y acabar una llamada) y si hay llamada
        @Volatile var live: BleService? = null
        @Volatile var inCall = false; set(v) { val cambia = v != field; field = v; if (cambia) escuchaCambio() } // F-212
        /** 03-12 (dueño: fuera de la app no se veía la llamada): con quién y desde cuándo, para el aviso «En llamada» con cronómetro. */
        @Volatile var callWho = ""
        @Volatile var callSince = 0L
        @Volatile var callVideo = false
        internal const val CALL_LIVE_CHANNEL_ID = "nexo_call_live"
        /** Modo concierto (ConciertoNative): con modos vivos el servicio lleva también el tipo «ubicación» (si el manifiesto y el permiso lo dejan). */
        @Volatile var ccLoc = false
        /** Concierto: alguien me está buscando → anuncio de largo alcance más seguido (y la señal se mide mejor de lejos). */
        @Volatile var ccFast = false
        /** Rehace el anuncio con el ritmo nuevo (al empezar o acabar una búsqueda). */
        fun ccSetFast(on: Boolean) { if (ccFast == on) return; ccFast = on; live?.let { s -> s.handler.post(s.rotate) } }
        // #dueño 01-11: hay una VIDEOLLAMADA activa → al irse de la app (gesto de inicio) MainActivity entra en
        // Picture-in-Picture (miniatura flotante) sin cortar audio/vídeo. @JvmStatic para leerlo desde MainActivity (Java).
        @JvmStatic @Volatile var pipVideo = false
        /**
         * 3282 (dueño 22-11: en un chat, sin videollamada, el gesto de irse metía la app en la miniatura): al irse el usuario se pasa a
         * la miniatura SOLO con la marca puesta Y una llamada con el audio en marcha. La marca sola no basta: es de la página y podía
         * quedarse puesta de una llamada anterior.
         */
        @JvmStatic fun pipOnLeave(): Boolean = pipVideo && inCall
        /** 3275: cuándo el usuario se fue de la app (onUserLeaveHint): la miniatura automática entra justo después; en onPause aún puede no verse */
        @JvmStatic @Volatile var leaveHintAt = 0L
        // Cómo quedó el servicio la última vez (también si se reinició solo en plena llamada: al volver a la app se mira)
        @Volatile var fgsState = ""
    }

    private var bluetoothLeAdvertiser: BluetoothLeAdvertiser? = null
    private val puesto = AnuncioPuesto<AdvertiseCallback> { bluetoothLeAdvertiser?.stopAdvertising(it) }
    private var isAdvertising: Boolean get() = puesto.activo; set(v) { puesto.activo = v }
    private var currentNexoId: String? = null
    // Largo alcance (LE Coded PHY, ~4x distancia): anuncio extendido aparte del normal, si el teléfono lo tiene
    private var codedCallback: AdvertisingSetCallback? = null
    private var espaciadoCallback: AdvertisingSetCallback? = null // F-40: el anuncio normal, cada 500 ms
    // ID rotativo (ronda 2755, RidToken.kt): con clave se anuncia el código de la época (cambia solo cada 15 min,
    // también con la app cerrada) y el NEXO ID solo hasta visibleUntil (pantalla "Agregar" abierta)
    private var ridKey: String? = null
    private var visibleUntil = 0L
    private var ridEpochS = 900L
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    // Seguridad 07-12: al cambiar de código, parar y volver a anunciar tras RidToken.RESTART_GAP_MS (conjunto nuevo = dirección nueva,
    // a la vez que el código nuevo; también el de largo alcance)
    /** F7: cambió el modo (actividad nueva u ocio): se reanuncia con el modo nuevo; las conexiones GATT no se tocan. */
    internal fun perfilCambio() { handler.post { if (isAdvertising && !currentNexoId.isNullOrEmpty()) startAdvertisingInternal(currentNexoId!!) } }
    private val restartAfterGap = Runnable { if (!currentNexoId.isNullOrEmpty()) startAdvertisingInternal(currentNexoId!!) }
    private val rotate = Runnable {
        if (!currentNexoId.isNullOrEmpty()) { stopAdvertisingInternal(); handler.removeCallbacks(restartAfterGap); handler.postDelayed(restartAfterGap, RidToken.RESTART_GAP_MS) }
    }
    // F-206: el Handler no corre con el teléfono dormido y el chip sigue anunciando el código de antes: lo renueva la alarma de vigilancia
    internal fun hastaCambio(): Long = RidToken.nextChangeMs(ridKey, visibleUntil, System.currentTimeMillis(), ridEpochS)
    internal fun codigoViejo(): Boolean = puesto.viejo(RidToken.advertised(currentNexoId ?: "", ridKey, visibleUntil, System.currentTimeMillis(), ridEpochS))
    internal fun renueva(fin: () -> Unit) { handler.removeCallbacks(rotate); rotate.run(); handler.postDelayed({ fin() }, RidToken.RESTART_GAP_MS + 500L) }
    // 3189 (#87): la alarma de vigilancia ya está programada por este servicio (NexoRestartReceiver.arm) y por qué falló el último
    // startForeground (null = quedó en primer plano), para anotar en el registro si NEXO pudo volver sola
    private var watchdogArmed = false
    private var fgFail: String? = null

    override fun onCreate() {
        super.onCreate()
        Log.i(TAG, "onCreate")
        CrashLog.install(this) // 3120
        live = this
        try { ConciertoNative.init(this) } catch (e: Throwable) {}
        createNotificationChannel()
    }

    // Ronda 2770: Android 11+ solo deja usar el micrófono a una app en segundo plano si su servicio en primer plano es
    // de tipo micrófono (si no, graba silencio): con la pantalla bloqueada o en otra app durante una llamada, el otro
    // dejaba de oír. En llamada: "dispositivo conectado" + micrófono; fuera de ella, solo "dispositivo conectado" (el de
    // micrófono no se puede pedir en segundo plano: si el servicio se reinicia solo, fallaría). En Android 8–10 basta
    // con tener el servicio. Devuelve cómo quedó (para el diagnóstico de la llamada).
    // 3189 (#87): mic = false al volver sola (RestartPolicy.micAllowed): solo «dispositivo conectado». Desde Android 15 un servicio
    // arrancado por BOOT_COMPLETED no puede ser de micrófono, y desde segundo plano tampoco se puede pedir.
    fun foreground(mic: Boolean = true): String { val r = foregroundTyped(mic); fgsState = r; return r }
    // F-265 (dueño 28-12, Android 17): en la miniatura, o en otra app, Android corta la cámara a los 5 s si el servicio no la lleva también
    private fun conCamara() = (callVideo || pipVideo) && checkSelfPermission(android.Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    private fun foregroundTyped(mic: Boolean): String {
        val n = buildNotification()
        if (Build.VERSION.SDK_INT < 29) { startFg(n, 0); return if (inCall) "micrófono (Android 8–9)" else "normal" }
        val base = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE or locBit()
        if (inCall && Build.VERSION.SDK_INT >= 30) {
            if (!mic) { startFg(n, base); return "sin micrófono (al volver sola)" }
            if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                startFg(n, base); return "sin micrófono (sin permiso)"
            }
            // F-265: si con la cámara no se puede, sigue como siempre, con el micrófono (startFg pararía el servicio)
            if (conCamara()) try { startForeground(aviso(), n, base or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA); fgFail = null; return "micrófono y cámara" }
                catch (e: Throwable) { Log.w(TAG, "startForeground con cámara falló: ${e.javaClass.simpleName}; sin ella") }
            if (startFg(n, base or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)) return "micrófono"
            // Con la app en segundo plano Android no deja el tipo micrófono (se reintenta al volver a la app)
            startFg(n, base); return "sin micrófono (en segundo plano)"
        }
        startFg(n, base)
        return if (inCall) "micrófono (Android 10)" else "normal"
    }

    // G1 (auditoría 28-10): al despertar por FCM con la app cerrada, onStartCommand → foreground() corre en el hilo
    // principal del servicio; en Android 12+ startForeground puede lanzar ForegroundServiceStartNotAllowedException y en
    // 14+ SecurityException si en ese instante no se cumple la precondición del tipo (p. ej. BLUETOOTH_CONNECT revocado o
    // agotada la ventana de exención del despertar). Sin capturar = crash del proceso (la rama de micrófono ya lo sabía).
    // Este ayudante NUNCA deja escapar la excepción: reintenta sin tipo (precondiciones más laxas) y, si tampoco, se
    // detiene en vez de tumbar el proceso. Devuelve si el servicio quedó en primer plano.
    // Concierto: el tipo «ubicación» solo con modos vivos y el permiso dado (si no, Android lo rechaza o el GPS no daría nada)
    private fun locBit(): Int = if (ccLoc && Build.VERSION.SDK_INT >= 29 &&
        (checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
         checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED)) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0

    private fun aviso() = if (builtCall) CALL_NOTIFICATION_ID else NOTIFICATION_ID // F-262

    /** F-262: colgada la llamada, que no quede su aviso: se mira ya y otra vez en 2 s (Android los pone y los quita en otro hilo). */
    fun quitaAvisoLlamada() {
        val mira = Runnable {
            if (inCall) return@Runnable // empezó otra
            try { getSystemService(NotificationManager::class.java)?.cancel(CALL_NOTIFICATION_ID) } catch (e: Throwable) { Log.w(TAG, "Quitar el aviso de llamada: ${e.message}") }
        }
        handler.post(mira); handler.postDelayed(mira, 2000)
    }

    private fun startFg(n: android.app.Notification, type: Int): Boolean {
        // Concierto: si el tipo «ubicación» no se deja (manifiesto de tienda, segundo plano), sigue como siempre sin él
        if (type and ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION != 0 && Build.VERSION.SDK_INT >= 29) {
            try { startForeground(aviso(), n, type); fgFail = null; return true }
            catch (e: Throwable) { Log.w(TAG, "startForeground con ubicación falló: ${e.javaClass.simpleName}; sin ella"); return startFg(n, type and ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION.inv()) }
        }
        try {
            if (type != 0 && Build.VERSION.SDK_INT >= 29) startForeground(aviso(), n, type) else startForeground(aviso(), n)
            fgFail = null
            return true
        } catch (e: Throwable) {
            Log.w(TAG, "startForeground(tipo=$type) falló: ${e.javaClass.simpleName} ${e.message}")
            // 03-12: si lo que Android rechaza es el aviso de LLAMADA EN CURSO, se repite con el aviso normal y el MISMO tipo
            // (la llamada no puede quedarse sin micrófono por un aviso)
            if (builtCall && !callStyleOff) { callStyleOff = true; Log.w(TAG, "Aviso de llamada rechazado: se usa el normal"); return startFg(buildNotification(), type) }
            var last = e
            if (type != 0) { try { startForeground(aviso(), n); fgFail = null; return true } catch (e2: Throwable) { Log.e(TAG, "startForeground sin tipo también falló: ${e2.message}"); last = e2 } }
            fgFail = "${last.javaClass.simpleName}: ${last.message}"
            try { stopSelf() } catch (e3: Throwable) {}
            return false
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.i(TAG, "onStartCommand flags=$flags startId=$startId")

        val nexoId = intent?.getStringExtra("nexo_advertising_id")
        val action = intent?.getStringExtra("action")

        if (!nexoId.isNullOrEmpty()) {
            currentNexoId = nexoId
            Log.i(TAG, "NEXO ID actualizado: $nexoId")
        }
        if (intent?.hasExtra("rid_key") == true) {
            ridKey = intent.getStringExtra("rid_key")
            visibleUntil = intent.getLongExtra("visible_until", 0L)
            ridEpochS = intent.getLongExtra("rid_epoch_s", 900L).coerceAtLeast(1L)
        }
        // 3254 (#87, Bluetooth en el servicio, fase 1): lo que la app anuncia queda guardado y cifrado para poder anunciar y recibir
        // por Bluetooth sin ella (BleSinApp) cuando NEXO vuelve sola
        if (intent?.hasExtra("rid_key") == true && !currentNexoId.isNullOrEmpty()) BleSinApp.save(this, currentNexoId!!, ridKey, ridEpochS)

        // 3189 (#87): arrancado por NexoRestartReceiver (actualización, reinicio o alarma de vigilancia) = sin la app: solo
        // «dispositivo conectado», y el resultado al registro nativo («NEXO vuelve sola tras…» / «No se pudo volver sola tras…»)
        val restart = RestartPolicy.reasonByName(intent?.getStringExtra(RestartPolicy.EXTRA_REASON))
        foreground(RestartPolicy.micAllowed(restart))
        if (restart != null) NexoRestartReceiver.noteOutcome(this, restart, fgFail)
        // La alarma de vigilancia (cada ~15 min) la programa el servicio al arrancar, en cuanto NEXO tiene cuenta (NEXO ID guardado);
        // otra vez cuando la app le da el NEXO ID (cuenta nueva o recuperada con el servicio ya en marcha)
        if (!watchdogArmed || !nexoId.isNullOrEmpty()) watchdogArmed = NexoRestartReceiver.arm(this)
        // 3192 (#87, dueño 17-11 «Ok» a guardar cifrada la configuración): sin la app viva en este proceso (proceso nuevo: vuelta sola,
        // toque FCM o Android reinició el servicio) el servicio no escuchaba internet: ahora la escucha arranca desde lo guardado y
        // cifrado (NetBgHome; lee archivos y el Keystore: en otro hilo). Con la app viva no hace nada (la maneja ella). Si el servicio no
        // quedó en primer plano, se para: sin él el proceso se congela y no tiene sentido tener la Wi-Fi despierta.
        if (fgFail != null) NetBgHome.stopWithoutApp(applicationContext, "el servicio no pudo ponerse en primer plano") { live?.let { it.fgFail != null } ?: true }
        else if (NetBgHome.mayStart()) {
            val why = NetBgSaved.why(restart?.why, intent?.getBooleanExtra(NetBgHome.EXTRA_FCM, false) == true, intent == null)
            val app = applicationContext
            // (si el servicio ya se paró cuando le toca al hilo, nada: sin servicio no se deja escuchando)
            Thread({ try { if (live != null) { NetBgHome.startWithoutApp(app, why); if (live == null) NetBgHome.stopWithoutApp(app, "el servicio se detuvo") { live == null } } } catch (e: Throwable) { } }, "nexo-netbg-sinapp").start()
        }

        // 3254: sin la app en el proceso (vuelta sola, toque FCM, reinicio del servicio): anunciar y recibir desde lo guardado
        if (sinApp?.stopped == true) sinApp = null // la app tomó el relevo y luego murió con el servicio vivo: se puede volver a abrir
        if (fgFail == null && sinApp == null && !sinAppLoading && NexoBlePlugin.live == null && NexoBlePlugin.orphan == null) startSinApp(restart?.why ?: if (intent == null) "un reinicio del servicio" else "un despertar sin la app")
        if (currentNexoId.isNullOrEmpty()) {
            Log.w(TAG, "Sin nexoId, advertising postergado hasta recibir setAdvertisingData")
            return START_STICKY
        }

        if (action == "UPDATE_ADVERTISING_DATA" || !isAdvertising) {
            stopAdvertisingInternal()
            startAdvertisingInternal(currentNexoId!!)
        }

        return START_STICKY
    }

    // 3254: Bluetooth sin la app. Lo guardado se lee en otro hilo (archivos y Keystore); el servidor y el anuncio, en el principal.
    private var sinApp: BleSinApp? = null
    @Volatile private var sinAppLoading = false
    private fun startSinApp(why: String) {
        sinAppLoading = true
        val app = applicationContext
        Thread({
            val saved = try { BleSinApp.load(app) } catch (e: Throwable) { null }
            NetBgHome.loadMuted(app) // F-155: aquí y no en BleSinApp.start, que corre en el hilo principal
            handler.post {
                sinAppLoading = false
                if (live !== this || sinApp != null || NexoBlePlugin.live != null || NexoBlePlugin.orphan != null) return@post
                if (saved == null) { BleSinApp.nlog(app, "WARN", "Bluetooth sin la app: no hay nada guardado (tras $why): no se anuncia ni se recibe hasta abrir NEXO"); return@post }
                if (currentNexoId.isNullOrEmpty()) { currentNexoId = saved.id; ridKey = saved.ridKey.ifEmpty { null }; ridEpochS = saved.epochS; visibleUntil = 0L }
                val id = currentNexoId ?: return@post
                val s = BleSinApp(app, id, saved) { handler.post { if (live === this && !isAdvertising && !currentNexoId.isNullOrEmpty()) startAdvertisingInternal(currentNexoId!!) } }
                sinApp = s
                s.start(why)
                if (!isAdvertising) startAdvertisingInternal(id)
            }
        }, "nexo-bt-sinapp").start()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    // #95: quitar NEXO de Recientes. Con stopWithTask=false (manifest) el servicio sigue; en las marcas que además matan el proceso, el
    // reinicio lo hace la alarma de NexoRestartReceiver (ver RestartPolicy.ACTION_TASK_REMOVED)
    override fun onTaskRemoved(rootIntent: Intent?) {
        try { NexoRestartReceiver.scheduleAfterTaskRemoved(applicationContext) } catch (e: Throwable) { }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        Log.i(TAG, "onDestroy")
        if (live === this) live = null
        handler.removeCallbacks(rotate)
        handler.removeCallbacks(restartAfterGap)
        try { sinApp?.stop("el servicio se detuvo") } catch (e: Throwable) { }
        sinApp = null
        stopAdvertisingInternal()
        NetBgHome.stopWithoutApp(applicationContext, "el servicio se detuvo") { live == null } // 3192: sin la app ni el servicio, no se deja la Wi-Fi despierta
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                NativeLang.t(this, "svc_channel"),
                NotificationManager.IMPORTANCE_MIN
            ).apply {
                description = NativeLang.t(this@BleService, "svc_channel_desc")
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_SECRET
            }
            val manager = getSystemService(NotificationManager::class.java)
            manager?.createNotificationChannel(channel)
            // 3165: el canal viejo (importancia BAJA) ya no se usa; si Android no deja borrarlo ahora, se intenta en el próximo arranque
            try { manager?.deleteNotificationChannel(OLD_CHANNEL_ID) } catch (e: Exception) { Log.w(TAG, "Canal viejo del servicio: ${e.message}") }
            // 03-12: la llamada en curso (sin sonido ni ventana emergente; se ve en la barra de arriba y en la pantalla bloqueada)
            try {
                val cl = NotificationChannel(CALL_LIVE_CHANNEL_ID, NativeLang.t(this, "ch_call_live"), NotificationManager.IMPORTANCE_LOW).apply {
                    setShowBadge(false); setSound(null, null); enableVibration(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                }
                manager?.createNotificationChannel(cl)
            } catch (e: Exception) { Log.w(TAG, "Canal de llamada en curso: ${e.message}") }
        }
    }

    private var builtCall = false
    private var callStyleOff = false
    private fun buildNotification(): Notification {
        val pendingIntent = PendingIntent.getActivity(
            this, 0,
            packageManager.getLaunchIntentForPackage(packageName),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        builtCall = false
        if (inCall && callWho.isNotBlank() && !callStyleOff) callNotification(pendingIntent)?.let { builtCall = true; return it }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(NativeLang.t(this, "svc_title"))
            .setContentText(NativeLang.t(this, "svc_text"))
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            // 3165: callado, sin hora, como «servicio», en su propio grupo (no se apila con los avisos de mensajes, grupo nexo_msgs)
            // y ordenado al final; oculto en la pantalla de bloqueo
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setGroup("nexo_service")
            .setSortKey("zzz")
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .build()
    }

    /**
     * 03-12 (dueño: «cuando estás en una llamada y sales de la app… una barra arriba con cuánto tiempo»): durante una llamada el aviso
     * fijo del servicio pasa a ser el de la LLAMADA EN CURSO: con quién, cronómetro desde que empezó, «Colgar», y tocarlo vuelve a la
     * llamada. Estilo de llamada (CallStyle.forOngoingCall): Android lo muestra como llamada (chip verde con el tiempo en la barra de
     * estado donde el teléfono lo tiene). Si el estilo falla, un aviso normal con cronómetro y el botón.
     */
    private fun callNotification(open: PendingIntent): Notification? = try {
        val hang = PendingIntent.getBroadcast(this, 3993, Intent(this, CallHangupReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val since = if (callSince > 0) callSince else System.currentTimeMillis()
        val text = NativeLang.t(this, if (callVideo) "vcall_live" else "call_live")
        val b = NotificationCompat.Builder(this, CALL_LIVE_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle(callWho).setContentText(text)
            .setContentIntent(open).setOngoing(true).setSilent(true).setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_CALL).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setWhen(since).setShowWhen(true).setUsesChronometer(true)
        try {
            val person = androidx.core.app.Person.Builder().setName(callWho).setImportant(true).build()
            b.setStyle(NotificationCompat.CallStyle.forOngoingCall(person, hang)).build()
        } catch (e: Throwable) {
            Log.w(TAG, "CallStyle en curso no disponible: ${e.message}")
            b.addAction(0, NativeLang.t(this, "call_hangup"), hang).build()
        }
    } catch (e: Exception) { Log.w(TAG, "Aviso de llamada en curso: ${e.message}"); null }

    private fun startAdvertisingInternal(nexoId: String) {
        stopAdvertisingInternal() // F-248: siempre, también el que Android aún no confirmó

        val bluetoothManager = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter = bluetoothManager?.adapter
        if (adapter == null || !adapter.isEnabled) {
            Log.e(TAG, "Bluetooth no disponible")
            return
        }

        bluetoothLeAdvertiser = adapter.bluetoothLeAdvertiser
        if (bluetoothLeAdvertiser == null) {
            Log.e(TAG, "BluetoothLeAdvertiser no disponible")
            return
        }

        // Lo que se anuncia: el NEXO ID (visible / sin clave) o el código rotativo; y cuándo cambiarlo
        val now = System.currentTimeMillis()
        val visible = ridKey.isNullOrEmpty() || now < visibleUntil
        val advertised = RidToken.advertised(nexoId, ridKey, visibleUntil, now, ridEpochS)
        handler.removeCallbacks(rotate)
        handler.removeCallbacks(restartAfterGap)
        val next = RidToken.nextChangeMs(ridKey, visibleUntil, now, ridEpochS)
        if (next > 0) handler.postDelayed(rotate, next + 50)
        puesto.codigo = advertised
        val nexoIdBytes = advertised.toByteArray(Charset.forName("UTF-8"))
        val manufacturerData = ByteArray(2 + nexoIdBytes.size)
        manufacturerData[0] = NEXO_MAGIC_HIGH
        manufacturerData[1] = NEXO_MAGIC_LOW
        System.arraycopy(nexoIdBytes, 0, manufacturerData, 2, nexoIdBytes.size)

        // F-40: con mucha gente cerca, sin largo alcance y menos seguido (Multitud.kt); no a quien están buscando ni con «Agregar» abierto
        Multitud.shared.epocaS = ridEpochS
        val (largoAlcance, cadaMs) = Multitud.anuncio(Multitud.shared.nivel, ccFast, now < visibleUntil)

        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(if (cadaMs >= 1000) AdvertiseSettings.ADVERTISE_MODE_LOW_POWER // cada 1 s
                else if (cadaMs > 0) AdvertiseSettings.ADVERTISE_MODE_BALANCED // cada 250 ms: si no se puede poner a 500 (startEspaciado)
                else if (BlePerfil.alto(System.currentTimeMillis())) AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY else AdvertiseSettings.ADVERTISE_MODE_BALANCED) // F7: BALANCED en reposo; TX_POWER_HIGH siempre
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
            .setConnectable(true)
            .build()

        // Advertisement principal: manufacturer data + nombre corto (truncado por Android si no cabe)
        val data = AdvertiseData.Builder()
            .setIncludeDeviceName(false)
            .addManufacturerData(MANUFACTURER_ID, manufacturerData)
            .build()

        // Scan Response: nombre completo del dispositivo (31 bytes extra). Solo visible: el nombre del teléfono
        // ("Teléfono de …") también sirve para seguir a alguien. (Seguridad 07-12: «visible» = «Agregar» abierto o SIN contactos; en ese
        // segundo caso el NEXO ID ya va en claro en el mismo anuncio, así que el nombre no añade rastro; con contactos y «Agregar» cerrado
        // no va: ridsecreto.js S4. Quitarlo también sin contactos dejaba la fila de «Agregar» del otro sin nombre.)
        val scanResponse = AdvertiseData.Builder()
            .setIncludeDeviceName(visible)
            .build()

        val cbNormal = object : AdvertiseCallback() {
            override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
                puesto.listo(this)
                Log.i(TAG, if (visible) "Advertising iniciado con NEXO ID: $nexoId" else "Advertising iniciado con código rotativo")
            }
            override fun onStartFailure(errorCode: Int) {
                puesto.fallo(this)
                Log.e(TAG, "Advertising fallo: errorCode=$errorCode")
            }
        }

        val normal: () -> Unit = {
            puesto.pide(cbNormal)
            try {
                bluetoothLeAdvertiser?.startAdvertising(settings, data, scanResponse, cbNormal)
            } catch (e: SecurityException) {
                Log.e(TAG, "SecurityException startAdvertising: ${e.message}")
            } catch (e: Exception) {
                Log.e(TAG, "Error startAdvertising: ${e.message}")
            }
        }
        if (cadaMs != 500 || !startEspaciado(cadaMs, data, scanResponse, normal)) normal()
        if (largoAlcance) startCodedAdvertising(adapter, manufacturerData)
    }

    /**
     * F-40: el MISMO anuncio de siempre (legado, conectable, con su respuesta) cada `ms`: `startAdvertising` solo ofrece 100, 250 y 1000 ms.
     * false = este teléfono no puede; si Android lo rechaza después, sale el normal (`siNo`): nunca se deja de anunciar.
     */
    private fun startEspaciado(ms: Int, data: AdvertiseData, respuesta: AdvertiseData, siNo: () -> Unit): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        return try {
            val params = AdvertisingSetParameters.Builder()
                .setLegacyMode(true).setConnectable(true).setScannable(true)
                .setInterval(ms * 8 / 5) // unidades de 0,625 ms
                .setTxPowerLevel(AdvertisingSetParameters.TX_POWER_HIGH)
                .build()
            val cb = object : AdvertisingSetCallback() {
                override fun onAdvertisingSetStarted(advertisingSet: AdvertisingSet?, txPower: Int, status: Int) {
                    if (espaciadoCallback !== this) return // ya se paró o se rehízo
                    if (status == AdvertisingSetCallback.ADVERTISE_SUCCESS) { Log.i(TAG, "Advertising cada $ms ms (mucha gente cerca)"); return }
                    Log.w(TAG, "Advertising cada $ms ms no arrancó (status=$status): va el normal")
                    espaciadoCallback = null; isAdvertising = false
                    siNo()
                }
            }
            espaciadoCallback = cb
            isAdvertising = true
            bluetoothLeAdvertiser?.startAdvertisingSet(params, data, respuesta, null, null, cb)
            true
        } catch (e: Exception) {
            Log.w(TAG, "Advertising cada $ms ms: ${e.message}")
            espaciadoCallback = null; isAdvertising = false
            false
        }
    }

    // Mismo anuncio (NEXO ID) en LE Coded PHY: los teléfonos con largo alcance se encuentran y conectan desde ~4x
    // más lejos (Jump con más alcance). Los que no lo tienen siguen con el anuncio normal; si falla, no pasa nada.
    private fun startCodedAdvertising(adapter: BluetoothAdapter, manufacturerData: ByteArray) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        try {
            if (!adapter.isLeCodedPhySupported || !adapter.isLeExtendedAdvertisingSupported) {
                Log.i(TAG, "Largo alcance (LE Coded) no disponible en este teléfono")
                return
            }
            val params = AdvertisingSetParameters.Builder()
                .setLegacyMode(false)
                .setConnectable(true)
                .setScannable(false)
                .setPrimaryPhy(BluetoothDevice.PHY_LE_CODED)
                .setSecondaryPhy(BluetoothDevice.PHY_LE_CODED)
                // Concierto: mientras alguien me busca, el anuncio de largo alcance va lo más seguido posible (el normal ya va al máximo)
                .setInterval(if (ccFast) AdvertisingSetParameters.INTERVAL_LOW else AdvertisingSetParameters.INTERVAL_MEDIUM)
                .setTxPowerLevel(AdvertisingSetParameters.TX_POWER_HIGH)
                .build()
            val data = AdvertiseData.Builder()
                .setIncludeDeviceName(false)
                .addManufacturerData(MANUFACTURER_ID, manufacturerData)
                .build()
            val cb = object : AdvertisingSetCallback() {
                override fun onAdvertisingSetStarted(advertisingSet: AdvertisingSet?, txPower: Int, status: Int) {
                    if (status == AdvertisingSetCallback.ADVERTISE_SUCCESS) Log.i(TAG, "Largo alcance (LE Coded) anunciando, tx=$txPower")
                    else Log.w(TAG, "Largo alcance (LE Coded) no arrancó: status=$status")
                }
            }
            codedCallback = cb
            bluetoothLeAdvertiser?.startAdvertisingSet(params, data, null, null, null, cb)
        } catch (e: SecurityException) {
            Log.w(TAG, "Largo alcance: sin permiso (${e.message})")
        } catch (e: Exception) {
            Log.w(TAG, "Largo alcance: ${e.message}")
        }
    }

    private fun stopAdvertisingInternal() {
        codedCallback?.let { cb ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) try { bluetoothLeAdvertiser?.stopAdvertisingSet(cb) } catch (e: Exception) { }
        }
        codedCallback = null
        espaciadoCallback?.let { cb ->
            espaciadoCallback = null
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) try { bluetoothLeAdvertiser?.stopAdvertisingSet(cb) } catch (e: Exception) { }
        }
        try { puesto.quita() } catch (e: Exception) { Log.w(TAG, "Error stopAdvertising: ${e.message}") }
    }
}
