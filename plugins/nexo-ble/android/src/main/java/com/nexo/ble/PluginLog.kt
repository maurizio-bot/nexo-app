package com.nexo.ble

import android.app.ActivityManager
import android.content.Context
import android.net.wifi.WifiManager
import android.os.Build
import android.util.Log
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.io.File
import com.nexo.ble.NexoBlePlugin.Companion.nativeLogShared
import com.nexo.ble.NexoBlePlugin.Companion.NATIVE_LOG_FILE

// Registros y diagnóstico: errores de Bluetooth, registro nativo (NativeLog), energía y estado de batería.
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

internal fun NexoBlePlugin.btErr(kind: String, message: String) {
    val now = System.currentTimeMillis()
    if (now - (btErrLast[kind] ?: 0L) < 5000) { Log.w("NEXO_REM", "[WARN][SEND] $message"); return }
    btErrLast[kind] = now
    remLog("WARN", "BT_ERR", message)
}
// Ronda 2785 (#87): registro nativo persistente (NativeLog.kt). Compartido por el proceso: lo usan el plugin y la
// escucha de internet (NetBg), también con la app cerrada (cuando el WebView —y diag.js— ya no existe).
internal fun NexoBlePlugin.nlog(): NativeLog? {
    val ctx = appCtx ?: return null
    return nativeLogShared ?: synchronized(NexoBlePlugin::class.java) {
        nativeLogShared ?: NativeLog(File(ctx.filesDir, NATIVE_LOG_FILE)).also { nativeLogShared = it }
    }
}
internal fun NexoBlePlugin.remLog(level: String, tag: String, message: String) {
    Log.i("NEXO_REM", "[$level][$tag] $message")
    // A disco (persiste con la app cerrada); no el detalle por trozo (ese va solo a logcat, no pasa por remLog)
    try { nlog()?.add(level, tag, message) } catch (e: Exception) { }
    if (tag !in remLogToJs) return
    try {
        notifyListeners("onRemLog", JSObject()
            .put("level", level)
            .put("tag", tag)
            .put("message", message)
            .put("timestamp", System.currentTimeMillis())
        )
    } catch (e: Exception) { }
}

// Ronda 2772: estado de energía para el diagnóstico (lo que puede impedir recibir con la pantalla apagada)
internal fun NexoBlePlugin.energyLog(why: String) {
    try {
        val ctx = appCtx ?: return
        val pm = ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        val sb = StringBuilder("$why: segundo plano permitido ").append(if (pm.isIgnoringBatteryOptimizations(ctx.packageName)) "sí" else "NO")
            .append(", reposo del sistema ").append(if (pm.isDeviceIdleMode) "sí" else "no")
        if (Build.VERSION.SDK_INT >= 28) {
            val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
            val b = (ctx.getSystemService(Context.USAGE_STATS_SERVICE) as android.app.usage.UsageStatsManager).appStandbyBucket
            sb.append(", restringida por el sistema ").append(if (am.isBackgroundRestricted) "SÍ" else "no")
                .append(", grupo ").append(when (b) { 5 -> "exenta"; 10 -> "activa"; 20 -> "de uso"; 30 -> "frecuente"; 40 -> "rara"; 45 -> "RESTRINGIDA"; else -> "$b" })
        }
        sb.append(", despertares por mensajes ").append(rxWakes).append(", fabricante ").append(Build.MANUFACTURER)
        remLog("INFO", "ENERGIA", sb.toString())
    } catch (e: Exception) { }
}

// Ronda 2785 (#87): registro nativo persistente (NativeLog.kt) para el diagnóstico. Aparte de loadFromFile porque
// ese pasa por el cifrado en reposo (AtRestStore) y este se escribe en claro —append desde varios hilos, también con
// la app cerrada o bloqueada—. Solo metadatos (nunca el contenido de un mensaje). Al abrir la app, diag.js lo mete en
// Perfil → Copiar diagnóstico para ver qué hizo el nativo mientras la app estaba cerrada.
internal fun NexoBlePlugin.readNativeLogImpl(call: PluginCall) {
    try {
        val log = nlog()
        val content = log?.read() ?: ""
        if (call.getData().optBoolean("clear", false)) log?.clear()
        val r = JSObject().put("content", content)
        try { r.put("almacen", almacenTotales()) } catch (e: Exception) { /* sin dato: el diagnóstico lo dice */ }
        try { r.put("medida", MedidaRed.texto()); r.put("recibe", RecibeQue.texto()); r.put("libro", LibroRedHome.texto()) } catch (e: Exception) { }
        call.resolve(r)
    } catch (e: Exception) { call.resolve(JSObject().put("content", "")) }
}

// 3315: ¿hay batería para que el NATIVO haga de puente con la app dormida? La misma regla que canRelay de la app (ble_relay.js):
// cargando siempre; si no, ≥ 15 % (≥ 30 % en ahorro de energía). Sin dato de batería no se bloquea.
internal fun relayPowerOk(ctx: Context): Boolean = try {
    val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as android.os.BatteryManager
    val level = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY)
    val save = (ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager).isPowerSaveMode
    bm.isCharging || level < 0 || level > 100 || level >= (if (save) 30 else 15)
} catch (e: Throwable) { true }

// Jump: nivel de batería, si está cargando y si está en ahorro de energía (con poca batería el
// teléfono deja de hacer de puente para otros)
internal fun NexoBlePlugin.getPowerStatusImpl(call: PluginCall) {
    try {
        val bm = context.getSystemService(Context.BATTERY_SERVICE) as android.os.BatteryManager
        // F-210 (medida del vídeo por formato, call_chip.js: cada 10 s como mucho en videollamada): solo corriente, temperatura, si carga y los Hz de la pantalla
        if (call.getBoolean("corriente", false) == true) {
            val st = try { context.registerReceiver(null, android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED)) } catch (e: Throwable) { null }
            val o = JSObject().put("charging", bm.isCharging || (st?.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0)
            val ua = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CURRENT_NOW)
            if (ua != Int.MIN_VALUE) o.put("ua", ua)
            val t = st?.getIntExtra(android.os.BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
            if (t > -500 && t < 1500) o.put("temp", t / 10.0)
            o.put("hz", hzAhora())
            call.resolve(o); return
        }
        val level = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY)
        val charging = bm.isCharging
        val pm = context.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        val out = JSObject().put("level", level).put("charging", charging).put("powerSave", pm.isPowerSaveMode)
        // 3020 (diagnóstico más claro, dueño 12-11): Doze, pantalla, optimización de batería, red activa y punto de acceso.
        // Cada dato por separado: si uno falla en algún modelo, los demás siguen.
        // 3256 (dueño 20-11: «el diagnóstico debe medir la temperatura y los tiempos él solo»): temperatura de la batería (°C, con un decimal;
        // Android la da en décimas) y estado térmico del teléfono (API 29+: 0 normal … 6 apagado). Cada dato por separado.
        try {
            val st = context.registerReceiver(null, android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED))
            val t = st?.getIntExtra(android.os.BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
            if (t != Int.MIN_VALUE && t > -500 && t < 1500) out.put("temp", t / 10.0)
        } catch (e: Throwable) {}
        try { if (android.os.Build.VERSION.SDK_INT >= 29) out.put("thermal", pm.currentThermalStatus) } catch (e: Throwable) {}
        // D2 (13-12): contador de carga en µAh (más fino que el %, como Battery Historian); la app decide si creerle (usage_power.js)
        try { val cc = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER); if (cc > 0) out.put("cc", cc) } catch (e: Throwable) {}
        try { call.getObject("web")?.let { w -> LibroRed.shared.web(w.keys().asSequence().mapNotNull { k -> w.optJSONArray(k)?.let { a -> k to longArrayOf(a.optLong(0), a.optLong(1)) } }.toMap()) } } catch (e: Throwable) {} // LibroRed
        try { out.put("med", MedidaBatHome.json(context, call.getBoolean("gasto", false) == true)) } catch (e: Throwable) {} // F-32: qué tiene tomado Nexbeat (candados, Wi-Fi, escaneo) y su procesador
        try { out.put("idle", pm.isDeviceIdleMode) } catch (e: Exception) {}
        try { out.put("interactive", pm.isInteractive) } catch (e: Exception) {}
        try { out.put("ignoringOpt", pm.isIgnoringBatteryOptimizations(context.packageName)) } catch (e: Exception) {}
        try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            val net = when {
                caps == null -> "ninguna"
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) -> "datos móviles"
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN) -> "VPN"
                else -> "otra"
            }
            out.put("net", net)
            // 29-11 (dueño: diagnóstico completo, «tipo de red e intensidad de señal»): lo que Android da sin permisos nuevos. Cada dato por separado.
            try { if (caps != null) out.put("down", caps.linkDownstreamBandwidthKbps).put("up", caps.linkUpstreamBandwidthKbps) } catch (e: Throwable) {}
            try { if (caps != null && android.os.Build.VERSION.SDK_INT >= 29) { val ss = caps.signalStrength; if (ss != Int.MIN_VALUE) out.put("sig", ss) } } catch (e: Throwable) {}
        } catch (e: Exception) {}
        // 29-11: barras de la señal del móvil (0–4), sin permisos (API 28+)
        try {
            if (android.os.Build.VERSION.SDK_INT >= 28) {
                val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as android.telephony.TelephonyManager
                val lv = tm.signalStrength?.level
                if (lv != null) out.put("cell", lv)
            }
        } catch (e: Throwable) {}
        // F-102: 2G/3G/4G/5G (solo con datos móviles) y la gama del teléfono, sin permisos nuevos
        try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
            @Suppress("DEPRECATION") val ni = cm.activeNetworkInfo
            @Suppress("DEPRECATION") if (ni != null && ni.type == android.net.ConnectivityManager.TYPE_MOBILE) { val g = TelInfo.gen(ni.subtype); if (g.isNotEmpty()) out.put("gen", g) }
        } catch (e: Throwable) {}
        try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo(); am.getMemoryInfo(mi)
            val us = telVelocidad()
            out.put("gama", TelInfo.gama(am.isLowRamDevice, mi.totalMem, us)).put("us", us).put("ram", mi.totalMem).put("cpu", Runtime.getRuntime().availableProcessors())
        } catch (e: Throwable) {}
        // 3120: bytes que NEXO recibió y mandó desde que se encendió el teléfono (cuenta de Android de la propia app; el JS
        // resta entre muestras para los datos del día). -1 = el teléfono no lo da.
        try {
            val uid = android.os.Process.myUid()
            val rx = android.net.TrafficStats.getUidRxBytes(uid); val tx = android.net.TrafficStats.getUidTxBytes(uid)
            if (rx >= 0 && tx >= 0) out.put("rx", rx).put("tx", tx)
            val prx = android.net.TrafficStats.getUidRxPackets(uid); val ptx = android.net.TrafficStats.getUidTxPackets(uid) // F-191 (b)
            if (prx >= 0 && ptx >= 0) out.put("prx", prx).put("ptx", ptx)
        } catch (e: Throwable) {}
        try {
            val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as android.net.wifi.WifiManager
            val m = wm.javaClass.getDeclaredMethod("isWifiApEnabled")
            m.isAccessible = true
            out.put("hotspot", m.invoke(wm) as Boolean)
        } catch (e: Throwable) {}
        call.resolve(out)
    } catch (e: Exception) {
        call.reject("Estado de batería no disponible: ${e.message}")
    }
}

// 3120: cierres de la app de los últimos 7 días con su motivo (Android 11+), el hilo principal de un ANR y los fallos guardados
// por CrashLog. Lo pide el diagnóstico una vez al arrancar (los cierres solo cambian cuando el proceso muere).
internal fun NexoBlePlugin.getExitReasonsImpl(call: PluginCall) {
    val out = JSObject()
    val arr = JSArray()
    out.put("sdk", Build.VERSION.SDK_INT)
    try {
        if (Build.VERSION.SDK_INT >= 30) {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val since = System.currentTimeMillis() - 7L * 24 * 3600 * 1000
            for (e in am.getHistoricalProcessExitReasons(context.packageName, 0, 20)) {
                if (e.timestamp < since) continue
                val o = JSObject().put("t", e.timestamp).put("reason", e.reason).put("label", ExitReasons.labelDesc(e.reason, e.description))
                    .put("problem", ExitReasons.isProblem(e.reason))
                    .put("fg", e.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND)
                    .put("pssKb", e.pss).put("rssKb", e.rss)
                if (!e.description.isNullOrBlank()) o.put("desc", ExitReasons.clip(e.description, 200))
                if (e.reason == ExitReasons.CRASH_NATIVE && Build.VERSION.SDK_INT >= 31) {   // 3232: pistas del fallo nativo
                    try { e.traceInputStream?.use { ins ->
                        val bytes = ins.readBytes()
                        // dueño 23-11: primero qué hilo cayó y el mensaje del abort (tombstone), luego las pistas de siempre
                        val h = listOf(ExitReasons.tombstoneSummary(bytes), ExitReasons.nativeHints(bytes)).filter { it.isNotBlank() }.joinToString("\n")
                        if (h.isNotBlank()) o.put("trace", h)
                    } } catch (t: Throwable) {}
                }
                if (e.reason == ExitReasons.ANR) {
                    try {
                        e.traceInputStream?.use { ins ->
                            val buf = CharArray(200000)
                            val n = ins.bufferedReader().read(buf)
                            if (n > 0) o.put("trace", ExitReasons.anrMain(String(buf, 0, n)))
                        }
                    } catch (t: Throwable) {}
                }
                arr.put(o)
            }
        }
    } catch (e: Throwable) {
        out.put("error", ExitReasons.clip(e.message, 120))
    }
    out.put("exits", arr)
    try { val f = File(context.filesDir, ExitReasons.FILE); AtRestStore.ensurePlain(f); if (f.exists()) out.put("crashes", f.readText().take(ExitReasons.MAX_FILE_CHARS)) } catch (e: Throwable) {}
    try { out.put("maxMemMb", Runtime.getRuntime().maxMemory() / 1048576) } catch (e: Throwable) {}
    call.resolve(out)
}

// F-257: la velocidad de este teléfono, medida una vez por versión de la app (se queda la mejor: con ahorro de batería o calor sale peor de lo
// que es). 0 mientras no se haya medido: se mide aparte, en un hilo, y la siguiente lectura ya la trae.
private val telMidiendo = java.util.concurrent.atomic.AtomicBoolean(false)
internal fun NexoBlePlugin.telVelocidad(): Long {
    val sp = context.getSharedPreferences("nexo_tel", Context.MODE_PRIVATE)
    val us = sp.getLong("us", 0L)
    val v = try { @Suppress("DEPRECATION") context.packageManager.getPackageInfo(context.packageName, 0).versionCode } catch (e: Exception) { 0 }
    if ((us <= 0L || sp.getInt("us_v", -1) != v) && telMidiendo.compareAndSet(false, true)) Thread({
        try { val n = TelInfo.mideUs(); sp.edit().putLong("us", if (us > 0L) minOf(us, n) else n).putInt("us_v", v).apply() } catch (e: Throwable) {} finally { telMidiendo.set(false) }
    }, "nexo-velocidad").apply { isDaemon = true }.start()
    return us
}
