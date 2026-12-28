package com.nexo.ble

import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.aware.AttachCallback
import android.net.wifi.aware.DiscoverySession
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
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.net.InetAddress
import java.util.concurrent.atomic.AtomicBoolean

// F-38 (dueño 26-12): UN enlace sostenido por Wi-Fi Aware, para los textos (aware_enlace.js; apagado en la app: si nadie lo pide, aquí no
// corre nada). Es la red de PluginAware sin el socket de una transferencia: por ella conecta LanHub, así que la app ve un enlace local más.
//  Quien RECIBE (caminoHost con enlace: 1): publica un servicio al azar y pide la red con el puerto de LanHub.
//  Quien ABRE (caminoSend con enlace: 1): lo busca, pide la red y conecta LanHub a la dirección que trae.
// F-255: el mismo enlace, en una llamada, puede ir por Wi-Fi Direct (WdEnlace.kt, wd = true): cambia cómo se monta la red; lo demás es de aquí.
// Mientras dura, el turno de Aware (o el de Wi-Fi Direct) es suyo. Lo cierra la app (caminoCancel con enlace: 1) y, por si está congelada, `vigila` de aquí.

private const val AE_MONTAR_MS = 45_000L
private const val AE_MIRA_MS = 30_000L
private const val AE_NDP_MS = 20_000

internal class AwareEnlace(val id: String, val nx: String, val dir: String, val wd: Boolean = false) {
    @Volatile var aviso: android.content.BroadcastReceiver? = null   // Wi-Fi Direct: lo que Android dice del grupo
    @Volatile var session: WifiAwareSession? = null
    @Volatile var disc: DiscoverySession? = null
    @Volatile var netCb: ConnectivityManager.NetworkCallback? = null
    @Volatile var peer: PeerHandle? = null
    @Volatile var addr: InetAddress? = null      // la dirección del otro en esta red
    @Volatile var red: Network? = null           // la red del enlace: por ella va también el socket de un archivo grande
    val grandes = java.util.concurrent.CopyOnWriteArraySet<java.io.Closeable>()
    val cita = AwareCita(id)
    val fin = AtomicBoolean(false)
    val resuelto = AtomicBoolean(false)
    companion object {
        @Volatile var act: AwareEnlace? = null
        // La app canceló antes de que empezara (se esperaba a bajar el Wi-Fi Direct preparado): al empezar, no
        private val cancelados = LinkedHashSet<String>()
        fun cancela(id: String) = synchronized(cancelados) { cancelados.add(id); if (cancelados.size > 8) cancelados.remove(cancelados.first()) }
        fun cancelado(id: String) = synchronized(cancelados) { cancelados.remove(id) }
    }
}

private fun NexoBlePlugin.aeCm() = context.applicationContext.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as ConnectivityManager

/** Quita el enlace: la conexión que va por él (no otra que ya vaya por el Wi-Fi local), la red, el servicio y el turno. false = ya no estaba. */
internal fun NexoBlePlugin.awareEnlaceFin(e: AwareEnlace?, why: String): Boolean {
    if (e == null || !e.fin.compareAndSet(false, true)) return false
    remLog("INFO", "CAMINOS", "[aw] Enlace ${e.id} cerrado: $why")
    e.addr?.let { lanHub?.closeSi(e.nx, it) }
    e.grandes.forEach { try { it.close() } catch (x: Exception) {} }   // sin red no acaba solo: falla ya y sigue por otro camino
    e.netCb?.let { try { aeCm().unregisterNetworkCallback(it) } catch (x: Exception) {} }
    try { e.disc?.close() } catch (x: Exception) {}
    try { e.session?.close() } catch (x: Exception) {}
    if (e.wd) wdEnlaceBaja(e) else CaminoNuevo.turno(CaminoNuevo.AWARE).soltar(e.dir, e.id)
    synchronized(AwareEnlace) { if (AwareEnlace.act === e) { AwareEnlace.act = null; lanHub?.cuentaUso = false } }
    return true
}

/** ¿La conexión de LanHub con ese contacto va por el enlace? (por la dirección del otro o, si aún no se sabe, por la interfaz) */
internal fun NexoBlePlugin.awareEnlaceEs(nx: String): Boolean {
    val e = AwareEnlace.act?.takeIf { it.nx == nx.lowercase() } ?: return false
    val a = lanHub?.address(nx) ?: return false
    if (a == e.addr) return true
    if (e.wd) return wdEnlaceEs(a).also { if (it) e.addr = a }   // quien monta el grupo sabe la dirección del otro al entrar su conexión
    // La conexión que entra puede traer solo el número de la interfaz, sin su nombre
    val a6 = a as? java.net.Inet6Address ?: return false
    val ifn = a6.scopedInterface ?: try { if (a6.scopeId > 0) java.net.NetworkInterface.getByIndex(a6.scopeId) else null } catch (x: Exception) { null }
    return ifn?.name?.startsWith("aware") == true
}

/** Archivo grande: si la conexión con ese contacto va por el enlace, su socket se ata a esa red (por otra, esa dirección no lleva a nadie). */
internal fun NexoBlePlugin.awareEnlaceAta(nx: String, s: java.net.Socket) {
    if (!awareEnlaceEs(nx)) return
    val e = AwareEnlace.act?.takeIf { it.nx == nx.lowercase() } ?: return
    if (!e.wd) (e.red ?: throw java.io.IOException("enlace Wi-Fi Aware sin red")).bindSocket(s)   // la del grupo Direct se alcanza sin atarse, como en sus envíos
    e.grandes.add(s)
    if (e.fin.get()) { e.grandes.remove(s); throw java.io.IOException("enlace Wi-Fi Aware cerrado") }
}
/** Quien recibe un archivo grande por el enlace: su espera y su conexión se cierran con él (si no, seguirían leyendo un archivo que ya va por otro camino). */
internal fun NexoBlePlugin.awareEnlaceEspera(nx: String, s: java.io.Closeable) {
    if (!awareEnlaceEs(nx)) return
    val e = AwareEnlace.act?.takeIf { it.nx == nx.lowercase() } ?: return
    e.grandes.add(s)
    if (e.fin.get()) try { s.close() } catch (x: Exception) {}
}
internal fun awareEnlaceSuelta(s: java.io.Closeable) { AwareEnlace.act?.grandes?.remove(s) }

internal fun NexoBlePlugin.awareEnlaceCancelImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val e = AwareEnlace.act
    if (e == null || e.id != id) AwareEnlace.cancela(id)
    call.resolve(JSObject().put("cancelled", e != null && e.id == id && awareEnlaceFin(e, "lo pide la app")))
}

private fun NexoBlePlugin.aeEmpieza(call: PluginCall, dir: String): Pair<AwareEnlace, WifiAwareManager>? {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return null }
    val nx = call.getString("nx")?.lowercase() ?: run { call.reject("nx requerido"); return null }
    if ((lanHub?.port ?: 0) <= 0) { call.reject("Wi-Fi local sin iniciar", "AW_UNAVAILABLE"); return null }
    if (AwareEnlace.cancelado(id)) { call.reject("cancelado", "AW_BUSY"); return null }
    if (AwareEnlace.act?.wd == true) { call.reject("hay un enlace por Wi-Fi Direct", "AW_BUSY"); return null }
    val m = awNo(call) ?: return null
    val turno = CaminoNuevo.turno(CaminoNuevo.AWARE)
    if (!turno.tomar(dir, id)) { call.reject("Wi-Fi Aware ocupado con ${turno.quien()}", "AW_BUSY"); return null }
    val e = AwareEnlace(id, nx, dir)
    AwareEnlace.act = e; lanHub?.cuentaUso = true
    return Pair(e, m)
}

internal fun NexoBlePlugin.aeKo(e: AwareEnlace, call: PluginCall, msg: String, code: String) {
    if (e.resuelto.compareAndSet(false, true)) { remLog("WARN", "CAMINOS", "[aw] Enlace ${e.id}: $msg"); call.reject(msg, code) }
    awareEnlaceFin(e, msg)
}

// Pide la red con el otro. `lista`: ya se sabe su dirección (y su puerto, si es él quien espera la conexión)
private fun NexoBlePlugin.aeRed(e: AwareEnlace, spec: WifiAwareNetworkSpecifier, noSeFormo: () -> Unit, lista: (Network, InetAddress, Int) -> Unit) {
    val cb = object : ConnectivityManager.NetworkCallback() {
        private val una = AtomicBoolean(false)
        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
            val info = caps.transportInfo as? WifiAwareNetworkInfo ?: return
            val a = info.peerIpv6Addr ?: return
            e.addr = a; e.red = network
            if (!e.fin.get() && una.compareAndSet(false, true)) lista(network, a, info.port)
        }
        override fun onUnavailable() { noSeFormo() }
        override fun onLost(network: Network) { awareEnlaceFin(e, "se perdió la red Aware") }
    }
    e.netCb = cb
    aeCm().requestNetwork(NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI_AWARE).setNetworkSpecifier(spec).build(), cb, AE_NDP_MS)
    if (e.fin.get()) try { aeCm().unregisterNetworkCallback(cb) } catch (x: Exception) {}   // se cerró mientras se pedía
}

// Respaldo del cierre por falta de uso: la app congelada no lo hace. Mira cada 30 s, y solo mientras hay enlace.
internal fun NexoBlePlugin.aeVigila(e: AwareEnlace, t0: Long) {
    mainHandler.postDelayed({
        if (!e.fin.get()) {
            if (e.wd) {   // sigue siendo suyo: el turno caduca a los 30 min y una llamada dura más
                wdTurno.tomar(e.dir, e.id)
                if (e.fin.get()) { wdTurno.soltar(e.dir, e.id); return@postDelayed }   // se cerró justo ahora
            }
            val quieto = e.addr?.let { lanHub?.quietoSi(e.nx, it) } ?: -1L
            if (quieto < 0 && android.os.SystemClock.elapsedRealtime() - t0 > AE_MONTAR_MS) awareEnlaceFin(e, "sin conexión por él")
            // Un archivo grande va por otro socket (LanHub no lo ve): con uno en marcha no se cierra
            else if (quieto > LanHub.ENLACE_QUIETO_MS && BigLanBusy.cuantos() == 0) awareEnlaceFin(e, "${quieto / 1000} s sin uso")
            else aeVigila(e, t0)
        }
    }, AE_MIRA_MS)
}

@android.annotation.SuppressLint("MissingPermission", "NewApi")
internal fun NexoBlePlugin.awareEnlaceHostImpl(call: PluginCall) {
    val (e, m) = aeEmpieza(call, "in") ?: return
    val svc = CaminoNuevo.SVC_PREFIX + CaminoNuevo.rnd(10)
    val pass = CaminoNuevo.rnd(24)
    val t0 = android.os.SystemClock.elapsedRealtime()
    m.attach(object : AttachCallback() {
        override fun onAttached(s: WifiAwareSession) {
            e.session = s
            if (e.fin.get()) { s.close(); return }
            s.publish(PublishConfig.Builder().setServiceName(svc).build(), object : DiscoverySessionCallback() {
                override fun onPublishStarted(ps: PublishDiscoverySession) {
                    e.disc = ps
                    if (e.fin.get()) { ps.close(); return }
                    if (e.resuelto.compareAndSet(false, true)) call.resolve(JSObject().put("svc", svc).put("pass", pass).put("ms", android.os.SystemClock.elapsedRealtime() - t0))
                }
                override fun onMessageReceived(peer: PeerHandle, message: ByteArray) {
                    if (!e.cita.esHola(message) || e.fin.get()) return
                    if (e.netCb != null) { try { e.disc?.sendMessage(peer, 4, e.cita.lista()) } catch (x: Exception) {}; return }   // no le llegó la respuesta
                    val ps = e.disc as? PublishDiscoverySession ?: return
                    val port = lanHub?.port ?: 0
                    if (port <= 0) { awareEnlaceFin(e, "Wi-Fi local parado"); return }
                    try {
                        aeRed(e, WifiAwareNetworkSpecifier.Builder(ps, peer).setPskPassphrase(pass).setPort(port).setTransportProtocol(6).build(),
                            { awareEnlaceFin(e, "no se formó la red") }) { _, _, _ -> remLog("INFO", "CAMINOS", "[aw] Enlace ${e.id}: red lista en ${android.os.SystemClock.elapsedRealtime() - t0} ms; espero su conexión") }
                        ps.sendMessage(peer, 3, e.cita.lista())   // mi lado ya está pedido: ahora él
                    } catch (x: Exception) { awareEnlaceFin(e, "no se pudo pedir la red: ${x.message}") }
                }
                override fun onSessionConfigFailed() { aeKo(e, call, "No se pudo publicar el servicio Wi-Fi Aware", "AW_PUBLISH") }
                override fun onSessionTerminated() { awareEnlaceFin(e, "Android cerró el servicio") }
            }, mainHandler)
        }
        override fun onAttachFailed() { aeKo(e, call, "Wi-Fi Aware no dejó engancharse", "AW_ATTACH") }
    }, mainHandler)
    mainHandler.postDelayed({ if (!e.resuelto.get()) aeKo(e, call, "Wi-Fi Aware no respondió", "AW_ATTACH") }, 10_000L)
    aeVigila(e, t0)
}

@android.annotation.SuppressLint("MissingPermission", "NewApi")
internal fun NexoBlePlugin.awareEnlaceSendImpl(call: PluginCall) {
    val svc = call.getString("svc")
    val pass = call.getString("pass")
    if (!CaminoNuevo.svcOk(svc) || !CaminoNuevo.passOk(pass)) { call.reject("credenciales no válidas", "AW_SEND"); return }
    val (e, m) = aeEmpieza(call, "out") ?: return
    val t0 = android.os.SystemClock.elapsedRealtime()
    var tA = t0; var tD = t0; var tR = t0   // F-255: cuánto tarda cada fase (diagnóstico)
    m.attach(object : AttachCallback() {
        override fun onAttached(s: WifiAwareSession) {
            e.session = s; tA = android.os.SystemClock.elapsedRealtime()
            if (e.fin.get()) { s.close(); return }
            s.subscribe(SubscribeConfig.Builder().setServiceName(svc!!).build(), object : DiscoverySessionCallback() {
                override fun onSubscribeStarted(ss: SubscribeDiscoverySession) { e.disc = ss; if (e.fin.get()) ss.close() }
                override fun onServiceDiscovered(peer: PeerHandle, serviceSpecificInfo: ByteArray?, matchFilter: List<ByteArray>?) {
                    val ss = e.disc as? SubscribeDiscoverySession ?: return
                    if (e.peer != null || e.fin.get()) return
                    e.peer = peer; tD = android.os.SystemClock.elapsedRealtime()
                    try { ss.sendMessage(peer, 1, e.cita.hola()) } catch (x: Exception) { aeKo(e, call, "No se pudo avisar al otro: ${x.message}", "AW_NDP"); return }
                    mainHandler.postDelayed({ if (!e.fin.get() && e.cita.pide()) pideRed(ss, peer) }, AwareCita.OK_MS)
                }
                override fun onMessageReceived(peer: PeerHandle, message: ByteArray) {
                    val ss = e.disc as? SubscribeDiscoverySession ?: return
                    if (e.cita.esLista(message) && !e.fin.get() && e.cita.pide()) pideRed(ss, peer)
                }
                private fun pideRed(ss: SubscribeDiscoverySession, peer: PeerHandle) {
                    try {
                        aeRed(e, WifiAwareNetworkSpecifier.Builder(ss, peer).setPskPassphrase(pass!!).build(), {
                            if (!e.fin.get() && e.cita.repite(AE_MONTAR_MS - (android.os.SystemClock.elapsedRealtime() - t0)))
                                mainHandler.postDelayed({ if (!e.fin.get()) { e.netCb = null; pideRed(ss, peer) } }, AwareCita.REPITE_MS)
                            else aeKo(e, call, "No se formó el enlace Wi-Fi Aware", "AW_NDP")
                        }) { net, addr, port ->
                            tR = android.os.SystemClock.elapsedRealtime()
                            val hub = lanHub
                            if (hub == null || port <= 0) aeKo(e, call, "sin puerto del otro", "AW_NDP")
                            // La dirección es de enlace local: trae su interfaz (scope) y el socket se ata a esa red
                            else hub.connectPor(addr, port, { net.bindSocket(it) }) { ok, msg ->
                                if (!ok) aeKo(e, call, "No conecta por Wi-Fi Aware: $msg", "AW_SEND")
                                else if (e.resuelto.compareAndSet(false, true)) {
                                    val ya = android.os.SystemClock.elapsedRealtime()
                                    call.resolve(JSObject().put("ok", true).put("setupMs", ya - t0).put("fases", JSObject().put("adjuntar", tA - t0).put("descubrir", tD - tA).put("red", tR - tD).put("conectar", ya - tR)))
                                }
                            }
                        }
                    } catch (x: Exception) { aeKo(e, call, "No se pudo pedir el enlace: ${x.message}", "AW_NDP") }
                }
                // El aviso al otro se perdió: uno más (sin él no pide su lado de la red)
                override fun onMessageSendFailed(messageId: Int) {
                    val ss = e.disc as? SubscribeDiscoverySession ?: return
                    val p = e.peer ?: return
                    if (messageId == 1) mainHandler.postDelayed({ if (!e.fin.get()) try { ss.sendMessage(p, 2, e.cita.hola()) } catch (x: Exception) {} }, 500)
                }
                override fun onSessionConfigFailed() { aeKo(e, call, "No se pudo buscar el servicio Wi-Fi Aware", "AW_SUBSCRIBE") }
                override fun onSessionTerminated() { aeKo(e, call, "Android cerró la búsqueda", "AW_SUBSCRIBE") }
            }, mainHandler)
        }
        override fun onAttachFailed() { aeKo(e, call, "Wi-Fi Aware no dejó engancharse", "AW_ATTACH") }
    }, mainHandler)
    mainHandler.postDelayed({ if (!e.resuelto.get() && e.peer == null) aeKo(e, call, "No encontré al otro por Wi-Fi Aware", "AW_DISCOVER") }, 20_000L)
    aeVigila(e, t0)
}
