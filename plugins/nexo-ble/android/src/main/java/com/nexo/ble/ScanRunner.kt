package com.nexo.ble

import android.bluetooth.BluetoothManager
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper

/**
 * M1c paso B (06-12; CALIDAD_CAMINOS M1c, plan 28-11 §5.4 y paso 4): quien HABLA con Android por el único escáner del proceso.
 * Decide [ScanHub] (con [ScanPlan]); aquí solo se aplican sus acciones: `Start` → UN `startScan` con UN callback que reparte cada
 * resultado a todos los que escuchan (la app —PluginScan, también con la app oculta—, el servicio sin la app —BleSinApp— y la búsqueda
 * rápida —PluginRx—); `Stop` → `stopScan`; `WakeAt` → un solo despertador que llama a `tick`.
 * PORQUÉ: antes cada uno tenía su `startScan` y su callback; dos escaneos a la vez gastaban dos arranques del cupo de Android para lo
 * mismo, y el cupo (5 por 30 s POR APP) se pasaba sin que nadie lo viera. Ahora nadie llama a `startScan` fuera de aquí.
 */
object ScanRunner {
    init { // F7: con llamada activa, modo alto; al cambiar el modo se reinicia escaneo y anuncio (sin tocar GATT)
        BlePerfil.registra("llamada") { BleService.inCall }
        BlePerfil.programa = { ms, r -> handler.postDelayed(r, ms) }
        BlePerfil.cancela = { r -> handler.removeCallbacks(r) }
        BlePerfil.alCambiar { perfilCambio(); BleService.live?.perfilCambio() }
        // F-40: modo multitud: cambia solo cómo se anuncia (BleService); el escaneo y las conexiones siguen igual
        Multitud.shared.programa = { ms, r -> handler.postDelayed(r, ms) }
        Multitud.shared.cancela = { r -> handler.removeCallbacks(r) }
        Multitud.shared.alCambiar = { nivel, gente ->
            ctx?.let { NetBgHome.log(it, "[MULTITUD] nivel $nivel (unos $gente Nexbeat cerca)", "INFO") }
            BleService.live?.perfilCambio()
        }
    }
    // c1: el reinicio por flanco respeta el cupo de Android (≤ 4 arranques/30 s de TODA la app: nadie más llama a startScan); si no cabe, se aplaza
    private val reinicio by lazy { ReinicioEscaneo({ t -> hub.foto(t).en30 }, { reinicioYa() }, { ms, r -> handler.postDelayed(r, ms) }, { r -> handler.removeCallbacks(r) }, 2_000L, { t -> hub.foto(t).transferencia }) }
    @Synchronized private fun reinicioYa() { if (scanner != null) arranca(filtrado) }
    private fun reiniciaEscaneo() { reinicio.flanco(now()) }
    private fun perfilCambio() { handler.post { reiniciaEscaneo() } }
    /** Quien escucha los resultados del escaneo (sea quien sea el que lo pidió: un escaneo sirve a todos). */
    interface Sink {
        fun result(callbackType: Int, r: ScanResult)
        fun failed(code: Int) {}
        /** El escaneo arrancó (`on` = true) o se paró; `piden` = quién está dentro o esperando (USUARIO, CALENDARIO…). */
        fun state(on: Boolean, piden: List<String>) {}
    }

    private val hub get() = ScanHub.shared
    private val handler by lazy { Handler(Looper.getMainLooper()) }
    private val sinks = java.util.concurrent.ConcurrentHashMap<String, Sink>()
    @Volatile private var ctx: Context? = null
    private var scanner: BluetoothLeScanner? = null
    private var filtrado = true
    private val tickR = Runnable { aplica(hub.tick(now())) }
    private val xferR = Runnable { aplica(hub.tick(now())) }

    fun attach(c: Context) { if (ctx == null) ctx = c.applicationContext }
    fun listen(key: String, s: Sink) { sinks[key] = s }
    fun unlisten(key: String) { sinks.remove(key) }
    /** ¿Hay un escaneo en marcha (de quien sea)? */
    fun scanning(): Boolean = synchronized(this) { scanner != null }

    /** Pedir un escaneo. Devuelve cuánto le falta a quien pide para entrar (0 = ya está buscando; -1 = no puede ahora). */
    @Synchronized fun request(c: Context, who: ScanPlan.Who, durMs: Long = 0L, sinFiltro: Boolean = false, xfer: Boolean? = null): Long {
        attach(c)
        val t = now()
        aplica(hub.request(who, durMs, t, sinFiltro, xfer))
        if (xfer == true) { handler.removeCallbacks(xferR); handler.postDelayed(xferR, ScanHub.XFER_TTL_MS + 100) } // que caduque aunque nadie más llame
        return hub.waitMs(who, t)
    }
    @Synchronized fun cancel(who: ScanPlan.Who) { aplica(hub.cancel(who, now())) }
    @Synchronized fun transfer(active: Boolean) { aplica(hub.transferencia(active, now())) }
    @Synchronized fun btOn() { aplica(hub.btOn(now())) }
    @Synchronized fun btOff() { scanner = null; MedidaBatHome.escaneo(null); handler.removeCallbacks(tickR); aplica(hub.btOff(now())) }
    /** Por qué espera quien pide (para el registro). */
    fun motivo(who: ScanPlan.Who): String = hub.motivo(who == ScanPlan.Who.USUARIO, now())

    private fun now() = System.currentTimeMillis()

    @Synchronized private fun aplica(acts: List<ScanPlan.Action>) {
        for (a in acts) when (a) {
            is ScanPlan.Action.Start -> { arranca(a.filtrado); return }   // arranca() aplica ya lo que siga (started/failed)
            is ScanPlan.Action.Stop -> para()
            is ScanPlan.Action.Extend -> { }                               // sigue el mismo escaneo: quien para es el plan (Stop)
            is ScanPlan.Action.WakeAt -> { handler.removeCallbacks(tickR); handler.postDelayed(tickR, maxOf(0L, a.hora - now())) }
        }
        if (acts.none { it is ScanPlan.Action.WakeAt }) handler.removeCallbacks(tickR)   // sin despertador = nada pendiente
    }

    private fun arranca(filtro: Boolean) {
        val c = ctx
        val adapter = try { (c?.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter } catch (e: Throwable) { null }
        if (c == null || adapter == null || !adapter.isEnabled) { aplica(hub.btOff(now())); return }
        if (!permiso(c)) { aplica(hub.failed(2, now())); return }   // sin permiso: como un «no» de Android (se reintenta a los 31 s)
        val sc = adapter.bluetoothLeScanner ?: run { aplica(hub.failed(0, now())); return }
        scanner?.let { try { it.stopScan(cb) } catch (e: Throwable) { } }
        val filters = if (filtro) listOf(ScanFilter.Builder()
            .setManufacturerData(NexoBlePlugin.MANUFACTURER_ID, byteArrayOf(NexoBlePlugin.NEXO_MAGIC_HIGH, NexoBlePlugin.NEXO_MAGIC_LOW), byteArrayOf(0xFF.toByte(), 0xFF.toByte()))
            .build()) else emptyList()
        try {
            val aj = ajustes(adapter)
            sc.startScan(filters, aj, cb)
            scanner = sc; filtrado = filtro; MedidaBatHome.escaneo(aj.scanMode)
        } catch (e: Throwable) { scanner = null; MedidaBatHome.escaneo(null); aplica(hub.failed(if (e is SecurityException) 2 else 0, now())); return }
        val piden = hub.foto(now()).piden
        aplica(hub.started(now()))
        for (s in sinks.values) try { s.state(true, piden) } catch (e: Throwable) { }
    }

    private fun para() {
        val sc = scanner; scanner = null; MedidaBatHome.escaneo(null)
        try { sc?.stopScan(cb) } catch (e: Throwable) { }
        if (sc != null) for (s in sinks.values) try { s.state(false, emptyList()) } catch (e: Throwable) { }
    }

    private fun permiso(c: Context): Boolean = try {
        val p = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) android.Manifest.permission.BLUETOOTH_SCAN else android.Manifest.permission.ACCESS_FINE_LOCATION
        c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    } catch (e: Throwable) { false }

    /** Baja latencia; con largo alcance (LE Coded) también los anuncios extendidos (setLegacy(false) entrega los dos). */
    private fun ajustes(adapter: android.bluetooth.BluetoothAdapter): ScanSettings {
        val b = ScanSettings.Builder().setScanMode(BlePerfil.modo(BlePerfil.alto(now()))) // F7: BALANCED en reposo
        val coded = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && try { adapter.isLeCodedPhySupported } catch (e: Throwable) { false }
        if (coded && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) b.setLegacy(false).setPhy(ScanSettings.PHY_LE_ALL_SUPPORTED)
        return b.build()
    }

    private val cb = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult?) {
            val r = result ?: return
            for (s in sinks.values) try { s.result(callbackType, r) } catch (e: Throwable) { }
        }
        override fun onBatchScanResults(results: MutableList<ScanResult>?) { results?.forEach { onScanResult(ScanSettings.CALLBACK_TYPE_ALL_MATCHES, it) } }
        override fun onScanFailed(errorCode: Int) {
            synchronized(this@ScanRunner) {
                if (errorCode != 1) { scanner = null; MedidaBatHome.escaneo(null) }
                aplica(hub.failed(errorCode, now()))   // el plan decide cuándo reintentar (31 s tras 6/2; 1,5→12 s tras 3/5; nunca tras 4)
            }
            for (s in sinks.values) try { s.failed(errorCode) } catch (e: Throwable) { }
        }
    }
}
