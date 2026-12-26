package com.nexo.ble

import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.aware.AttachCallback
import android.net.wifi.aware.DiscoverySessionCallback
import android.net.wifi.aware.PeerHandle
import android.net.wifi.aware.PublishConfig
import android.net.wifi.aware.PublishDiscoverySession
import android.net.wifi.aware.SubscribeConfig
import android.net.wifi.aware.SubscribeDiscoverySession
import android.net.wifi.aware.WifiAwareManager
import android.net.wifi.aware.WifiAwareNetworkInfo
import android.net.wifi.aware.WifiAwareNetworkSpecifier
import android.net.wifi.aware.WifiAwareSession
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.util.concurrent.atomic.AtomicBoolean

// B.2.10 (1) (caminos nuevos, 07-12): Wi-Fi Aware (NAN) para lo mediano. Si LOS DOS lo tienen va antes que Wi-Fi Direct y que el Bluetooth
// (lo decide elegir() en la app): 100–250 Mbps contra 20–50 de Wi-Fi Direct y sin montar un grupo. El Bluetooth sigue de canal de control.
//  Quien RECIBE: se engancha a Aware, publica un servicio con nombre al azar (uno por transferencia) y abre un socket. Cuando el otro le
//    escribe por ese servicio (así sabe su «PeerHandle»), pide el enlace de datos con la contraseña y el puerto del socket.
//  Quien ENVÍA: se engancha, busca el servicio, le escribe «nx:<id>», pide el enlace con la misma contraseña y, en cuanto Android se lo da,
//    se conecta al socket del otro por la dirección IPv6 y el puerto que trae el enlace (WifiAwareNetworkInfo) y manda (PayloadNet).
// Android 10+ (el enlace con contraseña y puerto: WifiAwareNetworkSpecifier.Builder). Mañas a medir (contrato): se apaga con el punto de
// acceso encendido o sin ubicación; algunos chips aguantan 1–2 enlaces (maxNdp en el estado).

private const val AW_ATTACH_MS = 10_000L     // engancharse y publicar
private const val AW_DISCOVER_MS = 15_000L   // quien envía: encontrar el servicio del otro
private const val AW_NDP_MS = 15_000         // el enlace de datos

private fun NexoBlePlugin.awManager(): WifiAwareManager? =
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !context.packageManager.hasSystemFeature(PackageManager.FEATURE_WIFI_AWARE)) null
    else context.applicationContext.getSystemService(Context.WIFI_AWARE_SERVICE) as? WifiAwareManager

private fun NexoBlePlugin.awCm(): ConnectivityManager = context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

// Para el diagnóstico y para anunciarlo: lo tiene (función + Android 10+), está disponible ahora y cuántos enlaces aguanta (Android 12+)
internal fun NexoBlePlugin.awareEstado(): JSObject {
    val m = awManager()
    val o = JSObject().put("has", m != null).put("available", try { m?.isAvailable ?: false } catch (e: Exception) { false }).put("granted", wdPermissionGranted())
    if (Build.VERSION.SDK_INT >= 31) try { m?.characteristics?.let { o.put("maxNdp", it.numberOfSupportedDataPaths) } } catch (e: Exception) {}
    return o
}

// Lo que impide usarlo ahora (null = se puede)
internal fun NexoBlePlugin.awNo(call: PluginCall): WifiAwareManager? {
    val m = awManager() ?: run { call.reject("Wi-Fi Aware no disponible en este teléfono", "AW_UNAVAILABLE"); return null }
    if (!wdPermissionGranted()) { call.reject("sin permiso «Dispositivos cercanos»", "AW_PERM"); return null }
    if (!m.isAvailable) { call.reject("Wi-Fi Aware apagado ahora (¿Wi-Fi o ubicación apagados, o el punto de acceso encendido?)", "AW_OFF"); return null }
    return m
}

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.awareHostImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val token = call.getString("token") ?: ""
    val expect = (call.getInt("size") ?: 0).toLong()
    if (!CaminoNuevo.tokenOk(token) || expect <= 0 || expect > CaminoNuevo.MAX_BYTES) { call.reject("token y tamaño requeridos", "AW_UNAVAILABLE"); return }
    val m = awNo(call) ?: return
    val turno = CaminoNuevo.turno(CaminoNuevo.AWARE)
    if (!turno.tomar("in", id)) { call.reject("Wi-Fi Aware ocupado con ${turno.quien()}", "AW_BUSY"); return }
    val svc = CaminoNuevo.SVC_PREFIX + CaminoNuevo.rnd(10)
    val pass = CaminoNuevo.rnd(24)
    val cm = awCm()
    val t0 = System.currentTimeMillis()
    val resuelto = AtomicBoolean(false)
    var session: WifiAwareSession? = null
    var pub: PublishDiscoverySession? = null
    var server: java.net.ServerSocket? = null
    val netCbs = java.util.concurrent.CopyOnWriteArrayList<ConnectivityManager.NetworkCallback>()
    fun desmontar() {
        netCbs.forEach { try { cm.unregisterNetworkCallback(it) } catch (e: Exception) {} }
        netCbs.clear()
        try { pub?.close() } catch (e: Exception) {}
        try { session?.close() } catch (e: Exception) {}
        try { server?.close() } catch (e: Exception) {}
    }
    fun ko(msg: String, code: String) {
        if (!resuelto.compareAndSet(false, true)) return
        remLog("WARN", "CAMINOS", "[aw] No se monta Wi-Fi Aware para $id: $msg")
        desmontar(); turno.soltar("in", id); call.reject(msg, code)
    }
    m.attach(object : AttachCallback() {
        override fun onAttached(s: WifiAwareSession) {
            session = s
            if (resuelto.get()) { desmontar(); return }
            s.publish(PublishConfig.Builder().setServiceName(svc).build(), object : DiscoverySessionCallback() {
                override fun onPublishStarted(ps: PublishDiscoverySession) {
                    pub = ps
                    try {
                        val srv = java.net.ServerSocket(0)
                        server = srv
                        if (!resuelto.compareAndSet(false, true)) { desmontar(); return }
                        remLog("INFO", "CAMINOS", "[aw] Servicio publicado para $id en ${System.currentTimeMillis() - t0} ms, puerto ${srv.localPort}")
                        call.resolve(JSObject().put("svc", svc).put("pass", pass).put("setupMs", System.currentTimeMillis() - t0))
                        caminoServir(CaminoNuevo.AWARE, id, token, expect, CaminoNuevo.ACCEPT_MS, caminoTcpAccept(srv), { try { srv.close() } catch (e: Exception) {} }) { mainHandler.post { desmontar() } }
                    } catch (e: Exception) { ko("Socket no disponible: ${e.message}", "AW_SOCKET") }
                }
                // El otro me encontró y dice para qué transferencia: pido el enlace de datos con él (una vez)
                override fun onMessageReceived(peer: PeerHandle, message: ByteArray) {
                    if (String(message, Charsets.UTF_8) != "nx:$id" || netCbs.isNotEmpty()) return
                    val ps = pub ?: return
                    val srv = server ?: return
                    try {
                        val spec = WifiAwareNetworkSpecifier.Builder(ps, peer).setPskPassphrase(pass).setPort(srv.localPort).setTransportProtocol(6).build()
                        val cb = object : ConnectivityManager.NetworkCallback() {
                            override fun onAvailable(network: Network) { remLog("INFO", "CAMINOS", "[aw] Enlace Wi-Fi Aware listo para $id en ${System.currentTimeMillis() - t0} ms") }
                            override fun onUnavailable() { remLog("WARN", "CAMINOS", "[aw] El enlace Wi-Fi Aware para $id no se formó") }
                        }
                        netCbs.add(cb)
                        cm.requestNetwork(NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI_AWARE).setNetworkSpecifier(spec).build(), cb)
                    } catch (e: Exception) { remLog("WARN", "CAMINOS", "[aw] No se pudo pedir el enlace para $id: ${e.message}") }
                }
                override fun onSessionConfigFailed() { ko("No se pudo publicar el servicio Wi-Fi Aware", "AW_PUBLISH") }
            }, mainHandler)
        }
        override fun onAttachFailed() { ko("Wi-Fi Aware no dejó engancharse", "AW_ATTACH") }
    }, mainHandler)
    mainHandler.postDelayed({ ko("Wi-Fi Aware no respondió en ${AW_ATTACH_MS / 1000} s", "AW_ATTACH") }, AW_ATTACH_MS)
}

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.awareSendImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val svc = call.getString("svc")
    val pass = call.getString("pass")
    val token = call.getString("token") ?: ""
    val data = call.getString("data") ?: ""
    if (!CaminoNuevo.svcOk(svc) || !CaminoNuevo.passOk(pass) || !CaminoNuevo.tokenOk(token) || data.isEmpty()) { call.reject("credenciales no válidas", "AW_SEND"); return }
    val m = awNo(call) ?: return
    val turno = CaminoNuevo.turno(CaminoNuevo.AWARE)
    if (!turno.tomar("out", id)) { call.reject("Wi-Fi Aware ocupado con ${turno.quien()}", "AW_BUSY"); return }
    val bytes = data.toByteArray(Charsets.UTF_8)
    val cm = awCm()
    val t0 = System.currentTimeMillis()
    val hecho = AtomicBoolean(false)
    var session: WifiAwareSession? = null
    var sub: SubscribeDiscoverySession? = null
    var netCb: ConnectivityManager.NetworkCallback? = null
    val tFound = java.util.concurrent.atomic.AtomicLong(0L)
    var peerVisto: PeerHandle? = null
    fun fin(ok: JSObject?, msg: String, code: String) {
        if (!hecho.compareAndSet(false, true)) return
        mainHandler.post {
            netCb?.let { try { cm.unregisterNetworkCallback(it) } catch (e: Exception) {} }
            try { sub?.close() } catch (e: Exception) {}
            try { session?.close() } catch (e: Exception) {}
        }
        turno.soltar("out", id)
        if (ok != null) call.resolve(ok)
        else { remLog("WARN", "CAMINOS", "[aw] Envío de $id por Wi-Fi Aware: $msg"); call.reject(msg, code) }
    }
    fun push(network: Network, addr: java.net.InetAddress, port: Int) = Thread {
        val tLink = System.currentTimeMillis()
        try {
            network.socketFactory.createSocket().use { s ->
                s.connect(java.net.InetSocketAddress(addr, port), 10000)
                s.soTimeout = (15000 + PayloadNet.ACK_WAIT_MS + bytes.size / 20).toInt().coerceAtMost(Int.MAX_VALUE)
                if (!CaminoNuevo.enviar(s.getInputStream(), s.getOutputStream(), id, token, bytes)) throw Exception("sin confirmación")
            }
            val now = System.currentTimeMillis()
            remLog("INFO", "CAMINOS", "[aw] Enviado $id (${bytes.size / 1024} KB) en ${now - t0} ms (encontrar ${tFound.get() - t0} ms, enlace ${tLink - t0} ms, envío ${now - tLink} ms)")
            fin(JSObject().put("ok", true).put("bytes", bytes.size).put("ms", now - t0).put("setupMs", tLink - t0).put("xferMs", now - tLink), "", "")
        } catch (e: Exception) { fin(null, "Envío fallido: ${e.message}", "AW_SEND") }
    }.start()
    m.attach(object : AttachCallback() {
        override fun onAttached(s: WifiAwareSession) {
            session = s
            if (hecho.get()) { try { s.close() } catch (e: Exception) {}; return }
            s.subscribe(SubscribeConfig.Builder().setServiceName(svc!!).build(), object : DiscoverySessionCallback() {
                override fun onSubscribeStarted(ss: SubscribeDiscoverySession) { sub = ss }
                override fun onServiceDiscovered(peer: PeerHandle, serviceSpecificInfo: ByteArray?, matchFilter: List<ByteArray>?) {
                    val ss = sub ?: return
                    if (netCb != null) return
                    tFound.set(System.currentTimeMillis())
                    peerVisto = peer
                    ss.sendMessage(peer, 1, "nx:$id".toByteArray(Charsets.UTF_8))
                    val spec = WifiAwareNetworkSpecifier.Builder(ss, peer).setPskPassphrase(pass!!).build()
                    val cb = object : ConnectivityManager.NetworkCallback() {
                        private val empezado = AtomicBoolean(false)
                        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                            val info = caps.transportInfo as? WifiAwareNetworkInfo ?: return
                            val addr = info.peerIpv6Addr ?: return
                            if (info.port <= 0 || !empezado.compareAndSet(false, true)) return
                            push(network, addr, info.port)
                        }
                        override fun onUnavailable() { fin(null, "No se formó el enlace Wi-Fi Aware en ${AW_NDP_MS / 1000} s", "AW_NDP") }
                    }
                    netCb = cb
                    try { cm.requestNetwork(NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI_AWARE).setNetworkSpecifier(spec).build(), cb, AW_NDP_MS) }
                    catch (e: Exception) { fin(null, "No se pudo pedir el enlace: ${e.message}", "AW_NDP") }
                }
                // El primer aviso al otro se perdió: uno más (sin él, el otro no pide su lado del enlace)
                override fun onMessageSendFailed(messageId: Int) {
                    val ss = sub ?: return
                    val p = peerVisto ?: return
                    if (messageId != 1 || hecho.get()) return
                    remLog("WARN", "CAMINOS", "[aw] El aviso a quien recibe $id no salió: otra vez")
                    mainHandler.postDelayed({ if (!hecho.get()) try { ss.sendMessage(p, 2, "nx:$id".toByteArray(Charsets.UTF_8)) } catch (e: Exception) {} }, 500)
                }
                override fun onSessionConfigFailed() { fin(null, "No se pudo buscar el servicio Wi-Fi Aware", "AW_SUBSCRIBE") }
            }, mainHandler)
        }
        override fun onAttachFailed() { fin(null, "Wi-Fi Aware no dejó engancharse", "AW_ATTACH") }
    }, mainHandler)
    mainHandler.postDelayed({ if (tFound.get() == 0L) fin(null, "No encontré al otro por Wi-Fi Aware en ${AW_DISCOVER_MS / 1000} s", "AW_DISCOVER") }, AW_DISCOVER_MS)
}
