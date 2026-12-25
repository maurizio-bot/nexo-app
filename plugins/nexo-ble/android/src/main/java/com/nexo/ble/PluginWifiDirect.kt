package com.nexo.ble

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.wifi.WifiManager
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pInfo
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import android.os.Looper
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.util.concurrent.ConcurrentHashMap
import org.json.JSONObject

// Wi-Fi Direct: fotos, vídeos y archivos con el contacto a alcance.
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

/** F-31: la transferencia cuyo grupo se está montando ahora (null = ninguna); se borra con su desenlace o con el tope. */
@Volatile private var wdMontando: String? = null

internal fun NexoBlePlugin.p2pInit(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_WIFI_DIRECT)) return false
    if (p2pManager == null) {
        p2pManager = context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager
        p2pChannel = p2pManager?.initialize(context, Looper.getMainLooper(), null)
    }
    return p2pManager != null && p2pChannel != null
}

internal fun NexoBlePlugin.wdPermissionGranted(): Boolean =
    if (Build.VERSION.SDK_INT >= 33) isGranted(context, "android.permission.NEARBY_WIFI_DEVICES")
    else isGranted(context, android.Manifest.permission.ACCESS_FINE_LOCATION)

internal fun NexoBlePlugin.wdRandom(n: Int): String {
    val chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
    val rnd = java.security.SecureRandom()
    return (1..n).map { chars[rnd.nextInt(chars.length)] }.joinToString("")
}

// 3013 (dueño 11-11: «no veo que funcione Wi-Fi Direct»; diagnósticos 08 y 10-11: «No se pudo crear el grupo (2)» en los dos
// teléfonos): el 2 es «ocupado», que Android contesta cuando no puede levantar Wi-Fi Direct en ese momento (Wi-Fi apagado,
// interfaz ocupada, operación en curso). Antes se rendía al primer fallo y el diagnóstico no decía por qué.
internal fun NexoBlePlugin.wdWifiOn(): Boolean = try {
    (context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager)?.isWifiEnabled ?: false
} catch (e: Exception) { false }

// 3258 (medidas de Wi-Fi Direct para el diagnóstico): frecuencia (MHz) del Wi-Fi NORMAL del teléfono ahora; 0 = sin Wi-Fi conectado.
// Se mira antes y después de montar/unirse al grupo: si pasa de >0 a 0, Wi-Fi Direct se llevó por delante el Wi-Fi normal.
@Suppress("DEPRECATION")
internal fun NexoBlePlugin.wdApMhz(): Int = try {
    val ci = (context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager)?.connectionInfo
    if (ci != null && ci.frequency > 0) ci.frequency else 0
} catch (e: Exception) { 0 }

// Canal nuevo con el servicio de Wi-Fi Direct (el anterior puede haberse quedado sin servicio)
private fun NexoBlePlugin.p2pReset() {
    try { if (Build.VERSION.SDK_INT >= 27) p2pChannel?.close() } catch (e: Exception) {}
    p2pManager = null
    p2pChannel = null
    p2pInit()
}

// Estado de Wi-Fi Direct en una línea, para el diagnóstico (no espera más de 1,5 s)
@android.annotation.SuppressLint("MissingPermission")
private fun NexoBlePlugin.wdState(cb: (String) -> Unit) {
    val parts = java.util.concurrent.ConcurrentHashMap<String, String>()
    val done = java.util.concurrent.atomic.AtomicBoolean(false)
    fun finish() {
        if (!done.compareAndSet(false, true)) return
        cb("Wi-Fi " + (if (wdWifiOn()) "encendido" else "APAGADO") + ", Wi-Fi Direct " + (parts["p2p"] ?: "?") +
            ", grupo " + (parts["grupo"] ?: "?") + ", app " + (if (appInBackground) "en segundo plano" else "en primer plano"))
    }
    try {
        val m = p2pManager
        val ch = p2pChannel
        if (m == null || ch == null) { parts["p2p"] = "sin canal"; finish(); return }
        mainHandler.postDelayed({ finish() }, 1500)
        if (Build.VERSION.SDK_INT >= 29) m.requestP2pState(ch) { st ->
            parts["p2p"] = if (st == WifiP2pManager.WIFI_P2P_STATE_ENABLED) "activo" else "inactivo"
            if (parts.containsKey("grupo")) finish()
        }
        m.requestGroupInfo(ch) { g ->
            parts["grupo"] = if (g == null) "ninguno" else if ((g.networkName ?: "").endsWith("-NEXO")) "propio" else "de otra app"
            if (parts.containsKey("p2p") || Build.VERSION.SDK_INT < 29) finish()
        }
    } catch (e: Exception) { parts["p2p"] = "error ${e.message}"; finish() }
}

// 06-12 (auditoría, hallazgo 6): esperar al AVISO de Android (WIFI_P2P_CONNECTION_CHANGED) en vez de preguntar cada 250 ms. `listo(info)`
// dice si ese aviso es el que se espera; `fin(info)` se llama una vez: con el aviso, o con null al vencer `topeMs`. El aviso es «pegajoso»:
// al registrarse llega el estado de ahora (si ya está como se espera, termina al momento).
@Suppress("DEPRECATION")
internal fun NexoBlePlugin.wdAlAviso(topeMs: Long, listo: (WifiP2pInfo?) -> Boolean, fin: (WifiP2pInfo?) -> Unit) {
    val hecho = java.util.concurrent.atomic.AtomicBoolean(false)
    var rcv: BroadcastReceiver? = null
    fun terminar(info: WifiP2pInfo?) {
        if (!hecho.compareAndSet(false, true)) return
        rcv?.let { try { context.unregisterReceiver(it) } catch (e: Exception) {} }
        fin(info)
    }
    rcv = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            val info = try { if (Build.VERSION.SDK_INT >= 33) i?.getParcelableExtra(WifiP2pManager.EXTRA_WIFI_P2P_INFO, WifiP2pInfo::class.java) else i?.getParcelableExtra(WifiP2pManager.EXTRA_WIFI_P2P_INFO) } catch (e: Exception) { null }
            if (listo(info)) mainHandler.post { terminar(info) }
        }
    }
    val f = IntentFilter(WifiP2pManager.WIFI_P2P_CONNECTION_CHANGED_ACTION)
    try { if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(rcv, f, Context.RECEIVER_NOT_EXPORTED) else context.registerReceiver(rcv, f) } catch (e: Exception) { rcv = null }
    mainHandler.postDelayed({ terminar(null) }, topeMs)
}

internal fun NexoBlePlugin.wdTearDown(waitedMs: Long = 0L) {
    // 3341: con un archivo grande yendo por Wi-Fi local (quizá por la red de este grupo) no se desmonta: se mira otra vez en 5 s (tope 30 min)
    // 06-12 (auditoría, hallazgo 19): se ESPERA AL AVISO de que acabó (BigLanBusy.alQuedarLibre); antes se preguntaba cada 5 s. Tope de
    // 30 min por si el aviso no llegara (una sola espera pendiente a la vez).
    if (BigLanBusy.cuantos() > 0 && waitedMs < 30 * 60000L) {
        if (!wdTearPending.compareAndSet(false, true)) return
        remLog("INFO", "WIFI_DIRECT", "Grupo sin desmontar: hay un archivo grande por Wi-Fi local (se desmonta al acabar)")
        val hecho = java.util.concurrent.atomic.AtomicBoolean(false)
        val seguir = { tope: Boolean -> if (hecho.compareAndSet(false, true)) mainHandler.post { wdTearPending.set(false); wdTearDown(if (tope) 30 * 60000L else 0L) } }
        BigLanBusy.alQuedarLibre { seguir(false) }   // acabó: se mira otra vez (si empezó otro grande, se vuelve a esperar)
        mainHandler.postDelayed({ seguir(true) }, 30 * 60000L)
        return
    }
    mainHandler.post {
        val m = p2pManager
        val ch = p2pChannel
        if (wdListo?.montado == true) wdListo = null   // F-30: se va con el grupo
        if (m != null && ch != null) {
            try { m.removeGroup(ch, null) } catch (e: Exception) {}
            try { m.cancelConnect(ch, null) } catch (e: Exception) {}
        }
    }
}

internal fun NexoBlePlugin.wifiDirectStatusImpl(call: PluginCall) {
    val supported = p2pInit()
    val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    // 03-12 (caminos nuevos, CONTRATO_CAMINOS §B.2.10): ¿el teléfono tiene Wi-Fi Aware y UWB? Solo se informa en el diagnóstico, para
    // saber cuántos teléfonos reales los traen antes de construir esos caminos (nombres de la función como texto: valen en cualquier API)
    val pm = context.packageManager
    call.resolve(JSObject().put("supported", supported).put("granted", wdPermissionGranted()).put("wifiOn", wm?.isWifiEnabled ?: false).put("apMhz", wdApMhz())
        .put("aware", pm.hasSystemFeature("android.hardware.wifi.aware")).put("uwb", pm.hasSystemFeature("android.hardware.uwb")))
}

internal fun NexoBlePlugin.wifiDirectPermCallbackImpl(call: PluginCall) {
    call.resolve(JSObject().put("granted", wdPermissionGranted()))
}

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.wifiDirectHostImpl(call: PluginCall) {
    val transferId = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val bigToken = call.getString("bigToken")?.takeIf { it.length >= 16 }
    // S10 (P-29, p2/p3) también por Wi-Fi Direct: emisor autenticado del enlace (aparte por emisor) y SHA-256 del .enc de la meta E2E
    // (no coincide → ni 'got' ni archivo). Como bigServe; null = build vieja (c2).
    val bigFrom = BigFile.safeId(call.getString("from") ?: ""); val bigSha = call.getString("sha")?.takeIf { Regex("^[0-9a-fA-F]{64}$").matches(it) }
    // Auditoría 23-11 (T-L1, T-F8): lo no grande también con token (va cifrado en las credenciales) y con el tamaño de la oferta
    val token = call.getString("token")?.takeIf { it.length >= 16 }
    val expect = (call.getInt("size") ?: 0).toLong()
    // S10 CAMBIOS (revisora 05:08, punto 2): como bigServe: un .enc ya instalado y completo (la app murió antes de anotar 'got') = ya lo tengo
    // (bigDone repara 'got'); distinto (S10 v1) o sin SHA con que comprobarlo → BIG_EXISTS, sin borrar nada
    if (UpdPedidos.esId(BigFile.safeId(transferId))) (if (bigToken == null) "canal" else updCercaNoCanal(bigFrom, BigFile.safeId(transferId), bigSha))?.let { call.reject("actualización no pedida: $it", "UPD_NO"); return }   // F-109
    if (bigToken != null) when (BigFile.revisarExistente(bigDir(), BigFile.safeId(transferId), bigSha)) {
        BigFile.EXISTE_OK -> { bigDone(BigFile.safeId(transferId), "in", null); call.reject("ya lo tengo", "BIG_HAVE"); return }
        BigFile.EXISTE_SIN_SHA, BigFile.EXISTE_DISTINTO -> { call.reject("ya existe", "BIG_EXISTS"); return }
    }
    // F13a-2: la tubería también por Wi-Fi Direct (datos de la oferta E2E sellada, como bigServe)
    val bigPipe = if (bigToken == null) null else try { bigPipeOf(call, bigFrom, BigFile.safeId(transferId), BigFile.recvFile(bigDir(), bigFrom, transferId)) }
        catch (e: Exception) { call.reject("oferta de tubería no válida: ${e.message}", "BIG_PIPE"); return }
    if (bigPipe != null) when (bigServirPendiente(bigFrom, BigFile.safeId(transferId), BigFile.recvFile(bigDir(), bigFrom, transferId), bigSha) { p, err -> when (p) { BigFin.Puesto.INSTALADO -> call.reject("ya lo tengo", "BIG_HAVE"); BigFin.Puesto.SHA -> call.reject("h distinto: borrado", "BIG_SHA"); BigFin.Puesto.ERROR -> call.reject(err ?: "error", "BIG_IO") } }) {
        BigFin.Servir.FALTA_H -> { call.reject("falta h", "BIG_FALTA_H"); return }
        BigFin.Servir.PONER_H -> return
        BigFin.Servir.SEGUIR -> {}
    }
    if (bigToken == null && (token == null || expect <= 0 || expect > WD_MAX_BYTES)) { call.reject("token y tamaño requeridos", "WD_UNAVAILABLE"); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !p2pInit() || !wdPermissionGranted()) {
        call.reject("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return
    }
    if (!wdWifiOn()) {
        remLog("WARN", "WIFI_DIRECT", "No se monta el grupo para $transferId: Wi-Fi APAGADO (Wi-Fi Direct lo necesita encendido, aunque no haya red)")
        call.reject("Wi-Fi apagado", "WD_WIFI_OFF"); return
    }
    // 06-12 (auditoría, hallazgo 10): el turno de Wi-Fi Direct. Antes se cerraba el servidor de la transferencia en curso y se quitaba su
    // grupo para montar éste: dos ofertas seguidas se pisaban. Lo suelta el fin del socket (wdReceive / BigNet) o cualquier fallo de aquí.
    // F-31: la misma transferencia ofrecida otra vez mientras se monta su grupo: el turno la dejaría pasar y un montaje bajaría el del otro
    if (wdMontando == transferId || !wdTurno.tomar("in", transferId)) {
        remLog("WARN", "WIFI_DIRECT", "No se monta el grupo para $transferId: Wi-Fi Direct ocupado con ${wdTurno.quien()}")
        call.reject("Wi-Fi Direct ocupado", "WD_BUSY"); return
    }
    wdMontando = transferId
    val fin = WdDesenlace()   // F-31: grupo creado, fallo o tope (abajo): solo cuenta el primero
    fun ko(msg: String, code: String) { if (!fin.cerrar()) return; wdMontando = null; wdTurno.soltar("in", transferId); call.reject(msg, code) }
    val tHost0 = System.currentTimeMillis()   // 3258: cuánto tarda en montarse el grupo (con sus reintentos)
    val apStart = wdApMhz()
    val failReasons = StringBuilder()
    val name = "DIRECT-" + wdRandom(2) + "-NEXO"
    val pass = wdRandom(16)
    val cfg = WifiP2pConfig.Builder().setNetworkName(name).setPassphrase(pass)
        .enablePersistentMode(false).setGroupOperatingBand(WifiP2pConfig.GROUP_OWNER_BAND_AUTO).build()
    // El grupo `red` está montado (recién creado o, F-30, el que ya estaba preparado para este contacto): se espera la conexión
    fun montado(attempt: Int, red: String, clave: String, listo: Boolean) {
        // F-31: el grupo llegó tarde (ya se contestó con el tope): se baja, salvo que Wi-Fi Direct ya sea de otra transferencia
        if (fin.cerrado) { if (wdTurno.quien() == null) wdTearDown(); return }
        try {
            try { wdServer?.close() } catch (e: Exception) {}
            val server = java.net.ServerSocket(0)
            server.soTimeout = 90000
            wdServer = server
            wdServerFor = transferId
            remLog("INFO", "WIFI_DIRECT", "Grupo ${if (listo) "ya preparado" else "creado"} para $transferId, puerto ${server.localPort}")
            fin.cerrar(); wdMontando = null
            // F-107: en qué canal quedó el grupo (Android lo elige). Si no contesta en 300 ms, se sigue sin ese dato
            val datos = JSObject().put("ssid", red).put("passphrase", clave).put("port", server.localPort)
                .put("groupMs", System.currentTimeMillis() - tHost0).put("attempts", attempt + 1).put("reasons", failReasons.toString()).put("apStart", apStart).put("listo", listo)
            if (bigToken != null) datos.put("have", BigFile.partHaveOf(BigFile.recvFile(bigDir(), bigFrom, transferId)))   // F-109: para seguir desde ahí
            val dicho = java.util.concurrent.atomic.AtomicBoolean(false)
            val contesta = { mhz: Int -> if (dicho.compareAndSet(false, true)) {
                remLog("INFO", "WIFI_DIRECT", "Canal para $transferId: grupo $mhz MHz, Wi-Fi $apStart MHz")
                call.resolve(datos.put("groupMhz", mhz)) } }
            mainHandler.postDelayed({ contesta(0) }, 300)
            try { p2pManager?.requestGroupInfo(p2pChannel) { g -> contesta(g?.frequency ?: 0) } } catch (e: Exception) { contesta(0) }
            // Archivo grande (ronda 2756): del socket al disco, sin pasar por la app
            if (bigToken != null) Thread {
                try { try { BigFile.barrer(bigDir()) } catch (e: Exception) { }
                    BigNet.serve(server, BigFile.safeId(transferId), bigToken, BigFile.recvFile(bigDir(), bigFrom, transferId), bigTope(BigFile.safeId(transferId)), bigProgress(BigFile.safeId(transferId), "in"), sha = bigSha, pipe = bigPipe)
                    if (bigPipe != null) bigTerminar(bigFrom, BigFile.safeId(transferId), BigFile.recvFile(bigDir(), bigFrom, transferId), true)
                    else { bigInstalar(bigFrom, BigFile.safeId(transferId)); bigDone(BigFile.safeId(transferId), "in", null) } }
                catch (e: Exception) { bigDone(BigFile.safeId(transferId), "in", if (wdCancelledId == transferId) "cancelado por quien envía" else e.message ?: "error") }
                finally { try { server.close() } catch (e: Exception) {}; if (wdServer === server) { wdServer = null; wdServerFor = null }; wdTurno.soltar("in", transferId); wdTearDown() }
            }.start()
            else Thread { wdReceive(server, transferId, token!!, expect) }.start()
        } catch (e: Exception) {
            wdTearDown()
            ko("Socket no disponible: ${e.message}", "WD_SOCKET")
        }
    }
    // 06-12 (hallazgo 6): reintentos según el motivo (WdDecide: solo «ocupado» se reintenta; «no soportado» falla al momento)
    var start: (Int) -> Unit = { _ -> }
    fun create(attempt: Int) {
        if (fin.cerrado) return
        val m = p2pManager
        val ch = p2pChannel
        if (m == null || ch == null) { ko("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return }
        m.createGroup(ch, cfg, object : WifiP2pManager.ActionListener {
            override fun onSuccess() = montado(attempt, name, pass, false)
            override fun onFailure(reason: Int) {
                failReasons.append(reason).append(',')
                when (val paso = WdDecide.alFallar(reason, attempt, wdWifiOn(), "WD_GROUP")) {
                    is WdDecide.Paso.Reintentar -> {
                        remLog("WARN", "WIFI_DIRECT", "Crear grupo para $transferId falló ($reason), intento ${attempt + 1}: se reintenta en ${paso.enMs} ms" + (if (paso.canalNuevo) " con canal nuevo" else ""))
                        mainHandler.postDelayed({ if (paso.canalNuevo) p2pReset(); start(attempt + 1) }, paso.enMs)
                    }
                    is WdDecide.Paso.Fallar -> if (paso.code == "WD_WIFI_OFF") {
                        remLog("WARN", "WIFI_DIRECT", "Crear grupo para $transferId falló ($reason): Wi-Fi APAGADO")
                        ko("Wi-Fi apagado", "WD_WIFI_OFF")
                    } else wdState { st ->
                        remLog("WARN", "WIFI_DIRECT", "No se pudo crear el grupo para $transferId ($reason) tras ${attempt + 1} intento(s). Estado: $st")
                        ko("No se pudo crear el grupo ($reason; $st)", paso.code)
                    }
                }
            }
        })
    }
    // 06-12 (hallazgo 6): si queda un grupo de antes, se quita y se ESPERA al aviso de Android de que ya no está (antes se creaba el nuevo
    // nada más aceptar la orden de quitarlo, con el anterior aún montado: «ocupado» y reintentos). Sin grupo, se crea directo.
    start = { attempt ->
        val m = p2pManager
        val ch = p2pChannel
        if (fin.cerrado) { /* F-31: ya venció */ }
        else if (m == null || ch == null) ko("Wi-Fi Direct no disponible", "WD_UNAVAILABLE")
        else m.requestGroupInfo(ch) { g ->
            if (g == null) create(attempt)
            else {
                wdAlAviso(WdDecide.REMOVE_WAIT_MS, { info -> info != null && !info.groupFormed }) { info ->
                    if (info == null) remLog("WARN", "WIFI_DIRECT", "El grupo anterior no confirmó que se quitó en ${WdDecide.REMOVE_WAIT_MS / 1000} s: se crea igual")
                    create(attempt)
                }
                m.removeGroup(ch, null)
            }
        }
    }
    val nxOferta = BigFile.safeId(call.getString("nx") ?: "")
    mainHandler.post { wdListoUsar(nxOferta) { l -> if (l != null && !fin.cerrado) montado(0, l.nombre, l.clave, true) else start(0) } }
    // F-31: si Android no contesta, se dice (antes quien envía esperaba 25 s sin motivo y este teléfono se quedaba con el turno cogido)
    mainHandler.postDelayed({
        if (!fin.cerrado) {
            remLog("WARN", "WIFI_DIRECT", "El grupo para $transferId no se montó en ${WdDecide.HOST_WATCH_MS / 1000} s: se avisa a quien envía")
            wdTearDown()
            ko("no se montó el grupo a tiempo", "WD_HOST_TIMEOUT")
        }
    }, WdDecide.HOST_WATCH_MS)
}

// Auditoría 23-11 (T-L1, T-F8, T-E1; PayloadNet): conexiones en bucle hasta la buena (id + token + EXACTAMENTE el tamaño de la
// oferta), lectura por partes (antes se reservaban hasta 40 MB con lo que dijera la cabecera) y el byte de «recibido» solo cuando la
// app lo descifró (wifiDirectCancel con ack). Antes la primera conexión se llevaba la espera y se confirmaba al tener los bytes.
private fun NexoBlePlugin.wdReceive(server: java.net.ServerSocket, transferId: String, token: String, expect: Long) {
    try {
        val res = PayloadNet.serve({ left ->
            server.soTimeout = left.coerceIn(1, Int.MAX_VALUE.toLong()).toInt()
            val sock = server.accept()
            object : PayloadNet.Conn {
                override val input: java.io.InputStream = java.io.BufferedInputStream(sock.getInputStream())
                override val output: java.io.OutputStream = sock.getOutputStream()
                override fun limit(ms: Int) { sock.soTimeout = ms }
                override fun close() { try { sock.close() } catch (e: Exception) {} }
            }
        }, 90000, transferId, token, expect, WD_MAX_BYTES.toLong(), 30000, { buf, readMs ->
            remLog("INFO", "WIFI_DIRECT", "Recibido $transferId (${buf.size} bytes) en $readMs ms: la app lo descifra antes de confirmar")
            notifyListeners("onWifiDirectReceived", JSObject().put("transferId", transferId).put("data", String(buf, Charsets.UTF_8)).put("bytes", buf.size)
                .put("readMs", readMs).put("ts", System.currentTimeMillis()).put("apMhz", wdApMhz()), true)
        })
        remLog(if (res.delivered) "INFO" else "WARN", "WIFI_DIRECT", "$transferId " + (if (res.delivered) "confirmado" else "SIN confirmar (la app no lo pudo leer): quien envía sigue por Bluetooth") +
            (if (res.rejected > 0) " (${res.rejected} conexiones ajenas descartadas)" else ""))
    } catch (e: Exception) {
        val why = if (wdCancelledId == transferId) "cancelado por quien envía" else e.message ?: "error"
        remLog("WARN", "WIFI_DIRECT", "Recepción fallida $transferId: $why")
        notifyListeners("onWifiDirectReceived", JSObject().put("transferId", transferId).put("error", why), true)
    } finally {
        try { server.close() } catch (e: Exception) {}
        if (wdServer === server) { wdServer = null; wdServerFor = null }
        wdTurno.soltar("in", transferId)   // 06-12 (hallazgo 10)
        wdTearDown()
    }
}

// 3287 («cancelar»): quien nos ofreció `transferId` no pudo mandarlo (no logró unirse al grupo, se cortó). El grupo y el socket lo
// esperaban hasta 90 s: se cierran ya. Cerrar el socket hace que la espera (accept) termine con error: de ahí sale el aviso a la app
// (onWifiDirectReceived / onBigDone) y se baja el grupo, por el mismo camino de siempre. Solo si es ESA transferencia la que espera.
// T-E1: con `ack` (1 / 0) no cancela: es la app diciendo si pudo descifrar lo recibido (manda o no el byte de «recibido»)
internal fun NexoBlePlugin.wifiDirectCancelImpl(call: PluginCall) {
    val transferId = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val ack = call.getInt("ack")
    if (ack == 0 || ack == 1) { call.resolve(JSObject().put("acked", PayloadNet.ack(transferId, ack == 1))); return }
    val server = wdServer
    if (server == null || wdServerFor != transferId) { call.resolve(JSObject().put("cancelled", false)); return }
    wdCancelledId = transferId
    remLog("INFO", "WIFI_DIRECT", "Cancelado $transferId por quien envía: se baja el grupo")
    try { server.close() } catch (e: Exception) {}
    call.resolve(JSObject().put("cancelled", true))
}

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.wifiDirectSendImpl(call: PluginCall) {
    val ssid = call.getString("ssid") ?: run { call.reject("ssid requerido"); return }
    val pass = call.getString("passphrase") ?: run { call.reject("passphrase requerido"); return }
    val port = call.getInt("port") ?: run { call.reject("port requerido"); return }
    val transferId = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    // Archivo grande (ronda 2756): se manda el archivo cifrado del disco (bigToken) en vez de "data"
    val bigToken = call.getString("bigToken")?.takeIf { it.length >= 16 }
    val bigFile = if (bigToken != null) BigFile.encFile(bigDir(), transferId) else null
    if (bigFile != null && !bigFile.exists()) { call.reject("Nada que enviar", "BIG_NONE"); return }
    val data = if (bigFile != null) "" else (call.getString("data") ?: run { call.reject("data requerido"); return })
    val from = (call.getDouble("from") ?: 0.0).toLong()   // F-109: lo que el otro ya tiene (archivo grande)
    val token = call.getString("token") ?: ""   // T-L1: el de las credenciales (lo pone quien recibe)
    if (bigFile == null && token.length < 16) { call.reject("token requerido", "WD_SEND"); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !p2pInit() || !wdPermissionGranted()) {
        call.reject("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return
    }
    if (!wdWifiOn()) {
        remLog("WARN", "WIFI_DIRECT", "No se envía $transferId por Wi-Fi Direct: Wi-Fi APAGADO")
        call.reject("Wi-Fi apagado", "WD_WIFI_OFF"); return
    }
    // 06-12 (auditoría, hallazgo 10): el turno de Wi-Fi Direct (unirse al grupo de otro quita el propio); lo suelta el fin del envío
    if (!wdTurno.tomar("out", transferId)) {
        remLog("WARN", "WIFI_DIRECT", "No se envía $transferId por Wi-Fi Direct: ocupado con ${wdTurno.quien()}")
        call.reject("Wi-Fi Direct ocupado", "WD_BUSY"); return
    }
    fun ko(msg: String, code: String) { wdTurno.soltar("out", transferId); call.reject(msg, code) }
    fun ok(o: JSObject) { wdTurno.soltar("out", transferId); call.resolve(o) }
    val m = p2pManager ?: run { ko("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return }
    val ch = p2pChannel ?: run { ko("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return }
    val t0 = System.currentTimeMillis()
    // Tiempo que tardó el contenido en pasar de la app (WebView) a Android
    val jsTs = call.getLong("jsTs") ?: t0
    val bridgeMs = (t0 - jsTs).coerceAtLeast(0)
    val cfg = WifiP2pConfig.Builder().setNetworkName(ssid).setPassphrase(pass).build()
    val apStart = wdApMhz()   // 3258: Wi-Fi normal antes de unirse al grupo
    fun push(addr: java.net.InetAddress) {
        val tJoined = System.currentTimeMillis()
        val apJoined = wdApMhz()   // 3258: y ya unido (si pasó a 0, Wi-Fi Direct tumbó el Wi-Fi normal)
        Thread {
            if (bigFile != null) {
                val bid = BigFile.safeId(transferId); val sk = java.net.Socket()
                bigOutCancelled.remove(bid); bigOutSocks[bid] = sk   // F-109: bigCancel también corta este camino
                try {
                    val entero = sk.use { s ->
                        s.connect(java.net.InetSocketAddress(addr, port), 10000)
                        s.soTimeout = 60000
                        BigNet.send(s, BigFile.safeId(transferId), bigToken!!, bigFile, bigProgress(BigFile.safeId(transferId), "out"), from, tail = bigTails[BigFile.safeId(transferId)])
                    }
                    bigDone(BigFile.safeId(transferId), "out", null)
                    ok(JSObject().put("ok", true).put("bytes", bigFile.length() - (if (from in 1 until bigFile.length()) from else 0L)).put("joinMs", tJoined - t0).put("xferMs", System.currentTimeMillis() - tJoined)
                        .put("apStart", apStart).put("apJoined", apJoined).put("esperaH", !entero))
                } catch (e: Exception) {
                    val cancelled = bigOutCancelled.remove(bid) || !bigFile.exists()   // borrado mientras se unía = cancelado por quien envía
                    bigDone(bid, "out", if (cancelled) "cancelado" else e.message ?: "error")
                    if (cancelled) ko("Envío cancelado", "BIG_CANCELLED") else ko("Envío fallido: ${e.message}", "WD_SEND")
                } finally { bigOutSocks.remove(bid, sk); wdTearDown() }
            } else try {
                val bytes = data.toByteArray(Charsets.UTF_8)
                java.net.Socket().use { s ->
                    s.connect(java.net.InetSocketAddress(addr, port), 10000)
                    s.soTimeout = 60000   // de sobra para que el otro lo descifre antes de confirmar (PayloadNet.ACK_WAIT_MS)
                    val out = java.io.DataOutputStream(java.io.BufferedOutputStream(s.getOutputStream()))
                    out.writeUTF(PayloadNet.headerJson(transferId, token, bytes.size))
                    out.write(bytes)
                    out.flush()
                    if (s.getInputStream().read() != 1) throw Exception("sin confirmación")
                }
                val now = System.currentTimeMillis()
                val ms = now - t0
                remLog("INFO", "WIFI_DIRECT", "Enviado $transferId (${bytes.size} bytes) en $ms ms (unirse ${tJoined - t0} ms, envío ${now - tJoined} ms, de la app a Android $bridgeMs ms)")
                ok(JSObject().put("ok", true).put("ms", ms).put("bytes", bytes.size)
                    .put("joinMs", tJoined - t0).put("xferMs", now - tJoined).put("bridgeMs", bridgeMs)
                    .put("apStart", apStart).put("apJoined", apJoined))
            } catch (e: Exception) {
                ko("Envío fallido: ${e.message}", "WD_SEND")
            } finally {
                wdTearDown()
            }
        }.start()
    }
    // 06-12 (hallazgo 6): se espera el AVISO de Android de que el grupo se formó (antes: preguntar cada 250 ms, 80 veces)
    fun waitGroup() {
        wdAlAviso(WdDecide.JOIN_TIMEOUT_MS, { info -> info != null && info.groupFormed && !info.isGroupOwner && info.groupOwnerAddress != null }) { info ->
            val addr = info?.groupOwnerAddress
            if (info != null && addr != null) push(addr)
            else wdState { st ->
                remLog("WARN", "WIFI_DIRECT", "No se pudo entrar al grupo del otro para $transferId en ${WdDecide.JOIN_TIMEOUT_MS / 1000} s. Estado: $st")
                wdTearDown(); ko("El grupo no se formó ($st)", "WD_TIMEOUT")
            }
        }
    }
    var join: (Int) -> Unit = { _ -> }
    join = { attempt ->
        val mm = p2pManager ?: m
        val cc = p2pChannel ?: ch
        mm.connect(cc, cfg, object : WifiP2pManager.ActionListener {
            override fun onSuccess() { waitGroup() }
            override fun onFailure(reason: Int) {
                when (val paso = WdDecide.alFallar(reason, attempt, wdWifiOn(), "WD_CONNECT")) {
                    is WdDecide.Paso.Reintentar -> {
                        remLog("WARN", "WIFI_DIRECT", "Unirse al grupo para $transferId falló ($reason), intento ${attempt + 1}: se reintenta en ${paso.enMs} ms")
                        mainHandler.postDelayed({ if (paso.canalNuevo) p2pReset(); join(attempt + 1) }, paso.enMs)
                    }
                    is WdDecide.Paso.Fallar -> if (paso.code == "WD_WIFI_OFF") { wdTearDown(); ko("Wi-Fi apagado", "WD_WIFI_OFF") }   // F-31b: un grupo mío que llegó tarde (montado() lo deja si hay otro envío) no se queda puesto
                    else wdState { st ->
                        remLog("WARN", "WIFI_DIRECT", "No se pudo conectar al grupo del otro para $transferId ($reason). Estado: $st")
                        wdTearDown()
                        ko("No se pudo conectar ($reason; $st)", paso.code)
                    }
                }
            }
        })
    }
    mainHandler.post { wdListoSoltar { join(0) } }   // F-30: el grupo propio preparado se baja antes de unirse al del otro
}
