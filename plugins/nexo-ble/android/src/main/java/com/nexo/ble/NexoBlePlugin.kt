package com.nexo.ble

import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattServer
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.wifi.WifiManager
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec
import android.util.Log
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import androidx.activity.result.ActivityResult
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap

@CapacitorPlugin(
    name = "NexoBLE",
    permissions = [
        Permission(strings = [android.Manifest.permission.BLUETOOTH_SCAN], alias = "bluetoothScan"),
        Permission(strings = [android.Manifest.permission.BLUETOOTH_CONNECT], alias = "bluetoothConnect"),
        Permission(strings = [android.Manifest.permission.BLUETOOTH_ADVERTISE], alias = "bluetoothAdvertise"),
        Permission(strings = [android.Manifest.permission.ACCESS_FINE_LOCATION], alias = "location"),
        Permission(strings = [android.Manifest.permission.POST_NOTIFICATIONS], alias = "postNotifications"),
        Permission(strings = [android.Manifest.permission.FOREGROUND_SERVICE], alias = "foregroundService"),
        Permission(strings = [android.Manifest.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE], alias = "foregroundServiceConnectedDevice"),
        Permission(strings = ["android.permission.NEARBY_WIFI_DEVICES"], alias = "nearbyWifi"),
        Permission(strings = ["android.permission.RANGING"], alias = "ranging"), // D-19: Android 16, solo en la APK de GitHub
        // dueño 07-12: copia de la cuenta en Documentos/Nexbeat en Android 8–9 (en 10+ no hace falta: MediaStore); PluginCopia.kt
        Permission(strings = [android.Manifest.permission.WRITE_EXTERNAL_STORAGE], alias = "almacen")
    ]
)
class NexoBlePlugin : PluginActualizador() { // el actualizador: solo en la APK de pruebas (src/debug); en la de tienda, vacío (src/release)
    // 3118 (reestructuración 15-11): los cuerpos de casi todos los métodos están en archivos por tema del mismo paquete
    // (extensiones de esta clase, movidos tal cual):
    //   PluginLog.kt — Registros y diagnóstico: errores de Bluetooth, registro nativo (NativeLog), energía y estado de batería
    //   PluginRx.kt — Recibir por Bluetooth: juntar los trozos de cada mensaje y el mapa NEXO ID ↔ MAC
    //   PluginBackground.kt — App cerrada y segundo plano: recibir con la app cerrada, avisos de respaldo, ✓✓ y saludo nativos, FCM e internet en segundo plano (NetBg)
    //   src/debug/PluginUpdate.kt — Actualizador del APK de probadores (UpdateSpec): buscar, avisar, bajar e instalar
    //   PluginBtState.kt — Bluetooth: estado, permisos, servidor GATT (arranque, sus llamadas y parada) y limpieza
    //   PluginGatt.kt — Bluetooth: conexiones GATT como cliente, keepalive y reconexión
    //   PluginBleSend.kt — Bluetooth: enviar (cola de escrituras, trozos y ritmo)
    //   PluginScan.kt — Bluetooth: escaneo, anuncio y servicio en primer plano
    //   PluginStorage.kt — Archivos de la app, cifrado en reposo, huella y pantalla segura
    //   PluginAlerts.kt — Avisos: tocar una notificación, llamada entrante, pantalla de bloqueo, tonos y notificaciones de mensajes
    //   PluginCalls.kt — Llamadas: modo de sonido, audio en llamada, foco, pantalla compartida y PiP
    //   PluginLan.kt — Wi-Fi de la misma red (LanHub + NSD) y aviso de cambio de red (Wi-Fi ↔ datos)
    //   PluginTor.kt — Tor: TorService, servicio oculto y LanHub por SOCKS
    //   PluginFiles.kt — Archivos recibidos (abrir, galería, miniatura de PDF) y archivos grandes (BigFile, red local y L2CAP)
    //   PluginMove.kt — Pasar la cuenta a un teléfono nuevo (AccountMove)
    //   PluginWifiDirect.kt — Wi-Fi Direct: fotos, vídeos y archivos con el contacto a alcance
    //   PluginHaptic.kt — NEXO Touch: háptica del sistema
    //   PluginAwake.kt — Mantener despierto: al recibir, la Wi-Fi para internet y en transferencias grandes
    // Aquí se quedan los campos (en su orden de inicialización), el companion, los override del ciclo de vida, los
    // @Synchronized y las puertas de una línea de cada @PluginMethod (Capacitor los busca en la clase).
    companion object {
        // Ronda 2758 (punto 12): la instancia que siguió recibiendo con la app cerrada; la nueva la releva al abrir
        @Volatile internal var orphan: NexoBlePlugin? = null
        // 3192: la escucha de internet es UNA por proceso y vive en NetBgHome (también sin la app: servicio o toque FCM desde lo
        // guardado); la app usa esa misma (netBg())
        internal val netBgShared: NetBg? get() = NetBgHome.peek()
        // Ronda 2785 (#87): registro nativo persistente en disco (NativeLog.kt), compartido por el proceso (lo usan el
        // plugin y NetBg, también con la app cerrada). Para que el diagnóstico muestre qué hizo el nativo sin WebView.
        @Volatile internal var nativeLogShared: NativeLog? = null
        // Auditoría C1 (ronda 2777): clave por contacto (NEXO ID → clave de firma, derivada del secreto de la pareja por
        // la app) para FIRMAR la confirmación (✓✓) que se manda con la app cerrada. Es estática: la pone la app
        // (setAckKeys) y vive en el proceso (sobrevive con la app cerrada, como la config de internet). 3192: también se guarda
        // cifrada en el teléfono (NetBgHome.saveAck) para la escucha de internet sin la app.
        internal val ackKeys = SobreOculto.claves
        // Diag. 3232 (Vivo ↔ S24, agregar de cerca 29,5 s): claves de los agregados DE CERCA en curso (solicitud mía o suya sin contestar).
        // SOLO firman y comprueban la prueba de vida del enlace (linkSign): no hacen contacto a nadie (ni ✓✓, ni recibir con la app
        // cerrada, ni «ya hay claves»). Solo en memoria: duran lo que dura el agregado. La pone la app (setAddKeys).
        internal val addKeys = AddKeysTtl() // S24: con caducidad (30 min sin renovar)
        // Firma corta (base64 de 12 bytes) de una confirmación, igual que e2eAckTag en la app (HMAC-SHA256 de
        // "nexo-ack|<campos>" con la clave de la pareja).
        internal fun ackTag(key: ByteArray, fields: String): String {
            val mac = Mac.getInstance("HmacSHA256"); mac.init(SecretKeySpec(key, "HmacSHA256"))
            val full = mac.doFinal(("nexo-ack|" + fields).toByteArray(Charsets.UTF_8))
            return Base64.encodeToString(full.copyOf(12), Base64.NO_WRAP)
        }
        // Ronda 2768: la instancia con la app viva (abierta o en segundo plano), para avisarle de "Rechazar"
        @Volatile internal var live: NexoBlePlugin? = null
        // "Rechazar" en el aviso de llamada (CallDeclineReceiver): con la app viva, la app rechaza ya, cifrado (antes el
        // que llama seguía en "Llamando…" hasta "No contesta"); con la app cerrada queda apuntado para cuando se abra
        fun declinedFromNotification(tap: CallTap) { live?.onDeclineTapped(tap); NetBgHome.rejectCall(tap) }
        // Build 2882 (parte 2): Telecom (coche/auriculares/reloj/pantalla de bloqueo) pidió COLGAR una llamada activa o
        // saliente (NexoConnection.onDisconnect). Avisar al JS para que termine la llamada NEXO por su lado.
        fun telecomEnded(from: String) { live?.onTelecomEnded(from) }
        internal const val TAG = "NexoBlePlugin"
        internal const val SCAN_TIMEOUT_MS = 15000L
        internal const val MESSAGE_REASSEMBLY_TIMEOUT_MS = 5000L
        // 02-12 (btcopias.js, MTU 23): 10 s → 60 s. Con el Bluetooth más lento (20 bytes por escritura, ~80 ms cada una) un kx con
        // su paquete de claves (~2,4 KB, ~120 escrituras) tarda ~10–12 s en llegar ENTERO: se tiraba siempre por «mutilado» y el
        // otro no sabía mi llave (emparejado a medias ~40 s, hasta que un kx ligero pasaba). Lo que esta regla cubría (reenvíos sin
        // parar detrás de un resto cortado) ya lo resuelve 3059 al momento; quedan además los 5 s sin trozos y el tope de bytes.
        internal const val MESSAGE_MAX_PENDING_MS = 60000L
        // Auditoría: el reensamblado de TEXTO acumulaba por tiempo pero sin tope de bytes → un vecino podía mandar trozos
        // sin cerrar nunca el JSON y hacer crecer la memoria. Un mensaje de texto/acción legítimo de NEXO no se acerca a
        // esto (el sobre va ~1 MB como mucho); al pasarse se descarta el buffer de ese enlace y se resincroniza.
        internal const val MESSAGE_BUFFER_MAX_CHARS = 8 * 1024 * 1024
        internal const val KEEPALIVE_INTERVAL_MS = 10000L
        internal const val MTU_REQUEST = 512
        // #dueño 01-11 (velocidad BLE): si el teléfono rechaza 512 el MTU se queda en 23 (20 B/escritura, ~20× más
        // lento). Algunos stacks de Android descartan en silencio peticiones >512. Por eso el reintento pide 247 (el
        // punto óptimo con DLE: 251 B por paquete de enlace entra en uno solo), que casi todos aceptan: así un teléfono
        // que no da 512 cae a 247 (~90–100 kB/s) en vez de a 23 (~2 kB/s). La investigación (Nordic/Memfault) lo respalda.
        internal const val MTU_REQUEST_FALLBACK = 247
        internal const val BG_NOTIFY_DELAY_MS = 4000L
        internal const val RX_WAKE_MS = 15000L // ronda 2772: despierto tras recibir con la app en segundo plano (rxWake)
        private val RX_EVENTS = setOf("onPayloadReceived", "onLanMessage", "onTorMessage", "onWifiDirectReceived", "onBigProgress", "onBigDone")
        internal const val MAX_QUEUE_SIZE = 500
        // === FIX F0: Pacing conservador para evitar saturación del stack BLE nativo ===
        private const val WRITE_DELAY_MS = 40L               // Client writes: 40ms entre operaciones
        private const val SERVER_NOTIFY_DELAY_MS = 80L       // Server notifications: 80ms entre notifies
        internal const val CLIENT_WRITE_TIMEOUT_MS = 300L     // Timeout de respaldo si no llega onCharacteristicWrite
        internal const val SERVER_NOTIFY_TIMEOUT_MS = 200L    // Timeout de respaldo si no llega onNotificationSent
        // === FIN FIX F0 ===
        internal const val MANUFACTURER_ID = 0xFFFF
        internal const val NEXO_MAGIC_HIGH: Byte = 0x4E
        internal const val NEXO_MAGIC_LOW: Byte = 0x58
        internal const val SCAN_DEBOUNCE_MS = 1000L
        internal const val MIN_RSSI = -95
        internal const val NXID_MAC_MAP_FILE = "nexo_nxid_mac_map.json"
        // Ronda 2785 (#87): registro nativo persistente (NativeLog.kt). En claro y en append desde varios hilos (también
        // con la app cerrada o bloqueada, cuando el cifrado en reposo puede no tener la clave); por eso se excluye del
        // cifrado en reposo (skip). Solo metadatos (nunca el contenido de un mensaje).
        internal const val NATIVE_LOG_FILE = "nexo_native_log.txt"
        internal const val AT_REST_RETRY_MS = 5_000L // 07-12: tras un fallo de la clave del cifrado en reposo, se reintenta pasado esto
    }
    // 3263 (PRIORIDAD 1, fase 2): el servidor GATT y lo que se hereda de cada enlace entrante (conectados, suscritos, los que
    // «tenemos») viven en GattServerHost, UNO por proceso: abrir o cerrar la app ya no cierra el servidor ni corta sus enlaces. Los
    // nombres de siempre siguen valiendo en todo el plugin; apuntan allí.
    internal var bluetoothGattServer: BluetoothGattServer?
        get() = GattServerHost.server
        set(v) { GattServerHost.server = v }
    internal var serverTxCharacteristic: BluetoothGattCharacteristic?
        get() = GattServerHost.tx
        set(v) { GattServerHost.tx = v }
    internal var serverRxCharacteristic: BluetoothGattCharacteristic?
        get() = GattServerHost.rx
        set(v) { GattServerHost.rx = v }
    internal val serverConnectedDevices: ConcurrentHashMap<String, BluetoothDevice> get() = GattServerHost.connected
    internal val serverNotificationEnabled: ConcurrentHashMap<String, Boolean> get() = GattServerHost.notifOn
    // 3203 (diagnóstico de Roberto, Motorola edge 40 neo 3087, 17-11): freno a quien entra y sale del servidor GATT sin identificarse
    internal val serverFlap = ServerFlapPolicy()
    // 3262: enlaces ENTRANTES que esta app «tiene» (BluetoothGattServer.connect): solo así cancelConnection los corta de verdad
    // (ver holdServerLink en PluginBtState.kt). Y los que quedaron «a medias» tras un reinicio (HalfOpenPolicy).
    internal val serverHeld: MutableSet<String> get() = GattServerHost.held
    internal val halfOpen = HalfOpenPolicy()
    // 3267 (COLA 36): direcciones que ESTA app acaba de cerrar a propósito (disconnectDevice) y cuándo
    internal val closedByUsAt = ConcurrentHashMap<String, Long>()
    internal val gattClients = ConcurrentHashMap<String, BluetoothGatt>()
    internal val clientRxCharacteristics = ConcurrentHashMap<String, BluetoothGattCharacteristic>()
    internal val clientTxCharacteristics = ConcurrentHashMap<String, BluetoothGattCharacteristic>()
    internal val clientConnectionStates = ConcurrentHashMap<String, Int>()
    internal var bluetoothLeAdvertiser: BluetoothLeAdvertiser? = null
    internal var bluetoothScanner: BluetoothLeScanner? = null
    internal val scannedDevices = ConcurrentHashMap<String, BluetoothDevice>()
    // 23-11 (multitud / EDC): lo que el escaneo recuerda de cada dirección (cuándo se oyó en 1M y en largo alcance, cuándo se avisó a
    // la app y al registro), con tope, y los avisos a la app en tandas cuando hay muchos teléfonos cerca (ScanBook.kt). Sustituye a
    // seen1M, seenCoded, scanLogLast, lastScanNotifyTime y a la lista scanResults (se recorría entera con cada anuncio y nadie la leía)
    internal val scanBook = ScanBook<JSObject>(debounceMs = SCAN_DEBOUNCE_MS)
    internal var scanFlushScheduled = false
    internal val scanFlushRunnable = Runnable {
        scanFlushScheduled = false
        val l = scanBook.flush()
        if (l.isNotEmpty()) {
            val arr = JSArray()
            l.forEach { arr.put(it) }
            notifyListeners("onDevicesFound", JSObject().put("list", arr))
        }
    }
    // El mapa NEXO ID ↔ dirección se guarda como mucho una vez cada 5 s (antes, el archivo entero con cada dirección nueva)
    internal var nxMapSaveScheduled = false
    internal val nxMapSaveRunnable = Runnable { nxMapSaveScheduled = false; saveNexoMappings() }
    internal val codedLinks = ConcurrentHashMap.newKeySet<String>()
    internal val mainHandler = Handler(Looper.getMainLooper())
    // Ronda 2766 (revisión): al pararse sola a los 15 s, se avisa a la app (antes seguía creyendo que buscaba y ya no
    // volvía a buscar: "Agregar" sin nadie y el botón en PARAR)
    internal val keepAliveTimers = ConcurrentHashMap<String, Runnable>()
    internal val pendingMessageQueue = ConcurrentHashMap<String, MutableList<String>>()
    internal var messageReceiver: BroadcastReceiver? = null
    internal var bluetoothStateReceiver: BroadcastReceiver? = null
    internal var wifiStateReceiver: BroadcastReceiver? = null   // 01-12: Wi-Fi encendido/apagado → la app lo anuncia a los de cerca (Wi-Fi Direct)
    internal var isAdvertisingActive = false
    internal var nexoAdvertisingId: String? = null
    // ID rotativo (ronda 2755): clave de los códigos, hasta cuándo se anuncia el NEXO ID y duración de la época
    internal var ridKey: String? = null
    internal var ridVisibleUntil = 0L
    internal var ridEpochS = 900L
    internal val messageBuffers = ConcurrentHashMap<String, StringBuilder>()
    internal val messageBufferTimers = ConcurrentHashMap<String, Runnable>()
    internal val messageBufferSince = ConcurrentHashMap<String, Long>() // desde cuándo hay algo pendiente
    // Arreglos 3247 (zona 6): escáner incremental por enlace (atado a SU StringBuilder: si el buffer se cambia o se borra, se empieza de cero)
    // y un candado por dirección: los trozos de un mismo enlace llegan por hilos de Binder distintos y el StringBuilder no es seguro entre hilos.
    internal val rxScans = ConcurrentHashMap<String, Pair<StringBuilder, RxScan>>()
    internal val rxLocks = ConcurrentHashMap<String, Any>()
    internal var bgTakeover: Runnable? = null
    // #87/diagnóstico: el scan encuentra anuncios muchas veces por segundo; escribir cada uno en el registro nativo
    // (NativeLog, anillo de 48 KB) lo inundaba y echaba fuera lo útil (p. ej. el Token FCM) en un minuto, y hacía el
    // diagnóstico enorme (queja del dueño, 2812). Al registro nativo va como mucho una línea por dispositivo cada 20 s
    // (scanBook.shouldLog); 23-11: el resto ya ni a logcat (dos líneas por anuncio con cientos de NEXO cerca).
    internal val negotiatedMtu = ConcurrentHashMap<String, Int>()
    // Fase 2 de Bluetooth, paso 1: lo que es de CADA enlace de cliente (negotiatedMtu mezcla los dos papeles de una dirección):
    // su MTU negociado y si NUESTRA suscripción quedó confirmada. Lo lee linkSyncNow (PluginLinks.kt).
    internal val clientMtu = ConcurrentHashMap<String, Int>()
    internal val clientNotifOn = ConcurrentHashMap<String, Boolean>()
    // paso 5: el objeto de avisos de cada enlace de cliente (para relevarlo cuando otra instancia adopta el enlace) y «esta instancia ya
    // se retiró» (la app se abrió de nuevo y otra atiende: esta no toca más la máquina del enlace)
    internal val clientCallbacks = ConcurrentHashMap<String, android.bluetooth.BluetoothGattCallback>()
    @Volatile internal var retired = false
    internal val linkSyncRun = Runnable { linkSyncNow() }
    // Paso 2: el despertador de la máquina del enlace (uno para todos sus plazos) y la última vez que el JS de la app llamó estando a
    // la vista (reloj de linkNow): de ahí sale `aw` («app despierta») en las respuestas de la prueba de vida.
    internal val linkTickRun = Runnable { linkTick() }
    @Volatile internal var jsBeatAt = 0L
    internal val writeQueues = ConcurrentHashMap<String, MutableList<WriteQueueItem>>()
    internal val writeQueueProcessing = ConcurrentHashMap<String, Boolean>()
    internal val writeQueueTimeouts = ConcurrentHashMap<String, Runnable>()
    internal val writeRetryCount = ConcurrentHashMap<String, Int>()
    internal val writeDropStreak = ConcurrentHashMap<String, Int>() // #129: mensajes SEGUIDOS descartados por enlace (atasco real)
    internal val lastRxAt = ConcurrentHashMap<String, Long>() // 06-12 (hallazgo 4): último trozo recibido por enlace (¿vivo al soltar un mensaje?)
    internal val clientSetupDone = ConcurrentHashMap<String, Boolean>() // 3059: enlace cliente con MTU y notificaciones ya hechos
    // 3269 (fase 3): la bandeja de salida por Bluetooth (OutboxBle) y su repaso periódico
    @Volatile internal var outBleRef: OutboxBle? = null
    @Volatile internal var outTickOn = false
    // 3271: la bandeja abre ella el enlace: el plan (OutboxDial), lo visto en el aire (NEXO ID → dirección, cuándo) y a quién se llamó
    internal val outDial = OutboxDial()
    internal val outRid = OutboxRid() // 3279: de lo anunciado (código rotativo) al NEXO ID del contacto con algo pendiente
    internal val outSeen = ConcurrentHashMap<String, Pair<String, Long>>()
    internal val outDialNx = ConcurrentHashMap<String, String>()
    // paso 3: a quién llamó la máquina por cada dirección (para que las tablas digan de quién es el enlace desde el principio) y
    // los últimos deseos que dio la bandeja nativa (solo se repiten a la máquina si cambian)
    internal val linkDialNx = ConcurrentHashMap<String, String>()
    @Volatile internal var linkTraySig = ""
    @Volatile internal var outScanUntil = 0L
    internal val clientSetupWaitSince = ConcurrentHashMap<String, Long>() // 3059: desde cuándo esperan las escrituras a eso
    internal val nxidToMacMap = ConcurrentHashMap<String, String>()
    internal var quickScanLatch: java.util.concurrent.CountDownLatch? = null
    internal var quickScanResultMac: String? = null
    // msgId: de qué mensaje es el trozo (un mensaje nunca se parte: o salen todos sus trozos o ninguno más)
    // isHigh: ALTA prioridad = texto/control/ack (sendMessage); BAJA = trozo de archivo (sendBinary). Pacing 2b (#141):
    // el ALTA salta por delante de los trozos de archivo en la cola (WritePacing.insertIndex). Por defecto ALTA.
    // 02-12: key = llave del texto (WritePacing.textKey) y t0 = cuándo se encoló (para no encolar otra copia y medir cuánto tardó en salir)
    internal data class WriteQueueItem(val macNorm: String, val rawDeviceId: String, val chunk: String, val msgId: Long = 0L, val bytes: ByteArray? = null, val isHigh: Boolean = true, val key: String? = null, val t0: Long = 0L, val n: Int = 0, val rank: Int = 0)
    // Trozos binarios de archivos (BinFrame.kt): se juntan aparte de los mensajes de texto
    internal val binAssembler = BinAssembler()
    internal val writeMsgCounter = java.util.concurrent.atomic.AtomicLong()
    internal data class JsonExtraction(val json: String, val remainder: String)
    // Solo estas etiquetas cruzan a la app (diagnóstico). El resto (uno por cada trozo enviado o recibido) solo
    // va a logcat: la 2722 los escuchaba todos y miles de avisos por foto saturaban el puente (fotos paradas).
    internal val remLogToJs = setOf("AT_REST", "FILE_IO", "BT_ERR", "FCM")
    // Errores de Bluetooth al enviar o recibir (ronda 2755): al diagnóstico, como mucho uno de cada tipo cada 5 s
    // (si fallan seguidas serían miles y saturarían el puente con la app, como en la 2722)
    internal val btErrLast = ConcurrentHashMap<String, Long>()

    // La actividad es singleTask: tocar una notificación con la app abierta llega aquí
    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        checkNotificationIntent(intent)
        checkInviteIntent(intent) // 3129: enlace de invitación (PluginShare.kt)
        checkSharedTextIntent(intent) // 3161: texto compartido con NEXO desde otra app (PluginShare.kt)
    }

    // ===== Recibir por Bluetooth con la app cerrada (ronda 2758, plan del dueño punto 12; BgInbox.kt) =====
    @Volatile internal var closedMode = false
    internal var appCtx: Context? = null

    // Con la app cerrada no hay a quién avisar (el puente con la app ya no existe)
    override fun notifyListeners(eventName: String?, data: JSObject?, retainUntilConsumed: Boolean) {
        if (eventName != null && eventName in LINK_EVENTS) linkSyncSoon() // paso 1: el estado por contacto se pone al día (también con la app cerrada)
        if (closedMode) return
        // Ronda 2772: llega un mensaje con la app en segundo plano (o la pantalla apagada): despierto 15 s (rxWake)
        if (appInBackground && eventName != null && eventName in RX_EVENTS) { RecibeQue.despierta(when (eventName) { "onPayloadReceived" -> "BT"; "onLanMessage" -> "Wi-Fi"; else -> eventName }, data?.optString("content")?.ifEmpty { null }, eventName); rxWake() } // F-267
        // 28-11 (diagnóstico automático S24 «enlace_abre_cierra … 6 desconexiones en 10 min», build 3172): con la app en segundo plano
        // el WebView no corre y los avisos de enlace se le entregan todos juntos al volver (6 «desconectado» en 15 ms de horas de
        // segundo plano) → la app los contaba como 6 caídas en 10 min. Se marca la hora REAL del corte (evAt) y la app cuenta con ella.
        if (eventName == "onDeviceDisconnected" && data != null && !data.has("evAt")) { data.put("evAt", System.currentTimeMillis()); EnlaceHabla.alCaer(normalizeMac(data.optString("deviceId")), linkNow()).forEach { (k, v) -> data.put(k, v) } } // F-259
        super.notifyListeners(eventName, data, retainUntilConsumed)
    }

    // 3118: notifyListeners de Capacitor es protected y las extensiones de los otros archivos no lo ven; estas dos
    // envolturas (y las extensiones del mismo nombre al final de este archivo) les dejan llamarlo igual que antes.
    internal fun notifyListenersExt(eventName: String?, data: JSObject?) = notifyListeners(eventName, data)
    internal fun notifyListenersExt(eventName: String?, data: JSObject?, retainUntilConsumed: Boolean) = notifyListeners(eventName, data, retainUntilConsumed)

    // Mantener despierto al recibir (2772), la Wi-Fi para internet (2785) y en transferencias grandes (06-11): rxWake, wifiLockHold y
    // xferAwakeHold están en PluginAwake.kt (extensiones; synchronized(this) como antes @Synchronized). Sus campos, aquí:
    internal var rxDespierto: RxDespierto? = null; internal val rxRutas = RxRutas { android.os.SystemClock.elapsedRealtime() } // F-210
    @Volatile internal var rxWakes = 0
    internal var xferWakeLock: android.os.PowerManager.WakeLock? = null
    internal var xferLogAt = 0L

    @PluginMethod fun xferKeepAwake(call: PluginCall) = xferKeepAwakeImpl(call)
    @PluginMethod fun lightSensor(call: PluginCall) = lightSensorImpl(call) // modo sol (PluginLight.kt)
    @PluginMethod fun ccSetModes(call: PluginCall) = ccSetModesImpl(call) // modo concierto, parte nativa (ConciertoNative.kt)
    @PluginMethod fun ccMark(call: PluginCall) = ccMarkImpl(call); @PluginMethod fun uwb(call: PluginCall) = uwbImpl(call) // D-19 (UwbSesion.kt)
    @PermissionCallback private fun uwbPermiso(call: PluginCall) = uwbPermisoImpl(call); internal fun uwbPedir(call: PluginCall) = requestPermissionForAlias("ranging", call, "uwbPermiso")

    // Ronda 2763: nombre de un grupo (nexo_groups.json, cifrado en reposo) para el aviso con la app cerrada
    @Volatile internal var groupNames: Pair<Long, Map<String, String>>? = null

    // Aviso de un mensaje (con la app cerrada o en segundo plano): en un grupo, en el chat del grupo con su nombre
    internal fun notifyMessage(ctx: Context, info: BgInbox.Info, repaso: Boolean = false) {
        val who = netBgShared?.nameOf(info.from)
        val gname = groupName(info.group); conSuTexto(ctx, info) // D-8b
        if (mutedNotice(info, gname != null)) return AvisoLector.mencion(ctx, info.from, info.msgId, info.group) { info.paquete } // 3219: silenciado: sin aviso, salvo una mención (D-1)
        if (gname != null) AvisoLector.conTexto(ctx, info.from, info.msgId, info.paquete, info.group) { MsgNotifier.get(ctx).message(info.group, gname, info.msgId, if (who == null) "" else MutedChats.firma(info.from, who) + it.ifEmpty { NativeLang.t(ctx, "msg_new") }, if (repaso) AvisoBotones.Viene.REPASO else AvisoBotones.Viene.TELEFONO, info.from, info.dudoso, info.group) } // D-8b
        else AvisoLector.conTexto(ctx, info.from, info.msgId, info.paquete) { MsgNotifier.get(ctx).message(SobreOculto.chat(info, who != null), who ?: "Nexbeat", info.msgId, it, if (repaso) AvisoBotones.Viene.REPASO else AvisoBotones.Viene.TELEFONO, info.from, info.dudoso, info.group) } // D-8
    }

    // 3012 (regla del dueño 11-11): un teléfono con «Agregar» abierto pregunta «quién eres» (kx con rq:1) a los NEXO cercanos
    // que no reconoce. Si la app de este teléfono duerme (segundo plano congelado) o está cerrada, el JS no contesta y el teléfono
    // NO salía en la lista del otro (la tableta del dueño, registro del teléfono de Marcos 13:45). Ahora contesta el nativo con la
    // «tarjeta» que la app le dejó (setKxCard): el mismo kx que manda la app (NEXO ID, clave pública, nombre y capacidades), sin el
    // paquete de claves del protocolo 2 (ese llega cuando la app despierta). Solo datos públicos: lo mismo que ya contesta la app
    // despierta a quien pregunta. Como mucho una vez cada 8 s por conexión.
    @Volatile internal var kxCard: String? = null
    internal val kxCardSentAt = java.util.concurrent.ConcurrentHashMap<String, Long>()

    @PluginMethod fun setKxCard(call: PluginCall) = setKxCardImpl(call)

    override fun load() {
        super.load()
        appCtx = activity.applicationContext
        // Grande 15 (cond. 3): load() corre en el hilo principal; un sync ahí se cuenta y el sync lento se apunta en el diagnóstico
        AtRestStore.hiloPrincipal = Thread.currentThread()
        AtRestStore.onSync = { remLog("WARN", "AT_REST", it) }
        CrashLog.install(appCtx) // 3120: guardar las primeras líneas de un fallo al caer (diagnóstico)
        try { ConciertoNative.init(appCtx!!); ConciertoNative.visible(true) } catch (e: Throwable) {}
        live = this
        tcSweepOnLoad(); capturaBarre() // P3·F3 (c2): barrer la caché propia de recodificación (restos de un cierre a medias)
        ScanRunner.attach(appCtx!!); ScanRunner.listen(scanSinkKey(), scanSink()) // M1c paso B: los resultados del único escáner, también con la app oculta
        // 3335 (diag. S23 24-11 22:10 y 23:04, 3 veces: llamada sin sonido 5–10 s al arrancar, «audio suspended»): el WebView pide un toque
        // del usuario DENTRO de la página para dejar sonar el audio; contestando desde el aviso (o con la app recién reiniciada) no lo hay
        // y el audio de la llamada quedaba en pausa hasta tocar la pantalla. NEXO no reproduce nada solo salvo llamadas y lo que el usuario abre.
        try { bridge?.webView?.settings?.mediaPlaybackRequiresUserGesture = false } catch (e: Throwable) { }
        BleService.pipVideo = false // 3277: la página nace sin llamada (si la app se rehízo en plena videollamada, la marca vieja metía el chat en la miniatura)
        takeOverFromClosed()
        NetBgHome.appTookOver(appCtx!!) // 3192: si la escucha de internet corría sin la app, ahora la maneja la app (la misma)
        watchDefaultNetwork() // 3085: avisar a la app de Wi-Fi ↔ datos al momento
        // Seguridad fase 3: cifrar en segundo plano (prioridad baja) lo que aún esté en claro; de lo ya cifrado solo se lee la cabecera
        Thread {
            try {
                val t0 = System.currentTimeMillis()
                loadNexoMappings() // 07-12: va cifrado (necesita la clave del Keystore): aquí, fuera del hilo principal
                atRestStartup(t0) // S5/I2: PluginStorage.kt
            } catch (e: Throwable) { remLog("WARN", "AT_REST", "Migración: ${e.message}") }
        }.apply { priority = Thread.MIN_PRIORITY }.start()
        checkNotificationIntent()
        checkInviteIntent() // 3129: la app se abrió con un enlace de invitación
        checkInstallReferrer() // DOC2 #2: instalada desde Play con una invitación (una vez)
        checkSharedTextIntent() // 3161: la app se abrió desde «Compartir» con un texto
        remLog("INFO", "LIFECYCLE", "load - auto-starting GATT server (mapeos NEXO ID→dirección: se cargan en segundo plano)")
        registerBluetoothStateReceiver()
        registerWifiStateReceiver()
        autoStartGattServerAndAdvertising()
        logFcmToken()
    }

    @PluginMethod fun getFcmToken(call: PluginCall) = getFcmTokenImpl(call)
    // 3273 (dueño 22-11: «en la miniatura de la videollamada debo poder usar otras apps sin que se pause el vídeo, y al regresar no se
    // debe trabar»): al pasar a la miniatura del sistema (PiP) Android PAUSA la pantalla aunque se siga viendo. Antes eso contaba como
    // «app en segundo plano»: se avisaba a la app (que deja de pintar y reparte trabajo de fondo) y, al volver, se hacía TODO lo de
    // «volver a la app» (reconectar, vaciar colas, pedir estados, permisos) encima de la videollamada: el tirón. Ahora la miniatura NO
    // es segundo plano: no se toca nada al entrar ni al volver. Solo si la ventanita se cierra o se tapa del todo (onStop) pasa a serlo.
    @Volatile private var pipHeld = false
    // 3275: miniatura (o a punto de entrar: el aviso de irse, onUserLeaveHint, va antes que onPause)
    @Volatile private var pauseSeq = 0
    private fun inPipReal(): Boolean = try { Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && activity?.isInPictureInPictureMode == true } catch (e: Exception) { false }
    private fun inPipNow(): Boolean = try {
        (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && activity?.isInPictureInPictureMode == true) ||
            System.currentTimeMillis() - BleService.leaveHintAt < 2500L
    } catch (e: Exception) { false }
    override fun handleOnResume() {
        super.handleOnResume()
        lightResume() // modo sol: vuelve a leer la luz si la app lo pedía
        ConciertoNative.visible(true) // concierto: a la vista manda el JS
        pauseSeq++
        if (pipHeld) {
            pipHeld = false
            if (!appInBackground) { remLog("INFO", "LIFECYCLE", "vuelve de la miniatura de la videollamada: la app nunca estuvo en segundo plano (sin reconectar ni vaciar colas)"); return }
        }
        appInBackground = false; NetBgPres.oculta = false; LinkHost.visible(true, linkNow())
        if (BleService.inCall && (!BleService.fgsState.startsWith("micrófono") || BleService.pipVideo && !BleService.fgsState.contains("cámara"))) {
            callFgs = callForeground(true)
            remLog("INFO", "CALL", "Servicio en llamada al volver a la app: $callFgs")
        }
        try { relevoAlVolver() } catch (e: Exception) { } // F-197
        try { frozenDeliver() } catch (e: Throwable) { }
        checkNotificationIntent(); CallFront.alVolver(activity)
        remLog("INFO", "LIFECYCLE", "handleOnResume")
        energyLog("Al volver")
        val ctx = activity.applicationContext
        val granted = checkCoreBLEPermissions(ctx)
        if (granted) {
            notifyListeners("onPermissionStatusChanged", JSObject()
                .put("granted", true)
                .put("source", "onResume")
            )
            autoStartGattServerAndAdvertising()
        }
        // El JS no tiene @capacitor/app: se le avisa desde aquí para reconectar y vaciar la cola
        notifyListeners("onAppStateChange", JSObject().put("isActive", true)); lanHub?.setDozing(false) // F-26: al otro, plazo normal
    }
    override fun handleOnPause() {
        super.handleOnPause(); anclarReposo() // S4 r2 punto 1: ancla del manifiesto del cifrado en reposo (PluginStorage)
        lightPause() // modo sol: sin leer luz con la app oculta
        ConciertoNative.visible(false) // concierto: si alguien me busca, sigue el nativo (GPS y ubicación)
        val seq = ++pauseSeq
        if (BleService.pipVideo) {
            // 3277: con videollamada, la pausa puede ser el paso a la miniatura, y Android avisa de la miniatura ANTES o DESPUÉS de la
            // pausa según el teléfono y los gestos (y onUserLeaveHint no siempre llega). No se decide en el acto: si a los 900 ms sigue
            // en pausa y NO quedó en miniatura, entonces sí es segundo plano. (Antes, con el aviso tardío, la miniatura contaba como
            // segundo plano: trabajos de fondo compitiendo con la llamada y, al volver, reconexiones y colas de golpe.)
            pipHeld = true
            remLog("INFO", "LIFECYCLE", "handleOnPause con videollamada" + (if (inPipNow()) ": en la miniatura, sigue a la vista" else ": se espera a ver si pasa a la miniatura"))
            mainHandler.postDelayed({
                if (seq == pauseSeq && pipHeld && !appInBackground && !inPipReal()) {
                    remLog("INFO", "LIFECYCLE", "pausa con videollamada y sin miniatura: segundo plano")
                    goBackground()
                }
            }, 900)
            return
        }
        goBackground()
    }
    // La miniatura se cerró o quedó tapada del todo con la llamada aún viva: ahora sí es segundo plano
    override fun handleOnStop() {
        super.handleOnStop(); anclarReposo()
        if (pipHeld && !appInBackground) { remLog("INFO", "LIFECYCLE", "la miniatura ya no se ve: segundo plano"); goBackground() }
    }
    private fun goBackground() {
        remLog("INFO", "LIFECYCLE", "handleOnPause")
        appInBackground = true; NetBgPres.oculta = true; LinkHost.visible(false, linkNow()); relevoSeOculta(); CallFront.seOculta(context)
        bgSinceMs = System.currentTimeMillis() // 3086: desde cuándo (BgNotifyPolicy)
        energyLog("En segundo plano")
        // La app deja de estar a la vista: la escucha nativa de internet toma el relevo (la app la reconfigura al
        // ocultarse con lo último que vio)
        // 3318: con una llamada en curso, no: la app sigue viva y recibe ella (antes cada parte de la llamada se bajaba dos veces); al colgar
        // en segundo plano arranca (callAudioImpl → netBgAfterCall)
        // Arreglos 3247 (zona 6): el «a los 3 s» queda guardado para cancelarlo si la actividad se destruye antes
        bgTakeover?.let { mainHandler.removeCallbacks(it) }
        bgTakeover = Runnable { bgTakeover = null; if (appInBackground && !BleService.inCall) try { wifiLockHold(true); netBg().start() } catch (e: Exception) { } }.also { mainHandler.postDelayed(it, 3000) }
        if (BleService.inCall) remLog("INFO", "NETBG", "en llamada: la escucha nativa de internet espera a que se cuelgue (la app recibe)")
        outboxBleTick() // 3269: lo pendiente de la bandeja también por Bluetooth mientras la app no está a la vista
        notifyListeners("onAppStateChange", JSObject().put("isActive", false)); lanHub?.setDozing(true) // F-26 (#28/#36): con la CPU dormida no hay latido: el otro usa el plazo largo
    }
    override fun handleOnDestroy() {
        super.handleOnDestroy(); tcCancelAll() // P3·F3: corta la recodificación de vídeo en curso y borra su caché
        // Arreglos 3247 (zona 6): el «a los 3 s» de goBackground no se dispara ya sin actividad. El WifiLock es ahora uno del proceso:
        // si la escucha de internet sigue (app cerrada en segundo plano) se queda tomado, como antes; si no, se suelta (antes se
        // perdía la referencia y quedaba tomado para siempre: la siguiente actividad soltaba OTRO lock, el suyo, vacío)
        bgTakeover?.let { mainHandler.removeCallbacks(it) }; bgTakeover = null
        try { if (netBgShared?.running != true) wifiLockHold(false) } catch (e: Exception) { }
        lightStop()
        if (live === this) live = null; trozosAlVolver() // F-37: lo de la app dormida era de esta ventana
        BleService.pipVideo = false // 3277: sin ventana no hay videollamada que pasar a la miniatura
        unwatchDefaultNetwork(); NetDatosHome.revisa() // 3085, F-86
        activeChatNx = "" // 3172: con la app cerrada no hay chat abierto: lo que llegue (Bluetooth o internet) avisa siempre
        // Ronda 2770: la app se cierra con una llamada en curso: se suelta todo lo de la llamada (si no, el sensor de
        // proximidad seguía apagando la pantalla hasta 4 h, la música de otras apps no volvía y el audio quedaba en modo
        // llamada)
        if (BleService.inCall || focusReq != null || proximityLock != null) {
            try {
                val am = context.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
                if (Build.VERSION.SDK_INT >= 31) try { am.clearCommunicationDevice() } catch (e: Exception) { }
                am.mode = android.media.AudioManager.MODE_NORMAL
                callFocus(am, false)
            } catch (e: Exception) { }
            callScreen(false, false)
            callFgs = callForeground(false)
        }
        try { lanAlCerrar() } catch (e: Exception) {} // F-69: el Wi-Fi local sigue recibiendo con la app cerrada
        try { torStopAll() } catch (e: Exception) {}
        // R4 (auditoría 03-11): cerrar los escritores de archivos grandes que quedaron SIN terminar (fuga de descriptor +
        // un .enc a medias por cada id abandonado). bigWriters no se limpiaba al destruir; al cerrar el Activity la UI ya no
        // puede seguir alimentándolos (bigAppend viene del WebView), así que se abortan (cierra el FD y borra el parcial).
        try { if (bigWriters.isNotEmpty()) { remLog("INFO", "FILE_IO", "handleOnDestroy - cerrando ${bigWriters.size} escritor(es) de archivo grande sin terminar"); bigWriters.values.forEach { try { it.abort() } catch (e: Exception) {} }; bigWriters.clear() } } catch (e: Exception) {}
        // Ronda 2758: con permisos y el servidor en marcha, el Bluetooth sigue recibiendo con la app cerrada
        if (appCtx != null && (lanHub != null || (bluetoothGattServer != null && checkCoreBLEPermissions(appCtx!!)))) { // F-69: o con el Wi-Fi local en marcha
            try { stopScanInternal() } catch (e: Exception) { }
            closedMode = true
            // paso 5: con la app cerrada esta instancia SIGUE llevando la máquina del enlace (la misma del proceso): los deseos de la
            // app caducan solos (T_WANT_TTL) y la bandeja nativa sigue sumando los suyos
            orphan = this; NetBgHome.alCerrar(appCtx!!) // F-125
            if (bluetoothGattServer != null) GattServerHost.attach(gattServerCallback, "app cerrada") // 3263: sigue atendiendo esta instancia (mismo servidor, mismos enlaces)
            remLog("INFO", "LIFECYCLE", "handleOnDestroy - " + (if (bluetoothGattServer != null) "el Bluetooth" else "") + (if (lanHub != null) (if (bluetoothGattServer != null) " y " else "") + "el Wi-Fi local" else "") + " sigue recibiendo con la app cerrada")
            return
        }
        remLog("INFO", "LIFECYCLE", "handleOnDestroy - limpiando DUAL GATT"); appCtx?.let { NetBgHome.alCerrar(it) }
        cleanupAllConnections()
        try { unregisterServerReceivers() } catch (e: Exception) { }
        try { unregisterBluetoothStateReceiver() } catch (e: Exception) { }
        try { stopScanInternal(); ScanRunner.unlisten(scanSinkKey()) } catch (e: Exception) { }
        try { stopGattServer() } catch (e: Exception) { }
        isAdvertisingActive = false
        try { stopAdvertisingInternal() } catch (e: Exception) { }
        messageBuffers.clear()
        binAssembler.clearAll()
        messageBufferTimers.forEach { (_, runnable) -> mainHandler.removeCallbacks(runnable) }
        messageBufferTimers.clear()
        scanBook.resetNotify()
        writeQueues.clear()
        writeQueueProcessing.clear()
        writeQueueTimeouts.forEach { (_, runnable) -> mainHandler.removeCallbacks(runnable) }
        writeQueueTimeouts.clear()
        negotiatedMtu.clear()
    }

    @PluginMethod fun checkBLEStatus(call: PluginCall) = checkBLEStatusImpl(call)
    @PluginMethod
    fun initializeBLE(call: PluginCall) {
        remLog("INFO", "PERMISSIONS", "initializeBLE")
        val ctx = activity.applicationContext
        if (checkCoreBLEPermissions(ctx)) {
            startGattServer()
            autoStartGattServerAndAdvertising()
            notifyListeners("onServerReady", JSObject().put("ready", true).put("source", "permissions_already_granted"))
            call.resolve(JSObject().put("granted", true))
            return
        }
        // DOC2 #4 (29-11): los avisos ya NO se piden aquí junto al Bluetooth; la app los pide aparte (ensureNotificationPermission),
        // la primera vez tras el primer mensaje («¿Te aviso cuando X te conteste?»)
        ctx.getSharedPreferences("nexo_ble_prefs", Context.MODE_PRIVATE)
            .edit().putBoolean("ble_permissions_asked", true).apply()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            requestPermissionForAliases(
                arrayOf("bluetoothScan", "bluetoothConnect", "bluetoothAdvertise", "foregroundServiceConnectedDevice"),
                call, "permissionsCallback"
            )
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            requestPermissionForAliases(
                arrayOf("bluetoothScan", "bluetoothConnect", "bluetoothAdvertise"),
                call, "permissionsCallback"
            )
        } else {
            requestPermissionForAliases(arrayOf("location"), call, "permissionsCallback")
        }
    }

    @PermissionCallback fun permissionsCallback(call: PluginCall) = permissionsCallbackImpl(call)

    internal val gattServerCallback = newGattServerCallback()

    // Fase 2 de Bluetooth, paso 3: connectToDevice / disconnectDevice / forceReconnect / reconnectDevice ya no existen: la app no
    // conecta ni corta. Pide (setLinkWants), suelta (dropLink) y lee (onContactLink / getLinkSnapshot); decide la máquina (LinkDial).
    @PluginMethod fun setLinkWants(call: PluginCall) = setLinkWantsImpl(call)
    @PluginMethod fun dropLink(call: PluginCall) = dropLinkImpl(call)

    @PluginMethod fun linkSeen(call: PluginCall) = linkSeenImpl(call)

    @PluginMethod fun sendBinary(call: PluginCall) = sendBinaryImpl(call)
    @PluginMethod fun sendMessage(call: PluginCall) = sendMessageImpl(call)
    @PluginMethod fun dropQueuedText(call: PluginCall) = dropQueuedTextImpl(call) // 15-12: acuse llegado → fuera sus copias no empezadas
    internal data class SendResult(val sent: Boolean, val mode: String, val left: Int = 0, val hasta: Int = 0, val atraso: Long = 0L) // 02-12: left = trozos que le quedan a la copia anterior (already-queued); 14-12: hasta = trozos de la cola hasta su último (los de delante también salen antes)
    @PluginMethod fun setAdvertisingData(call: PluginCall) = setAdvertisingDataImpl(call)
    @PluginMethod fun startAdvertising(call: PluginCall) = startAdvertisingImpl(call)
    @PluginMethod fun startScan(call: PluginCall) = startScanImpl(call)
    @PluginMethod fun stopScan(call: PluginCall) = stopScanImpl(call)
    internal val scanCallback = newScanCallback()
    @PluginMethod fun isBluetoothEnabled(call: PluginCall) = isBluetoothEnabledImpl(call)
    @PluginMethod fun requestEnableBluetooth(call: PluginCall) = requestEnableBluetoothImpl(call) // 05-12: «Activar Bluetooth» (PluginBtState.kt)
    @ActivityCallback private fun btEnableResult(call: PluginCall?, result: ActivityResult) = btEnableResultImpl(call, result)
    // Fénix fase 3 (06-12): copia de la cuenta en el teléfono (lugar automático, dueño 07-12) y en Google Block Store: detalle en PluginCopia.kt
    @PluginMethod fun copiaGuardar(call: PluginCall) = copiaGuardarImpl(call)
    @PermissionCallback private fun copiaPermiso(call: PluginCall) = copiaPermisoImpl(call)
    internal fun copiaPedirAlmacen(call: PluginCall) = requestPermissionForAlias("almacen", call, "copiaPermiso") // (protegido en Plugin)
    @ActivityCallback private fun copiaCreada(call: PluginCall?, result: ActivityResult) = copiaCreadaImpl(call, result)
    @PluginMethod fun copiaBorrar(call: PluginCall) = copiaBorrarImpl(call)
    @PluginMethod fun copiaAbrir(call: PluginCall) = copiaAbrirImpl(call)
    @ActivityCallback private fun copiaAbierta(call: PluginCall?, result: ActivityResult) = copiaAbiertaImpl(call, result)
    @PluginMethod fun copiaLeer(call: PluginCall) = copiaLeerImpl(call)
    @PluginMethod fun bsLeer(call: PluginCall) = bsLeerImpl(call)
    @PluginMethod fun bsGuardar(call: PluginCall) = bsGuardarImpl(call)
    @PluginMethod fun bsBorrar(call: PluginCall) = bsBorrarImpl(call)
    // Seguridad 07-12: PIN de Fénix con 1 guardián evaluado con una llave de su Keystore que no sale de él (FenixOprf.kt)
    @PluginMethod fun fxOprfInfo(call: PluginCall) = fxOprfInfoImpl(call)
    @PluginMethod fun fxOprfLlave(call: PluginCall) = fxOprfLlaveImpl(call)
    @PluginMethod fun fxOprfEvaluar(call: PluginCall) = fxOprfEvaluarImpl(call)
    @PluginMethod fun fxOprfBorrar(call: PluginCall) = fxOprfBorrarImpl(call); @PluginMethod fun fxTiempo(call: PluginCall) = fxTiempoImpl(call)
    @PluginMethod fun feVetoLlave(call: PluginCall) = feVetoLlaveImpl(call)    // Fénix Entorno fase 2: llave del veto (FenixVeto.kt)
    @PluginMethod fun feVetoFirmar(call: PluginCall) = feVetoFirmarImpl(call)
    @PluginMethod fun getLocalDeviceInfo(call: PluginCall) = getLocalDeviceInfoImpl(call)
    @PluginMethod fun getConnectedDevices(call: PluginCall) = getConnectedDevicesImpl(call)
    @PluginMethod fun getLinkSnapshot(call: PluginCall) = getLinkSnapshotImpl(call)
    @PluginMethod fun getLinkStats(call: PluginCall) = getLinkStatsImpl(call)

    @PluginMethod fun setLinkIdentity(call: PluginCall) = setLinkIdentityImpl(call)
    @PluginMethod fun setPeerEst(call: PluginCall) = setPeerEstImpl(call) // P3 gemelo (EstRegla)
    // Paso 2: latido barato del JS de la app mientras está a la vista (cada 5 s)
    @PluginMethod fun linkBeat(call: PluginCall) = linkBeatImpl(call)

    internal val advertiseCallback = newAdvertiseCallback()

    @PluginMethod fun stopAdvertising(call: PluginCall) = stopAdvertisingImpl(call)

    @PluginMethod fun isAdvertising(call: PluginCall) = isAdvertisingImpl(call)

    @PluginMethod
    fun startBLEAdvertising(call: PluginCall) = startAdvertising(call)

    @PluginMethod
    fun stopBLEAdvertising(call: PluginCall) = stopAdvertising(call)

    @PluginMethod
    fun scanForDevices(call: PluginCall) = startScan(call)

    @PluginMethod fun startListeningMessages(call: PluginCall) = startListeningMessagesImpl(call)

    // Los archivos se leen y guardan fuera del hilo de los plugins (Capacitor los ejecuta todos en uno, en fila):
    // así guardar o leer un vídeo no hace esperar a sendMessage ni a los guardados pequeños (claves, historial).
    // Cada archivo va siempre al mismo hilo (el orden de guardar/leer un mismo archivo se mantiene); los grandes
    // (adjuntos, HD y cola de Jump) tienen el suyo.
    internal val ioSmall = java.util.concurrent.Executors.newSingleThreadExecutor(hilosDe("nexo-archivos"))
    internal val ioBig = java.util.concurrent.Executors.newSingleThreadExecutor(hilosDe("nexo-adjuntos"))

    @PluginMethod fun saveToFile(call: PluginCall) = saveToFileImpl(call)

    @PluginMethod fun loadFromFile(call: PluginCall) = loadFromFileImpl(call)

    @PluginMethod fun readNativeLog(call: PluginCall) = readNativeLogImpl(call)

    @PluginMethod fun deleteFile(call: PluginCall) = deleteFileImpl(call)

    // ===== Seguridad fase 3: cifrado en reposo, huella y capturas =====
    // Clave de datos (AES-256) aleatoria, guardada envuelta (AES-GCM) con una clave del Android Keystore que no
    // sale del chip; en memoria solo mientras la app corre. Sin requisito de huella: los mensajes deben poder
    // guardarse con la app bloqueada o en segundo plano.
    @Volatile internal var atRestKey: SecretKey? = null
    // Seguridad 07-12: antes un fallo dejaba la clave «no disponible» para TODO el proceso (y se guardaba en claro). Ahora se reintenta
    // pasado AT_REST_RETRY_MS (un Keystore que tarda tras reiniciar el teléfono vuelve solo) y, mientras, no se escribe en claro.
    @Volatile internal var atRestFailedAt = 0L
    @Volatile private var atRestWarnAt = 0L
    @Volatile internal var atRestPerdida = false // P7·S-4 a2
    @Volatile internal var atRestMigration = "en curso"
    private var atRestStore: AtRestStore? = null

    @Synchronized
    internal fun atRest(): AtRestStore {
        atRestStore?.let { return it }
        val st = AtRestKey.store(context) { atRestDataKey() } // S5: fábrica única (skip = lo que el propio Kotlin lee en claro, marca, mustEncrypt)
        AtRestStore.plainReader = { b -> atRestDataKey()?.let { k -> AtRestStore.decrypt(k, b) } }
        st.onRefused = { name -> atRestRefused(name) }
        st.onPlain = { name -> atRestRefused(name, plain = true) }; st.onDamaged = { name -> atRestDamaged(name) } // S5: P-27 e I2 (avisos)
        atRestStore = st
        return st
    }

    @Synchronized
    internal fun atRestDataKey(): SecretKey? {
        atRestKey?.let { return it }
        if (atRestFailedAt != 0L && System.currentTimeMillis() - atRestFailedAt < AT_REST_RETRY_MS) return null
        // 3192: la clave en sí la da AtRestKey (movida tal cual desde aquí; también la usa la escucha de internet sin la app)
        return try {
            val key = AtRestKey.get(context, create = true) ?: throw Exception("sin clave")
            atRestKey = key
            if (atRestFailedAt != 0L) remLog("INFO", "AT_REST", "Clave de cifrado en reposo disponible otra vez")
            atRestFailedAt = 0L; atRestPerdida = false
            key
        } catch (e: Exception) {
            atRestFailedAt = System.currentTimeMillis()
            atRestPerdida = (e.message ?: "").startsWith("DEK perdida") // P7·S-4 a2: no vuelve sola; la app avisa y el usuario elige
            remLog("WARN", "AT_REST", "Clave de cifrado en reposo no disponible: ${e.message}")
            null
        }
    }

    // 07-12: se negó guardar un archivo por falta de clave (no se escribe en claro). Aviso a la app (como mucho uno cada 30 s): pinta
    // «cifrado no disponible» en Seguridad y lo apunta; los mensajes siguen en memoria y su guardado se reintenta (vault_messages).
    internal fun atRestRefused(name: String, plain: Boolean = false) {
        val now = System.currentTimeMillis()
        if (now - atRestWarnAt < 30_000) return
        atRestWarnAt = now
        val cat = AtRestStore.categoria(name)
        remLog("WARN", "AT_REST", if (plain) "Sin clave de cifrado (nunca la hubo): guardado EN CLARO ($cat)" else "Sin clave de cifrado: no se guarda en claro ($cat); se reintentará")
        try { notifyListeners("onAtRestError", JSObject().put("file", name).put("plain", plain).put("ts", now).put("perdida", atRestPerdida)) } catch (e: Throwable) { }
    }

    // 07-12 (borrado de cuenta): fuera la clave del cifrado en reposo; lo siguiente que se guarde crea una nueva
    @Synchronized
    internal fun atRestForget() {
        atRestKey = null; atRestFailedAt = 0L
        AtRestKey.forget(context)
    }

    @PluginMethod fun atRestStatus(call: PluginCall) = atRestStatusImpl(call)
    @PluginMethod fun atRestReintentar(call: PluginCall) = atRestReintentarImpl(call); @PluginMethod fun atRestEmpezarDeNuevo(call: PluginCall) = atRestEmpezarDeNuevoImpl(call) // P7·S-4 a2

    @PluginMethod fun biometricStatus(call: PluginCall) = biometricStatusImpl(call)
    @PluginMethod fun biometricAuth(call: PluginCall) = biometricAuthImpl(call)
    @PluginMethod fun netBgConfig(call: PluginCall) = netBgConfigImpl(call)
    @PluginMethod fun netBgDrain(call: PluginCall) = netBgDrainImpl(call); @PluginMethod fun rxGuardado(call: PluginCall) = rxGuardadoImpl(call); @PluginMethod fun netBgSuelta(call: PluginCall) = netBgSueltaImpl(call); @PluginMethod fun netBgEscucha(call: PluginCall) = netBgEscuchaImpl(call); @PluginMethod fun netBgPublica(call: PluginCall) = netBgPublicaImpl(call) // F-73, F-197, F-212
    @PluginMethod fun netBgPres(call: PluginCall) = netBgPresImpl(call); @PluginMethod fun toqueOido(call: PluginCall) = toqueOidoImpl(call) // F1 E3; F-161
    // 3268 (fase 3, COLA 29): bandeja de salida nativa (los textos pendientes salen por internet aunque la app se duerma)
    @PluginMethod fun netOutboxSet(call: PluginCall) = netOutboxSetImpl(call)
    @PluginMethod fun netOutboxBt(call: PluginCall) = netOutboxBtImpl(call); @PluginMethod fun netOutboxPut(call: PluginCall) = netOutboxPutImpl(call)
    @PluginMethod fun netOutboxUp(call: PluginCall) = netOutboxUpImpl(call)
    @PluginMethod fun netOutboxEv(call: PluginCall) = netOutboxEvImpl(call)
    @PluginMethod fun netOutboxDrop(call: PluginCall) = netOutboxDropImpl(call)
    @PluginMethod fun netOutboxList(call: PluginCall) = netOutboxListImpl(call)
    @PluginMethod fun setAckKeys(call: PluginCall) = setAckKeysImpl(call)
    @PluginMethod fun setAddKeys(call: PluginCall) = setAddKeysImpl(call) // diag. 3232: agregados de cerca en curso (solo prueba de vida)
    @PluginMethod fun avisoBotones(call: PluginCall) = avisoBotonesImpl(call); @PluginMethod fun setProgramados(call: PluginCall) = setProgramadosImpl(call); @PluginMethod fun setMutedChats(call: PluginCall) = setMutedChatsImpl(call); @PluginMethod fun evidCaja(call: PluginCall) = evidCajaImpl(call); @PluginMethod fun evidFirma(call: PluginCall) = evidFirmaImpl(call) // F-91; 3219: chats silenciados (MutedChats)

    @PluginMethod fun notifyCall(call: PluginCall) = notifyCallImpl(call)

    @PluginMethod
    fun clearCall(call: PluginCall) = clearCallImpl(call)

    @PluginMethod fun telecom(call: PluginCall) = telecomImpl(call)

    // Acabó la llamada (o no había ninguna): la app vuelve a quedar detrás de la pantalla de bloqueo (sin desbloquear no
    // se ven los chats)
    @PluginMethod fun callScreenDone(call: PluginCall) { CallFront.fin(context); call.resolve() }
    @PluginMethod fun callUnlock(call: PluginCall) = CallFront.desbloquea(activity) { ok -> call.resolve(JSObject().put("ok", ok)) } // F-132
    @PluginMethod fun callScreenShown(call: PluginCall) = call.resolve(JSObject().put("ring", CallFront.vista(context, call.getBoolean("on", false) == true)).put("suena", CallTimbre.suena())) // F-132

    @PluginMethod fun getCallRingtone(call: PluginCall) = getCallRingtoneImpl(call)

    @PluginMethod fun pickCallRingtone(call: PluginCall) = pickCallRingtoneImpl(call)

    @ActivityCallback private fun ringtonePicked(call: PluginCall?, result: ActivityResult) = ringtonePickedImpl(call, result)

    @PluginMethod fun alertSettings(call: PluginCall) = alertSettingsImpl(call)
    @PluginMethod
    fun setWakeOnMessage(call: PluginCall) { MsgNotifier.get(context).setWakeOnMsg(call.getBoolean("on", true) == true); call.resolve() }
    @PluginMethod fun openAlertSetting(call: PluginCall) = openAlertSettingImpl(call)
    @PluginMethod fun callAction(call: PluginCall) = callActionImpl(call)

    @PluginMethod fun markMsgsSeen(call: PluginCall) = markMsgsSeenImpl(call)

    @PluginMethod fun setNotifAvatar(call: PluginCall) = setNotifAvatarImpl(call)

    @PluginMethod fun notifyMessage(call: PluginCall) = notifyMessageImpl(call)

    // Android 13+: pedir el permiso de notificaciones si falta (quien ya tenía los de Bluetooth no pasaba por aquí)
    @PluginMethod
    fun ensureNotificationPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState("postNotifications") == com.getcapacitor.PermissionState.GRANTED) {
            call.resolve(JSObject().put("granted", true)); return
        }
        requestPermissionForAlias("postNotifications", call, "notificationPermCallback")
    }
    @PermissionCallback private fun notificationPermCallback(call: PluginCall) = notificationPermCallbackImpl(call)

    // #dueño 08-11: qué chat tiene abierto la app AHORA (NEXO ID en minúsculas, o "" si ninguno). Lo pone el JS al abrir/cerrar
    // un chat (notify.js). El aviso de respaldo en segundo plano (backgroundNotify) NO avisa de este chat: no debe llegar una
    // notificación de la persona que tenés en pantalla, aunque la app pase un instante a segundo plano.
    @Volatile internal var activeChatNx: String = ""

    @PluginMethod fun setActiveChat(call: PluginCall) = setActiveChatImpl(call)
    @PluginMethod fun clearChatNotification(call: PluginCall) = clearChatNotificationImpl(call)
    @PluginMethod fun dropMsgNotification(call: PluginCall) = dropMsgNotificationImpl(call)

    @PluginMethod fun syncUnread(call: PluginCall) = syncUnreadImpl(call)
    @PluginMethod fun setSecureScreen(call: PluginCall) = setSecureScreenImpl(call); @PluginMethod fun hideOverlays(call: PluginCall) = hideOverlaysImpl(call)
    @PluginMethod fun setPrivateKeyboard(call: PluginCall) { TecladoPrivado.on = call.getBoolean("on") ?: false; call.resolve(JSObject().put("on", TecladoPrivado.on)) } // D-3

    @PluginMethod fun listFiles(call: PluginCall) = listFilesImpl(call)

    // ===== Wi-Fi normal (misma red): LanHub (TCP) + NSD (mDNS, como Bonjour en iPhone) =====
    // Cada teléfono se anuncia como "_nexo._tcp" con una marca del día (t) que solo sus contactos saben calcular
    // (sin NEXO ID a la vista). Al encontrar la marca de un contacto, la app pide conectar; los mensajes son los
    // mismos JSON que por Bluetooth (ya cifrados). La app comprueba cada conexión con el cifrado antes de usarla.
    internal var lanHub: LanHub? = null
    internal var nsdManager: android.net.nsd.NsdManager? = null
    internal var nsdReg: android.net.nsd.NsdManager.RegistrationListener? = null
    internal var nsdDisc: android.net.nsd.NsdManager.DiscoveryListener? = null
    internal var lanMcLock: WifiManager.MulticastLock? = null
    // Escaneo activo de la red (LanBeacon): por si el router no deja pasar el anuncio mDNS
    internal var lanBeacon: LanBeacon? = null
    internal var lanNetCb: android.net.ConnectivityManager.NetworkCallback? = null
    @Volatile internal var lanMyId = ""
    internal var lanToken = ""
    internal var lanServiceName = ""
    internal val nsdResolveQueue = java.util.concurrent.ConcurrentLinkedQueue<android.net.nsd.NsdServiceInfo>()
    @Volatile internal var nsdResolving = false
    internal val lanSendExec = java.util.concurrent.Executors.newSingleThreadExecutor(hilosDe("nexo-lan-envio"))

    @PluginMethod fun lanStatus(call: PluginCall) = lanStatusImpl(call)
    @PluginMethod fun reportNoInternet(call: PluginCall) = reportNoInternetImpl(call) // 3266 (COLA 27)

    @PluginMethod fun lanStart(call: PluginCall) = lanStartImpl(call)

    @PluginMethod fun lanConnect(call: PluginCall) = lanConnectImpl(call)

    @PluginMethod fun lanSend(call: PluginCall) = lanSendImpl(call)
    @PluginMethod fun lanVerified(call: PluginCall) = lanVerifiedImpl(call) // auditoría 23-11 (T-D2)

    @PluginMethod fun lanDrop(call: PluginCall) = lanDropImpl(call)

    @PluginMethod fun lanStop(call: PluginCall) = lanStopImpl(call)

    // 3085 (dueño 14-11: «el S24 cambia de Wi-Fi a datos en automático y muy rápido, ¿por qué nosotros somos lentos?»): la app solo
    // sabía de «entré a un Wi-Fi» (lanWatchWifi); al pasar de Wi-Fi a datos sus conexiones a los relés quedaban colgadas de la red
    // vieja. Se avisa de cada cambio de TIPO de la red por defecto (NetChange) y la app reconecta al momento (net_link._onNetChange).
    internal var defNetCb: android.net.ConnectivityManager.NetworkCallback? = null
    internal val netTracker = NetChange.Tracker()

    // ===== Tor (internet sin relés, sin que nadie vea la IP): TorService + servicio oculto + LanHub por SOCKS =====
    // La app (net_link.js) pide torStart con su NEXO ID; aquí se arranca Tor (librería oficial tor-android), se crea
    // el servicio oculto (.onion, clave guardada cifrada en nexo_tor_key.json: la dirección no cambia) que lleva al
    // LanHub de Tor (solo escucha en 127.0.0.1) y se avisa con onTorReady { onion }. torConnect conecta a la .onion
    // de un contacto por el SOCKS de Tor. Lo que viaja ya va cifrado por la app (sobre de pareja + E2E).
    internal var torSvc: org.torproject.jni.TorService? = null
    @Volatile internal var appInBackground = false
    internal val bgOnlyIds = LinkedHashSet<String>() // M10c: mensajes de los que el aviso de 2.º plano solo dio «solo aviso» (un trozo)
    @Volatile internal var frozenKept = false // 3333: hay mensajes con ✓✓ nativa guardados en el buzón mientras la app estaba congelada
    @Volatile internal var bgSinceMs = 0L // 3086: cuándo pasó la app a segundo plano
    internal var torBind: android.content.ServiceConnection? = null
    internal var torHub: LanHub? = null
    @Volatile internal var torOnion = ""
    @Volatile internal var torStarting = false
    @Volatile internal var torArranque = -1 // TorKeep.paradas al pedir el arranque en curso
    internal val torSendExec = java.util.concurrent.Executors.newSingleThreadExecutor(hilosDe("nexo-tor-envio"))
    internal val TOR_PORT = 9878
    internal val TOR_KEY_FILE = "nexo_tor_key.json"

    @PluginMethod fun torStatus(call: PluginCall) = torStatusImpl(call)

    @PluginMethod fun torStart(call: PluginCall) = torStartImpl(call)

    @PluginMethod fun torConnect(call: PluginCall) = torConnectImpl(call)

    @PluginMethod fun torSend(call: PluginCall) = torSendImpl(call)

    @PluginMethod fun torDrop(call: PluginCall) = torDropImpl(call)

    @PluginMethod fun torStop(call: PluginCall) = torStopImpl(call)

    @PluginMethod fun openFile(call: PluginCall) = openFileImpl(call)

    @PluginMethod fun saveToGallery(call: PluginCall) = saveToGalleryImpl(call)

    // ===== Archivos grandes (ronda 2756, BigFile.kt): nunca enteros en la memoria de la app =====
    internal val bigWriters = ConcurrentHashMap<String, BigWriter>()

    @PluginMethod fun bigBegin(call: PluginCall) = bigBeginImpl(call)

    @PluginMethod fun bigAppend(call: PluginCall) = bigAppendImpl(call)

    @PluginMethod fun bigStatus(call: PluginCall) = bigStatusImpl(call)

    @PluginMethod fun bigDelete(call: PluginCall) = bigDeleteImpl(call)

    @PluginMethod fun bigServe(call: PluginCall) = bigServeImpl(call)

    @PluginMethod fun bigSendLan(call: PluginCall) = bigSendLanImpl(call)

    // ===== Pasar la cuenta a un teléfono nuevo (ronda 2759, plan del dueño punto 15, AccountMove.kt) =====
    internal val moveSkip get() = setOf(NXID_MAC_MAP_FILE)
    // Mientras se pasa la cuenta (y hasta reiniciar) la app no escribe nada: lo que tenga en memoria ya no vale
    @Volatile internal var moveFrozen = false

    @PluginMethod fun moveReceive(call: PluginCall) = moveReceiveImpl(call)

    @PluginMethod fun moveSend(call: PluginCall) = moveSendImpl(call)
    @PluginMethod fun movePermiso(call: PluginCall) = movePermisoImpl(call)
    @PluginMethod fun movePaso(call: PluginCall) = movePasoImpl(call)

    @PluginMethod fun ringerMode(call: PluginCall) = ringerModeImpl(call)
    @PluginMethod fun silencedState(call: PluginCall) = silencedStateImpl(call)
    @PluginMethod fun silencedOpen(call: PluginCall) = silencedOpenImpl(call)
    @PluginMethod fun ringback(call: PluginCall) = ringbackImpl(call)

    @PluginMethod fun callAudio(call: PluginCall) = callAudioImpl(call)

    // Ronda 2769 (informe del dueño: en videollamadas el S24 salía "sin cámara", el otro veía negro y no se le oía): en
    // llamada la pantalla no se apaga sola; si se apagaba por el tiempo de pantalla, NEXO pasaba a segundo plano y Android
    // le quitaba la cámara y silenciaba el micrófono. Con el auricular, el sensor de proximidad apaga la pantalla al
    // acercarla a la oreja sin sacar a NEXO de primer plano (como el teléfono). Se quita al colgar.
    @Volatile internal var proximityLock: android.os.PowerManager.WakeLock? = null

    // Ronda 2770: durante la llamada el servicio en primer plano también es de micrófono (BleService.foreground): con la
    // pantalla bloqueada o en otra app, el micrófono sigue (antes Android 11+ daba silencio y el otro dejaba de oír)
    @Volatile internal var callFgs = ""

    @PluginMethod fun screenShareStart(call: PluginCall) = screenShareStartImpl(call)

    @ActivityCallback private fun screenSharePicked(call: PluginCall?, result: ActivityResult) = screenSharePickedImpl(call, result)

    @PluginMethod fun screenShareStop(call: PluginCall) = screenShareStopImpl(call)

    @PluginMethod fun setPipActive(call: PluginCall) = setPipActiveImpl(call)

    @PluginMethod fun enterPip(call: PluginCall) = enterPipImpl(call)

    @PluginMethod fun pipState(call: PluginCall) = pipStateImpl(call)

    @PluginMethod fun callOut(call: PluginCall) = callOutImpl(call)

    // Ronda 2770: foco de audio durante la llamada (la música u otro audio de otra app se para y vuelve al colgar; antes
    // seguía sonando encima de la llamada)
    @Volatile internal var focusReq: android.media.AudioFocusRequest? = null
    @Volatile internal var callFocusState = ""
    internal val focusHandler = android.os.Handler(android.os.Looper.getMainLooper())
    internal var focusTries = 0
    // 3278 (FocusPolicy): sin foco (lo tiene otra app o una llamada telefónica), llamada NEXO retenida, repaso del modo en marcha
    @Volatile internal var focusLost = false
    @Volatile internal var callHeld = false
    internal var focusWatchOn = false
    internal var focusCalm = 0

    @PluginMethod fun l2Info(call: PluginCall) = l2InfoImpl(call)

    @PluginMethod fun bigServeL2(call: PluginCall) = bigServeL2Impl(call)

    @PluginMethod fun bigSendL2(call: PluginCall) = bigSendL2Impl(call)
    @PluginMethod fun bigCancel(call: PluginCall) = bigCancelImpl(call)   // G (11-12)
    @PluginMethod fun bigSetH(call: PluginCall) = bigSetHImpl(call)   // F13a-2: llega el h de un archivo de tubería
    // 3288 (COLA 14): archivos MEDIANOS (en memoria) por el mismo canal L2CAP
    @PluginMethod fun l2PayloadHost(call: PluginCall) = l2PayloadHostImpl(call)
    @PluginMethod fun l2PayloadSend(call: PluginCall) = l2PayloadSendImpl(call)
    @PluginMethod fun l2PayloadCancel(call: PluginCall) = l2PayloadCancelImpl(call)
    @Volatile internal var l2PayloadServer: android.bluetooth.BluetoothServerSocket? = null
    @Volatile internal var l2PayloadFor: String? = null

    @PluginMethod fun bigOpen(call: PluginCall) = bigOpenImpl(call)

    @PluginMethod fun pdfThumbnail(call: PluginCall) = pdfThumbnailImpl(call)

    @PluginMethod fun getPowerStatus(call: PluginCall) = getPowerStatusImpl(call)
    @PluginMethod fun callHz(call: PluginCall) = callHzImpl(call) // F-210 (PluginPantalla.kt)
    @PluginMethod fun getExitReasons(call: PluginCall) = getExitReasonsImpl(call)
    @PluginMethod fun setAppLang(call: PluginCall) = setAppLangImpl(call)
    @PluginMethod fun shareText(call: PluginCall) = shareTextImpl(call) // 3129: invitación por WhatsApp/TikTok/menú (PluginShare.kt)
    @PluginMethod fun shareImage(call: PluginCall) = shareImageImpl(call) // D-18: captura larga (PluginShare.kt)
    @PluginMethod fun openUrl(call: PluginCall) = openUrlImpl(call) // 3161: enlace del chat abierto fuera de NEXO (PluginShare.kt)
    @PluginMethod fun linkPreview(call: PluginCall) = linkPreviewImpl(call) // COLA 31: vista previa real por Tor (PluginLinkPreview.kt)

    // ===== Wi-Fi Direct: fotos, vídeos y archivos con el contacto a alcance (mucho más rápido que BLE) =====
    // El que recibe crea un grupo con nombre y contraseña aleatorios (Android 10+: el otro se une sin aviso
    // del sistema) y abre un socket; el que envía se une, manda el contenido (ya cifrado de extremo a
    // extremo) y espera la confirmación. El grupo se cierra al terminar. Bluetooth sigue siendo el canal de
    // control (por ahí viajan las credenciales, cifradas).
    internal var p2pManager: WifiP2pManager? = null
    internal var p2pChannel: WifiP2pManager.Channel? = null
    internal var wdServer: java.net.ServerSocket? = null
    @Volatile internal var wdServerFor: String? = null   // 3287: para qué transferencia espera (wifiDirectCancel)
    internal val wdTearPending = java.util.concurrent.atomic.AtomicBoolean(false)   // 06-12 (hallazgo 19): desmontar el grupo al acabar el grande
    internal val wdTurno = WdTurno()   // 06-12 (auditoría, hallazgo 10): un solo turno de Wi-Fi Direct con dueño e id (WdDecide.kt)
    @Volatile internal var wdCancelledId: String? = null
    internal val WD_MAX_BYTES = 40_000_000L

    @PluginMethod fun wifiDirectStatus(call: PluginCall) = wifiDirectStatusImpl(call)

    @PluginMethod
    fun requestWifiDirectPermission(call: PluginCall) {
        if (wdPermissionGranted()) { call.resolve(JSObject().put("granted", true)); return }
        requestPermissionForAlias(if (Build.VERSION.SDK_INT >= 33) "nearbyWifi" else "location", call, "wifiDirectPermCallback")
    }

    @PermissionCallback fun wifiDirectPermCallback(call: PluginCall) = wifiDirectPermCallbackImpl(call)

    @PluginMethod fun wifiDirectHost(call: PluginCall) = wifiDirectHostImpl(call)
    @PluginMethod fun wifiDirectPrepare(call: PluginCall) = wifiDirectPrepareImpl(call)   // F-30
    @PluginMethod fun wifiDirectSend(call: PluginCall) = wifiDirectSendImpl(call)
    // 3287: quien iba a mandar se rindió: se baja ya el grupo que lo esperaba (hasta 90 s)
    @PluginMethod fun wifiDirectCancel(call: PluginCall) = wifiDirectCancelImpl(call)
    // B.2.10 (caminos nuevos, 07-12): Wi-Fi Aware, punto de acceso local y Bluetooth clásico (PluginCaminos.kt y uno por camino)
    @PluginMethod fun caminosStatus(call: PluginCall) = caminosStatusImpl(call)
    @PluginMethod fun caminoHost(call: PluginCall) = caminoHostImpl(call)
    @PluginMethod fun caminoSend(call: PluginCall) = caminoSendImpl(call)
    @PluginMethod fun caminoCancel(call: PluginCall) = caminoCancelImpl(call)
    @PluginMethod fun haptic(call: PluginCall) = hapticImpl(call)
    @PluginMethod fun hapticCaps(call: PluginCall) = hapticCapsImpl(call)
    @PluginMethod fun encodeAvif(call: PluginCall) = encodeAvifImpl(call) // M2 (paquete multimedia): foto JPEG → AVIF (PluginAvif.kt)
    // P3·F3: previa 240p y HD 720p de vídeo por hardware (Media3, PluginVideo.kt); la entrada va en trozos a la caché propia
    @PluginMethod fun transcodePut(call: PluginCall) = transcodePutImpl(call)
    @PluginMethod fun transcodeVideo(call: PluginCall) = transcodeVideoImpl(call)
    @PluginMethod fun cancelTranscode(call: PluginCall) = cancelTranscodeImpl(call)
    @PluginMethod fun gwRecip(call: PluginCall) = gwRecipImpl(call); @PluginMethod fun buscaGente(call: PluginCall) = buscaGenteImpl(call); @PluginMethod fun ficha(call: PluginCall) = fichaImpl(call) // F-222 (PluginFicha.kt); F-165 (PluginBusca.kt, apagado); F-150 (GwRecipHome.kt)
    @PluginMethod fun medirBusca(call: PluginCall) = medirBuscaImpl(call); @ActivityCallback private fun numeroMedido(call: PluginCall?, result: ActivityResult) = numeroMedidoImpl(call, result); @ActivityCallback private fun numeroElegido(call: PluginCall?, result: ActivityResult) = numeroElegidoImpl(call, result) // F-165, temporal (MedidaBuscarHome.kt); F-166 (PluginBusca.kt)
}

// 3118: desde las extensiones (PluginXxx.kt) el notifyListeners protected de Capacitor no se ve; Kotlin elige entonces
// estas, que pasan por las envolturas internal de la clase. Dentro de la clase se sigue usando el de Capacitor (y el override).
internal fun NexoBlePlugin.notifyListeners(eventName: String?, data: JSObject?) = notifyListenersExt(eventName, data)
internal fun NexoBlePlugin.notifyListeners(eventName: String?, data: JSObject?, retainUntilConsumed: Boolean) = notifyListenersExt(eventName, data, retainUntilConsumed)
