package com.nexo.ble

import android.content.Context
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// F-150: la cuenta del internet recíproco con lo del teléfono: dónde se guarda, el día y si podía prestar.
internal object GwRecipHome {
    private const val PREFS = "nexo_gw_recip" // se borra con la cuenta (AccountMove.WIPE_PREFS)
    private const val KEY = "r"

    fun caja(ctx: Context): GwRecipCaja {
        val p = (ctx.applicationContext ?: ctx).getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return GwRecipCaja({ p.getString(KEY, "") ?: "" }, { p.edit().putString(KEY, it).apply() },
            { GwRecip.dia(System.currentTimeMillis(), java.util.TimeZone.getDefault()) })
    }

    /** ¿Podía prestar internet ahora? (señal o Wi-Fi, sin modo avión y con batería). Si algo no se puede leer, a favor de la persona. */
    fun podia(ctx: Context): Boolean = try {
        val avion = android.provider.Settings.Global.getInt(ctx.contentResolver, android.provider.Settings.Global.AIRPLANE_MODE_ON, 0) != 0
        val barras = if (android.os.Build.VERSION.SDK_INT >= 28)
            (ctx.getSystemService(Context.TELEPHONY_SERVICE) as? android.telephony.TelephonyManager)?.signalStrength?.level else null
        GwRecip.podia(avion, barras, hayWifi(ctx), relayPowerOk(ctx))
    } catch (e: Throwable) { false }

    @Suppress("DEPRECATION")
    private fun hayWifi(ctx: Context): Boolean {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
        return cm.allNetworks.any { n -> cm.getNetworkCapabilities(n)?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) == true }
    }
}

// La app: {op, id, bytes} → {recortado, queda, semanas, aviso}. Sin op, solo lo lee.
internal fun NexoBlePlugin.gwRecipImpl(call: PluginCall) {
    try {
        val ctx = appCtx ?: context
        val c = GwRecipHome.caja(ctx)
        when (call.getString("op") ?: "") {
            "falla" -> if (GwRecipHome.podia(ctx)) c.falla()
            "presto" -> c.presto()
            "pidio" -> c.pidio()
            "abre" -> c.abre()
            "gasta" -> c.gasta(call.getString("id") ?: "", call.getInt("bytes") ?: 0)
            "visto" -> c.visto()
            "" -> { }
            else -> { call.reject("operación desconocida"); return }
        }
        call.resolve(JSObject(c.foto().toString()))
    } catch (e: Throwable) { call.reject("gwRecip: ${e.message}") }
}
