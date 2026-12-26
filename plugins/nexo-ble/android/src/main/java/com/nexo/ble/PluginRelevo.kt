package com.nexo.ble

import android.os.Handler
import android.os.Looper
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// F-197: el relevo al volver a la app (la regla, en RelevoVuelta.kt). Uno por proceso, como la escucha (NetBgHome)
private val relevoHilo = Handler(Looper.getMainLooper())
private val relevo = RelevoVuelta({ ms, f -> relevoHilo.postDelayed({ f() }, ms) }, ::paraEscucha, { NexoBlePlugin.live?.avisaApp() })

private fun paraEscucha() {
    try { NexoBlePlugin.netBgShared?.stop() } catch (e: Exception) { }
    NexoBlePlugin.live?.wifiLockHold(false) // la app vuelve a encargarse: suelta la Wi-Fi
}
private fun NexoBlePlugin.avisaApp() = notifyListeners("onNetBgNuevo", JSObject())

internal fun NexoBlePlugin.relevoAlVolver() {
    val n = NexoBlePlugin.netBgShared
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
