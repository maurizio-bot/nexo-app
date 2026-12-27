package com.nexo.ble

import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.ranging.RangingCapabilities
import android.ranging.RangingData
import android.ranging.RangingDevice
import android.ranging.RangingManager
import android.ranging.RangingMeasurement
import android.ranging.RangingPreference
import android.ranging.RangingSession
import android.ranging.SessionConfig
import android.ranging.raw.RawInitiatorRangingConfig
import android.ranging.raw.RawRangingDevice
import android.ranging.raw.RawResponderRangingConfig
import android.ranging.uwb.UwbAddress
import android.ranging.uwb.UwbComplexChannel
import android.ranging.uwb.UwbRangingParams
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.util.concurrent.atomic.AtomicBoolean

/**
 * D-19: distancia y dirección por UWB para los últimos metros del modo concierto. Encendido (dueño 27-12) en la APK de
 * GitHub; la de la tienda va sin el permiso RANGING y contesta «no_tiene». Lo lleva src/ui/uwb_cerca.js. Usa la API que trae Android 16 (sin bibliotecas nuevas). Una sesión como
 * mucho, solo con la app a la vista, al ritmo lento (una medida cada 600 ms); se apaga sola si no hay nadie. Todo en el hilo principal.
 */
internal fun NexoBlePlugin.uwbImpl(call: PluginCall) {
    val c = context
    if (Build.VERSION.SDK_INT < 36 || !c.packageManager.hasSystemFeature("android.hardware.uwb")) { call.resolve(JSObject().put("ok", false).put("why", "no_tiene")); return }
    if (c.checkSelfPermission("android.permission.RANGING") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
        // solo se pregunta al entrar al modo (op «permiso»), y solo si esta versión lo lleva: la de la tienda no
        val lleva = try { c.packageManager.getPackageInfo(c.packageName, android.content.pm.PackageManager.GET_PERMISSIONS).requestedPermissions?.contains("android.permission.RANGING") == true } catch (e: Exception) { false }
        if (lleva && call.getString("op") == "permiso") mainHandler.post { try { uwbPedir(call) } catch (e: Exception) { call.resolve(JSObject().put("ok", false).put("why", "error")) } }
        else call.resolve(JSObject().put("ok", false).put("why", if (lleva) "permiso" else "no_tiene"))
        return
    }
    if (call.getString("op") == "permiso") { call.resolve(JSObject().put("ok", true)); return }
    mainHandler.post {
        try {
            when (call.getString("op")) {
                "puede" -> UwbSesion.puede(c, call)
                "abrir" -> UwbSesion.abrir(c, call) { notifyListeners("onUwb", it) }
                "cerrar" -> { UwbSesion.cerrar("app", call.getInt("s")); call.resolve(JSObject().put("ok", true)) }
                else -> call.reject("operación desconocida", "UWB_OP")
            }
        } catch (e: Exception) { UwbSesion.cerrar("error"); call.resolve(JSObject().put("ok", false).put("why", "error")) } // sin el texto: podría llevar los datos de la sesión
    }
}

/** Lo que contestó la persona; si dijo que no, la búsqueda sigue como siempre, sin insistir. */
internal fun NexoBlePlugin.uwbPermisoImpl(call: PluginCall) {
    val si = context.checkSelfPermission("android.permission.RANGING") == android.content.pm.PackageManager.PERMISSION_GRANTED
    call.resolve(JSObject().put("ok", si).put("why", if (si) "" else "permiso"))
}

@android.annotation.TargetApi(36)
internal object UwbSesion {
    private val main = Handler(Looper.getMainLooper())
    private class Viva(val id: Int, val ritmo: UwbCore.Ritmo, val avisa: (JSObject) -> Unit) { var ses: RangingSession? = null }
    private var viva: Viva? = null

    fun puede(c: Context, call: PluginCall) {
        val no = { why: String -> call.resolve(JSObject().put("ok", false).put("why", why)) }
        val m = c.getSystemService(RangingManager::class.java) ?: return no("no_tiene")
        val dicho = AtomicBoolean(false)
        val cb = object : RangingManager.RangingCapabilitiesCallback {
            override fun onRangingCapabilities(k: RangingCapabilities) {
                if (!dicho.compareAndSet(false, true)) return
                main.post { try { m.unregisterCapabilitiesCallback(this) } catch (e: Exception) {} }
                val u = k.uwbCapabilities
                if (k.technologyAvailability[RangingManager.UWB] != RangingCapabilities.ENABLED || u == null) return no("apagado")
                if (UwbCore.CONFIG !in u.supportedConfigIds || !u.isDistanceMeasurementSupported) return no("no_tiene")
                call.resolve(JSObject().put("ok", true).put("c", JSArray(u.supportedChannels)).put("q", JSArray(u.supportedPreambleIndexes)).put("az", u.isAzimuthalAngleSupported))
            }
        }
        m.registerCapabilitiesCallback(c.mainExecutor, cb)
        main.postDelayed({ if (dicho.compareAndSet(false, true)) { try { m.unregisterCapabilitiesCallback(cb) } catch (e: Exception) {}; no("no_contesta") } }, 3000)
    }

    fun abrir(c: Context, call: PluginCall, avisa: (JSObject) -> Unit) {
        val no = { why: String -> call.resolve(JSObject().put("ok", false).put("why", why)) }
        val p = UwbCore.pedido(call.data) ?: return no("datos")
        if (!ConciertoNative.appVisible) return no("oculta")
        val m = c.getSystemService(RangingManager::class.java) ?: return no("no_tiene")
        cerrar("otra")
        val v = Viva(p.sesion, UwbCore.Ritmo(SystemClock.elapsedRealtime()), avisa)
        val ses = m.createRangingSession(c.mainExecutor, Oye(v)) ?: return no("no_tiene")
        v.ses = ses; viva = v
        val uwb = UwbRangingParams.Builder(p.sesion, UwbCore.CONFIG, UwbAddress.fromBytes(p.mia), UwbAddress.fromBytes(p.suya))
            .setSessionKeyInfo(p.clave).setRangingUpdateRate(RawRangingDevice.UPDATE_RATE_INFREQUENT)
            .setComplexChannel(UwbComplexChannel.Builder().setChannel(p.canal).setPreambleIndex(p.preambulo).build()).build()
        val otro = RawRangingDevice.Builder().setRangingDevice(RangingDevice.Builder().build()).setUwbRangingParams(uwb).build()
        val pref = if (p.inicia) RangingPreference.Builder(RangingPreference.DEVICE_ROLE_INITIATOR, RawInitiatorRangingConfig.Builder().addRawRangingDevice(otro).build())
            else RangingPreference.Builder(RangingPreference.DEVICE_ROLE_RESPONDER, RawResponderRangingConfig.Builder().setRawRangingDevice(otro).build())
        ses.start(pref.setSessionConfig(SessionConfig.Builder().setAngleOfArrivalNeeded(call.getBoolean("az", false) == true).build()).build())
        main.postDelayed(object : Runnable {
            override fun run() {
                if (viva !== v) return
                val why = v.ritmo.apagar(SystemClock.elapsedRealtime())
                if (why != null) cerrar(why) else main.postDelayed(this, 5000)
            }
        }, 5000)
        call.resolve(JSObject().put("ok", true))
    }

    /** Apaga la radio y lo dice a la app. Con `id`, solo si es esa sesión (un cierre viejo no apaga la nueva). */
    fun cerrar(why: String, id: Int? = null) {
        val v = viva ?: return
        if (id != null && id != v.id) return
        viva = null
        try { v.ses?.close() } catch (e: Exception) {}
        v.avisa(JSObject().put("s", v.id).put("fin", why))
    }

    private class Oye(val v: Viva) : RangingSession.Callback {
        override fun onOpened() {}
        override fun onOpenFailed(reason: Int) = fin("no_abre_$reason")
        override fun onStarted(peer: RangingDevice, technology: Int) {}
        override fun onStopped(peer: RangingDevice, technology: Int) {}
        override fun onClosed(reason: Int) = fin("cerrada_$reason")
        private fun fin(why: String) { if (viva === v) cerrar(why) }
        override fun onResults(peer: RangingDevice, data: RangingData) {
            val m = data.distance?.measurement ?: return
            if (viva !== v || !v.ritmo.medida(SystemClock.elapsedRealtime())) return
            val o = JSObject().put("s", v.id).put("m", m)
            // sin ángulo de fiar, solo la distancia: una flecha equivocada es peor que ninguna
            data.azimuth?.let { if (it.confidence != RangingMeasurement.CONFIDENCE_LOW) o.put("az", it.measurement) }
            v.avisa(o)
        }
    }
}
