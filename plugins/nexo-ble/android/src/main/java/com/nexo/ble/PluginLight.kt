package com.nexo.ble

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

/**
 * Modo sol (dueño 01-12: «bajo el sol directo la pantalla se ve muy oscura»): el sensor de luz del teléfono (lux) para que la app pase
 * a colores claros al sol (src/ui/modo_sol.js decide, con margen para no parpadear). Solo con la app A LA VISTA y en «Automático»:
 * la app lo pide (`lightSensor {on}`), se suelta al pasar a segundo plano y vuelve al regresar si seguía pedido. Barato: el sensor de
 * luz es de los que menos gastan, y se manda a la app como mucho una lectura por segundo (o al cambiar > 25 %).
 */
internal object LightSensor {
    @Volatile var wanted = false
    var listener: SensorEventListener? = null
    var sm: SensorManager? = null
    private var lastAt = 0L
    private var lastLux = -1f
    @Synchronized fun shouldSend(lux: Float, now: Long): Boolean {
        val big = lastLux < 0f || Math.abs(lux - lastLux) > maxOf(50f, lastLux * 0.25f)
        if (lastAt > 0L && now - lastAt < 1_000L) return false   // como mucho una por segundo
        if (!big && now - lastAt < 5_000L) return false          // sin cambio grande, una cada 5 s (para que la app sepa que sigue)
        lastAt = now; lastLux = lux
        return true
    }
    @Synchronized fun reset() { lastAt = 0L; lastLux = -1f }
}

internal fun NexoBlePlugin.lightAvailable(): Boolean = try {
    (context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager)?.getDefaultSensor(Sensor.TYPE_LIGHT) != null
} catch (e: Throwable) { false }

internal fun NexoBlePlugin.lightSensorImpl(call: PluginCall) {
    val on = call.getBoolean("on") ?: false
    LightSensor.wanted = on
    if (on) lightStart() else lightStop()
    call.resolve(JSObject().put("available", lightAvailable()))
}

internal fun NexoBlePlugin.lightStart() {
    if (LightSensor.listener != null) return
    try {
        val sm = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return
        val s = sm.getDefaultSensor(Sensor.TYPE_LIGHT) ?: return
        LightSensor.reset()
        val l = object : SensorEventListener {
            override fun onSensorChanged(e: SensorEvent) {
                val lux = if (e.values.isNotEmpty()) e.values[0] else return
                if (LightSensor.shouldSend(lux, SystemClock.elapsedRealtime())) {
                    try { notifyListeners("onAmbientLight", JSObject().put("lux", lux.toInt())) } catch (x: Throwable) { }
                }
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) { }
        }
        LightSensor.listener = l; LightSensor.sm = sm
        sm.registerListener(l, s, SensorManager.SENSOR_DELAY_NORMAL)
    } catch (e: Throwable) { }
}

internal fun NexoBlePlugin.lightStop() {
    try { LightSensor.listener?.let { LightSensor.sm?.unregisterListener(it) } } catch (e: Throwable) { }
    LightSensor.listener = null
}

/** Al pasar a segundo plano se suelta (no se lee luz con la app oculta); al volver, se retoma si la app lo seguía pidiendo. */
internal fun NexoBlePlugin.lightPause() = lightStop()
internal fun NexoBlePlugin.lightResume() { if (LightSensor.wanted) lightStart() }
