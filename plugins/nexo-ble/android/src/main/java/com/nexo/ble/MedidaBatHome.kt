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
    fun queda(k: String, ms: Long) { try { med.queda(k, ms, now()) } catch (e: Throwable) { } }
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
    // F-191 (b): los hilos de este proceso (los demás no se pueden leer) y un tic del reloj del sistema
    private val hilos = MedidaHilos(android.os.Process.myPid())
    private val msTic: Long by lazy { try { 1000L / android.system.Os.sysconf(android.system.OsConstants._SC_CLK_TCK) } catch (e: Throwable) { 10L } }
    private fun hilos(): org.json.JSONObject {
        val ls = java.io.File("/proc/self/task").list()?.mapNotNull { try { java.io.File("/proc/self/task/$it/stat").readText() } catch (e: Exception) { null } } ?: emptyList()
        val o = org.json.JSONObject(); for ((n, ms) in hilos.foto(ls, msTic)) if (ms >= 1000L) o.put(n, ms); return o
    }
    private fun red(): org.json.JSONObject { val o = org.json.JSONObject(); for ((c, v) in CuentaRed.shared.foto()) o.put(c, org.json.JSONArray(v.toList())); TorKeep.trafico()?.let { t -> o.put("tor_red", org.json.JSONArray(listOf(t[0] / CuentaRed.MTU, t[0], t[1] / CuentaRed.MTU, t[1]))) }; return o }
    /** Lo que se manda a usage_power.js. `cpu` es la del proceso principal: la parte web corre en otro proceso y Android no deja leerla. */
    /** `gasto` (F-191 b): también los hilos y la red; leer los hilos cuesta, solo lo pide la muestra de usage_power.js. */
    fun json(ctx: Context, gasto: Boolean = false): org.json.JSONObject {
        try { miraPantalla(ctx) } catch (e: Throwable) { }
        val k = org.json.JSONObject()
        for ((n, v) in med.foto(now())) k.put(n, org.json.JSONArray().put(v[0]).put(v[1]))
        val o = org.json.JSONObject().put("cpu", android.os.Process.getElapsedCpuTime()).put("desp", SystemClock.uptimeMillis()).put("real", now()).put("k", k)
        if (gasto) try { o.put("ini", android.os.Process.getStartElapsedRealtime()).put("hilos", hilos()).put("red", red()).put("antes", CuentaRed.shared.deAntes()).put("lat", org.json.JSONObject(CuentaRed.shared.latido())) } catch (e: Throwable) { } // F-191 (b)
        return o
    }
}
