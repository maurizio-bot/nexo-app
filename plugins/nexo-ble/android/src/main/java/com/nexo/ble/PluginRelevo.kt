package com.nexo.ble

import android.os.Handler
import android.os.Looper
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// F-197: el relevo al volver a la app (la regla, en RelevoVuelta.kt). Uno por proceso, como la escucha (NetBgHome)
private val relevoHilo = Handler(Looper.getMainLooper())
private val relevo = RelevoVuelta({ ms, f -> relevoHilo.postDelayed({ f() }, ms) }, ::paraEscucha, { NexoBlePlugin.live?.avisaApp() })

private fun paraEscucha() {
    try { NexoBlePlugin.netBgShared?.stop() } catch (e: Exception) { }
    NexoBlePlugin.live?.wifiLockHold(false) // la app vuelve a encargarse: suelta la Wi-Fi
}

// F-212: qué oye el teléfono (NetBgEscucha.kt), para que con la app detrás no escuchen los relés los dos. Se arma al mandar, en el hilo principal: así
// el último aviso lleva siempre lo último
private fun NexoBlePlugin.escuchaDice(): JSObject {
    val n = NexoBlePlugin.netBgShared; val l = n?.escucha?.listos() ?: emptyList()
    return JSObject().put("corre", n?.running == true).put("listos", l.size).put("urls", JSArray(l)).put("llamada", BleService.inCall)
}
internal fun escuchaCambio() { relevoHilo.post { NexoBlePlugin.live?.let { it.notifyListeners("onNetBgEscucha", it.escuchaDice()) } } }
internal fun escuchaToca() { relevoHilo.post { NexoBlePlugin.live?.let { if (it.appInBackground) it.notifyListeners("onNetBgEscucha", it.escuchaDice().put("toca", true)) } } } // F-274
internal fun escuchaGuardo() { relevoHilo.post { NexoBlePlugin.live?.let { if (it.appInBackground) it.avisaApp() } } }
internal fun NexoBlePlugin.netBgEscuchaImpl(call: PluginCall) {
    call.getArray("vale")?.let { a -> NexoBlePlugin.netBgShared?.vale((0 until a.length()).map { a.optString(it) }); return call.resolve(escuchaDice()) } // F-266: los que la app sigue oyendo
    NexoBlePlugin.netBgShared?.let { it.escucha.suelta = call.getBoolean("suelta", false) == true && it.running && appInBackground }
    val f = JSObject(); NexoBlePlugin.netBgShared?.faltan()?.forEach { (u, por) -> f.put(u, por) } // F-226: solo para el diagnóstico
    call.resolve(escuchaDice().put("faltan", f))
}

/** Un sobre de la app, ya cerrado y firmado, por las conexiones del teléfono (NetBgSalida). ok = un relé lo aceptó. */
internal fun NexoBlePlugin.netBgPublicaImpl(call: PluginCall) {
    fun di(ok: Boolean) = call.resolve(JSObject().put("ok", ok))
    val n = NexoBlePlugin.netBgShared; val ev = try { org.json.JSONObject(call.getString("ev") ?: "") } catch (e: Exception) { null }
    if (n == null || ev == null || !appInBackground) return di(false)
    try { n.publicaDeLaApp((call.getString("nx") ?: "").lowercase(), ev, ::di) } catch (e: Exception) { di(false) }
}

private fun NexoBlePlugin.avisaApp() = notifyListeners("onNetBgNuevo", JSObject())

internal fun NexoBlePlugin.relevoAlVolver() {
    val n = NexoBlePlugin.netBgShared; n?.escucha?.suelta = false
    if (n == null || !n.running || BleService.inCall || closedMode) { relevo.olvida(); paraEscucha(); wifiLockHold(false); return }
    n.relevo = true; relevo.pide()
}
internal fun NexoBlePlugin.relevoSeOculta() { relevo.seOculta(BleService.inCall); NexoBlePlugin.netBgShared?.relevo = false }
internal fun NexoBlePlugin.relevoOyo(avisa: () -> Unit): Boolean = !appInBackground && relevo.oyo(avisa)
internal fun relevoRecoge() = relevo.recogio()
internal fun NexoBlePlugin.netBgSueltaImpl(call: PluginCall) {
    // Se cruzó con otra salida de la app: la escucha se queda
    val seguia = !appInBackground && relevo.suelta()
    call.resolve(JSObject().put("seguia", seguia))
}
