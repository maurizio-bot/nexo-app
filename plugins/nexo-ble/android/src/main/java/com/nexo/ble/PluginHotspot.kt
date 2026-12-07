package com.nexo.ble

import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSpecifier
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.util.concurrent.atomic.AtomicBoolean

// B.2.10 (2) (caminos nuevos, 07-12): el PUNTO DE ACCESO LOCAL de la app (LocalOnlyHotspot) para lo mediano: reserva de Wi-Fi Direct en
// los teléfonos donde Wi-Fi Direct falla (Quick Share lo usa igual). El Bluetooth sigue de canal de control.
//  Quien RECIBE: levanta una red Wi-Fi solo para Nexbeat (nombre y contraseña los pone Android) y abre un socket.
//  Quien ENVÍA: entra a esa red con WifiNetworkSpecifier (Android 10+: el sistema le pide al usuario confirmarlo con su aviso, una vez por
//    envío; si no acepta, el archivo sigue por el Bluetooth) y se conecta al socket de quien la levantó (la puerta de esa red).
// La red no da internet (se pide sin NET_CAPABILITY_INTERNET): el internet del teléfono sigue por donde iba. Al acabar se suelta todo.

private const val HS_START_MS = 12_000L     // levantar el punto de acceso
private const val HS_JOIN_MS = 45_000       // entrar (incluye que el usuario acepte el aviso de Android)

private fun NexoBlePlugin.hsWm(): WifiManager? = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
private fun NexoBlePlugin.hsCm(): ConnectivityManager = context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

internal fun NexoBlePlugin.hsEstado(): JSObject =
    JSObject().put("has", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && context.packageManager.hasSystemFeature(PackageManager.FEATURE_WIFI))
        .put("granted", wdPermissionGranted()).put("wifiOn", try { hsWm()?.isWifiEnabled ?: false } catch (e: Exception) { false })

private fun NexoBlePlugin.hsNo(call: PluginCall): WifiManager? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("punto de acceso de la app: Android 10+", "HS_UNAVAILABLE"); return null }
    val wm = hsWm() ?: run { call.reject("sin Wi-Fi", "HS_UNAVAILABLE"); return null }
    if (!wdPermissionGranted()) { call.reject("sin permiso «Dispositivos cercanos»", "HS_PERM"); return null }
    return wm
}

// Nombre, contraseña y tipo de seguridad (SoftApConfiguration.SECURITY_TYPE_*: 0 abierta, 1 WPA2, 2 WPA3 en transición, 3 WPA3)
@Suppress("DEPRECATION")
private fun hsCredenciales(r: WifiManager.LocalOnlyHotspotReservation): Triple<String, String, Int>? {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val c = r.softApConfiguration
        val ssid = c.ssid?.removeSurrounding("\"") ?: return null
        return Triple(ssid, c.passphrase ?: "", c.securityType)
    }
    val w = r.wifiConfiguration ?: return null
    val ssid = w.SSID?.removeSurrounding("\"") ?: return null
    return Triple(ssid, w.preSharedKey?.removeSurrounding("\"") ?: "", 1)
}

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.hsHostImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val token = call.getString("token") ?: ""
    val expect = (call.getInt("size") ?: 0).toLong()
    if (!CaminoNuevo.tokenOk(token) || expect <= 0 || expect > CaminoNuevo.MAX_BYTES) { call.reject("token y tamaño requeridos", "HS_UNAVAILABLE"); return }
    val wm = hsNo(call) ?: return
    val turno = CaminoNuevo.turno(CaminoNuevo.HOTSPOT)
    if (!turno.tomar("in", id)) { call.reject("punto de acceso ocupado con ${turno.quien()}", "HS_BUSY"); return }
    val t0 = System.currentTimeMillis()
    val resuelto = AtomicBoolean(false)
    var res: WifiManager.LocalOnlyHotspotReservation? = null
    fun ko(msg: String, code: String) {
        if (!resuelto.compareAndSet(false, true)) return
        remLog("WARN", "CAMINOS", "[hs] No se levanta el punto de acceso para $id: $msg")
        try { res?.close() } catch (e: Exception) {}
        turno.soltar("in", id); call.reject(msg, code)
    }
    try {
        wm.startLocalOnlyHotspot(object : WifiManager.LocalOnlyHotspotCallback() {
            override fun onStarted(r: WifiManager.LocalOnlyHotspotReservation) {
                res = r
                if (resuelto.get()) { try { r.close() } catch (e: Exception) {}; return }
                val cr = hsCredenciales(r) ?: run { ko("el punto de acceso no dio su nombre", "HS_START"); return }
                try {
                    val srv = java.net.ServerSocket(0)
                    if (!resuelto.compareAndSet(false, true)) { srv.close(); r.close(); return }
                    remLog("INFO", "CAMINOS", "[hs] Punto de acceso listo para $id en ${System.currentTimeMillis() - t0} ms (seguridad ${cr.third}), puerto ${srv.localPort}")
                    call.resolve(JSObject().put("ssid", cr.first).put("pass", cr.second).put("sec", cr.third).put("port", srv.localPort).put("setupMs", System.currentTimeMillis() - t0))
                    caminoServir(CaminoNuevo.HOTSPOT, id, token, expect, CaminoNuevo.ACCEPT_MS, caminoTcpAccept(srv), { try { srv.close() } catch (e: Exception) {} }) { try { r.close() } catch (e: Exception) {} }
                } catch (e: Exception) { ko("Socket no disponible: ${e.message}", "HS_SOCKET") }
            }
            override fun onStopped() { remLog("INFO", "CAMINOS", "[hs] El sistema bajó el punto de acceso de $id") }
            override fun onFailed(reason: Int) { ko("No se pudo levantar el punto de acceso ($reason)", CaminoNuevo.hsFallo(reason)) }
        }, mainHandler)
    } catch (e: SecurityException) { ko("sin permiso o con la ubicación apagada: ${e.message}", "HS_PERM") }
    catch (e: IllegalStateException) { ko("ya hay un punto de acceso de la app: ${e.message}", "HS_BUSY") }
    catch (e: Exception) { ko("No se pudo levantar el punto de acceso: ${e.message}", "HS_START") }
    mainHandler.postDelayed({ ko("el punto de acceso no respondió en ${HS_START_MS / 1000} s", "HS_START") }, HS_START_MS)
}

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.hsSendImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val ssid = call.getString("ssid") ?: ""
    val pass = call.getString("pass") ?: ""
    val sec = call.getInt("sec") ?: 1
    val port = call.getInt("port") ?: 0
    val token = call.getString("token") ?: ""
    val data = call.getString("data") ?: ""
    if (ssid.isEmpty() || ssid.length > 32 || (sec != 0 && !CaminoNuevo.passOk(pass)) || port !in 1..65535 || !CaminoNuevo.tokenOk(token) || data.isEmpty()) { call.reject("credenciales no válidas", "HS_SEND"); return }
    val wm = hsNo(call) ?: return
    if (!wm.isWifiEnabled) { call.reject("Wi-Fi apagado", "HS_WIFI_OFF"); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val turno = CaminoNuevo.turno(CaminoNuevo.HOTSPOT)
    if (!turno.tomar("out", id)) { call.reject("punto de acceso ocupado con ${turno.quien()}", "HS_BUSY"); return }
    val bytes = data.toByteArray(Charsets.UTF_8)
    val cm = hsCm()
    val t0 = System.currentTimeMillis()
    val hecho = AtomicBoolean(false)
    var netCb: ConnectivityManager.NetworkCallback? = null
    fun fin(ok: JSObject?, msg: String, code: String) {
        if (!hecho.compareAndSet(false, true)) return
        mainHandler.post { netCb?.let { try { cm.unregisterNetworkCallback(it) } catch (e: Exception) {} } }   // sale de esa red
        turno.soltar("out", id)
        if (ok != null) call.resolve(ok)
        else { remLog("WARN", "CAMINOS", "[hs] Envío de $id por el punto de acceso del otro: $msg"); call.reject(msg, code) }
    }
    val b = WifiNetworkSpecifier.Builder().setSsid(ssid)
    when (sec) { 0 -> {}; 3 -> b.setWpa3Passphrase(pass); else -> b.setWpa2Passphrase(pass) }   // 2 (transición) admite WPA2
    val req = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        .setNetworkSpecifier(b.build()).build()
    val cb = object : ConnectivityManager.NetworkCallback() {
        private val empezado = AtomicBoolean(false)
        override fun onAvailable(network: Network) {
            if (!empezado.compareAndSet(false, true)) return
            val tJoin = System.currentTimeMillis()
            val lp = try { cm.getLinkProperties(network) } catch (e: Exception) { null }
            val gws = lp?.routes?.mapNotNull { r -> r.gateway?.hostAddress } ?: emptyList()
            val dhcp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) try { lp?.dhcpServerAddress?.hostAddress } catch (e: Exception) { null } else null
            val propias = lp?.linkAddresses?.mapNotNull { it.address?.hostAddress } ?: emptyList()
            val gw = CaminoNuevo.hsGateway(gws, dhcp, propias) ?: run { fin(null, "sin dirección de quien levantó el punto de acceso", "HS_JOIN"); return }
            Thread {
                try {
                    network.socketFactory.createSocket().use { s ->
                        s.connect(java.net.InetSocketAddress(gw, port), 10000)
                        s.soTimeout = (15000 + PayloadNet.ACK_WAIT_MS + bytes.size / 20).toInt()
                        if (!CaminoNuevo.enviar(s.getInputStream(), s.getOutputStream(), id, token, bytes)) throw Exception("sin confirmación")
                    }
                    val now = System.currentTimeMillis()
                    remLog("INFO", "CAMINOS", "[hs] Enviado $id (${bytes.size / 1024} KB) en ${now - t0} ms (entrar ${tJoin - t0} ms, envío ${now - tJoin} ms)")
                    fin(JSObject().put("ok", true).put("bytes", bytes.size).put("ms", now - t0).put("setupMs", tJoin - t0).put("xferMs", now - tJoin), "", "")
                } catch (e: Exception) { fin(null, "Envío fallido: ${e.message}", "HS_SEND") }
            }.start()
        }
        override fun onUnavailable() { fin(null, "No se pudo entrar al punto de acceso del otro (¿no se aceptó el aviso de Android?)", "HS_JOIN") }
    }
    netCb = cb
    try { cm.requestNetwork(req, cb, HS_JOIN_MS) } catch (e: Exception) { fin(null, "No se pudo pedir la red: ${e.message}", "HS_JOIN") }
}
