package com.nexo.ble

import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod

// VERSIÓN DE TIENDA (bundleRelease): sin actualizador propio y sin instalar paquetes; se actualiza por Google Play. La APK de pruebas compila
// src/debug/…/PluginActualizador.kt, que sí los lleva. Lo vigila tests/sim/updater_tienda.js.
// D-20: y «Apoya a Nexbeat» (cobro de Google Play), que solo existe aquí: la APK de pruebas no lleva ni el código ni la biblioteca.
abstract class PluginActualizador : Plugin() {
    @PluginMethod fun apoyo(call: PluginCall) = (this as NexoBlePlugin).apoyoImpl(call)
}

@Suppress("UNUSED_PARAMETER")
internal fun NexoBlePlugin.toqueActualizar(intent: Intent) {}

/** Una APK recibida no se abre nunca con el instalador (la pantalla ya lo explica: file_card.js «store_apk»). */
internal fun NexoBlePlugin.frenaApk(call: PluginCall): Boolean {
    call.resolve(JSObject().put("opened", false).put("reason", "store_apk"))
    return true
}
