package com.nexo.ble

import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.getcapacitor.PluginCall
import org.json.JSONObject

/**
 * MODO CONCIERTO, parte nativa con Android (la lógica pura y probada está en ConciertoCore; diseño: docs/MODO_CONCIERTO.md,
 * «Nativo: propuesta A», aprobada 02-12).
 *  - La app le da los modos con las claves (ccSetModes) al entrar, renovar o salir; se guardan cifrados en reposo para que sigan
 *    si Android mata el proceso y el servicio vuelve solo.
 *  - Con modos vivos el servicio lleva el tipo «ubicación» (BleService.ccLoc): se pide con la app ABIERTA al entrar al modo (permiso
 *    «mientras se usa», opción B del dueño) y Android lo conserva mientras el servicio vive. La versión de TIENDA aún no declara ese
 *    tipo (manifiesto release) hasta después de la prueba cerrada del 10-12: ahí el servicio queda como antes y el GPS solo con la app.
 *  - La marca `cs` de «te busco» llega por Bluetooth (OutboxBle.ccHook), por internet (NetBg.ccHook) o la reenvía la app que la leyó
 *    (ccMark). Con la app A LA VISTA manda su JS (concierto.js); al ocultarse, si alguien la busca, sigue el nativo: GPS encendido
 *    hasta que acaben las búsquedas (≤ 20 min) y la ubicación cada 15 s por Bluetooth (OutboxBle) y por internet (NetBg).
 *  - Sin historial: no se guarda ninguna ubicación.
 */
object ConciertoNative {
    private const val FILE = "cc_modes.json"
    val core = ConciertoCore()
    @Volatile private var ctx: Context? = null
    @Volatile var appVisible = false
    private val main = Handler(Looper.getMainLooper())
    private var lm: LocationManager? = null
    private var gpsOn = false
    private var lastLoc: Location? = null
    // 02-12 (diagnóstico): cuántas ubicaciones salieron por cada camino mientras el GPS estuvo encendido (se dice al apagarlo)
    private var nBt = 0; private var nNet = 0; private var nNone = 0; private var nFix = 0; private var gpsAt = 0L; private var sentAny = false

    private val listener = object : LocationListener {
        override fun onLocationChanged(l: Location) { if (nFix++ == 0) log("Primera posición del GPS a los ${(System.currentTimeMillis() - gpsAt) / 1000} s (precisión ${l.accuracy.toInt()} m, ${l.provider})"); lastLoc = l; sendLoc(l) }
        @Deprecated("Android < 10") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) {}
        override fun onProviderEnabled(p: String) {}
        override fun onProviderDisabled(p: String) {}
    }
    // Repaso cada 15 s: vuelve a mandar la última ubicación (si el GPS no da otra) y apaga cuando ya nadie busca
    private val tick = object : Runnable {
        override fun run() {
            if (!gpsOn) return
            if (core.active().isEmpty()) BleService.ccSetFast(false)
            if (core.active().isEmpty() || appVisible) { stopGps("sin búsquedas"); return }
            lastLoc?.let { sendLoc(it) }
            main.postDelayed(this, ConciertoCore.LOC_MS)
        }
    }

    // Repaso cada minuto mientras el anuncio va rápido: al vencer la última búsqueda (también con la app a la vista) vuelve al normal
    private val fastCheck = object : Runnable {
        override fun run() { if (core.active().isEmpty()) BleService.ccSetFast(false) else main.postDelayed(this, 60_000L) }
    }

    private fun log(msg: String, level: String = "INFO") { ctx?.let { NetBgHome.log(it, "[CC] $msg", level) } }
    private fun store(c: Context) = AtRestKey.store(c) // S5: fábrica única (clave, marca «cerrado», skip, mustEncrypt)

    /** Una vez por proceso (el plugin al cargar, BleService al arrancar sin la app): carga lo guardado y engancha los caminos. */
    @Synchronized fun init(c: Context) {
        if (ctx != null) return
        ctx = c.applicationContext ?: c
        OutboxBle.ccHook = { from, cs -> onMark(from, cs) }
        NetBg.ccHook = { from, cs -> onMark(from, cs) }
        // F-157: esto corre en el hilo principal (load, BleService.onCreate): el archivo (cifrado) se lee en otro; una marca que llegue antes, espera
        primero.cuando("init") { }
    }
    @Volatile private var leidos = false // los modos: los guardados, o los que dio la app (que mandan)
    private val primero = PrimeroLee({ leidos && MutedChats.loaded }) {
        val c = ctx
        if (c != null) {
            if (!leidos) {
                val j = store(c).read(FILE) // si no se puede leer ahora, lanza: se vuelve a intentar con lo siguiente
                synchronized(core) { if (!leidos) { if (j != null) core.setModes(j); leidos = true; aplica(false) } }
            }
            NetBgHome.loadMuted(c) // F-135: sin la app, los bloqueados se leen de lo guardado
        }
    }
    /** El servicio y el modo multitud, según haya modos vivos. */
    private fun aplica(avisa: Boolean): Boolean {
        val has = core.hasModes(); val was = BleService.ccLoc
        BleService.ccLoc = has
        Multitud.shared.concierto = has // F-40: con modo concierto, el modo multitud vigila y sube antes
        if (was != has) main.post {
            val r = try { BleService.live?.foreground(BleService.inCall) } catch (e: Throwable) { null }
            if (avisa) log("Modo concierto ${if (has) "encendido" else "apagado"}: servicio ${r ?: "sin cambio (no está en marcha)"}")
        }
        return has
    }

    /** La app me da sus modos (JSON de concierto.ccNativeModes). */
    fun setModes(c: Context, json: String) {
        init(c)
        val has = synchronized(core) { core.setModes(json); leidos = true; aplica(true) }
        try { if (has) store(ctx!!).write(FILE, json) else store(ctx!!).delete(FILE) } catch (e: Throwable) {}
        if (!has) { stopGps("sin modos"); BleService.ccSetFast(false) }
        primero.cuando("init") { } // lo que esperaba (si no se pudo leer), ahora
    }

    /** La marca de «te busco» (de un camino nativo o reenviada por la app). */
    fun onMark(from: String, cs: String) = primero.cuando("$from|$cs") { marca(from, cs) }
    private fun marca(from: String, cs: String) {
        val r = core.onMark(from, cs) ?: return
        log(if (r == "seek") "$from me está buscando" else "$from dejó de buscarme")
        main.post {
            BleService.ccSetFast(core.active().isNotEmpty()) // con o sin la app: el buscado anuncia más seguido mientras lo buscan
            main.removeCallbacks(fastCheck); if (core.active().isNotEmpty()) main.postDelayed(fastCheck, 60_000L)
            if (r == "seek" && !appVisible) startGps() else if (core.active().isEmpty()) stopGps("terminó la búsqueda")
        }
    }

    /** La app pasa a la vista (manda su JS) o se oculta (si alguien me busca, sigue el nativo). */
    fun visible(v: Boolean) {
        appVisible = v
        if (!v && android.os.Build.VERSION.SDK_INT >= 36) main.post { UwbSesion.cerrar("oculta") } // D-19
        main.post { if (v) stopGps("la app a la vista") else if (core.active().isNotEmpty()) startGps() }
    }

    private fun startGps() {
        val c = ctx ?: return
        if (gpsOn) return
        if (c.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
            c.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            log("Me buscan pero no hay permiso de ubicación: solo la señal Bluetooth", "WARN"); return
        }
        val m = lm ?: (c.getSystemService(Context.LOCATION_SERVICE) as? LocationManager)?.also { lm = it } ?: return
        var any = false
        for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) try {
            if (m.isProviderEnabled(p)) { m.requestLocationUpdates(p, 5000L, 0f, listener, Looper.getMainLooper()); any = true }
        } catch (e: SecurityException) { } catch (e: Throwable) { }
        if (!any) { log("Me buscan pero la ubicación del teléfono está apagada: solo la señal Bluetooth", "WARN"); return }
        gpsOn = true; nBt = 0; nNet = 0; nNone = 0; nFix = 0; sentAny = false; gpsAt = System.currentTimeMillis()
        log("GPS encendido para quien me busca (${if (BleService.fgsState.isNotEmpty()) "servicio: " + BleService.fgsState else "sin servicio"})")
        main.postDelayed(tick, ConciertoCore.LOC_MS)
    }

    private fun stopGps(why: String) {
        if (!gpsOn) return
        gpsOn = false; lastLoc = null
        main.removeCallbacks(tick)
        try { lm?.removeUpdates(listener) } catch (e: Throwable) {}
        log("GPS apagado ($why): ${(System.currentTimeMillis() - gpsAt) / 1000} s encendido, posiciones del GPS $nFix, ubicaciones mandadas por Bluetooth $nBt, por internet $nNet, sin camino $nNone")
    }

    private fun sendLoc(l: Location) {
        val me = core.me()
        if (me.isEmpty()) return
        // F-155: esto corre en el hilo principal: si aún no se saben los bloqueados, se leen en otro y entonces sale
        if (!MutedChats.loaded) { primero.cuando("loc") { main.post { if (gpsOn) sendLoc(l) } }; return }
        // La posición puede ser de hace rato (el repaso repite la última): va con cuándo se tomó, según el reloj que no salta
        val edad = maxOf(0L, (SystemClock.elapsedRealtimeNanos() - l.elapsedRealtimeNanos) / 1_000_000L)
        for ((nx, g, b64) in core.locFor(l.latitude, l.longitude, l.accuracy.toDouble(), System.currentTimeMillis() - edad, edad)) {
            val ccl = "$g.$b64"
            val bt = try { OutboxBle.current?.sendRaw(nx, JSONObject().put("type", "ccl").put("from", me).put("to", nx).put("ccl", ccl).toString()) == true } catch (e: Throwable) { false }
            val net = try { NetBgHome.peek()?.sendCcLoc(nx, ccl) == true } catch (e: Throwable) { false }
            if (bt) nBt++; if (net) nNet++
            if (!bt && !net && nNone++ % 8 == 0) log("Ubicación para $nx sin camino ahora (ni Bluetooth ni internet)", "WARN")
            else if ((bt || net) && !sentAny) { sentAny = true; log("Primera ubicación mandada a $nx (Bluetooth ${if (bt) "sí" else "no"}, internet ${if (net) "sí" else "no"})") }
        }
    }
}

// Los métodos del plugin (NexoBlePlugin): los modos con sus claves, y la marca de «te busco» que leyó la app
internal fun NexoBlePlugin.ccSetModesImpl(call: PluginCall) {
    val j = call.getString("json") ?: "{}"
    if (j.length > 64_000) { call.reject("demasiado grande"); return }
    try { ConciertoNative.setModes(context, j); call.resolve() } catch (e: Throwable) { call.reject(e.message ?: "error") }
}
internal fun NexoBlePlugin.ccMarkImpl(call: PluginCall) {
    ConciertoNative.init(context)
    ConciertoNative.onMark(call.getString("from") ?: "", call.getString("cs") ?: "")
    call.resolve()
}
