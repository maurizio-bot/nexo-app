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
        try { GwRecipHome.caja(c).datosVan(); if (NetBgHome.peek()?.openUrls()?.isNotEmpty() == true) rele(c) } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "historial de datos: ${e.javaClass.simpleName}") }
    }

    /** Hay algún relé abierto con internet propio: se apunta si va por los datos o por Wi-Fi. */
    fun rele(ctx: Context) { try { GwRecipHome.caja(ctx).rele(porDatos(ctx) ?: return) } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "historial de relés: ${e.javaClass.simpleName}") } }

    /** ¿Lo de internet sale por los datos móviles? null = no se sabe (sin red, cable). */
    private fun porDatos(ctx: Context): Boolean? {
        if (NetDatosHome.activo()) return true // F-86: conectado a un Wi-Fi y saliendo por los datos
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val c = cm.getNetworkCapabilities(cm.activeNetwork ?: return null) ?: return null
        return if (c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) false else if (c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) true else null
    }

    @Volatile private var enRoaming = Pair(0L, false)
    /** ¿Lo que preste ahora saldría por los datos en roaming? (GwServe.roamingPaga). Se pregunta en cada paquete: vale 3 s. */
    fun roaming(ctx: Context): Boolean {
        val t = android.os.SystemClock.elapsedRealtime(); enRoaming.let { if (it.first > 0 && t - it.first < 3000L) return it.second }
        val r = try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val reserva = NetDatosHome.activo(); val act = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
            @Suppress("DEPRECATION") val sale = if (!reserva) act else cm.allNetworks.mapNotNull { cm.getNetworkCapabilities(it) }
                .firstOrNull { it.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) && it.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) }
            val fuera = if (Build.VERSION.SDK_INT >= 28) sale?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING) == false
                else sale != null && (ctx.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager)?.isNetworkRoaming == true
            GwServe.roamingPaga(fuera, act?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true, act?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true, reserva)
        } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "roaming: ${e.javaClass.simpleName}"); false }
        enRoaming = Pair(t, r); return r
    }

    /** Lo que le digo a ese contacto de mi compañía y mis datos, cifrado; null = no se sabe, o no hay clave con él. */
    fun dice(ctx: Context, yo: String, a: String, abre: Boolean): String? = try {
        val k = SobreOculto.claves[a.lowercase()]
        if (k == null || yo.isEmpty()) null else {
            val e = estado(ctx.applicationContext ?: ctx, null)
            val sano = !e.avion && e.senal && e.datos && e.portadora && !e.cautivo && !e.cortado && !e.dormido && e.bateria
            val va = GwVecinos.va(abre, porDatos(ctx) == true, e.wifi, sano)
            if (va == null || e.compania.isEmpty()) null else GwVecinos.sella(k, yo, a, e.compania, va, System.currentTimeMillis())
        }
    } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "lo que digo de mi red: ${e.javaClass.simpleName}"); null }

    fun oye(yo: String, de: String, enlace: String, dicho: String) {
        val nx = de.lowercase(); val k = SobreOculto.claves[nx] ?: return; if (yo.isEmpty() || enlace.isEmpty()) return
        val (compania, va) = GwVecinos.abre(k, nx, yo, dicho, System.currentTimeMillis()) ?: return
        GwVecinos.oye(nx, enlace.lowercase().replace(Regex("[:-]"), ""), compania, va, android.os.SystemClock.elapsedRealtime())
    }

    /** Si algo no se puede leer, a favor de la persona. */
    fun cuenta(ctx: Context, caja: GwRecipCaja): Boolean = try { GwCulpa.cuenta(estado(ctx.applicationContext ?: ctx, caja)) }
        catch (e: Throwable) { android.util.Log.w("NEXO_NET", "quién tiene la culpa: ${e.javaClass.simpleName}"); false }

    private fun estado(ctx: Context, caja: GwRecipCaja?): GwCulpa.Estado {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val tm = ctx.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        val pm = ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        @Suppress("DEPRECATION") val redes = cm.allNetworks.mapNotNull { cm.getNetworkCapabilities(it) }
        fun hay(t: Int, c: Int) = redes.any { it.hasTransport(t) && it.hasCapability(c) }
        val chip = tm != null && tm.simState == TelephonyManager.SIM_STATE_READY
        val validada = redes.any { it.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) && it.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) }
        val wifiVa = hay(NetworkCapabilities.TRANSPORT_WIFI, NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        val cortado = validada && (NetDatosHome.cortada() || restringida(ctx, cm))
        // El historial es de los datos: con un Wi-Fi que funciona no se sabe qué pasaría por ellos
        val sin = if (caja != null && validada && !wifiVa && !cortado && !pm.isDeviceIdleMode) caja.sinRele() else Pair(0, false)
        return GwCulpa.Estado(
            avion = android.provider.Settings.Global.getInt(ctx.contentResolver, android.provider.Settings.Global.AIRPLANE_MODE_ON, 0) != 0,
            roaming = !wifiVa && tm?.isNetworkRoaming == true,
            senal = chip && Build.VERSION.SDK_INT >= 28 && (tm?.signalStrength?.level ?: 0) >= 1,
            wifi = redes.any { it.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) },
            datos = Build.VERSION.SDK_INT < 26 || tm?.isDataEnabled != false,
            portadora = Build.VERSION.SDK_INT < 31 || tm?.isDataEnabledForReason(TelephonyManager.DATA_ENABLED_REASON_CARRIER) != false,
            cautivo = hay(NetworkCapabilities.TRANSPORT_CELLULAR, NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL),
            cortado = cortado, validada = validada, diasSinRele = sin.first, wifiAbre = sin.second,
            dormido = pm.isDeviceIdleMode,
            bateria = relayPowerOk(ctx) && !(cortado && pm.isPowerSaveMode),
            usoHoy = caja?.usoHoy() == true,
            compania = if (chip) tm?.simOperator ?: "" else "",
            vecinos = GwVecinos.lista(android.os.SystemClock.elapsedRealtime()),
            diasSinDatos = caja?.diasSinDatos(),
        )
    }

    /** La persona le quitó el segundo plano o puso el ahorro de datos. Con la app a la vista ninguno de los dos la frena. */
    private fun restringida(ctx: Context, cm: ConnectivityManager): Boolean {
        if (NexoBlePlugin.live?.let { !it.appInBackground && !it.closedMode } == true) return false
        if (Build.VERSION.SDK_INT >= 28 && (ctx.getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager).isBackgroundRestricted) return true
        return cm.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED && cm.isActiveNetworkMetered
    }
}
