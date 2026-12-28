package com.nexo.ble

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import com.getcapacitor.JSObject
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

// F-86: lo del teléfono para NetDatos (las reglas están allí). Uno por proceso, con la app a la vista, detrás o cerrada.
object NetDatosHome {
    @Volatile private var datos: NetDatos? = null
    @Volatile private var urls: List<String> = emptyList()   // los relés de la app, si los dio (con ella a la vista la escucha nativa está parada)
    private const val MIRA_MAX = 6

    @Synchronized fun vigila(ctx: Context): NetDatos? {
        datos?.let { return it }
        val app = ctx.applicationContext ?: ctx
        return try {
            TorRoute.load(app.filesDir) // antes de nada: con «Usar Tor siempre» no se comprueba ni se abre nada directo
            val cm = app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val d = NetDatos(Tel(app, cm)); mide = Mide(app, cm)
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) { avisa(d, network, caps); if (MedidaRed.toca(network.toString(), tipoDe(caps))) medida(lectura(app, network, caps)) }
                override fun onBlockedStatusChanged(network: Network, blocked: Boolean) { d.bloqueo(blocked) } // F-146 (Android 10 o más)
                override fun onLost(network: Network) { try { if (cm.activeNetwork == null) { d.red("", "none", false, false); medida(null) } } catch (e: Exception) { } }
            })
            datos = d; GwCulpaHome.app = app
            TorRoute.alCambiar = { d.revisa() }
            d
        } catch (e: Throwable) { NetBgHome.log(app, "Internet por datos móviles: sin aviso de la red (${e.javaClass.simpleName})", "WARN"); null }
    }
    @Volatile private var ultimaMovil: Network? = null // F-88: la red de datos que se usaba al entrar en un Wi-Fi
    private fun avisa(d: NetDatos, n: Network, c: NetworkCapabilities) {
        d.red(n.toString(), tipoDe(c), conVpn(c), c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
        if (tipoDe(c) == "cell") ultimaMovil = n
        if (tipoDe(c) == "cell" && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) GwCulpaHome.datosVan()
    }
    /** F-88: quien mira la red por defecto lo dice aquí ANTES de sacar conclusiones: Android no asegura a quién avisa primero. */
    fun aviso(n: Network, c: NetworkCapabilities) { try { datos?.let { avisa(it, n, c) } } catch (e: Throwable) { } }
    /** F-88: hay un Wi-Fi nuevo, pero lo de internet sigue por los datos hasta que esté estable. */
    fun estabiliza() = datos?.estabiliza() == true
    /** F-88: se acaba de pasar al Wi-Fi y las conexiones por datos aún valen unos segundos. */
    fun solapa() = datos?.solapa() == true
    /** Ningún relé abre o un mensaje no sale con Wi-Fi (NetBg y PluginLan). relays: los de la app; sin ellos, los de la escucha. */
    fun sospecha(ctx: Context, por: String, relays: List<String> = emptyList()) { if (relays.isNotEmpty()) urls = relays; vigila(ctx)?.sospecha(por) }
    fun activo() = NetDatos.salida() != null
    /** F-146: Android no deja usar ninguna red, aunque la del teléfono siga ahí. */
    fun cortada() = datos?.cortada() == true
    /** Arrancó o se paró quien usa internet (la app o la escucha). */
    fun revisa() { try { synchronized(this) { datos }?.revisa() } catch (e: Throwable) { } }

    // F-88: solo medir. Lo que Android ya calcula de la red en uso; ninguna descarga de prueba ni nada que despierte el teléfono
    @Volatile private var mide: Mide? = null
    private fun medida(x: MedidaRed.Lectura?) { try { mide?.let { MedidaRed.aviso(x, it) } } catch (e: Throwable) { } }
    @Suppress("DEPRECATION")
    private fun lectura(app: Context, n: Network, c: NetworkCapabilities): MedidaRed.Lectura {
        val t = tipoDe(c); var enlace = -1; var dbm = 0
        if (t == "wifi") try { (app.getSystemService(Context.WIFI_SERVICE) as android.net.wifi.WifiManager).connectionInfo?.let { enlace = it.linkSpeed; dbm = it.rssi } } catch (e: Throwable) { }
        else if (android.os.Build.VERSION.SDK_INT >= 29 && c.signalStrength != Int.MIN_VALUE) dbm = c.signalStrength
        return MedidaRed.Lectura(n.toString(), t, c.linkDownstreamBandwidthKbps, enlace, dbm, c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
    }
    private class Mide(private val app: Context, private val cm: ConnectivityManager) : MedidaRed.Telefono {
        private val reloj = android.os.Handler(android.os.Looper.getMainLooper())
        override fun lee(): MedidaRed.Lectura? { val n = cm.activeNetwork ?: return null; return lectura(app, n, cm.getNetworkCapabilities(n) ?: return null) }
        override fun luego(ms: Long, f: () -> Unit) { reloj.postDelayed({ Thread({ try { f() } catch (e: Throwable) { } }, "nexo-medida").apply { isDaemon = true }.start() }, ms) }
    }

    private fun tipoDe(c: NetworkCapabilities) = NetChange.typeOf(c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI), c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR),
        c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET), c.hasTransport(NetworkCapabilities.TRANSPORT_VPN), esSat(c))
    /** F-39: satélite (Android 15 o más) o red angosta (16 o más: antes no se conoce esa señal y todas parecerían angostas). */
    fun esSat(c: NetworkCapabilities) = try { NetChange.esSat(c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI), c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET),
        android.os.Build.VERSION.SDK_INT >= 35 && c.hasTransport(NetworkCapabilities.TRANSPORT_SATELLITE),
        android.os.Build.VERSION.SDK_INT >= 36 && !c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_BANDWIDTH_CONSTRAINED)) } catch (e: Throwable) { false }
    private fun conVpn(c: NetworkCapabilities) = c.hasTransport(NetworkCapabilities.TRANSPORT_VPN) || !c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)

    private class EnRed(private val net: Network) : NetDatos.Salida {
        override fun conecta(s: Socket, host: String, port: Int, ms: Int) { net.bindSocket(s); s.connect(InetSocketAddress(net.getByName(host), port), ms) }
        override fun abre(u: URL) = net.openConnection(u) as HttpURLConnection
    }

    private class Tel(private val app: Context, private val cm: ConnectivityManager) : NetDatos.Telefono {
        private val enOrden = java.util.concurrent.Executors.newSingleThreadExecutor { Thread(it, "nexo-datos-red").apply { isDaemon = true } }
        private val reloj = android.os.Handler(android.os.Looper.getMainLooper())
        @Volatile private var cb: ConnectivityManager.NetworkCallback? = null
        override fun pide(): Boolean = try {
            val c = object : ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) { if (cb === this) datos?.movil(network.toString(), EnRed(network), caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) }
                override fun onLost(network: Network) { if (cb === this) datos?.movilFuera(network.toString()) }
            }
            cb = c
            cm.requestNetwork(NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_CELLULAR).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), c)
            true
        } catch (e: Throwable) { cb = null; log("Internet por datos móviles: no se pudo pedir (${e.javaClass.simpleName})"); false }
        override fun suelta() { cb?.let { try { cm.unregisterNetworkCallback(it) } catch (e: Throwable) { } }; cb = null }
        override fun responde(): Boolean {
            val net = cm.activeNetwork ?: return true
            if (cm.getNetworkCapabilities(net)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) != true) return true
            val us = (urls.ifEmpty { NetBgHome.peek()?.allRelays() ?: emptyList() }).filter { it.startsWith("wss://") }.take(MIRA_MAX)
            if (us.isEmpty()) return true
            return algunoResponde(us, EnRed(net))
        }
        override fun activa() = cm.activeNetwork?.toString() ?: ""
        @Suppress("DEPRECATION")
        override fun existe(id: String) = cm.allNetworks.any { it.toString() == id && cm.getNetworkCapabilities(it) != null }
        override fun avisaBloqueo() = android.os.Build.VERSION.SDK_INT >= 29
        override fun motivo(): String {
            val pm = app.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
            fun si(f: () -> Boolean) = try { if (f()) "sí" else "no" } catch (e: Throwable) { "?" }
            return "ahorro de batería ${si { pm.isPowerSaveMode }}, reposo ${si { pm.isDeviceIdleMode }}, batería sin restricciones ${si { pm.isIgnoringBatteryOptimizations(app.packageName) }}, ahorro de datos ${si { cm.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED }}, restringida " +
                si { android.os.Build.VERSION.SDK_INT >= 28 && (app.getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager).isBackgroundRestricted }
        }
        override fun uso(ms: Long) = enOrden.execute { try { NetBgHome.redUso(app, ms) } catch (e: Throwable) { } }
        override fun cambio(datos: Boolean) = enOrden.execute { try {
            NetBgHome.redDatos(app)
            val on = activo() // lo de ahora: dos cambios seguidos pueden llegar cruzados
            val t = try { cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }?.let { tipoDe(it) } ?: "none" } catch (e: Exception) { "none" }
            if (on) NexoBlePlugin.live?.notifyListenersExt("onNetDatos", JSObject().put("on", true).put("type", "cell")) else NexoBlePlugin.live?.finDatos(t)
        } catch (e: Throwable) { } }
        override fun salidaDe(id: String): NetDatos.Salida? = ultimaMovil?.takeIf { it.toString() == id && cm.getNetworkCapabilities(it) != null }?.let { EnRed(it) }
        @Suppress("DEPRECATION")
        override fun senal(): Int = try { (app.getSystemService(Context.WIFI_SERVICE) as android.net.wifi.WifiManager).connectionInfo?.rssi?.takeIf { it in -126..-1 } ?: 0 } catch (e: Throwable) { 0 }
        override fun sigue(datos: Boolean) = enOrden.execute { try { NexoBlePlugin.live?.notifyListenersExt("onNetDatos", JSObject().put("on", activo()).put("type", "").put("sigue", true)) } catch (e: Throwable) { } }
        override fun luego(ms: Long, f: () -> Unit) { reloj.postDelayed({ fondo(f) }, ms) }
        override fun fondo(f: () -> Unit) { Thread({ try { f() } catch (e: Throwable) { } }, "nexo-datos").apply { isDaemon = true }.start() }
        override fun ahora() = android.os.SystemClock.elapsedRealtime()
        override fun log(m: String) = NetBgHome.log(app, m)
        override fun quiere() = NexoBlePlugin.live != null || NetBgHome.peek()?.running == true
    }

    /** Varios relés a la vez, COMPRUEBA_MS en total. Uno que conecta y aún negocia al acabar el plazo cuenta: es un Wi-Fi lento, no caído. */
    internal fun algunoResponde(us: List<String>, por: NetDatos.Salida, ms: Int = NetDatos.COMPRUEBA_MS): Boolean {
        val bien = AtomicBoolean(false); val lentos = AtomicInteger(0); val fin = CountDownLatch(1); val quedan = AtomicInteger(us.size)
        val socks = java.util.Collections.synchronizedList(ArrayList<Socket>())
        us.forEach { u -> Thread({
            val s = Socket(); socks.add(s)
            try {
                val x = URI(u); val port = if (x.port > 0) x.port else 443
                por.conecta(s, x.host, port, ms); lentos.incrementAndGet()
                try { s.soTimeout = ms; TorRoute.tls(s, x.host, port); bien.set(true); fin.countDown() } catch (e: Throwable) { lentos.decrementAndGet() }
            } catch (e: Throwable) { }
            if (quedan.decrementAndGet() == 0) fin.countDown()
        }, "nexo-mira").apply { isDaemon = true }.start() }
        fin.await(ms.toLong(), TimeUnit.MILLISECONDS)
        val r = bien.get() || lentos.get() > 0
        synchronized(socks) { socks.forEach { try { it.close() } catch (e: Exception) { } } }
        return r
    }
}
