package com.nexo.ble

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager
import java.util.concurrent.Executors

/**
 * F-69 (22-12): el Wi-Fi local (LanHub + LanBeacon) del SERVICIO cuando no hay app en el proceso (Android la cerró y NEXO volvió sola). Antes,
 * en la misma Wi-Fi sin Bluetooth ni internet, no llegaba nada ni sonaba una llamada hasta abrir la app.
 *
 * Aquí solo se espera: con la marca guardada (cifrada, BleSinApp.Saved) este teléfono contesta «¿hay algún NEXO?» y lo pregunta él al entrar en
 * una red; quien conecta es el otro. Lo que llega lo trata SinAppCore como lo del Bluetooth (sello de pareja, buzón, ✓✓ firmada, aviso).
 * Batería: lo mismo que la app en segundo plano, menos la búsqueda mDNS; el permiso de difusión, solo mientras hay Wi-Fi.
 */
class LanSinApp(private val ctx: Context, private val me: String, private val s: BleSinApp.Saved, private val host: Host) {
    interface Host {
        fun up(nx: String)
        fun down(nx: String)
        fun text(nx: String, json: String)
        fun log(level: String, msg: String)
    }

    private val hub = LanHub({ me.lowercase() }, object : LanHub.Listener {
        override fun onUp(nx: String) { host.log("INFO", "Wi-Fi local sin la app: conectado con $nx"); host.up(nx) }
        override fun onDown(nx: String) = host.down(nx)
        override fun onMessage(nx: String, text: String) = host.text(nx, text)
        override fun onLog(level: String, message: String) = host.log(level, "Wi-Fi local sin la app: $message")
    }, clock = { android.os.SystemClock.elapsedRealtime() },
        // mientras no estén cargadas las claves no se sabe quién es contacto: no se saluda a nadie (12A); el otro vuelve a intentarlo
        knows = { n -> NexoBlePlugin.ackKeys.containsKey(n.lowercase()) }, siempreDuerme = true)
    private val beacon = LanBeacon(object : LanBeacon.Listener { override fun onPeer(token: String, host: String, port: Int) {} })
    private val envia = Executors.newSingleThreadExecutor { r -> Thread(r, "nexo-lan-sinapp").apply { isDaemon = true } }
    private var red: ConnectivityManager.NetworkCallback? = null
    private var mc: WifiManager.MulticastLock? = null
    private var parado = false

    @Synchronized fun start() {
        if (parado || red != null) return
        try {
            beacon.start("", hub.start(), s.lanKey, s.epochS, s.lanPk)
            mc = (ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).createMulticastLock("nexo-lan-sinapp").apply { setReferenceCounted(false) }
            val cb = object : ConnectivityManager.NetworkCallback() {
                private val hechas = HashSet<Network>()
                override fun onLinkPropertiesChanged(network: Network, lp: LinkProperties) {
                    if (lp.linkAddresses.none { it.address is java.net.Inet4Address } || !synchronized(hechas) { hechas.add(network) }) return
                    difusion(true); beacon.scan(true) // los demás saben ya dónde estoy y conectan
                }
                override fun onLost(network: Network) { if (synchronized(hechas) { hechas.remove(network); hechas.isEmpty() }) difusion(false) }
            }
            (ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager)
                .registerNetworkCallback(NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(), cb)
            red = cb
            host.log("INFO", "Wi-Fi local sin la app: esperando a mis contactos (puerto ${hub.port})")
        } catch (e: Throwable) { host.log("WARN", "Wi-Fi local sin la app: no se pudo abrir (${e.javaClass.simpleName})") }
    }

    @Synchronized private fun difusion(on: Boolean) { try { if (on && !parado) mc?.acquire() else mc?.release() } catch (e: Throwable) { } }

    fun isUp(nx: String): Boolean = hub.isReady(nx)
    fun send(nx: String, json: String): Boolean {
        if (!hub.isUp(nx)) return false
        return try { envia.execute { hub.send(nx, json) }; true } catch (e: Throwable) { false }
    }

    /** La app se abre (o el servicio se para): se deja libre para ella. */
    @Synchronized fun stop() {
        if (parado) return
        parado = true
        red?.let { try { (ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).unregisterNetworkCallback(it) } catch (e: Throwable) { } }
        red = null
        difusion(false)
        beacon.stop(); hub.stop(); envia.shutdown()
    }
}
