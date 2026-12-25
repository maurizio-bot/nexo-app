package com.nexo.ble

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.telephony.TelephonyManager

// F-150: lo que el teléfono sabe para decidir si no prestar es culpa mía (GwCulpa). Todo sin permisos nuevos.
internal object GwCulpaHome {
    @Volatile var app: Context? = null
    @Volatile private var visto = 0L

    /** Android da por buenos los datos móviles (NetDatosHome). Avisa a cada cambio de señal: se mira una vez cada 10 min. */
    fun datosVan() {
        val c = app ?: return; val t = android.os.SystemClock.elapsedRealtime()
        if (visto > 0 && t - visto < 600_000L) return
        visto = t
        try { GwRecipHome.caja(c).datosVan() } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "historial de datos: ${e.javaClass.simpleName}") }
    }

    /** Si algo no se puede leer, a favor de la persona. */
    fun cuenta(ctx: Context, caja: GwRecipCaja): Boolean = try { GwCulpa.cuenta(estado(ctx.applicationContext ?: ctx, caja)) }
        catch (e: Throwable) { android.util.Log.w("NEXO_NET", "quién tiene la culpa: ${e.javaClass.simpleName}"); false }

    private fun estado(ctx: Context, caja: GwRecipCaja): GwCulpa.Estado {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val tm = ctx.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        val pm = ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        @Suppress("DEPRECATION") val redes = cm.allNetworks.mapNotNull { cm.getNetworkCapabilities(it) }
        fun hay(t: Int, c: Int) = redes.any { it.hasTransport(t) && it.hasCapability(c) }
        val chip = tm != null && tm.simState == TelephonyManager.SIM_STATE_READY
        // la red del teléfono funciona y aun así ningún relé abre (quien llama ya vio que no hay internet)
        val bloqueado = NetDatosHome.cortada() || redes.any { it.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) && it.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) }
        return GwCulpa.Estado(
            avion = android.provider.Settings.Global.getInt(ctx.contentResolver, android.provider.Settings.Global.AIRPLANE_MODE_ON, 0) != 0,
            senal = chip && Build.VERSION.SDK_INT >= 28 && (tm?.signalStrength?.level ?: 0) >= 1,
            wifi = redes.any { it.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) },
            datos = Build.VERSION.SDK_INT < 26 || tm?.isDataEnabled != false,
            portadora = Build.VERSION.SDK_INT < 31 || tm?.isDataEnabledForReason(TelephonyManager.DATA_ENABLED_REASON_CARRIER) != false,
            cautivo = hay(NetworkCapabilities.TRANSPORT_CELLULAR, NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL),
            bloqueado = bloqueado,
            dormido = pm.isDeviceIdleMode,
            bateria = relayPowerOk(ctx) && !(bloqueado && pm.isPowerSaveMode),
            usoHoy = caja.usoHoy(),
            compania = if (chip) tm?.simOperator ?: "" else "",
            diasSinDatos = caja.diasSinDatos(),
        )
    }
}
