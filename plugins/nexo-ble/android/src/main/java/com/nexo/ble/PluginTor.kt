package com.nexo.ble

import android.content.Context
import android.content.Intent
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import org.json.JSONObject

// Tor: TorService, servicio oculto y LanHub por SOCKS.
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

internal fun NexoBlePlugin.torStatusImpl(call: PluginCall) {
    val peers = JSArray()
    torHub?.quality()?.forEach { (nx, rtt, idle) -> peers.put(JSObject().put("nx", nx).put("rtt", rtt).put("idle", idle)) }
    call.resolve(JSObject().put("supported", true).put("running", torSvc != null).put("onion", torOnion).put("port", TOR_PORT)
        .put("starting", torStarting).put("peers", peers))
}

internal fun NexoBlePlugin.torStartImpl(call: PluginCall) {
    val nx = call.getString("nexoId")?.lowercase() ?: run { call.reject("nexoId requerido"); return }
    // Decisión 13A: la app dice si es «Usar Tor siempre» (se guarda: la escucha sin la app también espera a Tor y sale por él)
    call.getBoolean("always")?.let { TorRoute.save(context.filesDir, it) }
    if (torOnion.isNotEmpty() && torHub != null) { call.resolve(JSObject().put("onion", torOnion).put("port", TOR_PORT)); return }
    val mio = TorKeep.paradas.get(); val sigue = { TorKeep.paradas.get() == mio } // F-157
    if (torStarting && torArranque == mio) { call.resolve(JSObject().put("starting", true)); return }
    torStarting = true; torArranque = mio
    call.resolve(JSObject().put("starting", true))
    TorKeep.exec.execute {
        try {
            if (!sigue()) return@execute
            remLog("INFO", "TOR", "Arrancando Tor…")
            val svc = torBindService() ?: throw Exception("no arranca el servicio de Tor")
            // Esperar a Tor listo (circuito armado) y a su puerto SOCKS
            val t0 = System.currentTimeMillis()
            var ctl = svc.torControlConnection
            while (sigue() && System.currentTimeMillis() - t0 < 180000L) {
                ctl = svc.torControlConnection
                val boot = try { ctl?.getInfo("status/bootstrap-phase") ?: "" } catch (e: Exception) { "" }
                if (ctl != null && boot.contains("PROGRESS=100") && svc.getSocksPort() > 0) break
                Thread.sleep(1000)
            }
            if (!sigue()) { remLog("INFO", "TOR", "Tor: se pidió apagarlo mientras arrancaba"); return@execute }
            if (ctl == null || svc.getSocksPort() <= 0) throw Exception("Tor no terminó de arrancar")
            val proxy = java.net.Proxy(java.net.Proxy.Type.SOCKS, java.net.InetSocketAddress("127.0.0.1", svc.getSocksPort()))
            TorRoute.proxy = proxy   // 13A: desde aquí lo de internet puede salir por Tor (relés de la app y nativos, toque)
            val hub = torHub ?: LanHub({ nx }, object : LanHub.Listener {
                override fun onUp(nx: String) { remLog("INFO", "TOR", "Conectado con $nx por Tor"); notifyListeners("onTorUp", JSObject().put("nx", nx), true) }
                override fun onDown(nx: String) { notifyListeners("onTorDown", JSObject().put("nx", nx), true) }
                override fun onDown(nx: String, motivo: String) { notifyListeners("onTorDown", JSObject().put("nx", nx), true) }
                override fun onMessage(nx: String, text: String) { notifyListeners("onTorMessage", JSObject().put("nx", nx).put("content", text), true) }
                override fun onLog(level: String, message: String) { remLog(level, "TOR", message) }
            }, 15000L, 90000L, proxy, java.net.InetAddress.getByName("127.0.0.1"), { android.os.SystemClock.elapsedRealtime() }).also { torHub = it }
            val port = hub.start()
            // Servicio oculto: misma dirección siempre (clave guardada cifrada)
            val saved = try { atRest().read(TOR_KEY_FILE)?.let { org.json.JSONObject(it).optString("k") } } catch (e: Exception) { null }
            val res = ctl.addOnion(if (saved.isNullOrEmpty()) "NEW:ED25519-V3" else saved, mapOf(TOR_PORT to "127.0.0.1:$port"))
            // Ronda 2765: jtorctl devuelve "onionAddress"/"onionPrivKey" (TorOnion.kt); antes se leía ServiceID y nunca
            // se encontraba la dirección ("sin dirección .onion" en los teléfonos)
            TorOnion.privateKey(res)?.let { atRest().write(TOR_KEY_FILE, org.json.JSONObject().put("k", it).toString()) }
            val dir = TorOnion.address(res) ?: throw Exception("sin dirección .onion (respuesta: " + res.keys.joinToString() + ")")
            if (!sigue()) { // se apagó entre medias: nada se queda encendido (a dormir lo pone la parada, que va detrás)
                if (TorRoute.proxy === proxy) TorRoute.proxy = null
                if (torHub === hub) torHub = null
                try { hub.stop() } catch (e: Exception) { }
                try { ctl.delOnion(dir.removeSuffix(".onion")) } catch (e: Exception) { }
                return@execute
            }
            torOnion = dir
            remLog("INFO", "TOR", "Tor listo en " + (System.currentTimeMillis() - t0) / 1000 + " s")
            notifyListeners("onTorReady", JSObject().put("onion", torOnion).put("port", TOR_PORT), true)
        } catch (e: Exception) {
            remLog("WARN", "TOR", "Tor no disponible: ${e.message}")
            notifyListeners("onTorReady", JSObject().put("error", e.message ?: "error"), true)
        } finally { if (torArranque == mio) torStarting = false }
    }
}

// Enlazar con TorService (en este proceso) y esperar a tenerlo
private fun NexoBlePlugin.torBindService(): org.torproject.jni.TorService? {
    // 3324: una sola conexión con TorService para todo el proceso (TorKeep): nunca se suelta (soltarla tumba el proceso)
    val s = TorKeep.bind(context) ?: return null
    TorKeep.active()
    torSvc = s
    return s
}

internal fun NexoBlePlugin.torConnectImpl(call: PluginCall) {
    // Decisión 13A: con `url` es un WebSocket a un relé (wss://) por el SOCKS de Tor para la app (el WebView no sabe usar un SOCKS);
    // con `post`, el toque (POST al enviador) por Tor. Lo de siempre (.onion de un contacto) sigue abajo.
    call.getString("url")?.let { torWsOpen(call, it); return }
    call.getString("post")?.let { torPost(call, it); return }
    val host = call.getString("host") ?: run { call.reject("host requerido"); return }
    val port = call.getInt("port") ?: TOR_PORT
    val hub = torHub ?: run { call.reject("Tor no listo", "TOR_DOWN"); return }
    if (!host.endsWith(".onion")) { call.reject("solo direcciones .onion"); return }
    hub.connect(host, port)
    call.resolve(JSObject().put("connecting", true))
}

internal fun NexoBlePlugin.torSendImpl(call: PluginCall) {
    call.getString("ws")?.let { id -> prestadas[id]?.let { p -> val c = call.getString("content") ?: ""; NetBgDescansa.enSuHilo(p.second, { p.first.manda(c) }) { if (it) call.resolve(JSObject().put("sent", true)) else call.reject("sin conexión", "TOR_DOWN") }; return }
        val w = torWs[id] ?: run { call.reject("sin conexión", "TOR_DOWN"); return }; val c = call.getString("content") ?: ""
        torSendExec.execute { if (w.send(c)) call.resolve(JSObject().put("sent", true)) else call.reject("sin conexión", "TOR_DOWN") }; return }
    val nx = call.getString("nx") ?: run { call.reject("nx requerido"); return }
    val content = call.getString("content") ?: run { call.reject("content requerido"); return }
    val hub = torHub ?: run { call.reject("Tor no listo", "TOR_DOWN"); return }
    torSendExec.execute {
        if (hub.send(nx, content)) call.resolve(JSObject().put("sent", true))
        else call.reject("Sin conexión Tor con $nx", "TOR_DOWN")
    }
}

internal fun NexoBlePlugin.torDropImpl(call: PluginCall) {
    call.getString("ws")?.let { id -> prestadas.remove(id)?.let { p -> p.first.acaba(call.getBoolean("deja", false) == true); p.second.shutdown() }; torWs.remove(id)?.corta(); call.resolve(JSObject().put("dropped", true)); return }
    val nx = call.getString("nx") ?: run { call.reject("nx requerido"); return }
    torHub?.close(nx)
    call.resolve(JSObject().put("dropped", true))
}

internal fun NexoBlePlugin.torStopImpl(call: PluginCall) {
    TorRoute.save(context.filesDir, false)   // 13A: el usuario apagó Tor: todo vuelve a salir directo
    torStopAll()
    call.resolve(JSObject().put("stopped", true))
}

internal fun NexoBlePlugin.torStopAll() {
    TorKeep.paradas.incrementAndGet() // F-157: el arranque a medias, si lo hay, no se queda encendido
    TorRoute.proxy = null
    prestadas.values.forEach { it.first.acaba(true); it.second.shutdown() }; prestadas.clear()
    torWs.values.forEach { try { it.close() } catch (e: Exception) {} }; torWs.clear()
    // F-157: lo que habla con Tor, fuera del hilo principal (Tor puede no contestar nunca), en el hilo de arrancarlo: si se vuelve a encender, va después
    val hub = torHub; val onion = torOnion; val svc = torSvc
    torHub = null; torOnion = ""; torBind = null; torSvc = null
    TorKeep.exec.execute {
        val tarde = java.util.concurrent.atomic.AtomicBoolean()
        val t = Thread({
            try { hub?.stop() } catch (e: Throwable) {}
            // 3324: el servicio oculto se quita, pero Tor NO se apaga (apagarlo dentro del proceso lo tumba: SIGABRT en tor_cond_wait); se duerme
            try { if (onion.isNotEmpty() && !tarde.get()) svc?.torControlConnection?.delOnion(onion.removeSuffix(".onion")) } catch (e: Throwable) {}
            if (!tarde.get() && !TorRoute.always && TorRoute.proxy == null) TorKeep.dormant()
        }, "nexo-tor-para").apply { isDaemon = true }
        t.start(); try { t.join(10_000L) } catch (e: InterruptedException) { }; tarde.set(true) // si Tor no contesta, lo que venga detrás no espera más
    }
}

// ===== Decisión 13A (23-11): los WebSocket de la app a los relés por Tor =====
// El WebView no puede usar un SOCKS: con «Usar Tor siempre» la app abre cada relé por aquí (net_tor.js TorWs) y el nativo lo conecta con
// WsClient por el SOCKS de Tor. Avisos a la app: onTorWs { ws, ev: 'open' | 'msg' | 'close', data }.
internal val torWs = java.util.concurrent.ConcurrentHashMap<String, WsClient>()
private val torWsExec = java.util.concurrent.Executors.newCachedThreadPool(hilosDe("nexo-tor-ws"))

// F-86: con el Wi-Fi sin internet, la app abre los relés y el toque por aquí en la red de datos ({datos: true}). Si ya se soltaron, o con
// «Usar Tor siempre», se rechaza y la app reintenta por su camino.
private fun NexoBlePlugin.torWsOpen(call: PluginCall, url: String) {
    val id = call.getString("ws") ?: run { call.reject("ws requerido"); return }
    if (call.getBoolean("presta", false) == true) return presta(call, url, id)
    val datos = call.getBoolean("datos", false) == true; val red = if (datos) NetDatos.salida() else null
    if (datos && red == null) { call.reject("los datos ya se soltaron", "SIN_DATOS"); return }
    val via = if (datos) null else TorRoute.proxy ?: run { call.reject("Tor no listo", "TOR_DOWN"); return }   // nunca directo
    if (!WsClient.urlOk(url) || torWs.size >= 24) { call.reject("relé no válido", "TOR_WS"); return }
    var self: WsClient? = null
    val ws = WsClient(url, { t -> notifyListeners("onTorWs", JSObject().put("ws", id).put("ev", "msg").put("data", t)) }, { why ->
        if (self != null && torWs.remove(id, self)) notifyListeners("onTorWs", JSObject().put("ws", id).put("ev", "close").put("data", why))
    }, if (red != null) 15000 else 30000, via, red, causa = null) // sus paquetes los cuenta la app (uso_red.js)
    self = ws
    torWs[id] = ws
    call.resolve(JSObject().put("connecting", true))
    torWsExec.execute {
        try { if (datos && TorRoute.always) throw IllegalStateException("Usar Tor siempre"); ws.connect(); if (torWs[id] === ws) notifyListeners("onTorWs", JSObject().put("ws", id).put("ev", "open")) else ws.close() }
        catch (e: Throwable) { if (torWs.remove(id, ws)) notifyListeners("onTorWs", JSObject().put("ws", id).put("ev", "close").put("data", e.message ?: "error")) }
    }
}

// F-240: la conexión que el teléfono ya tiene en ese relé, identificada, para la app (NetBgDescansa.Prestada). presta = false: que abra la suya.
// Un hilo por conexión: con una parada, las demás siguen, y cortarla no espera (torDrop)
private val prestadas = java.util.concurrent.ConcurrentHashMap<String, Pair<NetBgDescansa.Prestada, java.util.concurrent.ExecutorService>>()
private fun NexoBlePlugin.presta(call: PluginCall, url: String, id: String) = torWsExec.execute {
    val d = try { NexoBlePlugin.netBgShared?.rele(url)?.takeUnless { TorRoute.always }?.presta { t ->
        if (t == null) prestadas.remove(id)?.second?.shutdown(); notifyListeners("onTorWs", JSObject().put("ws", id).put("ev", if (t == null) "close" else "msg").put("data", t ?: "se cerró"))
    } } catch (e: Throwable) { null }
    if (d != null) { prestadas[id] = d.first to java.util.concurrent.Executors.newSingleThreadExecutor(hilosDe("nexo-prestada")); if (!d.first.ws.open) prestadas.remove(id)?.second?.shutdown() }
    if (d == null || !d.first.ws.open) call.resolve(JSObject().put("presta", false))
    else call.resolve(JSObject().put("presta", true).put("reto", d.second.optString("reto")).put("pubs", JSArray(d.second.optJSONArray("pubs")?.toString() ?: "[]")))
}

// El toque por Tor: solo a nuestro enviador (S-D5) y sin seguir redirecciones
private fun NexoBlePlugin.torPost(call: PluginCall, url: String) {
    val body = call.getString("body") ?: ""
    if (!TorRoute.wakeUrlOk(url) || body.length > 8192) { call.reject("dirección no válida", "TOR_POST"); return }
    val datos = call.getBoolean("datos", false) == true
    if (datos && NetDatos.salida() == null) { call.reject("los datos ya se soltaron", "SIN_DATOS"); return }
    val via = if (datos) null else TorRoute.proxy ?: run { call.reject("Tor no listo", "TOR_DOWN"); return }
    torWsExec.execute {
        try { if (datos && TorRoute.always) throw IllegalStateException("Usar Tor siempre"); call.resolve(JSObject().put("status", TorRoute.post(url, body, 30000, via))) }
        catch (e: Throwable) { call.reject("toque por Tor fallido: ${e.message}", "TOR_POST") }
    }
}

// Sin la app (NetBgHome): con «Usar Tor siempre» la escucha espera a Tor; aquí se arranca Tor en este proceso (sin servicio oculto:
// solo hace falta su SOCKS) y se apunta el proxy. Si la app carga después, usa el mismo TorService.
@Volatile private var torBgStarting = false
internal fun torEnsureForBg(ctx: Context, log: (String) -> Unit) {
    if (!TorRoute.always || TorRoute.proxy != null || torBgStarting) return
    torBgStarting = true
    Thread({
        try {
            val t0 = System.currentTimeMillis()
            val app = ctx.applicationContext ?: ctx
            val svc = TorKeep.bind(app) // 3324: la misma conexión de siempre (nunca se suelta)
            TorKeep.active()
            val s = svc ?: throw Exception("no arranca el servicio de Tor")
            while (System.currentTimeMillis() - t0 < 180000L) {
                val boot = try { s.torControlConnection?.getInfo("status/bootstrap-phase") ?: "" } catch (e: Exception) { "" }
                if (boot.contains("PROGRESS=100") && s.getSocksPort() > 0) break
                Thread.sleep(1000)
            }
            if (s.getSocksPort() <= 0) throw Exception("Tor no terminó de arrancar")
            TorRoute.proxy = java.net.Proxy(java.net.Proxy.Type.SOCKS, java.net.InetSocketAddress("127.0.0.1", s.getSocksPort()))
            log("Usar Tor siempre: Tor listo sin la app en " + (System.currentTimeMillis() - t0) / 1000 + " s")
        } catch (e: Throwable) { log("Usar Tor siempre: Tor no arrancó sin la app (${e.message}): no se sale a internet hasta tenerlo") }
        finally { torBgStarting = false }
    }, "nexo-tor-bg").apply { isDaemon = true }.start()
}
