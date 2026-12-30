package com.nexo.ble

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** LibroRed con el reloj, la red y las cuentas de Android. Nunca lanza: medir no puede romper lo medido. */
internal object LibroRedHome {
    @Volatile private var app: Context? = null
    private fun archivo(c: Context) = File(c.filesDir, "nexo_diag_libro.json")
    fun arranca(c: Context) { val a = c.applicationContext ?: c; if (app != null) return; try { archivo(a).takeIf { it.exists() && it.length() < 500_000 }?.let { LibroRed.shared.carga(it.readText()) } } catch (e: Throwable) { }; app = a; vuelta() }
    /** Una vuelta: con cada escritura de CuentaRed (2 min como mucho) y al pedir el diagnóstico. */
    @Synchronized fun vuelta() {
        val a = app ?: return
        try {
            val u = android.os.Process.myUid(); val t = android.net.TrafficStats.getUidRxBytes(u) + android.net.TrafficStats.getUidTxBytes(u); val p = android.net.TrafficStats.getUidRxPackets(u) + android.net.TrafficStats.getUidTxPackets(u)
            if (t < 0 || p < 0) return
            val cm = a.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager; val c = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
            val red = if (c == null) "sin red" else if (c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) "Wi-Fi" else if (c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) "datos" else "otra"
            val lat = CuentaRed.shared.latido()
            LibroRed.shared.apunta(SimpleDateFormat("dd-MM HH", Locale.ROOT).format(Date()) + " h $red", longArrayOf(t, p), CuentaRed.shared.foto(), lat["v"] ?: 0L, lat["n"] ?: 0L)
            val f = File(a.filesDir, "nexo_diag_libro.tmp"); f.writeText(LibroRed.shared.json()); f.renameTo(archivo(a))
        } catch (e: Throwable) { }
    }
    fun texto(): String { vuelta(); val f = SimpleDateFormat("HH:mm:ss", Locale.ROOT); return LibroRed.shared.texto(System.currentTimeMillis()) { f.format(Date(it)) } }
}
