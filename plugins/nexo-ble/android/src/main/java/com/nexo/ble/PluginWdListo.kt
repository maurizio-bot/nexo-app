package com.nexo.ble

import android.content.Context
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// F-30: el grupo de Wi-Fi Direct PREPARADO para un contacto (el otro abrió el chat y no hay otro camino). Aquí solo se monta y se baja; lo usa
// wifiDirectHostImpl al llegar la oferta de ESE contacto (nombre y clave nuevos en cada grupo; viajan cifrados en la respuesta a la oferta, como
// siempre). No toma el turno de Wi-Fi Direct: cualquier transferencia manda sobre él. Todo en el hilo principal.
internal class WdListo(val nx: String, val nombre: String, val clave: String) {
    var montado = false
    var despierto: PowerManager.WakeLock? = null
    val esperan = ArrayList<() -> Unit>()   // quien necesita saber cómo acabó el montaje antes de seguir
}
@Volatile internal var wdListo: WdListo? = null

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.wifiDirectPrepareImpl(call: PluginCall) {
    val nx = BigFile.safeId(call.getString("nx") ?: "")
    if (nx.isEmpty()) { call.reject("nx requerido"); return }
    if (call.getBoolean("off", false) == true) {
        mainHandler.post { if (wdListo?.nx == nx) wdListoSoltar { }; call.resolve() }
        return
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !p2pInit() || !wdPermissionGranted()) { call.reject("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return }
    val ttl = WdWarm.ttl((call.getInt("ttl") ?: 0).toLong())
    mainHandler.post { wdListoMontar(nx, ttl, call) }
}

private fun NexoBlePlugin.wdListoNo(hayGrupo: Boolean, otro: Boolean) = WdWarm.noMontar(wdWifiOn(), wdApMhz(),
    otro || wdTurno.quien() != null || BigLanBusy.cuantos() > 0 || CaminoNuevo.turno(CaminoNuevo.AWARE).quien() != null || CaminoNuevo.turno(CaminoNuevo.HOTSPOT).quien() != null, hayGrupo)

@android.annotation.SuppressLint("MissingPermission")
private fun NexoBlePlugin.wdListoMontar(nx: String, ttl: Long, call: PluginCall) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val m = p2pManager
    val ch = p2pChannel
    if (m == null || ch == null) { call.reject("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return }
    wdListoNo(false, wdListo != null)?.let { call.reject("no se prepara", it); return }
    val l = WdListo(nx, "DIRECT-" + wdRandom(2) + "-NEXO", wdRandom(16))
    val fin = WdDesenlace()   // un solo desenlace aunque Android no conteste o conteste tarde
    val t0 = System.currentTimeMillis()
    wdListo = l
    fun fallo(msg: String, code: String) {
        if (!fin.cerrar()) return
        if (wdListo === l) wdListo = null
        call.reject(msg, code)
        l.avisar()
    }
    mainHandler.postDelayed({ fallo("no se montó el grupo a tiempo", "WD_HOST_TIMEOUT") }, WdWarm.ARM_WATCH_MS)
    val cfg = WifiP2pConfig.Builder().setNetworkName(l.nombre).setPassphrase(l.clave)
        .enablePersistentMode(false).setGroupOperatingBand(WifiP2pConfig.GROUP_OWNER_BAND_AUTO).build()
    try {
        m.requestGroupInfo(ch) { g ->
            // con una oferta ya esperando este montaje, el turno es suyo: se sigue
            val no = if (l.esperan.isEmpty()) wdListoNo(g != null, false) else if (g != null) "WD_BUSY" else null
            if (fin.cerrado) return@requestGroupInfo
            if (no != null) { fallo("no se prepara", no); return@requestGroupInfo }
            m.createGroup(ch, cfg, object : WifiP2pManager.ActionListener {
                override fun onSuccess() {
                    if (!fin.cerrar()) { if (wdTurno.quien() == null && wdListo == null) wdTearDown(); return }   // llegó tarde
                    l.montado = true
                    val ms = System.currentTimeMillis() - t0
                    remLog("INFO", "WIFI_DIRECT", "Grupo preparado para $nx en $ms ms (se baja solo en ${ttl / 1000} s)")
                    call.resolve(JSObject().put("ttl", ttl).put("groupMs", ms))
                    wdListoVigilar(l, SystemClock.elapsedRealtime(), ttl)
                    l.avisar()
                }
                override fun onFailure(reason: Int) = fallo("No se pudo crear el grupo ($reason)", "WD_GROUP")
            })
        }
    } catch (e: Exception) { fallo("No se pudo crear el grupo: ${e.message}", "WD_GROUP") }
}

// Mientras está montado: se baja al vencer o si el teléfono se conecta a su Wi-Fi normal. El teléfono no se duerme hasta entonces (si no, el
// reloj se pararía y el grupo seguiría gastando); el tope del wakelock lo suelta aunque esto no llegara a correr.
private fun NexoBlePlugin.wdListoVigilar(l: WdListo, desde: Long, ttl: Long) {
    try {
        l.despierto = (context.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexo:wdlisto")
            ?.apply { setReferenceCounted(false); acquire(ttl + 5_000L) }
    } catch (e: Exception) {}
    fun mirar() {
        val edad = SystemClock.elapsedRealtime() - desde
        if (wdListo !== l) l.dormir()
        else if (WdWarm.bajar(edad, ttl, wdApMhz())) { l.dormir(); wdListoSoltar { } }
        else mainHandler.postDelayed({ mirar() }, minOf(WdWarm.MIRAR_MS, ttl - edad))
    }
    mainHandler.postDelayed({ mirar() }, minOf(WdWarm.MIRAR_MS, ttl))
}
private fun WdListo.dormir() { try { despierto?.let { if (it.isHeld) it.release() } } catch (e: Exception) {}; despierto = null }

private fun WdListo.avisar() { val l = ArrayList(esperan); esperan.clear(); l.forEach { it() } }

/** Baja el grupo preparado, si lo hay, y sigue con `luego` cuando Android confirma que ya no está (o a los REMOVE_WAIT_MS). Hilo principal. */
@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.wdListoSoltar(luego: () -> Unit) {
    val l = wdListo ?: run { luego(); return }
    if (!l.montado) { l.esperan.add { if (wdListo === l) wdListoSoltar(luego) else luego() }; return }
    wdListo = null
    val m = p2pManager
    val ch = p2pChannel
    if (m == null || ch == null) { luego(); return }
    l.dormir()
    // si Android ya no lo tiene (se apagó el Wi-Fi), no llegaría ningún aviso: se sigue ya. Con tope: esta pregunta también puede quedar sin contestar
    val sigue = WdDesenlace()
    fun seguir() { if (sigue.cerrar()) luego() }
    mainHandler.postDelayed({ seguir() }, WdDecide.REMOVE_WAIT_MS)
    m.requestGroupInfo(ch) { g ->
        if (g?.networkName != l.nombre) { seguir(); return@requestGroupInfo }
        wdAlAviso(WdDecide.REMOVE_WAIT_MS, { info -> info != null && !info.groupFormed }) { seguir() }
        try { m.removeGroup(ch, null) } catch (e: Exception) {}
    }
}

/** Al montar para la oferta de `nx`: `sigue(grupo)` con el preparado si vale para él, o null para montar el normal (que quita el que hubiera). */
@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.wdListoUsar(nx: String?, sigue: (WdListo?) -> Unit) {
    val l = wdListo ?: run { sigue(null); return }
    if (!l.montado) { l.esperan.add { wdListoUsar(nx, sigue) }; return }
    wdListo = null
    l.dormir()
    val m = p2pManager
    val ch = p2pChannel
    if (m == null || ch == null) { sigue(null); return }
    m.requestGroupInfo(ch) { g -> sigue(if (WdWarm.sirve(l.nx, l.nombre, nx, g?.networkName)) l else null) }
}
