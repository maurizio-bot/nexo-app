package com.nexo.ble

import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

/**
 * F-210 (26-12), medida de la videollamada (src/ui/call_chip.js): mientras se ve, la ventana pide 60 Hz por turnos de 2 min para comparar el gasto.
 * Solo es una preferencia de ESTA ventana: fuera de Nexbeat no cambia nada, y se suelta (hz = 0) al minimizar, al salir o al colgar; por si la página
 * no llega a pedirlo, callScreen(false) también la suelta. Responde { ok, por }: por = la razón cuando el teléfono no puede.
 */
internal fun NexoBlePlugin.callHzImpl(call: PluginCall) {
    val quiero = call.getInt("hz", 0) ?: 0
    val act = activity ?: run { call.resolve(JSObject().put("ok", false).put("por", "sin ventana")); return }
    act.runOnUiThread {
        val out = JSObject()
        try {
            if (quiero <= 0) { sueltaHz(act); out.put("ok", true) }
            else {
                @Suppress("DEPRECATION")
                val d = act.windowManager.defaultDisplay
                val modos = d.supportedModes.map { PantallaPlan.Modo(it.physicalWidth, it.physicalHeight, it.refreshRate) }
                val m = d.mode; val actual = PantallaPlan.Modo(m.physicalWidth, m.physicalHeight, m.refreshRate)
                val hz = PantallaPlan.elige(modos, actual, quiero)
                val por = when { !BleService.inCall -> "sin llamada"; hz == null -> "no tiene $quiero Hz"; !PantallaPlan.masRapida(modos, actual, quiero) -> "su pantalla ya va siempre a $quiero Hz"; else -> "" }
                if (por.isEmpty() && hz != null) { val lp = act.window.attributes; lp.preferredRefreshRate = hz; act.window.attributes = lp; out.put("ok", true) }
                else out.put("ok", false).put("por", por)
            }
        } catch (e: Exception) { Log.w("NexoBLE", "Pantalla en videollamada: ${e.message}"); out.put("ok", false).put("por", e.javaClass.simpleName) }
        call.resolve(out)
    }
}

/** La ventana vuelve a la velocidad de siempre (en el hilo de la pantalla). */
internal fun sueltaHz(act: android.app.Activity) {
    val lp = act.window.attributes
    if (lp.preferredRefreshRate != 0f) { lp.preferredRefreshRate = 0f; act.window.attributes = lp }
}

/** Los Hz a los que va ahora la pantalla; 0 si no se sabe. */
internal fun NexoBlePlugin.hzAhora(): Double = try {
    @Suppress("DEPRECATION")
    Math.round((activity?.windowManager?.defaultDisplay?.refreshRate ?: 0f) * 10) / 10.0
} catch (e: Throwable) { 0.0 }
