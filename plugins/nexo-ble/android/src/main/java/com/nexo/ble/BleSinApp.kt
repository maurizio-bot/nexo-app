package com.nexo.ble

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import java.io.File
import org.json.JSONObject

/**
 * 3254 (PRIORIDAD 1 del dueño, fase 1; #87): el Bluetooth del SERVICIO cuando no hay app en el proceso (NEXO volvió sola tras un
 * reinicio del teléfono, una actualización, un cierre del sistema o un toque FCM). Abre su propio servidor GATT (el mismo servicio y
 * características que el de la app) y lo que llega lo trata SinAppCore: buzón, ✓✓, aviso, prueba de vida y «quién soy». El anuncio lo pone
 * BleService con lo guardado (Saved: NEXO ID tal como lo anuncia la app y la clave del código rotativo, cifrados en reposo; el dueño
 * dijo sí a guardarla cifrada el 18-11; nunca se escribe en claro).
 *
 * Relevo con la app: al cargar el plugin (takeOverFromClosed) se llama a stopForApp(): esto deja de atender y la app se engancha al
 * MISMO servidor con los mismos enlaces (3263, GattServerHost: antes se cerraba y se abría otro). Lo guardado en el buzón lo recoge
 * la app al abrir, como siempre.
 *
 * 3280 (remate de la fase 3): ya no solo recibe. Si la bandeja de salida tiene algo para un contacto sin enlace (NEXO volvió sola con
 * mensajes pendientes y los dos teléfonos duermen), lo BUSCA (escaneo corto y filtrado, plan de OutboxDial; lo reconoce por su código
 * rotativo, OutboxRid) y ABRE el enlace (SinAppLinks); al abrirse la app los adopta sin cerrarlos (paso 5; los que estén a medias se cierran).
 */
class BleSinApp(private val ctx: Context, private val me: String, private val saved: Saved? = null, private val onBluetoothOn: () -> Unit) {

    /** Lo que BleService necesita para anunciar sin la app. */
    class Saved(val id: String, val ridKey: String, val epochS: Long, /** F-69: la marca del Wi-Fi local: con llave, o la del día (clave pública) */ val lanKey: String = "", val lanPk: String = "")

    companion object {
        private const val TAG = "NEXO_BT_SINAPP"
        const val FILE = "nexo_ble_sinapp.json"
        private const val NOTIFY_TIMEOUT_MS = 200L
        private const val MAX_QUEUE = 400
        @Volatile var current: BleSinApp? = null

        private fun store(ctx: Context): AtRestStore = AtRestKey.store(ctx) // S5: fábrica única (clave, marca «cerrado», skip, mustEncrypt)

        fun json(id: String, ridKey: String, epochS: Long, lanKey: String = "", lanPk: String = ""): String = JSONObject().put("v", 1).put("id", id).put("rk", ridKey).put("ep", epochS)
            .also { o -> if (lanKey.isNotEmpty()) o.put("lk", lanKey); if (lanPk.isNotEmpty()) o.put("lp", lanPk) }.toString()
        fun parse(text: String?): Saved? = try {
            if (text == null || SafeJson.reject(text)) null else JSONObject(text).let { o ->
                val id = o.optString("id").trim(); val rk = o.optString("rk")
                if (id.length != 10 || !(rk.isEmpty() || (rk.length == 64 && rk.all { it in '0'..'9' || it in 'a'..'f' }))) null
                else Saved(id, rk, o.optLong("ep", 900L).coerceAtLeast(1L), o.optString("lk"), o.optString("lp"))
            }
        } catch (e: Exception) { null }

        @Volatile private var lastSaved: String? = null
        /** La app le da al servicio lo que anuncia: se guarda cifrado (fuera del hilo principal). Sin clave de cifrado, no se guarda. */
        @Synchronized fun save(ctx: Context, id: String, ridKey: String?, epochS: Long) { anuncio = Saved(id, ridKey ?: "", epochS); guarda(ctx) }
        private var anuncio: Saved? = null
        private var lanDe = Pair("", "")
        /** F-69: la marca del Wi-Fi local, para abrirlo sin la app (mismo archivo cifrado). */
        @Synchronized fun saveLan(ctx: Context, key: String, pk: String) { lanDe = Pair(key, pk); guarda(ctx) }
        private fun guarda(ctx: Context) {
            val a = anuncio ?: return
            val text = json(a.id, a.ridKey, a.epochS, lanDe.first, lanDe.second)
            if (text == lastSaved) return
            lastSaved = text
            val app = ctx.applicationContext ?: ctx
            Thread({
                try {
                    if (AtRestKey.get(app, create = false) == null) { lastSaved = null; return@Thread }
                    synchronized(this) { if (text == lastSaved) store(app).write(FILE, text) }
                } catch (e: Throwable) { lastSaved = null; Log.w(TAG, "no se pudo guardar: ${e.javaClass.simpleName}") }
            }, "nexo-bt-sinapp-save").start()
        }

        /** Lo guardado, si es de la cuenta de este teléfono. Lee archivos y el Keystore: fuera del hilo principal. */
        fun load(ctx: Context): Saved? = try {
            val st = store(ctx)
            val s = parse(st.read(FILE))
            val account = NetBgSaved.accountIdOf(st.read(RestartPolicy.NEXO_ID_FILE))
            if (s != null && NetBgSaved.sameAccount(s.id, account)) s else null
        } catch (e: Throwable) { null }

        /** Paso 5: antes del relevo, la app adopta los enlaces listos que abrió el servicio (hilo principal). Cuántos se quedó. */
        internal fun handToApp(take: (SinAppLinks.Handed) -> Boolean): Int {
            val c = current ?: return 0
            return if (c.stopped) 0 else try { c.links.handOver(take) } catch (e: Throwable) { 0 }
        }

        /** La app toma el relevo (en el hilo principal, antes de abrir su servidor GATT). */
        fun stopForApp() { val c = current ?: return; c.stop("la app se abre: el Bluetooth pasa a ella") }

        internal fun nlog(ctx: Context, level: String, msg: String) {
            Log.i(TAG, msg)
            try {
                val l = NexoBlePlugin.nativeLogShared ?: synchronized(NexoBlePlugin::class.java) {
                    NexoBlePlugin.nativeLogShared ?: NativeLog(File(ctx.filesDir, NexoBlePlugin.NATIVE_LOG_FILE)).also { NexoBlePlugin.nativeLogShared = it }
                }
                l.add(level, "BT_SINAPP", msg)
            } catch (e: Throwable) { }
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    // 3263 (fase 2): el servidor GATT y lo que se hereda de cada enlace entrante viven en GattServerHost (uno por proceso): al abrirse
    // la app no se cierra nada, la app se engancha al mismo servidor con los mismos enlaces
    private val server: BluetoothGattServer? get() = GattServerHost.server
    private val tx: BluetoothGattCharacteristic? get() = GattServerHost.tx
    private val devices get() = GattServerHost.connected
    private val notifOn get() = GattServerHost.notifOn
    private val mtu get() = GattServerHost.mtu
    private var attending = false
    private val queues = HashMap<String, ArrayDeque<ByteArray>>()
    private val busy = HashSet<String>()
    // 3262: enlaces entrantes que «tenemos» (solo así se cortan de verdad) y los que quedaron a medias (ver PluginBtState.holdServerLink)
    private val held get() = GattServerHost.held
    private val halfOpen = HalfOpenPolicy()
    private var btReceiver: BroadcastReceiver? = null
    var stopped = false
        private set
    private val inbox = BgInbox(File(ctx.filesDir, BgInbox.FILE))
    private val wakeWin = HashMap<String, LongArray>() // S-B1: enlace → (inicio del minuto, despertares)

    private fun norm(addr: String) = addr.replace(":", "").lowercase()

    private val rxLock by lazy { (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexo:bt-trozos").apply { setReferenceCounted(false) } }
    private val core: SinAppCore = SinAppCore(me, object : SinAppCore.Sink {
        override fun send(link: String, json: String) { enqueue(link, json) }
        override fun store(link: String, json: String): Boolean {
            // el teléfono despierto unos segundos para guardar, confirmar y avisar (como rxWake de la app en segundo plano)
            // Auditoría 23-11 (S-B1): como mucho 6 despertares por enlace y minuto (alguien cerca mandando «mensajes» sin parar no deja
            // el teléfono despierto para siempre; lo que llega se guarda igual)
            val tNow = System.currentTimeMillis(); val w = wakeWin.getOrPut(link) { longArrayOf(tNow, 0L) }
            if (tNow - w[0] > 60_000L) { w[0] = tNow; w[1] = 0L }
            if (wakeWin.size > 200) wakeWin.clear()
            if (++w[1] <= 6) try {
                (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexo:bt-sinapp")
                    ?.apply { setReferenceCounted(false) }?.acquire(8000L)
                MedidaBatHome.candado("bt_sinapp", 8000L, true)
            } catch (e: Throwable) { }
            val dev = devices[link]?.address ?: links.addressOf(link) ?: link
            return try { inbox.add(dev, json) } catch (e: Throwable) { false }
        }
        override fun storeAll(link: String, from: String, trozos: List<String>): Boolean {
            try { rxLock.acquire(8000L); MedidaBatHome.candado("bt_trozos", 8000L) } catch (e: Throwable) { } // despierto mientras llegan (solo de un contacto con su sello: TrozosBt)
            return inbox.addTrozos(devices[link]?.address ?: links.addressOf(link) ?: link, from, trozos)
        }
        override fun evid(link: String, json: String) {
            if (MutedChats.hayEvid()) EvidCaja.de(ctx.filesDir).llega(devices[link]?.address ?: links.addressOf(link) ?: link, json, me, { selloDesde(it) }, { nx, f -> ackSign(nx, f) })
        }
        override fun saved(msgId: String, from: String): List<String> = inbox.trozosDe(msgId, from)
        override fun intact(msgId: String, from: String, marca: String, n: Int): Boolean = inbox.integro(msgId, from, marca, n, me) { ackSign(from, it) }
        override fun fits(from: String, msgId: String, marca: String, suyo: Long, total: Long): Boolean = inbox.cabe(from, msgId, marca, suyo, total)
        override fun later(ms: Long, f: () -> Unit) { handler.postDelayed({ if (attending) try { f() } catch (e: Throwable) { } }, ms) }
        override fun notify(info: BgInbox.Info, only: Boolean) {
            try {
                val name = if (info.from.isEmpty()) "Nexbeat" else (NetBgHome.peek()?.nameOf(info.from) ?: "Nexbeat")
                if (info.call || info.what == "call") { MsgNotifier.get(ctx).incomingCall(info.from, name, info.video, info.msgId, info.group); return }
                if (info.from.isEmpty()) { MsgNotifier.get(ctx).message("nexo_jump", "Nexbeat", info.msgId, "", AvisoBotones.Viene.TELEFONO); return }
                NetBgHome.notifyMessage(ctx, info.from, name, info.msgId, false, info.group, info.video, false, how = "por Bluetooth sin la app", paquete = info.paquete, dudoso = info.dudoso) { NetBgHome.groupNameOf(ctx, it) }
                if (only) AvisoLector.largo(ctx, info, false) // D-8b
            } catch (e: Throwable) { nlog(ctx, "WARN", "aviso sin poner (${e.javaClass.simpleName})") }
        }
        override fun whole(info: BgInbox.Info) = AvisoLector.largo(ctx, info, true)
        override fun callVia(info: BgInbox.Info, link: String, reply: (String) -> Unit) = CallReject.cameFrom(info.from, info.msgId, me, link) { handler.post { reply(it) } } // las colas de envío solo se tocan en este hilo
        override fun callEnded(from: String, offer: String) { try { MsgNotifier.get(ctx).cancelCallFor(from, offer) } catch (e: Throwable) { } }
        override fun kxCard(): String? = try { ctx.getSharedPreferences("nexo_ble_prefs", Context.MODE_PRIVATE).getString("kx_card", null) } catch (e: Throwable) { null }
        // Seguridad 07-12: null SOLO = sin clave de ese contacto; con clave y firma imposible, lanza (sealCheck/LinkLp.check lo cuentan como
        // sello malo; antes un error salía como «sin clave» y el mensaje entraba sin comprobar)
        override fun ackSign(from: String, fields: String): String? = NexoBlePlugin.ackKeys[from]?.let { NexoBlePlugin.ackTag(it, fields) }
        override fun selloDesde(from: String): Long = SelloMarcas.de(from)
        // Bloqueo (24-11): lo de un contacto bloqueado no entra ni avisa (BgInbox.classify). F-155: lo lee antes BleService.startSinApp; aquí, si no pudo
        // (como mucho cada 2 s: esto corre en el hilo principal, y un archivo dañado falla siempre)
        private var leyoAt = 0L
        override fun asegura() {
            if (SobreOculto.sabidas() && MutedChats.loaded) return
            val t = android.os.SystemClock.elapsedRealtime(); if (leyoAt != 0L && t - leyoAt < 2000) return
            leyoAt = t; NetBgHome.loadMuted(ctx)
        }
        override fun hasKeys(): Boolean = NexoBlePlugin.ackKeys.isNotEmpty()
        override fun log(level: String, msg: String) = nlog(ctx, level, msg)
        // 3269 (fase 3): lo pendiente de la bandeja de salida sale también por el enlace de su contacto (OutboxBle)
        override fun heard(link: String, json: String): Boolean = outBle.heard(link, json)
    })

    // 3269: la bandeja de salida por Bluetooth SIN la app: por los enlaces entrantes de este servidor (quien se conecta y habla)
    private val outBle: OutboxBle = OutboxBle({ me }, { NetBgHome.peek() }, { NexoBlePlugin.ackKeys[it] }, object : OutboxBle.Link {
        override fun ready(mac: String) = listo(mac)
        override fun send(mac: String, json: String) = enqueue(mac, json)
        override fun log(msg: String) = nlog(ctx, "INFO", msg)
        override fun porEscritura(mac: String) = (if (SinAppLinks.isClient(mac)) links.mtuDe(mac) else mtu[mac] ?: 23) - 3
    }, relayOk = { relayPowerOk(ctx) }).also { ob -> // 3315: el puente nativo, con la misma regla de batería que la app
        ob.gw = gwServeFor(ctx, { me }, object : OutboxBle.Link { // 3321: el puente a internet sin la app
            override fun ready(mac: String) = listo(mac)
            override fun send(mac: String, json: String) = enqueue(mac, json)
            override fun log(msg: String) = nlog(ctx, "INFO", msg)
        }, { relayPowerOk(ctx) })
    }

    private fun listo(mac: String): Boolean = OutboxLan.nxOf(mac)?.let { lan?.isUp(it) == true } ?: if (SinAppLinks.isClient(mac)) links.ready(mac) else devices[mac] != null && notifOn[mac] == true

    // ---- F-69: el Wi-Fi local sin la app (cada conexión, un enlace más: «lan:<NEXO ID>») ----
    private val lan: LanSinApp? = saved?.takeIf { it.lanKey.isNotEmpty() || it.lanPk.isNotEmpty() }?.let { s -> LanSinApp(ctx, me, s, object : LanSinApp.Host {
        override fun up(nx: String) { handler.post { if (!stopped) try { outBle.claim(OutboxLan.mac(nx), nx); NetBgHome.peek()?.outbox?.bleFresh(nx); outBle.pump() } catch (e: Throwable) { } } }
        override fun down(nx: String) { handler.post { outBle.closed(OutboxLan.mac(nx)); core.linkClosed(OutboxLan.mac(nx)) } }
        override fun text(nx: String, json: String) { handler.post { if (!stopped) try { core.onJson(OutboxLan.mac(nx), json) } catch (e: Throwable) { nlog(ctx, "WARN", "mensaje por Wi-Fi sin procesar (${e.javaClass.simpleName})") } } }
        override fun log(level: String, msg: String) = nlog(ctx, level, msg)
    }) }

    // ---- 3280: el servicio sin la app también ABRE enlaces para lo pendiente de la bandeja ----
    private val links: SinAppLinks = SinAppLinks(ctx, handler, object : SinAppLinks.Host {
        override fun ready(link: String, nx: String) { abiertos.add(link); outBle.abierto(link, nx); try { outBle.pump() } catch (e: Throwable) { } }
        override fun bytes(link: String, value: ByteArray) {
            if (stopped) return
            outDial.good(SinAppLinks.macOf(link)) // M4c: por ese enlace llega algo: vuelve el ritmo normal
            try { core.onBytes(link, value) } catch (e: Throwable) { nlog(ctx, "WARN", "trozo sin procesar (${e.javaClass.simpleName})") }
        }
        override fun closed(link: String) {
            // M4c: no llegó a abrirse = intento fallido (la racha espacia el siguiente: 60 s, 3 min, 5 min)
            if (!abiertos.remove(link)) outDial.bad(SinAppLinks.macOf(link))
            enlaceDe.remove(link)?.let { OutboxWake.cerrado(it) } // F-213
            outBle.closed(link); core.linkClosed(link)
        }
        override fun log(level: String, msg: String) = nlog(ctx, level, msg)
    })
    private val enlaceDe = HashMap<String, String>() // F-213: enlace de cliente → con quién
    private val abiertos = HashSet<String>() // M4c: enlaces de cliente que llegaron a estar listos
    private val outDial = OutboxDial()
    private val outRid = OutboxRid()
    private val seen = HashMap<String, Pair<String, Long>>()   // NEXO ID → (dirección, cuándo se le vio)
    private val scanned = HashMap<String, BluetoothDevice>()
    private var scanUntil = 0L
    private var scanner: BluetoothLeScanner? = null

    private val scanBook = ScanBook<Unit>()
    private val scanCb = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult?) {
            val dev = result?.device ?: return
            if (result.rssi < NexoBlePlugin.MIN_RSSI) return
            // 23-11 (multitud): el filtro del escaneo deja pasar a TODOS los NEXO; cada dirección se mira una vez por segundo
            val t = System.currentTimeMillis()
            val m0 = norm(dev.address)
            scanBook.seen(m0, false, t)
            if (!scanBook.due(m0, t)) return
            val md = result.scanRecord?.manufacturerSpecificData ?: return
            var adv: String? = null
            for (i in 0 until md.size()) { adv = AdvertisedId.fromManufacturerData(md.valueAt(i)); if (adv != null) break }
            val said = adv ?: return
            Multitud.shared.oido(said, t) // F-40: cuánta gente hay (solo se cuenta)
            val mac = norm(dev.address)
            val dbm = result.rssi
            handler.post {
                outDial.heard(mac, dbm) // M4c: señal mala → no se insiste antes de 60 s
                if (stopped) return@post
                // solo interesa quien tiene algo pendiente: lo anunciado es casi siempre su código rotativo (OutboxRid)
                val ob = NetBgHome.peek()?.outbox ?: return@post
                val nx = outRid.resolve(said, ob.ridKeys(), ob.ridEpochS) ?: return@post
                if (seen.size > 200) { seen.clear(); scanned.clear() }
                seen[nx] = mac to System.currentTimeMillis(); scanned[mac] = dev
            }
        }
        override fun onScanFailed(errorCode: Int) { } // M1c paso B: la recuperación la lleva el plan (ScanRunner)
    }
    /** M1c paso B: lo que ve el único escáner del proceso (lo pida quien lo pida) llega aquí también. */
    private val scanSink = object : ScanRunner.Sink { override fun result(callbackType: Int, r: ScanResult) { scanCb.onScanResult(callbackType, r) } }

    private fun canScan(): Boolean = try {
        val p = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) android.Manifest.permission.BLUETOOTH_SCAN else android.Manifest.permission.ACCESS_FINE_LOCATION
        ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    } catch (e: Throwable) { false }

    private fun stopScan() {
        val had = scanner != null
        scanner = null; scanUntil = 0L
        ScanRunner.unlisten("sinapp")
        if (had) try { ScanRunner.cancel(ScanPlan.Who.BANDEJA) } catch (e: Throwable) { }
    }

    // Para quien tiene algo pendiente y ningún enlace listo: conectar con quien ya se vio y, cuando toca, otro escaneo corto y filtrado
    // (solo anuncios de NEXO: lo único que Android entrega con la pantalla apagada). El plan es OutboxDial, el mismo que con la app dormida.
    private val llenoDicho = HashSet<String>() // P3: para no repetir el registro
    private fun dialStep() {
        val want = outBle.wanting()
        if (want.isEmpty()) { SinRedMedida.nota(ctx, false, false); outDial.scanDue(want); OutboxWake.cancel(ctx); return }
        val adapter = try { (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter } catch (e: Throwable) { null } ?: return
        if (!adapter.isEnabled) return
        val urgent = outBle.urgent(want)
        // P3 (EstRegla, gemelo de la app): a quien está LLENO de enlaces no se le pide uno nuevo si internet lo lleva (la bandeja de
        // internet ya sale sin la app); sin internet, sí: Bluetooth es la emergencia.
        val netOk = try { NetBgHome.peek()?.openUrls()?.isNotEmpty() == true } catch (e: Throwable) { false }
        val tNow = System.currentTimeMillis()
        val pedir = if (!netOk) want else want.filterTo(HashSet()) { nx ->
            val r = EstRegla.regla(null, EstRegla.peers.get(nx, tNow), netOk = true, enlace = false)
            if (!r.pedirBt && llenoDicho.add(nx)) nlog(ctx, "INFO", "Bandeja de salida: $nx está lleno de enlaces Bluetooth y hay internet: no le pido otro")
            r.pedirBt
        }
        // F-BTSINRED-c: a quien se busca solo por estar sin internet, con el tope de «cerca» (deja sitio a quien tiene algo pendiente)
        val cerca = outBle.cerca(pedir)
        val ocupado = { m: String -> links.has(m) || devices.containsKey(m) }
        val llamar = outDial.pick(pedir - cerca, HashMap(seen), links.count(), busy = ocupado)
        for ((nx, mac) in llamar + outDial.pick(cerca, HashMap(seen), links.count() + llamar.size, LinkConf.CAP_NEAR, ocupado)) {
            val dev = scanned[mac] ?: continue
            if (links.connect(nx, mac, dev)) { enlaceDe[SinAppLinks.key(mac)] = nx; OutboxWake.conecta(ctx, nx); nlog(ctx, "INFO", if (nx in cerca) "Sin internet: $nx está cerca: el teléfono abre el enlace Bluetooth sin la app" else "Bandeja de salida: hay mensajes pendientes para $nx y está cerca: el teléfono abre el enlace Bluetooth sin la app") }
            else nlog(ctx, "WARN", "Bandeja de salida: no se pudo abrir el enlace con $nx")
        }
        val now = System.currentTimeMillis()
        val scanNow = now >= scanUntil && outDial.scanDue(pedir - cerca, urgent, cerca.isNotEmpty())
        OutboxWake.set(ctx, outDial.wakeInMs(if (pedir.isEmpty()) want else pedir - cerca, urgent, cerca.isNotEmpty())) // con el teléfono dormido del todo el repaso no corre solo: que lo despierte la alarma
        val escanea = scanNow && canScan()
        SinRedMedida.nota(ctx, cerca.isNotEmpty(), escanea)
        if (!escanea) return
        try {
            // M1c paso B (06-12): ya no arranca su propio escaneo: lo PIDE al único escáner del proceso (entra en el que haya en marcha o lo
            // arranca el plan a su hora, dentro del cupo de Android de todo el proceso) y escucha sus resultados
            val sc = adapter.bluetoothLeScanner ?: return
            ScanRunner.listen("sinapp", scanSink)
            val ya = ScanRunner.request(ctx, ScanPlan.Who.BANDEJA, OutboxDial.SCAN_MS) == 0L
            scanner = sc
            scanUntil = now + OutboxDial.SCAN_MS
            val acabo = OutboxWake.escanea(ctx, cerca.size == pedir.size, want)
            handler.postDelayed({
                scanner = null; scanUntil = 0L
                if (!stopped) try { dialStep() } catch (e: Throwable) { } // lo que se vio en este escaneo: a conectar
                if (ya) acabo() // F-213 (si el escaneo tuvo que esperar su turno, hasta el tope)
            }, OutboxDial.SCAN_MS + 200)
        } catch (e: Throwable) { nlog(ctx, "WARN", "Bandeja de salida: no se pudo buscar por Bluetooth (${e.javaClass.simpleName})") }
    }

    // F-BTSINRED-c: sin internet el enlace con un contacto se queda abierto aunque no haya nada pendiente. Si los dos se llamaron a la vez
    // hay dos: suelta el suyo solo el de NEXO ID mayor (si no, lo soltarían los dos)
    private fun sobra(nx: String): Boolean = me.lowercase() > nx && outBle.enlacesDe(nx).any { !SinAppLinks.isClient(it) }

    // Repaso de la bandeja por Bluetooth: cada 10 s mientras quede algo (los enlaces que hablan la mueven al momento: OutboxBle.heard)
    private val outTick = object : Runnable {
        override fun run() {
            if (stopped) return
            var pending = false
            try {
                pending = outBle.pending()
                if (pending) outBle.pump()
                dialStep() // sin nadie a quien buscar: cierra la racha y quita el despertador
                links.closeIdle { nx -> val o = NetBgHome.peek()?.outbox; o?.hasFor(nx) == true || (o != null && nx in o.nearNxs() && outBle.enlacesDe(nx).isNotEmpty() && !sobra(nx)) }
            } catch (e: Throwable) { }
            GwRecipHome.apunta(ctx) // F-150
            handler.postDelayed(this, if (pending) 10_000L else 30_000L)
        }
    }
    // M5b: la prueba de vida de los enlaces sin la app, cada 5 s mientras haya alguno (SinAppVida: callado 15 s → `lp`; 2 sin respuesta → se corta)
    private val vidaTick = object : Runnable {
        override fun run() {
            if (stopped) return
            try {
                val srv = devices.keys.filter { notifOn[it] == true }
                val live = srv + links.readyLinks()
                if (live.isNotEmpty()) {
                    val cut = core.vidaTick(live, { l -> if (SinAppLinks.isClient(l)) links.slow(l) else (mtu[l] ?: 23) <= 23 }, { l -> if (SinAppLinks.isClient(l)) links.nxOf(l) else "" })
                    for (l in cut) {
                        nlog(ctx, "WARN", "Bluetooth sin la app: $l no contesta la prueba de vida (medio muerto): se corta para que la bandeja busque otro camino o reconecte")
                        if (SinAppLinks.isClient(l)) { outDial.bad(SinAppLinks.macOf(l)); links.cut(l, "medio muerto (no contesta la prueba de vida)") } else devices[l]?.let { cut(l, it) }
                    }
                }
            } catch (e: Throwable) { }
            handler.postDelayed(this, 5_000L)
        }
    }

    /** Sonó el despertador de la bandeja (OutboxWake) o la alarma de vigilancia: un repaso YA (hilo principal). */
    fun outboxKick() {
        if (stopped) return
        handler.removeCallbacks(outTick)
        outTick.run()
    }

    /** Abre el servidor GATT (hilo principal). Devuelve si quedó abierto. */
    fun start(why: String): Boolean {
        if (stopped) return false
        current = this
        watchBluetooth()
        val ok = openServer()
        lan?.start() // F-69
        handler.removeCallbacks(outTick); handler.postDelayed(outTick, 3_000L) // 3280: la bandeja de salida (espera a que cargue lo guardado)
        handler.removeCallbacks(vidaTick); handler.postDelayed(vidaTick, 5_000L) // M5b
        // 3264 (J Manuel 21-11: «no se pudo abrir el servidor… no se recibe hasta abrir NEXO» ×3 con el Bluetooth APAGADO): eso era falso,
        // al encenderlo se abre solo (watchBluetooth). Se dice lo que pasa.
        val off = !ok && try { (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter?.isEnabled != true } catch (e: Throwable) { false }
        nlog(ctx, if (ok || off) "INFO" else "WARN", if (ok) "Bluetooth sin la app: anunciando y recibiendo (tras $why)"
            else if (off) "Bluetooth sin la app: el Bluetooth está apagado (tras $why): se recibirá al encenderlo"
            else "Bluetooth sin la app: no se pudo abrir el servidor (tras $why): no se recibe hasta abrir NEXO")
        return ok
    }

    private fun openServer(): Boolean {
        // con la app viva en el proceso el servidor lo atiende ella: nunca dos a la vez
        if (NexoBlePlugin.live != null || NexoBlePlugin.orphan != null) return false
        if (!GattServerHost.open(ctx)) return false
        GattServerHost.attach(callback, "servicio")
        attending = true
        return true
    }

    /** La app toma el relevo (hilo principal): se deja de atender; el servidor y sus enlaces siguen (3263). Tras esto no vuelve a abrir. */
    fun stop(why: String) {
        if (stopped) return
        stopped = true
        if (current === this) current = null
        btReceiver?.let { try { ctx.unregisterReceiver(it) } catch (e: Throwable) { } }
        btReceiver = null
        val had = attending
        attending = false
        // 3280: lo que abrió el servicio y la app no adoptó (paso 5: los enlaces a medias) se cierra, y se deja de buscar
        handler.removeCallbacks(outTick); handler.removeCallbacks(vidaTick); stopScan(); lan?.stop()
        try { links.closeAll(why) } catch (e: Throwable) { }
        try { OutboxWake.cancel(ctx) } catch (e: Throwable) { }
        GattServerHost.detach(callback)
        devices.keys.toList().forEach { core.linkClosed(it) }
        queues.clear(); busy.clear()
        if (had) nlog(ctx, "INFO", "Bluetooth sin la app: fin ($why); recibidos ${core.received} mensaje(s); ${devices.size} enlace(s) entrante(s) siguen abiertos")
    }

    // Cierra de verdad (solo con el Bluetooth apagado o al rehacerlo): con la app abriéndose ya NO se cierra (stop)
    private fun closeServer() {
        if (GattServerHost.server == null) return
        val links = devices.keys.toList()
        attending = false
        GattServerHost.close()
        links.forEach { core.linkClosed(it) }
        queues.clear(); busy.clear()
    }

    // Bluetooth apagado: el servidor muere (se suelta); encendido otra vez: se rehace y el servicio vuelve a anunciar
    private fun watchBluetooth() {
        if (btReceiver != null) return
        GwRecipHome.arranca(ctx) // F-150
        val r = object : BroadcastReceiver() {
            override fun onReceive(c: Context, intent: Intent) {
                if (intent.action != BluetoothAdapter.ACTION_STATE_CHANGED || stopped) return
                when (intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)) {
                    BluetoothAdapter.STATE_OFF -> { GwRecipHome.bt(ctx, false); closeServer(); stopScan(); ScanRunner.btOff(); try { links.closeAll("el Bluetooth se apagó") } catch (e: Throwable) { } }
                    BluetoothAdapter.STATE_ON -> { GwRecipHome.bt(ctx, true); ScanRunner.btOn(); NetBgHome.peek()?.outboxKick("Bluetooth encendido"); closeServer(); if (openServer()) nlog(ctx, "INFO", "Bluetooth sin la app: Bluetooth encendido otra vez, recibiendo"); try { onBluetoothOn() } catch (e: Throwable) { } }
                }
            }
        }
        try {
            val f = IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) ctx.registerReceiver(r, f, Context.RECEIVER_NOT_EXPORTED) else ctx.registerReceiver(r, f)
            btReceiver = r
        } catch (e: Throwable) { }
    }

    // 3262: Android solo corta un enlace ENTRANTE si esta app lo «tiene» (connect sobre el enlace ya abierto lo marca en uso); sin eso
    // cancelConnection y cerrar el servidor no cortan nada. Se toma solo a quien usa nuestro servicio (hilo principal).
    private fun hold(link: String, device: BluetoothDevice) {
        if (link in held) return
        val srv = server ?: return
        held.add(link)
        try { srv.connect(device, false) } catch (e: Throwable) { held.remove(link) }
    }
    private fun cut(link: String, device: BluetoothDevice) {
        val fresh = link !in held
        hold(link, device)
        val run = Runnable { try { server?.cancelConnection(device) } catch (e: Throwable) { } }
        if (fresh) handler.postDelayed(run, 200) else run.run()
    }

    // ---- envío (respuesta a la prueba de vida, tarjeta, confirmaciones): una notificación detrás de otra por enlace ----
    private fun enqueue(link: String, json: String): Boolean {
        OutboxLan.nxOf(link)?.let { return lan?.send(it, json) == true } // F-69
        if (SinAppLinks.isClient(link)) return links.send(link, json) // 3280: por un enlace que abrió el servicio se ESCRIBE (no se notifica)
        // 13-12 (colacruzada, condición 6 del validador; caso hermano de sendBinary/sendMessage): sin enlace por notificación (el otro ya no
        // está o no se suscribió) no se encola: pump lo tiraba igual pero se contestaba «salió». Ahora dice que no (el otro reintenta).
        if (devices[link] == null || notifOn[link] != true) return false
        val size = ((mtu[link] ?: 23) - 3).coerceIn(20, 512)
        val q = queues.getOrPut(link) { ArrayDeque() }
        val parts = Utf8Split.split(json, size)
        // enlace atascado: no se acumula (el otro reintenta). Un mensaje más grande que la cola entera entra cuando está vacía.
        if (q.isNotEmpty() && q.size + parts.size > MAX_QUEUE) return false
        parts.forEach { q.addLast(it.toByteArray(Charsets.UTF_8)) }
        pump(link)
        return true
    }

    private fun pump(link: String) {
        if (link in busy) return
        val q = queues[link] ?: return
        val dev = devices[link]; val srv = server; val txc = tx
        if (dev == null || srv == null || txc == null || notifOn[link] != true) { q.clear(); return }
        val data = q.removeFirstOrNull() ?: return
        val sent = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) srv.notifyCharacteristicChanged(dev, txc, false, data) == BluetoothGatt.GATT_SUCCESS
            else {
                @Suppress("DEPRECATION")
                txc.value = data
                @Suppress("DEPRECATION")
                srv.notifyCharacteristicChanged(dev, txc, false)
            }
        } catch (e: Throwable) { false }
        if (!sent) { q.clear(); return } // el otro reintenta; no se martilla un enlace que no acepta
        busy.add(link)
        handler.postDelayed({ if (busy.remove(link)) pump(link) }, NOTIFY_TIMEOUT_MS)
    }

    private val callback = object : BluetoothGattServerCallback() {
        override fun onConnectionStateChange(device: BluetoothDevice, status: Int, newState: Int) {
            val link = norm(device.address)
            handler.post {
                if (stopped) return@post
                if (newState == BluetoothProfile.STATE_CONNECTED) devices[link] = device
                else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    devices.remove(link); notifOn.remove(link); mtu.remove(link); queues.remove(link); busy.remove(link); outBle.closed(link)
                    held.remove(link); halfOpen.forget(link)
                    core.linkClosed(link)
                    try { onBluetoothOn() } catch (e: Throwable) { } // que el anuncio siga tras una desconexión
                }
            }
        }

        override fun onCharacteristicWriteRequest(device: BluetoothDevice, requestId: Int, characteristic: BluetoothGattCharacteristic,
                                                  preparedWrite: Boolean, responseNeeded: Boolean, offset: Int, value: ByteArray?) {
            if (characteristic.uuid != NexoBleSpec.RX_CHARACTERISTIC_UUID) return
            if (responseNeeded) try { server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, value) } catch (e: Throwable) { }
            val link = norm(device.address); val bytes = value ?: return
            handler.post {
                if (stopped) return@post
                if (!devices.containsKey(link)) devices[link] = device
                hold(link, device)
                // 3262 (HalfOpenPolicy): escribe sin estar suscrito (enlace que sobrevivió a nuestro reinicio): no se le puede contestar
                // ni la respuesta a su prueba de vida ni el ✓✓ → se corta para que reconecte limpio (lo que mandó ya se guardó; lo reenvía si no vio el ✓✓)
                if (halfOpen.onWrite(link, notifOn[link] == true, false, System.currentTimeMillis())) {
                    nlog(ctx, "WARN", "enlace a medias con $link (escribe sin estar suscrito): se corta para que reconecte limpio")
                    cut(link, device)
                }
                try { core.onBytes(link, bytes) } catch (e: Throwable) { nlog(ctx, "WARN", "trozo sin procesar (${e.javaClass.simpleName})") }
            }
        }

        override fun onDescriptorWriteRequest(device: BluetoothDevice, requestId: Int, descriptor: BluetoothGattDescriptor,
                                              preparedWrite: Boolean, responseNeeded: Boolean, offset: Int, value: ByteArray?) {
            if (descriptor.uuid != NexoBleSpec.CCCD_UUID) return
            val on = value?.contentEquals(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == true ||
                value?.contentEquals(BluetoothGattDescriptor.ENABLE_INDICATION_VALUE) == true
            if (responseNeeded) try { server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, value) } catch (e: Throwable) { }
            val link = norm(device.address)
            handler.post { if (!stopped) { devices[link] = device; notifOn[link] = on; if (on) { halfOpen.forget(link); hold(link, device) } } }
        }

        override fun onNotificationSent(device: BluetoothDevice, status: Int) {
            val link = norm(device.address)
            handler.post { if (busy.remove(link)) pump(link) }
        }

        override fun onMtuChanged(device: BluetoothDevice, m: Int) {
            val link = norm(device.address)
            handler.post { mtu[link] = if (m > 23) m else 23 }
        }
    }
}
