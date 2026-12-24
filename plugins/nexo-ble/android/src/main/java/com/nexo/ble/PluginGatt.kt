package com.nexo.ble

import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.content.Context
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.nexo.ble.NexoBlePlugin.Companion.KEEPALIVE_INTERVAL_MS
import com.nexo.ble.NexoBlePlugin.Companion.MTU_REQUEST
import com.nexo.ble.NexoBlePlugin.Companion.MTU_REQUEST_FALLBACK

// Bluetooth: conexiones GATT como cliente y keepalive (la reconexión es de la máquina del enlace: LinkDial).
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

// Fase 2 de Bluetooth, paso 3: aquí estaba connectToDeviceImpl (la app pedía conectar desde nueve sitios, con su plazo de 15 s). Ya no
// existe: quien llama es la máquina del enlace (LinkDial → PluginLinks.linkConnect), una sola entrada, con sus plazos y su memoria.

/**
 * Fase 2 de Bluetooth, paso 5: los avisos de un enlace de cliente pueden RELEVARSE. Android entrega los avisos de un enlace siempre al
 * objeto con el que se abrió; para que quien abre la app ADOPTE un enlace que abrió la instancia anterior (la que atendía con la app
 * cerrada) o el servicio sin la app, sin cerrarlo, el objeto viejo pasa cada aviso al nuevo (`next`). No se muda la fontanería: cada
 * dueño sigue con sus tablas y sus colas; solo cambia quién atiende.
 */
internal abstract class RelayGattCallback : BluetoothGattCallback() {
    @Volatile var next: BluetoothGattCallback? = null
    @Volatile var setupDone = false
    @Volatile var mtuRetries = 0
}

internal fun NexoBlePlugin.createGattClientCallback(macNorm: String): BluetoothGattCallback {
    val cb = object : RelayGattCallback() {
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            next?.let { it.onConnectionStateChange(gatt, status, newState); return }
            val address = gatt.device?.address ?: ""
            remLog("INFO", "GATT_CLIENT_CB", "onConnectionStateChange $address status=$status newState=$newState")
            clientConnectionStates[macNorm] = newState
            if (status != BluetoothGatt.GATT_SUCCESS && newState != BluetoothProfile.STATE_CONNECTED) {
                remLog("WARN", "GATT_CLIENT_CB", "Error de conexion status=$status")
                // Ronda 2766 (revisión): las caídas de verdad llegan así (8 = fuera de alcance, 19 = el otro la cerró):
                // se avisa a la app y se limpia como en una desconexión normal. Antes la app seguía viendo el enlace
                // listo (contacto "en línea", se le mandaba por ahí) hasta que el vigilante lo cortaba
                notifyListeners("onDeviceDisconnected", JSObject().put("deviceId", address).put("status", status))
                stopKeepAlive(macNorm)
                gattClients.remove(macNorm)
                clientRxCharacteristics.remove(macNorm)
                clientTxCharacteristics.remove(macNorm)
                clientConnectionStates.remove(macNorm)
                messageBuffers.remove(macNorm); binAssembler.reset(macNorm)
                messageBufferTimers.remove(macNorm)?.let { mainHandler.removeCallbacks(it) }
                try { gatt.close() } catch (e: Exception) { }
                return // paso 3: si se vuelve a llamar y cuándo lo decide la máquina (LinkDial), que ve caer el enlace de las tablas
            }
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                clientNotifOn.remove(macNorm); clientMtu.remove(macNorm) // enlace nuevo: nada heredado del anterior a esa dirección
                notifyListeners("onDeviceConnected", JSObject()
                    .put("deviceId", address)
                    .put("direction", "outgoing")
                    .put("role", "client")
                    .put("servicesReady", false)
                )
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        gatt.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH)
                        remLog("INFO", "GATT_CLIENT_CB", "ConnectionPriority HIGH set para $address")
                    }
                    // PHY 2M (2 Mbps) si ambos lo soportan; si no, Android se queda en 1M
                    // (no con un enlace de largo alcance: 2M tiene menos alcance y se cortaría)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !codedLinks.contains(normalizeMac(address))) {
                        gatt.setPreferredPhy(BluetoothDevice.PHY_LE_2M_MASK, BluetoothDevice.PHY_LE_2M_MASK, BluetoothDevice.PHY_OPTION_NO_PREFERRED)
                    }
                } catch (e: Exception) {
                    remLog("WARN", "GATT_CLIENT_CB", "No se pudo setear priority: ${e.message}")
                }
                try { gatt.discoverServices() } catch (e: SecurityException) {
                    remLog("ERROR", "GATT_CLIENT_CB", "SecurityException discoverServices: ${e.message}")
                }
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                notifyListeners("onDeviceDisconnected", JSObject().put("deviceId", address))
                gwEnlaceCaido(macNorm)
                stopKeepAlive(macNorm)
                gattClients.remove(macNorm)
                clientRxCharacteristics.remove(macNorm)
                clientTxCharacteristics.remove(macNorm)
                clientConnectionStates.remove(macNorm)
                messageBuffers.remove(macNorm); binAssembler.reset(macNorm)
                messageBufferTimers.remove(macNorm)?.let { mainHandler.removeCallbacks(it) }
                try { gatt.close() } catch (e: Exception) { }
            }
        }

        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            next?.let { it.onServicesDiscovered(gatt, status); return }
            val address = gatt.device?.address ?: ""
            remLog("INFO", "GATT_CLIENT_CB", "onServicesDiscovered $address status=$status")
            if (status != BluetoothGatt.GATT_SUCCESS) {
                notifyListeners("onConnectionFailed", JSObject().put("deviceId", address).put("reason", "Service discovery failed"))
                closeClientWithoutService(gatt, macNorm, address)
                return
            }
            val service = gatt.getService(NexoBleSpec.NEXO_SERVICE_UUID) ?: run {
                // El otro teléfono tiene la app cerrada (su servidor GATT no está). Antes la conexión
                // quedaba abierta sin servicio y "ya conectado" impedía reconectar al reabrir.
                notifyListeners("onConnectionFailed", JSObject().put("deviceId", address).put("reason", "NEXO service not found"))
                closeClientWithoutService(gatt, macNorm, address)
                return
            }
            val txChar = service.getCharacteristic(NexoBleSpec.TX_CHARACTERISTIC_UUID)
            val rxChar = service.getCharacteristic(NexoBleSpec.RX_CHARACTERISTIC_UUID)
            clientSetupDone[macNorm] = false // 3059: hasta que terminen MTU y notificaciones, las escrituras por aquí esperan
            clientTxCharacteristics[macNorm] = txChar
            clientRxCharacteristics[macNorm] = rxChar
            // Ronda 2757 (plan punto 8): Android hace UNA operación GATT a la vez. Antes se pedía el MTU y en el
            // acto se activaban las notificaciones: a menudo se perdía la petición de MTU y la conexión se quedaba
            // en 23 bytes (20 por escritura: todo ~20 veces más lento). Ahora: MTU primero; las notificaciones
            // cuando contesta (o a los 2 s si no contesta).
            val asked = try { Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && gatt.requestMtu(MTU_REQUEST) } catch (e: Exception) { false }
            remLog("INFO", "GATT_CLIENT_CB", "MTU request $MTU_REQUEST para $address: " + if (asked) "pedido" else "no se pudo pedir")
            if (asked) mainHandler.postDelayed({ startNotifications(gatt, address) }, 2000) else startNotifications(gatt, address)
        }

        // Activar las notificaciones del otro (una sola vez por conexión) y avisar de que está listo. F-133: si Android la rechaza por
        // ocupado se repite (ClientSetup), y lo que espera para escribirse no sale hasta que la acepta. Hilo principal.
        private var setup: ClientSetup? = null
        private fun startNotifications(gatt: BluetoothGatt, address: String) {
            if (setupDone) return
            setupDone = true
            setup = ClientSetup(
                ask = { askNotifications(gatt) },
                later = { ms, f -> mainHandler.postDelayed({ f() }, ms) },
                alive = { next == null && gattClients[macNorm] === gatt && clientConnectionStates[macNorm] == BluetoothProfile.STATE_CONNECTED },
                open = {
                    clientSetupDone[macNorm] = true // 3059: ya se puede escribir por este enlace (lo que esperaba sale ahora)
                    outboxDialed(macNorm) // 3271: si este enlace lo abrió la bandeja de salida, lo pendiente de su contacto sale ya
                    notifyListeners("onServicesReady", JSObject().put("deviceId", address).put("servicesReady", true))
                    processPendingMessages(macNorm)
                    mainHandler.post { processWriteQueue(macNorm) }
                },
            ).also { it.start() }
        }

        /** true = Android la aceptó, false = ocupado o rechazada (se repite), null = no hay a qué suscribirse o no hay permiso. */
        private fun askNotifications(gatt: BluetoothGatt): Boolean? {
            val characteristic = clientTxCharacteristics[macNorm] ?: return null
            return try {
                gatt.setCharacteristicNotification(characteristic, true)
                val descriptor = characteristic.getDescriptor(NexoBleSpec.CCCD_UUID) ?: return null
                val ok = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    gatt.writeDescriptor(descriptor, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == BluetoothStatusCodes.SUCCESS
                } else {
                    @Suppress("DEPRECATION")
                    descriptor.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                    @Suppress("DEPRECATION")
                    gatt.writeDescriptor(descriptor)
                }
                if (!ok) remLog("INFO", "GATT_CLIENT_CB", "Suscripción a $macNorm: Android ocupado, se repite")
                ok
            } catch (e: SecurityException) {
                remLog("ERROR", "GATT_CLIENT_CB", "SecurityException notifications: ${e.message}")
                null
            }
        }

        // E1 cambio de caminos (CAMBIO_CAMINOS_PLAN §1): la señal que el keep-alive lee cada 10 s, antes tirada → media y pendiente
        override fun onReadRemoteRssi(gatt: BluetoothGatt, rssi: Int, status: Int) {
            next?.let { it.onReadRemoteRssi(gatt, rssi, status); return }
            if (status != BluetoothGatt.GATT_SUCCESS) return
            try {
                val r = LinkRssi.anotar(macNorm, rssi, android.os.SystemClock.elapsedRealtime()) ?: return
                // la pendiente va en décimas de dB (entero): `put(String, Double)` es el de JSONObject y rompería la cadena de JSObject
                notifyListeners("onLinkRssi", JSObject().put("deviceId", gatt.device?.address ?: macNorm).put("rssi", r.rssi)
                    .put("media", r.media).put("pend10", Math.round(r.pendiente10s * 10).toInt()).put("n", r.n))
            } catch (e: Throwable) { }
        }

        override fun onMtuChanged(gatt: BluetoothGatt, mtu: Int, status: Int) {
            next?.let { it.onMtuChanged(gatt, mtu, status); return }
            val address = gatt.device?.address ?: ""
            val effectiveMtu = if (status == BluetoothGatt.GATT_SUCCESS && mtu > 23) mtu else 23
            negotiatedMtu[macNorm] = effectiveMtu
            clientMtu[macNorm] = effectiveMtu; linkSyncSoon()
            remLog("INFO", "GATT_CLIENT_CB", "MTU changed $address mtu=$effectiveMtu status=$status")
            if (effectiveMtu <= 23) btErr("mtu_small", "MTU mínimo (23) con $macNorm (status=$status)" + if (mtuRetries > 0) " tras reintentar" else "")
            mainHandler.post { startNotifications(gatt, address) }
        }

        override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
            next?.let { it.onDescriptorWrite(gatt, descriptor, status); return }
            val address = gatt.device?.address ?: ""
            if (status != BluetoothGatt.GATT_SUCCESS && descriptor.uuid == NexoBleSpec.CCCD_UUID) {
                remLog("WARN", "GATT_CLIENT_CB", "Suscripción a $macNorm rechazada (estado $status)")
                mainHandler.post { setup?.answered(false) }
            }
            if (status == BluetoothGatt.GATT_SUCCESS && descriptor.uuid == NexoBleSpec.CCCD_UUID) {
                clientNotifOn[macNorm] = true // paso 1: NUESTRA suscripción confirmada = enlace de cliente listo (linkSyncNow)
                notifyListeners("onNotificationsEnabled", JSObject().put("deviceId", address).put("notificationsEnabled", true))
                startKeepAlive(macNorm)
                // MTU aún mínimo: se pide otra vez (una), ya sin nada más en curso, pero con el valor SEGURO 247
                // (no 512): un teléfono que rechazó 512 suele aceptar 247, y así no se queda en 23 (~20× más lento).
                if ((negotiatedMtu[macNorm] ?: 23) <= 23 && mtuRetries < 1) {
                    mtuRetries++
                    val again = try { gatt.requestMtu(MTU_REQUEST_FALLBACK) } catch (e: Exception) { false }
                    remLog("INFO", "GATT_CLIENT_CB", "MTU otra vez (247, valor seguro) para $address: $again")
                }
            }
        }

        @Suppress("DEPRECATION")
        override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
            next?.let { it.onCharacteristicWrite(gatt, characteristic, status); return }
            val address = gatt.device?.address ?: ""
            val macNormLocal = normalizeMac(address)
            if (characteristic.uuid == NexoBleSpec.RX_CHARACTERISTIC_UUID) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    remLog("WARN", "GATT_CLIENT_CB", "onCharacteristicWrite FAILED $address status=$status")
                } // F1 E2 (CAMBIOS 5009bf8): una escritura OK NO entra a LinkFsm (ni oído ni gracias): la de la propia `lp` las reiniciaría
                mainHandler.post { onWriteDone(macNormLocal) }
            }
        }

        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
            next?.let { it.onCharacteristicChanged(gatt, characteristic); return }
            if (characteristic.uuid == NexoBleSpec.TX_CHARACTERISTIC_UUID) {
                val address = gatt.device?.address ?: ""
                remLog("INFO", "GATT_CLIENT_CB", "Received chunk (legacy) from $address: len=${characteristic.value?.size ?: 0}")
                processReceivedBytes(address, characteristic.value ?: ByteArray(0), "gatt_client")
            }
        }

        // NUEVO: Soporte para Android 13+ onCharacteristicChanged con payload directo
        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) {
            next?.let { it.onCharacteristicChanged(gatt, characteristic, value); return }
            if (characteristic.uuid == NexoBleSpec.TX_CHARACTERISTIC_UUID) {
                val address = gatt.device?.address ?: ""
                remLog("INFO", "GATT_CLIENT_CB", "Received chunk (API 33+) from $address: len=${value.size}")
                processReceivedBytes(address, value, "gatt_client")
            }
        }
    }
    if (clientCallbacks.size > 64) clientCallbacks.keys.retainAll(gattClients.keys)
    clientCallbacks[macNorm] = cb
    return cb
}

/**
 * Paso 5: esta instancia ADOPTA un enlace de cliente ya LISTO (conectado, con sus características y las notificaciones activas) que
 * abrió otro dueño del mismo proceso. `relay` engancha el objeto de avisos nuevo al viejo. Devuelve false si no se pudo (quien llama
 * lo cierra como antes). No avisa a la app: ella lo recoge al arrancar con getConnectedDevices y la máquina del enlace con las tablas
 * (un enlace que no conocía pasa por su prueba de vida antes de darse por listo).
 */
internal fun NexoBlePlugin.adoptClientLink(mac: String, gatt: BluetoothGatt, rx: BluetoothGattCharacteristic?, tx: BluetoothGattCharacteristic?,
                                           mtu: Int, coded: Boolean, nx: String, mtuRetries: Int, relay: (BluetoothGattCallback) -> Unit): Boolean {
    if (mac.isEmpty() || rx == null || tx == null || gattClients.containsKey(mac)) return false
    return try {
        gattClients[mac] = gatt
        clientConnectionStates[mac] = BluetoothProfile.STATE_CONNECTED
        clientRxCharacteristics[mac] = rx; clientTxCharacteristics[mac] = tx
        clientSetupDone[mac] = true; clientSetupWaitSince.remove(mac)
        clientNotifOn[mac] = true
        val m = if (mtu > 23) mtu else 23
        clientMtu[mac] = m; negotiatedMtu[mac] = m
        if (coded) codedLinks.add(mac) else codedLinks.remove(mac)
        if (LinkDial.esNx(nx)) linkDialNx[mac] = nx
        try { gatt.device?.let { scannedDevices[mac] = it } } catch (e: Throwable) { }
        val cb = createGattClientCallback(mac) as RelayGattCallback
        cb.setupDone = true; cb.mtuRetries = mtuRetries
        relay(cb)
        startKeepAlive(mac)
        true
    } catch (e: Throwable) {
        gattClients.remove(mac); clientConnectionStates.remove(mac); clientRxCharacteristics.remove(mac); clientTxCharacteristics.remove(mac)
        clientSetupDone.remove(mac); clientNotifOn.remove(mac); clientMtu.remove(mac); negotiatedMtu.remove(mac); linkDialNx.remove(mac)
        false
    }
}

/**
 * Paso 5: la app se abre y la instancia anterior (la que siguió atendiendo con la app cerrada) le PASA sus enlaces de cliente listos en
 * vez de cerrarlos (antes: cleanupAllConnections; cada vez que el usuario abría NEXO se cortaban y había que rehacerlos). Los que
 * estaban a medias (conectando, sin notificaciones) se quedan en `old` y los cierra ella al retirarse. Hilo principal.
 */
internal fun NexoBlePlugin.adoptClientLinksFrom(old: NexoBlePlugin): Int {
    var n = 0
    for ((mac, gatt) in HashMap(old.gattClients)) {
        try {
            val oldCb = old.clientCallbacks[mac] as? RelayGattCallback ?: continue
            if (old.clientConnectionStates[mac] != BluetoothProfile.STATE_CONNECTED || old.clientNotifOn[mac] != true || old.clientSetupDone[mac] != true) continue
            val nx = old.outDialNx[mac] ?: old.linkDialNx[mac] ?: ""
            val ok = adoptClientLink(mac, gatt, old.clientRxCharacteristics[mac], old.clientTxCharacteristics[mac], old.clientMtu[mac] ?: old.negotiatedMtu[mac] ?: 23,
                old.codedLinks.contains(mac), nx, oldCb.mtuRetries) { oldCb.next = it }
            if (!ok) continue
            // si se cayó justo mientras se pasaba (su aviso lo atendió `old` y ya lo cerró), aquí no se queda apuntado
            if (old.gattClients[mac] !== gatt || old.clientConnectionStates[mac] != BluetoothProfile.STATE_CONNECTED) { forgetClientLink(mac); continue }
            old.gattClients.remove(mac) // ya no es suyo: al retirarse no lo cierra
            n++
        } catch (e: Throwable) { }
    }
    return n
}

/** Quita de las tablas un enlace de cliente SIN tocar a Android (ya está cerrado, o ya no es de esta instancia). */
internal fun NexoBlePlugin.forgetClientLink(mac: String) {
    stopKeepAlive(mac)
    gattClients.remove(mac); clientConnectionStates.remove(mac); clientRxCharacteristics.remove(mac); clientTxCharacteristics.remove(mac)
    clientSetupDone.remove(mac); clientSetupWaitSince.remove(mac); clientNotifOn.remove(mac); clientMtu.remove(mac); negotiatedMtu.remove(mac)
    linkDialNx.remove(mac); clientCallbacks.remove(mac)
}

private fun NexoBlePlugin.closeClientWithoutService(gatt: BluetoothGatt, macNorm: String, address: String) {
    // paso 3: la máquina apunta este fallo como «sin servicio» (pausa B16: al 4.º seguido, 30 s doblando), no como un fallo cualquiera
    try { LinkHost.services(macNorm, false, linkNow()) } catch (e: Throwable) { }
    try { gatt.disconnect(); gatt.close() } catch (e: Exception) { }
    gattClients.remove(macNorm)
    clientRxCharacteristics.remove(macNorm)
    clientTxCharacteristics.remove(macNorm)
    clientConnectionStates.remove(macNorm)
    notifyListeners("onDeviceDisconnected", JSObject().put("deviceId", address).put("reason", "no_service"))
}

private fun NexoBlePlugin.startKeepAlive(macNorm: String) {
    stopKeepAlive(macNorm)
    val runnable = object : Runnable {
        override fun run() {
            val gatt = gattClients[macNorm]
            val state = clientConnectionStates[macNorm]
            if (gatt != null && state == BluetoothProfile.STATE_CONNECTED) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        gatt.readRemoteRssi()
                    }
                } catch (e: Exception) {
                    remLog("WARN", "KEEPALIVE", "Error keep-alive $macNorm: ${e.message}")
                    stopKeepAlive(macNorm)
                    return
                }
                mainHandler.postDelayed(this, KEEPALIVE_INTERVAL_MS)
            }
        }
    }
    keepAliveTimers[macNorm] = runnable
    mainHandler.postDelayed(runnable, KEEPALIVE_INTERVAL_MS)
    remLog("INFO", "KEEPALIVE", "Iniciado para $macNorm")
}

private fun NexoBlePlugin.stopKeepAlive(macNorm: String) {
    keepAliveTimers.remove(macNorm)?.let { mainHandler.removeCallbacks(it) }
}

// Fase 2 de Bluetooth, paso 3: aquí estaban getReconnectDelay / startAutoReconnect (el nativo reabría solo cada enlace de cliente caído,
// hasta 10 veces, sin memoria de un intento al siguiente) y disconnectDeviceImpl (la app cortaba desde ocho sitios). Ya no existen:
// reconecta y corta UNA máquina (LinkDial), con memoria de fallos, y el corte es siempre de los dos papeles (cutBothRoles).

// 3262 (COLA 15; Motorola→S24 20-11 14:09: ≥ 20 s de «ocupado» seguidos por el enlace conservado): un enlace por el que no sale ni una
// escritura en ~12 s (WriteRetry.shouldCloseStuckLink) no se arregla esperando: se cierra (los dos papeles que tenga esa dirección) y se
// avisa a la app como una caída más, para que se rehaga limpio (reconexión normal). Antes seguía «abierto» dando 201 hasta el «zombi».
internal fun NexoBlePlugin.closeStuckLink(macNorm: String) {
    remLog("WARN", "SEND", "Enlace $macNorm atascado (ni una escritura en ~${2 * WriteRetry.maxWaitMs() / 1000} s): se cierra para rehacerlo")
    cutBothRoles(macNorm, "stuck", false)
}

// Fase 2 de Bluetooth, paso 2: cortar LOS DOS papeles de una dirección (el enlace que abrimos nosotros y el que abrió el otro). Es lo
// que ya hacía closeStuckLink (3262), ahora también para el enlace «medio muerto» que decide la máquina (LinkFsm → linkAct): antes el
// zombi lo cortaba la app y solo por el lado cliente (M5: el otro seguía escribiendo por el entrante). `reason` viaja a la app en el
// aviso de caída. `byMachine`: lo decidió la máquina del enlace → lo que la app mande enseguida a esa dirección se rechaza al momento
// («cerrado por nosotros», 3267) en vez de encolarse hacia un enlace que ya no está. Paso 3: aquí ya no se reconecta; la máquina ve
// caer el enlace de las tablas y decide si se vuelve a llamar y cuándo.
internal fun NexoBlePlugin.cutBothRoles(macNorm: String, reason: String, byMachine: Boolean) {
    val address = gattClients[macNorm]?.device?.address ?: serverConnectedDevices[macNorm]?.address ?: (formatMacForAndroid(macNorm) ?: macNorm)
    if (byMachine) { if (closedByUsAt.size > 200) closedByUsAt.clear(); closedByUsAt[macNorm] = android.os.SystemClock.elapsedRealtime() }
    serverConnectedDevices[macNorm]?.let { cutServerLink(it, reason) } // su cierre lo confirma y limpia gattServerCallback
    val gatt = gattClients.remove(macNorm)
    // 13-12 (colacruzada, cond. 7, caso hermano): lo encolado a esa dirección se tira con el corte: mismo aviso que processWriteQueue
    val lost = writeQueues.remove(macNorm)?.let { q -> synchronized(q) { q.size } } ?: 0
    if (lost > 0) notifyListeners("onLinkQueueLost", JSObject().put("mac", macNorm).put("n", lost))
    writeQueueProcessing.remove(macNorm)
    writeQueueTimeouts.remove(macNorm)?.let { mainHandler.removeCallbacks(it) }
    writeRetryCount.remove(macNorm)
    if (gatt == null) return
    stopKeepAlive(macNorm)
    try { gatt.disconnect(); gatt.close() } catch (e: Exception) { }
    clientRxCharacteristics.remove(macNorm)
    clientTxCharacteristics.remove(macNorm)
    clientConnectionStates.remove(macNorm)
    messageBuffers.remove(macNorm); binAssembler.reset(macNorm)
    messageBufferTimers.remove(macNorm)?.let { mainHandler.removeCallbacks(it) }
    pendingMessageQueue.remove(macNorm)
    negotiatedMtu.remove(macNorm)
    clientSetupDone.remove(macNorm); clientSetupWaitSince.remove(macNorm)
    clientNotifOn.remove(macNorm); clientMtu.remove(macNorm)
    // close() ya no deja llegar el aviso de Android: se da aquí, como en una caída (la app decide por dónde sigue y reconecta)
    notifyListeners("onDeviceDisconnected", JSObject().put("deviceId", address).put("reason", reason))
}
