package com.nexo.ble

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pInfo
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import android.os.SystemClock
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.net.Inet4Address
import java.net.InetAddress

// F-255 (dueño 28-12): el enlace sostenido de una llamada (AwareEnlace.kt) por Wi-Fi Direct, cuando alguno de los dos no tiene Wi-Fi Aware.
//  Quien RECIBE (caminoHost k 'wd', enlace: 1): monta un grupo con nombre y clave al azar y dice el puerto de LanHub (viajan cifrados por Bluetooth).
//  Quien ABRE (caminoSend k 'wd', enlace: 1): entra al grupo y conecta LanHub a su dueño.
// Mientras dura, el turno de Wi-Fi Direct es suyo. Se cierra igual que el de Aware: awareEnlaceFin.

/** ¿Esa dirección es de la red del grupo? (la interfaz de Wi-Fi Direct se llama p2p…) */
internal fun wdEnlaceEs(a: InetAddress): Boolean = a is Inet4Address && try {
    java.net.NetworkInterface.getNetworkInterfaces().asSequence().filter { it.name.startsWith("p2p") && it.isUp }
        .flatMap { it.interfaceAddresses.asSequence() }.any { it.address is Inet4Address && WdEnlaceRed.misma(a.address, it.address.address, it.networkPrefixLength.toInt()) }
} catch (x: Exception) { false }

/** La parte de Wi-Fi Direct al cerrar el enlace: el aviso, el turno y el grupo (solo si el turno era suyo: si no, el grupo es de otro). */
internal fun NexoBlePlugin.wdEnlaceBaja(e: AwareEnlace) {
    e.aviso?.let { try { context.unregisterReceiver(it) } catch (x: Exception) {} }
    e.aviso = null
    if (!wdTurno.soltar(e.dir, e.id)) return
    // Ya, sin la espera de wdTearDown por un archivo grande: los que iban por este grupo ya se cerraron, y los demás no van por él
    mainHandler.post {
        val m = p2pManager
        val ch = p2pChannel
        if (m != null && ch != null) {
            try { m.removeGroup(ch, null) } catch (x: Exception) {}
            try { m.cancelConnect(ch, null) } catch (x: Exception) {}
        }
    }
}

private fun NexoBlePlugin.wdeEmpieza(call: PluginCall, dir: String): AwareEnlace? {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return null }
    val nx = call.getString("nx")?.lowercase() ?: run { call.reject("nx requerido"); return null }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !p2pInit() || !wdPermissionGranted() || (lanHub?.port ?: 0) <= 0) { call.reject("Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return null }
    if (!wdWifiOn()) { call.reject("Wi-Fi apagado", "WD_WIFI_OFF"); return null }
    if (AwareEnlace.cancelado(id)) { call.reject("cancelado", "CN_BUSY"); return null }
    if (AwareEnlace.act != null || !wdTurno.tomar(dir, id)) { call.reject("Wi-Fi Direct ocupado con ${wdTurno.quien()}", "CN_BUSY"); return null }
    val e = AwareEnlace(id, nx, dir, wd = true)
    AwareEnlace.act = e; lanHub?.cuentaUso = true
    return e
}

// Desde que el grupo está formado: si Android dice que ya no lo está, el enlace se acabó (la llamada sigue por Bluetooth). Quien lo monta
// puede oír antes lo del grupo anterior: «sin grupo» solo cuenta después de verlo formado. Quien entra ya lo vio (Android no repite ese aviso).
@Suppress("DEPRECATION")
private fun NexoBlePlugin.wdeMira(e: AwareEnlace, ya: Boolean) {
    var formado = ya
    val r = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            val info = try { if (Build.VERSION.SDK_INT >= 33) i?.getParcelableExtra(WifiP2pManager.EXTRA_WIFI_P2P_INFO, WifiP2pInfo::class.java) else i?.getParcelableExtra(WifiP2pManager.EXTRA_WIFI_P2P_INFO) } catch (x: Exception) { null } ?: return
            if (info.groupFormed) formado = true else if (formado) awareEnlaceFin(e, "se deshizo el grupo Wi-Fi Direct")
        }
    }
    val f = IntentFilter(WifiP2pManager.WIFI_P2P_CONNECTION_CHANGED_ACTION)
    try {
        if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(r, f, Context.RECEIVER_NOT_EXPORTED) else context.registerReceiver(r, f)
        e.aviso = r
        if (e.fin.get()) { e.aviso = null; context.unregisterReceiver(r) }   // se cerró mientras
    } catch (x: Exception) {}
}

// Un «no» de Android al montar o al entrar: otra vez si tiene arreglo (WdDecide), o se acabó
private fun NexoBlePlugin.wdeNo(e: AwareEnlace, call: PluginCall, reason: Int, intento: Int, code: String, otra: (Int) -> Unit) {
    if (e.fin.get()) return
    when (val paso = WdDecide.alFallar(reason, intento, wdWifiOn(), code)) {
        is WdDecide.Paso.Reintentar -> mainHandler.postDelayed({ if (!e.fin.get()) { if (paso.canalNuevo) p2pReset(); otra(intento + 1) } }, paso.enMs)
        is WdDecide.Paso.Fallar -> aeKo(e, call, "Wi-Fi Direct no pudo ($reason)", paso.code)
    }
}

/** Hilo principal. */
@android.annotation.SuppressLint("MissingPermission", "NewApi")
internal fun NexoBlePlugin.wdEnlaceHostImpl(call: PluginCall) {
    val e = wdeEmpieza(call, "in") ?: return
    val nombre = "DIRECT-" + wdRandom(2) + "-NEXO"
    val clave = wdRandom(16)
    val t0 = SystemClock.elapsedRealtime()
    val cfg = WifiP2pConfig.Builder().setNetworkName(nombre).setPassphrase(clave).enablePersistentMode(false).setGroupOperatingBand(WifiP2pConfig.GROUP_OWNER_BAND_AUTO).build()
    fun montar(intento: Int) {
        val m = p2pManager
        val ch = p2pChannel
        if (e.fin.get()) return
        if (m == null || ch == null) { aeKo(e, call, "Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return }
        fun crea() {
            if (e.fin.get()) return
            m.createGroup(ch, cfg, object : WifiP2pManager.ActionListener {
                override fun onSuccess() {
                    // Llegó tarde: el enlace ya se cerró. Se baja, salvo que Wi-Fi Direct ya sea de otro
                    if (e.fin.get()) { if (wdTurno.quien() == null) wdTearDown(); return }
                    wdeMira(e, false)
                    remLog("INFO", "CAMINOS", "[wd] Enlace ${e.id}: grupo listo en ${SystemClock.elapsedRealtime() - t0} ms; espero su conexión")
                    if (e.resuelto.compareAndSet(false, true)) call.resolve(JSObject().put("ssid", nombre).put("pass", clave).put("port", lanHub?.port ?: 0).put("ms", SystemClock.elapsedRealtime() - t0))
                }
                override fun onFailure(reason: Int) = wdeNo(e, call, reason, intento, "WD_GROUP") { montar(it) }
            })
        }
        m.requestGroupInfo(ch) { g ->
            if (g == null) crea()
            else {   // queda uno de antes: se quita y se espera a que Android lo confirme
                wdAlAviso(WdDecide.REMOVE_WAIT_MS, { info -> info != null && !info.groupFormed }) { crea() }
                try { m.removeGroup(ch, null) } catch (x: Exception) {}
            }
        }
    }
    montar(0)
    mainHandler.postDelayed({ if (!e.resuelto.get()) aeKo(e, call, "no se montó el grupo a tiempo", "WD_HOST_TIMEOUT") }, WdDecide.HOST_WATCH_MS)
    aeVigila(e, t0)
}

/** Hilo principal. */
@android.annotation.SuppressLint("MissingPermission", "NewApi")
internal fun NexoBlePlugin.wdEnlaceSendImpl(call: PluginCall) {
    val nombre = call.getString("ssid") ?: ""
    val clave = call.getString("pass") ?: ""
    val port = call.getInt("port") ?: 0
    if (!Regex("^DIRECT-[A-Za-z0-9]{2}-NEXO$").matches(nombre) || clave.length !in 8..63 || port !in 1..65535) { call.reject("credenciales no válidas", "WD_CONNECT"); return }
    val e = wdeEmpieza(call, "out") ?: return
    val t0 = SystemClock.elapsedRealtime()
    val cfg = WifiP2pConfig.Builder().setNetworkName(nombre).setPassphrase(clave).build()
    fun dentro() = wdAlAviso(WdDecide.JOIN_TIMEOUT_MS, { info -> e.fin.get() || (info != null && info.groupFormed && !info.isGroupOwner && info.groupOwnerAddress != null) }) { info ->
        val addr = info?.groupOwnerAddress
        val hub = lanHub
        if (e.fin.get()) return@wdAlAviso
        if (addr == null || hub == null) { aeKo(e, call, "No entré al grupo del otro", "WD_TIMEOUT"); return@wdAlAviso }
        e.addr = addr
        val tG = SystemClock.elapsedRealtime()
        wdeMira(e, true)
        hub.connectPor(addr, port, { }) { ok, msg ->
            if (!ok) aeKo(e, call, "No conecta por Wi-Fi Direct: $msg", "WD_SEND")
            else if (e.resuelto.compareAndSet(false, true)) call.resolve(JSObject().put("ok", true).put("setupMs", SystemClock.elapsedRealtime() - t0)
                .put("fases", JSObject().put("entrar", tG - t0).put("conectar", SystemClock.elapsedRealtime() - tG)))
        }
    }
    fun entrar(intento: Int) {
        val m = p2pManager
        val ch = p2pChannel
        if (e.fin.get()) return
        if (m == null || ch == null) { aeKo(e, call, "Wi-Fi Direct no disponible", "WD_UNAVAILABLE"); return }
        m.connect(ch, cfg, object : WifiP2pManager.ActionListener {
            override fun onSuccess() { dentro() }
            override fun onFailure(reason: Int) = wdeNo(e, call, reason, intento, "WD_CONNECT") { entrar(it) }
        })
    }
    entrar(0)
    aeVigila(e, t0)
}
