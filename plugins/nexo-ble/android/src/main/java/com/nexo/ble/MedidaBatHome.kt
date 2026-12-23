package com.nexo.ble

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import android.os.SystemClock

/** F-32: MedidaBat con el reloj y la pantalla de verdad. Nunca lanza: medir no puede romper lo medido. */
internal object MedidaBatHome {
    private val med get() = MedidaBat.shared
    private fun now() = SystemClock.elapsedRealtime()
    private var pantalla: BroadcastReceiver? = null

    fun candado(k: String, ms: Long, aparte: Boolean = false) { try { med.candado(k, ms, now(), aparte) } catch (e: Throwable) { } }
    fun suelta(k: String) { try { med.suelta(k, now()) } catch (e: Throwable) { } }
    fun marca(k: String, on: Boolean) { try { med.marca(k, on, now()) } catch (e: Throwable) { } }
    /** El escaneo en marcha y su modo; null = parado. */
    fun escaneo(modo: Int?) { marca("esc_rapido", modo == BlePerfil.LOW_LATENCY); marca("esc_normal", modo == BlePerfil.BALANCED) }

    /** La pantalla del teléfono (con cualquier app): se apunta la primera vez que se pide la medida y dura lo que el proceso. */
    @Synchronized private fun miraPantalla(ctx: Context) {
        if (pantalla != null) return
        val app = ctx.applicationContext
        val r = object : BroadcastReceiver() { override fun onReceive(c: Context?, i: Intent?) { marca("pantalla", i?.action == Intent.ACTION_SCREEN_ON) } }
        app.registerReceiver(r, IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_SCREEN_OFF) }) // solo del sistema: no hace falta exportarlo
        pantalla = r
        marca("pantalla", (app.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive)
    }
    /** Lo que se manda a usage_power.js. `cpu` es la del proceso principal: la parte web corre en otro proceso y Android no deja leerla. */
    fun json(ctx: Context): org.json.JSONObject {
        try { miraPantalla(ctx) } catch (e: Throwable) { }
        val k = org.json.JSONObject()
        for ((n, v) in med.foto(now())) k.put(n, org.json.JSONArray().put(v[0]).put(v[1]))
        return org.json.JSONObject().put("cpu", android.os.Process.getElapsedCpuTime()).put("desp", SystemClock.uptimeMillis()).put("real", now()).put("k", k)
    }
}
