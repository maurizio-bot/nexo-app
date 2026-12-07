package com.nexo.ble

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// B.2.10 (3) (caminos nuevos, 07-12): BLUETOOTH CLÁSICO (RFCOMM) para lo mediano: 2–3× BLE y lo tienen hasta los teléfonos viejos o
// baratos sin Wi-Fi Direct, sin Wi-Fi Aware y sin el canal rápido L2CAP (Android < 10). Mismo formato que el canal rápido (PayloadNet).
//  Quien RECIBE: escucha en un canal RFCOMM con un UUID al azar (uno por transferencia; va al otro por el enlace BLE).
//  Quien ENVÍA: abre el canal a la dirección del enlace BLE con ese UUID (Android busca el canal por SDP) y manda.
// Maña a medir (diagnóstico): el Bluetooth clásico necesita la dirección PÚBLICA del otro. Si su enlace BLE va con dirección privada
// (aleatoria, lo normal en Android 8+ con privacidad), abrir el canal falla («RF_CONNECT»): la app no lo vuelve a probar con él en un rato
// y sigue por el canal rápido o los trozos. En el registro va el tipo de dirección cuando Android lo dice (15+).

private fun NexoBlePlugin.rfAdapter(): BluetoothAdapter? {
    val ctx = appCtx ?: context.applicationContext
    if (!ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH)) return null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !isGranted(ctx, android.Manifest.permission.BLUETOOTH_CONNECT)) return null
    val a = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
    return if (a != null && a.isEnabled) a else null
}

internal fun NexoBlePlugin.rfEstado(): JSObject = JSObject().put("has", rfAdapter() != null).put("sdk", Build.VERSION.SDK_INT)

// Tipo de la dirección con la que vemos al otro (Android 15+: 0 pública, 1 aleatoria); -1 = no se sabe
private fun rfTipoDir(d: android.bluetooth.BluetoothDevice): Int = try { d.javaClass.getMethod("getAddressType").invoke(d) as Int } catch (e: Throwable) { -1 }

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.rfHostImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val token = call.getString("token") ?: ""
    val expect = (call.getInt("size") ?: 0).toLong()
    if (!CaminoNuevo.tokenOk(token) || expect <= 0 || expect > CaminoNuevo.MAX_BYTES) { call.reject("token y tamaño requeridos", "RF_UNAVAILABLE"); return }
    val adapter = rfAdapter() ?: run { call.reject("Bluetooth clásico no disponible (Bluetooth apagado o sin permiso)", "RF_UNAVAILABLE"); return }
    val turno = CaminoNuevo.turno(CaminoNuevo.RFCOMM)
    if (!turno.tomar("in", id)) { call.reject("Bluetooth clásico ocupado con ${turno.quien()}", "RF_BUSY"); return }
    try {
        val uuid = java.util.UUID.randomUUID()
        val server = adapter.listenUsingInsecureRfcommWithServiceRecord("Nexbeat", uuid)
        remLog("INFO", "CAMINOS", "[rf] Esperando $id por Bluetooth clásico")
        call.resolve(JSObject().put("uuid", uuid.toString()))
        caminoServir(CaminoNuevo.RFCOMM, id, token, expect, CaminoNuevo.RF_ACCEPT_MS,
            { left -> caminoBtConn(server.accept(left.coerceIn(1, Int.MAX_VALUE.toLong()).toInt())) }, { try { server.close() } catch (e: Exception) {} }) {}
    } catch (e: Exception) {
        turno.soltar("in", id)
        call.reject("Canal de Bluetooth clásico no disponible: ${e.message}", "RF_SOCKET")
    }
}

@android.annotation.SuppressLint("MissingPermission")
internal fun NexoBlePlugin.rfSendImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val raw = call.getString("deviceId") ?: ""
    val uuidS = call.getString("uuid")
    val token = call.getString("token") ?: ""
    val data = call.getString("data") ?: ""
    if (!CaminoNuevo.uuidOk(uuidS) || !CaminoNuevo.tokenOk(token) || data.isEmpty()) { call.reject("credenciales no válidas", "RF_SEND"); return }
    val adapter = rfAdapter() ?: run { call.reject("Bluetooth clásico no disponible", "RF_UNAVAILABLE"); return }
    val mac = normalizeMac(raw)
    val device = gattClients[mac]?.device ?: serverConnectedDevices[mac] ?: scannedDevices[mac]
        ?: formatMacForAndroid(raw)?.let { try { adapter.getRemoteDevice(it.uppercase()) } catch (e: Exception) { null } }
        ?: run { call.reject("Dirección no válida: $raw", "INVALID_MAC"); return }
    val turno = CaminoNuevo.turno(CaminoNuevo.RFCOMM)
    if (!turno.tomar("out", id)) { call.reject("Bluetooth clásico ocupado con ${turno.quien()}", "RF_BUSY"); return }
    val bytes = data.toByteArray(Charsets.UTF_8)
    Thread {
        var s: android.bluetooth.BluetoothSocket? = null
        var connected = false
        // Abrir el canal puede colgarse si el otro no contesta: se corta a los 12 s (cerrarlo desde otro hilo lo desbloquea)
        val guard = Runnable { try { s?.close() } catch (e: Exception) {} }
        try {
            val t0 = System.currentTimeMillis()
            try { adapter.cancelDiscovery() } catch (e: Exception) {}
            s = device.createInsecureRfcommSocketToServiceRecord(java.util.UUID.fromString(uuidS))
            mainHandler.postDelayed(guard, 12000)
            s.connect()
            mainHandler.removeCallbacks(guard)
            connected = true
            val connectMs = System.currentTimeMillis() - t0
            mainHandler.postDelayed(guard, 15000L + PayloadNet.ACK_WAIT_MS + bytes.size / 20)
            if (!CaminoNuevo.enviar(s.inputStream, s.outputStream, id, token, bytes)) throw Exception("sin confirmación")
            val ms = System.currentTimeMillis() - t0
            remLog("INFO", "CAMINOS", "[rf] $id: ${bytes.size / 1024} KB en $ms ms (abrir el canal $connectMs ms)")
            call.resolve(JSObject().put("ok", true).put("bytes", bytes.size).put("ms", ms).put("setupMs", connectMs).put("xferMs", ms - connectMs))
        } catch (e: Exception) {
            val tipo = rfTipoDir(device)
            remLog("WARN", "CAMINOS", "[rf] Envío fallido de $id" + (if (connected) " (ya mandando)" else " al abrir el canal") + ": ${e.message}" +
                (if (tipo >= 0) " (dirección ${if (tipo == 0) "pública" else "aleatoria"})" else ""))
            call.reject("Envío fallido: ${e.message}", if (connected) "RF_SEND" else "RF_CONNECT")
        } finally {
            mainHandler.removeCallbacks(guard)
            try { s?.close() } catch (e: Exception) {}
            turno.soltar("out", id)
        }
    }.start()
}
