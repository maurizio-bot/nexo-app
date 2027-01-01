package com.nexo.ble

import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothProfile
import android.os.Build
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.util.Collections
import com.nexo.ble.NexoBlePlugin.Companion.MAX_QUEUE_SIZE
import com.nexo.ble.NexoBlePlugin.Companion.CLIENT_WRITE_TIMEOUT_MS
import com.nexo.ble.NexoBlePlugin.Companion.SERVER_NOTIFY_TIMEOUT_MS
import com.nexo.ble.NexoBlePlugin.WriteQueueItem
import com.nexo.ble.NexoBlePlugin.SendResult

// Bluetooth: enviar (cola de escrituras, trozos y ritmo).
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

// Ronda 2753: un trozo de archivo en binario (BinFrame): cabecera JSON + datos (llegan en base64 por el puente de
// la app, pero por la radio van como bytes). La app solo lo usa si el otro teléfono avisó de que lo entiende.
internal fun NexoBlePlugin.sendBinaryImpl(call: PluginCall) {
    val rawDeviceId = call.getString("deviceId") ?: ""
    val header = call.getString("header") ?: ""
    val data = try { Base64.decode(call.getString("data") ?: "", Base64.NO_WRAP) } catch (e: Exception) { null }
    if (rawDeviceId.isEmpty() || header.isEmpty() || data == null) { call.reject("deviceId, header y data requeridos"); return }
    if (classifyDeviceId(rawDeviceId) == "invalid") { call.reject("ID invalido: no es NXID ni MAC", "INVALID_DEVICE_ID"); return }
    withMacFor(rawDeviceId) post@{ macNorm ->
        if (macNorm == null) { call.reject("NXID no resuelto a MAC: $rawDeviceId", "NXID_UNRESOLVED"); return@post }
        if (justClosedByUs(macNorm)) { call.reject("Sin enlace con $macNorm (recién cerrado)", "NOT_CONNECTED"); return@post }
        // 13-12 (colacruzada, relebt R4): sin enlace con esa dirección (ni cliente ni el otro conectado a nuestro servidor; p. ej. cayó una
        // de las dos conexiones cruzadas) no se encola: la cola de una dirección muerta no drena, se llenaba y daba BLE_BUSY, y la app lo
        // trataba como contrapresión (~6 min) sin pasar a la otra conexión viva. Como Android (ERROR_DEVICE_NOT_CONNECTED ≠ BUSY).
        if (gattClients[macNorm] == null && serverConnectedDevices[macNorm] == null) { call.reject("Sin enlace con $macNorm", "NOT_CONNECTED"); return@post }
        val frame = try { BinFrame.encode(header, data) } catch (e: Exception) { call.reject(e.message ?: "trozo binario no válido"); return@post }
        val mtu = negotiatedMtu[macNorm] ?: 23
        val writes = BinFrame.split(frame, (mtu - 3).coerceIn(20, 512))
        val queue = writeQueues.getOrPut(macNorm) { java.util.Collections.synchronizedList(mutableListOf()) }
        val msgId = writeMsgCounter.incrementAndGet()
        val alta = call.getBoolean("alta", false) == true; var atraso = 0L; val t0 = System.currentTimeMillis() // voz (con video) de una llamada: como un texto, delante de los archivos
        val ok = synchronized(queue) {
            if (queue.isNotEmpty() && queue.size + writes.size > MAX_QUEUE_SIZE) false
            // pacing 2b (#141): trozo de archivo = BAJA prioridad (isHigh=false) → al final de la cola (texto/ack lo adelanta)
            else if (alta) { var at = WritePacing.insertIndex(queue.map { it.isHigh }, true); writes.forEach { queue.add(at++, WriteQueueItem(macNorm, rawDeviceId, "", msgId, it, true, t0 = t0, n = writes.size)) }; atraso = WritePacing.atraso(queue.map { it.isHigh }, queue.map { it.t0 }, t0); true }
            else { writes.forEach { queue.add(WriteQueueItem(macNorm, rawDeviceId, "", msgId, it, false)) }; true }
        }
        if (!ok) { call.reject("Cola de escritura llena para $macNorm", "BLE_BUSY"); return@post }
        PrioridadBtHome.trafico(gattClients[macNorm], 0, true) // F-210: un archivo: el enlace, a toda velocidad
        if (!alta) remLog("INFO", "SEND", "sendBinary MAC='$macNorm' bytes=${frame.size} writes=${writes.size}")
        processWriteQueue(macNorm)
        call.resolve(JSObject().put("sent", true).put("mode", "queued").put("deviceId", rawDeviceId).put("mtu", mtu).put("atraso", atraso))
    }
}

// 3267 (COLA 36; NX725J 20-11 12:23:58: Jump cierra la «conexión de paso» y 7 ms después sale un envío de 216 B a esa misma dirección →
// 6 s de escrituras al aire, «mensaje descartado entero (11 trozos)» y el contacto marcado «muerto»): a una dirección que ESTA app acaba
// de cerrar (≤ 3 s) y con la que ya no hay enlace por el que escribir, no se encola nada: se contesta «sin enlace» al momento y la app
// sigue por otro camino. Si en ese rato se reconectó (cliente nuevo o el otro suscrito a nuestro servidor), se escribe como siempre.
internal fun NexoBlePlugin.justClosedByUs(macNorm: String): Boolean {
    val t = closedByUsAt[macNorm] ?: return false
    if (android.os.SystemClock.elapsedRealtime() - t > 3000L) { closedByUsAt.remove(macNorm); return false }
    return gattClients[macNorm] == null && serverNotificationEnabled[macNorm] != true
}

// 04-12 (revisión externa de la 3213): un envío a un NEXO ID sin dirección conocida buscaba 5 s DENTRO del hilo principal
// (`quickScanForNexoId` espera con un cerrojo): pantalla, cola de escritura, prueba de vida y estados quedaban congelados hasta 5 s.
// Ahora: con dirección ya aprendida (los escaneos y enlaces la ponen al día) se usa al momento, sin buscar; sin ella, la búsqueda va
// en un hilo aparte (uno solo, en orden: dos envíos al mismo desconocido no se adelantan) y lo demás sigue en el hilo principal.
// `then` corre SIEMPRE en el hilo principal (como antes), con la dirección o null.
private val nxResolveExec: java.util.concurrent.ExecutorService = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "nexo-nxid").apply { isDaemon = true } }
internal fun NexoBlePlugin.withMacFor(rawDeviceId: String, then: (String?) -> Unit) {
    if (classifyDeviceId(rawDeviceId) != "nxid") { val mac = normalizeMac(rawDeviceId); mainHandler.post { then(mac) }; return }
    val nid = rawDeviceId.lowercase().trim()
    val known = nxidToMacMap[nid]
    if (known != null) { mainHandler.post { then(known) }; return }
    nxResolveExec.execute {
        val mac = try { resolveMacForNexoId(nid) } catch (e: Exception) { null }
        mainHandler.post { then(mac) }
    }
}

// === FIX vFIX-3: sendMessage corre SIEMPRE en mainHandler (single-threaded) ===
internal fun NexoBlePlugin.sendMessageImpl(call: PluginCall) {
    val rawDeviceId = call.getString("deviceId") ?: ""
    val message = call.getString("message") ?: call.getString("content") ?: ""
    if (appInBackground) ConfirmaDormida.salio(message) // F-273

    if (rawDeviceId.isEmpty()) {
        call.reject("deviceId requerido")
        return
    }
    val idType = classifyDeviceId(rawDeviceId)
    if (idType == "invalid") {
        call.reject("ID invalido: no es NXID ni MAC", "INVALID_DEVICE_ID")
        return
    }

    withMacFor(rawDeviceId) post@{ resolvedMac ->
        val macNorm: String
        if (idType == "nxid") {
            if (resolvedMac == null) {
                call.reject("NXID no resuelto a MAC: $rawDeviceId", "NXID_UNRESOLVED")
                return@post
            }
            macNorm = resolvedMac
            remLog("INFO", "SEND", "sendMessage NXID='$rawDeviceId' → MAC='$macNorm' len=${message.length}")
        } else {
            macNorm = normalizeMac(rawDeviceId)
            remLog("INFO", "SEND", "sendMessage MAC='$macNorm' len=${message.length}")
        }

        if (justClosedByUs(macNorm)) { remLog("INFO", "SEND", "sendMessage a $macNorm: enlace recién cerrado, no se escribe"); call.reject("Sin enlace con $macNorm (recién cerrado)", "NOT_CONNECTED"); return@post }
        // 13-12 (colacruzada, condición 5 del validador): igual que sendBinary, sin enlace con esa dirección (ni cliente, ni siquiera
        // conectándose, ni el otro conectado a nuestro servidor) no se encola en una cola que no drena: NOT_CONNECTED y la app sigue por
        // la otra conexión del contacto. Conectándose (gattClients ya puesto) espera como siempre (pendingMessageQueue / setup).
        if (gattClients[macNorm] == null && serverConnectedDevices[macNorm] == null) { call.reject("Sin enlace con $macNorm", "NOT_CONNECTED"); return@post }
        // 3331: un paquete Jump que la app reenvía y el nativo ya sacó: no se repite (y si no, el nativo deja de guardarlo)
        if (message.length < 6000 && message.contains("\"hp\"") && outBleRef?.appSent(message) == true) {
            call.resolve(JSObject().put("sent", true).put("mode", "native-relay").put("deviceId", rawDeviceId).put("mtu", negotiatedMtu[macNorm] ?: 23)); return@post
        }
        val result = sendChunkedOrSingle(macNorm, rawDeviceId, message, urgent = WritePacing.isReceipt(message)) // 02-12: el acuse, delante
        // MTU negociado: el JS ajusta el tamaño de los trozos de archivos (ble_ack.js)
        val mtu = negotiatedMtu[macNorm] ?: 23
        if (result.sent) {
            call.resolve(JSObject().put("sent", true).put("mode", result.mode).put("deviceId", rawDeviceId).put("mtu", mtu).put("left", result.left).put("hasta", result.hasta).put("atraso", result.atraso))
        } else {
            // v2729: solo pasa con la cola de escritura llena (el mensaje entero no cabe). "Ocupado": la app lo
            // reintenta en un momento. Antes se aparcaba en la cola de pendientes (solo se vaciaba al reconectar)
            // y la app lo daba por enviado: el último trozo de cada ventana esperaba a que venciera su espera.
            call.reject("Cola de escritura llena para $macNorm", "BLE_BUSY")
        }
    }
}

// v2723: un mensaje entra entero en la cola o no entra (antes, con la cola llena se descartaban trozos del
// medio y el otro teléfono recibía un mensaje mutilado: "mensaje de código" en el chat y foto parada)
// `urgent` (paso 2, solo la prueba de vida `lp`/`lpa`): delante de TODO lo encolado, sin partir el mensaje que está saliendo.
// 15-12 (rojo btcopias, WritePacing.unstartedCopies): la app ya tiene el acuse de ese texto → sus copias aún NO empezadas salen de la
// cola (con MTU 23, una copia de ~2 KB tapaba ~10 s los acuses de los textos siguientes). La que está saliendo termina entera.
internal fun NexoBlePlugin.dropQueuedTextImpl(call: PluginCall) {
    val rawDeviceId = call.getString("deviceId") ?: ""
    val mid = call.getString("msgId") ?: ""
    if (rawDeviceId.isEmpty() || mid.isEmpty() || classifyDeviceId(rawDeviceId) == "invalid") { call.resolve(JSObject().put("dropped", 0)); return }
    withMacFor(rawDeviceId) post@{ macNorm ->
        val queue = macNorm?.let { writeQueues[it] }
        if (queue == null) { call.resolve(JSObject().put("dropped", 0)); return@post }
        val key = "chat|$mid"
        val n = synchronized(queue) {
            val ids = WritePacing.unstartedCopies(queue.map { it.msgId }, queue.map { it.key }, queue.map { it.n }, key)
            val before = queue.size
            if (ids.isNotEmpty()) queue.removeAll { it.msgId in ids }
            before - queue.size
        }
        if (n > 0) remLog("INFO", "SEND", "Texto $mid a $macNorm: acuse ya llegado, se sueltan $n trozos de copias sin empezar")
        call.resolve(JSObject().put("dropped", n))
    }
}

internal fun NexoBlePlugin.sendChunkedOrSingle(macNorm: String, rawDeviceId: String, message: String, urgent: Boolean = false): SendResult {
    // 3059 (diagnóstico automático del S24 13-11 07:51, tablet recién conectada): un mensaje que llega mientras el enlace CLIENTE
    // aún negocia el MTU se partía en trozos de 20 bytes (70 escrituras para 1,4 KB) aunque segundos después el MTU fuera 512.
    // Ahora espera entero en la cola de pendientes y se parte al terminar la puesta en marcha (startNotifications), con el MTU real.
    val srvReadyNow = serverConnectedDevices[macNorm] != null && serverNotificationEnabled.getOrDefault(macNorm, false)
    if (!srvReadyNow && clientRxCharacteristics[macNorm] != null && clientSetupDone[macNorm] == false) {
        pendingMessageQueue.getOrPut(macNorm) { mutableListOf() }.add(message)
        return SendResult(true, "queued")
    }
    // Ronda 2757: por bytes reales (MTU - 3, máx. 512 por atributo), sin cortar caracteres (Utf8Split, BinFrame.kt)
    val maxBytes = ((negotiatedMtu[macNorm] ?: 23) - 3).coerceIn(20, 512)
    val queue = writeQueues.getOrPut(macNorm) { java.util.Collections.synchronizedList(mutableListOf()) }
    // 02-12 (WritePacing.textKey): el mismo texto aún en la cola (no terminó de salir) → no se encola otra copia; la app espera su acuse
    val key = if (urgent) null else WritePacing.textKey(message)
    if (key != null) synchronized(queue) {
        val ya = queue.firstOrNull { it.key == key }
        if (ya != null) {
            val left = queue.count { it.msgId == ya.msgId }
            remLog("INFO", "SEND", "Texto ${key.substringAfter('|')} a $macNorm: la copia anterior aún sale ($left de ${ya.n} trozos, ${System.currentTimeMillis() - ya.t0} ms en cola): no se encola otra")
            // S2 (btcopias rojo #3375, 14-12): lo que tiene delante (acuses, kx, otros textos) también sale antes que su último trozo
            val hasta = queue.indexOfLast { it.msgId == ya.msgId } + 1
            return SendResult(true, "already-queued", left, hasta)
        }
    }
    val chunks = Utf8Split.split(message, maxBytes)
    val msgId = writeMsgCounter.incrementAndGet()
    val t0 = System.currentTimeMillis()
    var atraso = 0L
    synchronized(queue) {
        // (un mensaje más grande que la cola entera entra cuando está vacía: si no, esperaría para siempre)
        if (queue.isNotEmpty() && queue.size + chunks.size > MAX_QUEUE_SIZE) {
            remLog("WARN", "SEND", "Cola llena para $macNorm: el mensaje espera (no se parte)")
            return SendResult(false, "")
        }
        // pacing 2b (#141): texto/control/ack = ALTA prioridad → se inserta DELANTE de los trozos de archivo ya
        // encolados (sin mover el item en vuelo, índice 0), para no esperar a que termine un archivo lento (MTU 23).
        // esperas eternas, punto 4: lo urgente por rango (prueba de vida delante de los acuses; entre iguales, en orden de llegada)
        val rank = if (!urgent) 0 else if (WritePacing.isReceipt(message)) WritePacing.RANK_RECEIPT else WritePacing.RANK_LP
        var at = if (urgent) WritePacing.rankedIndex(queue.map { it.msgId }, queue.map { it.rank }, rank) else WritePacing.insertIndex(queue.map { it.isHigh }, true)
        chunks.forEach { queue.add(at, WriteQueueItem(macNorm, rawDeviceId, it, msgId, key = key, t0 = t0, n = chunks.size, rank = rank)); at++ }
        atraso = WritePacing.atraso(queue.map { it.isHigh }, queue.map { it.t0 }, t0)
        gattClients[macNorm]?.let { g -> PrioridadBtHome.trafico(g, 0, PrioridadBt.esGrande(message), queue.sumOf { it.bytes?.size ?: it.chunk.length }) } // F-210
    }
    // La cola se procesa solo en el hilo principal (los callbacks de Android también llegan ahí)
    mainHandler.post { processWriteQueue(macNorm) }
    return SendResult(true, "queued", atraso = atraso)
}

// === FIX F0: Pacing diferenciado server vs client ===
// Control de flujo por callback (v2): una escritura en vuelo por dispositivo; la siguiente sale en
// cuanto Android confirma la anterior (onCharacteristicWrite como cliente, onNotificationSent como
// servidor), con un timeout de respaldo. Antes: esperas fijas de 40/80 ms y reintentos con
// Thread.sleep en el hilo principal (congelaban la interfaz).
internal fun NexoBlePlugin.processWriteQueue(macNorm: String) {
    if (writeQueueProcessing[macNorm] == true) return
    val queue = writeQueues[macNorm] ?: return
    val item = synchronized(queue) { if (queue.isEmpty()) null else queue[0] } ?: return
    // 3059: por el enlace CLIENTE no se escribe mientras se negocia el MTU / se activan las notificaciones (WriteRetry.waitForClientSetup)
    val srvReady = serverConnectedDevices[item.macNorm] != null && serverNotificationEnabled.getOrDefault(item.macNorm, false)
    val viaClient = !srvReady && clientRxCharacteristics[item.macNorm] != null
    if (viaClient && clientSetupDone[item.macNorm] != true) {
        val now = System.currentTimeMillis()
        val since = clientSetupWaitSince.getOrPut(macNorm) { now }
        if (WriteRetry.waitForClientSetup(true, false, now - since)) {
            writeQueueProcessing[macNorm] = true
            mainHandler.postDelayed({
                writeQueueProcessing.remove(macNorm)
                processWriteQueue(macNorm)
            }, WriteRetry.SETUP_WAIT_STEP_MS)
            return
        }
        clientSetupDone[item.macNorm] = true // pasado el plazo se da por hecho (una vez): no se vuelve a esperar ni a avisar
        remLog("WARN", "SEND", "Enlace $macNorm sin terminar MTU/notificaciones en ${WriteRetry.SETUP_WAIT_MAX_MS / 1000} s: se escribe igual")
    }
    clientSetupWaitSince.remove(macNorm)
    // 13-12 (colacruzada, condición 1 de la revisora): lo ya encolado a una dirección que se quedó sin enlace (ni cliente ni servidor) se
    // suelta de una vez, sin moler ~9 s por mensaje (WriteRetry) ni llenar la cola: la app ya sigue por la otra conexión (NOT_CONNECTED
    // en el envío siguiente) y lo perdido lo repite su ventana. Sin onWriteDropped: el contacto no se baja si la otra conexión vive.
    if (gattClients[macNorm] == null && serverConnectedDevices[macNorm] == null) {
        val n = synchronized(queue) { val k = queue.size; queue.clear(); k }
        writeRetryCount.remove(macNorm)
        if (n > 0) {
            remLog("WARN", "SEND", "Sin enlace con $macNorm: suelto $n trozo(s) en cola (la app sigue por otra conexión)")
            // 13-12 (colacruzada, condición 7): la app ya oyó «en cola» de lo soltado; si era un paquete del puente, su sesión quedaba
            // rota en silencio. Aviso propio (NO onWriteDropped: el contacto no se baja) → gw_link reabre las sesiones de esa dirección.
            notifyListeners("onLinkQueueLost", JSObject().put("mac", macNorm).put("n", n))
        }
        return
    }
    val result = sendSingleChunk(item.macNorm, item.rawDeviceId, item.chunk, item.bytes)
    if (!result.sent) {
        // Android rechaza la escritura si aún está ocupado con la anterior (muy frecuente con la radio
        // cargada, MTU 23). B1 (dueño 03-11): el rechazo es TRANSITORIO (la escritura sale en cuanto el stack
        // drena), así que se reintenta el MISMO trozo hasta ~9 s con un ritmo que se va espaciando (WriteRetry,
        // puro y probado en JVM; menos radio/batería en la cola larga); solo si ni así se puede, fuera el RESTO
        // DE ESE MENSAJE entero (no mutilado). Antes se rendía a los ~1,8 s y una congestión normal de MTU 23
        // perdía el mensaje. En una desconexión REAL la cola se vacía sola (manejador de desconexión) y esto ni
        // corre, así que no se espera 9 s con el enlace caído.
        val attempts = (writeRetryCount[macNorm] ?: 0) + 1
        val decision = WriteRetry.decide(attempts)
        val delay = decision.delayMs
        if (!decision.drop) {
            writeRetryCount[macNorm] = attempts
        } else {
            writeRetryCount.remove(macNorm)
            val dropped = synchronized(queue) { val before = queue.size; queue.removeAll { it.msgId == item.msgId }; before - queue.size }
            btErr("drop", "Write fallo para $macNorm durante ~${WriteRetry.maxWaitMs() / 1000} s (enlace congestionado/atascado): mensaje descartado entero ($dropped trozos" + (if (item.bytes != null) ", binario ${item.bytes.size} B" else "") + ")")
            // #dueño 04-11: avisar a la capa de arriba que este enlace BT soltó un mensaje (muerto/atascado) → re-rutea
            // por internet/Wi-Fi al toque en vez de seguir martillando el Bluetooth («internet antes que un BT muerto»).
            // 06-12 (hallazgo 4): con «alive» = el otro nos sigue escribiendo (contrapresión de la radio, no enlace muerto)
            val rxAgo = lastRxAt[macNorm]?.let { System.currentTimeMillis() - it } ?: -1L
            notifyListeners("onWriteDropped", JSObject().put("mac", macNorm).put("alive", WriteRetry.aliveOnDrop(rxAgo)).put("rxAgoMs", rxAgo))
            // #129 (dueño 08-11): tras N mensajes SEGUIDOS descartados al mismo enlace, está atascado de verdad → soltar
            // TODA la cola de ese MAC de una, en vez de moler cada mensaje ~6 s (el martilleo de ~2 min del diagnóstico).
            // La capa de arriba ya re-rutea/reintenta por otro camino (onWriteDropped + resume). El streak se reinicia
            // en cuanto una escritura sale bien (onWriteDone) o al limpiar la cola (desconexión).
            val streak = (writeDropStreak[macNorm] ?: 0) + 1
            writeDropStreak[macNorm] = streak
            if (WriteRetry.shouldFlushStuckQueue(streak)) {
                writeDropStreak.remove(macNorm)
                val restantes = synchronized(queue) { val n = queue.size; queue.clear(); n }
                if (restantes > 0) {
                    btErr("flush", "Enlace $macNorm atascado ($streak mensajes seguidos sin salir): suelto $restantes trozo(s) más en cola para no martillarlo (se reintentan por otro camino)")
                    // 13-12 (colacruzada, cond. 7, caso hermano): lo soltado detrás (p. ej. trozos del puente de otras sesiones) ya oyó
                    // «en cola»: mismo aviso que processWriteQueue sin enlace → gw_link reabre esas sesiones
                    notifyListeners("onLinkQueueLost", JSObject().put("mac", macNorm).put("n", restantes))
                }
                // 3262 (COLA 15): y el enlace se cierra para rehacerlo (seguir «abierto» solo daba más 201 hasta el «zombi»)
                if (WriteRetry.shouldCloseStuckLink(streak)) { closeStuckLink(macNorm); return }
            }
        }
        // Bloquear la cola durante la espera: otras llamadas no deben gastar los reintentos de golpe
        writeQueueProcessing[macNorm] = true
        mainHandler.postDelayed({
            writeQueueProcessing.remove(macNorm)
            processWriteQueue(macNorm)
        }, delay)
        return
    }
    PrioridadBtHome.trafico(gattClients[macNorm], item.bytes?.size ?: item.chunk.length, item.bytes != null) // F-210
    EnlaceHabla.salio(macNorm, item.chunk, linkNow()) // F-259
    writeRetryCount.remove(macNorm)
    writeDropStreak.remove(macNorm) // #129: salió una escritura → el enlace NO está atascado, reiniciar el conteo de atasco
    removeHead(queue, item)
    writeQueueProcessing[macNorm] = true
    val timeoutMs = if (result.mode == "gatt_server") SERVER_NOTIFY_TIMEOUT_MS else CLIENT_WRITE_TIMEOUT_MS
    val timeoutRunnable = Runnable {
        writeQueueTimeouts.remove(macNorm)
        onWriteDone(macNorm)
    }
    writeQueueTimeouts.remove(macNorm)?.let { mainHandler.removeCallbacks(it) }
    writeQueueTimeouts[macNorm] = timeoutRunnable
    mainHandler.postDelayed(timeoutRunnable, timeoutMs)
}

private fun NexoBlePlugin.removeHead(queue: MutableList<WriteQueueItem>, item: WriteQueueItem) {
    val last = synchronized(queue) { if (queue.isNotEmpty() && queue[0] === item) queue.removeAt(0); item.key != null && queue.none { it.msgId == item.msgId } }
    // 02-12: cuánto tardó un texto en SALIR del todo (la app espera su acuse 1 s desde que se encoló): al diagnóstico si pasó de 800 ms
    if (last) { val ms = System.currentTimeMillis() - item.t0; if (ms > 800) remLog("INFO", "SEND", "Texto ${item.key?.substringAfter('|')} a ${item.macNorm}: salió en $ms ms (${item.n} trozos, MTU ${negotiatedMtu[item.macNorm] ?: 23})") }
}

// Llamado (en el hilo principal) cuando Android confirma la escritura/notificación o vence el timeout
internal fun NexoBlePlugin.onWriteDone(macNorm: String) {
    writeQueueTimeouts.remove(macNorm)?.let { mainHandler.removeCallbacks(it) }
    writeQueueProcessing.remove(macNorm)
    processWriteQueue(macNorm)
}
// === FIN FIX F0 ===

// === FIX F0: Timeout de client write reducido y chunk size con margen ===
private fun NexoBlePlugin.sendSingleChunk(macNorm: String, rawDeviceId: String, chunk: String, bytes: ByteArray? = null): SendResult {
    val data = bytes ?: chunk.toByteArray(Charsets.UTF_8)

    val remoteDevice = serverConnectedDevices[macNorm]
    val srvTx = serverTxCharacteristic
    val srv = bluetoothGattServer
    val srvEnabled = serverNotificationEnabled.getOrDefault(macNorm, false)

    if (remoteDevice != null && srv != null && srvTx != null && srvEnabled) {
        try {
            val success = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                srv.notifyCharacteristicChanged(remoteDevice, srvTx, false, data) == BluetoothGatt.GATT_SUCCESS
            } else {
                @Suppress("DEPRECATION")
                srvTx.value = data
                @Suppress("DEPRECATION")
                srv.notifyCharacteristicChanged(remoteDevice, srvTx, false)
            }
            if (success) {
                remLog("INFO", "SEND", "GATT Server chunk sent to $macNorm len=${chunk.length}")
                return SendResult(true, "gatt_server")
            }
        } catch (e: Exception) {
            btErr("notify_ex", "Server notify failed for $macNorm (${data.size} B): ${e.message}")
        }
    }

    val rxChar = clientRxCharacteristics[macNorm]
    val gatt = gattClients[macNorm]

    if (gatt != null && rxChar != null && clientConnectionStates[macNorm] == BluetoothProfile.STATE_CONNECTED) {
        try {
            var writeInitiated = false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val status = gatt.writeCharacteristic(rxChar, data, BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE)
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    writeInitiated = true
                    remLog("INFO", "SEND", "GATT Client chunk sent (NO_RESPONSE) to $macNorm len=${chunk.length}")
                } else if (WriteRetry.fallbackToDefault(status)) {
                    remLog("WARN", "SEND", "NO_RESPONSE fallo status=$status, intentando DEFAULT para $macNorm")
                    val fallbackStatus = gatt.writeCharacteristic(rxChar, data, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)
                    if (fallbackStatus == BluetoothGatt.GATT_SUCCESS) {
                        writeInitiated = true
                        remLog("INFO", "SEND", "GATT Client chunk sent (DEFAULT fallback) to $macNorm len=${chunk.length}")
                    }
                }
                // 3262 (COLA 15): con «ocupado» (201) no se prueba DEFAULT: daría el mismo 201 (y dos líneas de registro por intento);
                // se espera al aviso de Android de la escritura anterior (los reintentos espaciados de WriteRetry)
            } else {
                @Suppress("DEPRECATION")
                rxChar.value = data
                @Suppress("DEPRECATION")
                rxChar.writeType = BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                @Suppress("DEPRECATION")
                writeInitiated = gatt.writeCharacteristic(rxChar)
                if (!writeInitiated) {
                    remLog("WARN", "SEND", "NO_RESPONSE fallo (legacy), intentando DEFAULT para $macNorm")
                    @Suppress("DEPRECATION")
                    rxChar.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
                    @Suppress("DEPRECATION")
                    writeInitiated = gatt.writeCharacteristic(rxChar)
                    if (writeInitiated) {
                        remLog("INFO", "SEND", "GATT Client chunk sent (DEFAULT fallback legacy) to $macNorm len=${chunk.length}")
                    }
                } else {
                    remLog("INFO", "SEND", "GATT Client chunk sent (NO_RESPONSE legacy) to $macNorm len=${chunk.length}")
                }
            }
            if (writeInitiated) {
                return SendResult(true, "gatt_client")
            }
        } catch (e: Exception) {
            btErr("write_ex", "GATT Client write exception (${data.size} B): ${e.message}")
        }
    }

    return SendResult(false, "")
}
// === FIN FIX F0 ===

internal fun NexoBlePlugin.processPendingMessages(macNorm: String) {
    val queue = pendingMessageQueue.remove(macNorm) ?: return
    val gatt = gattClients[macNorm]
    val rxChar = clientRxCharacteristics[macNorm]
    if (gatt != null && rxChar != null && clientConnectionStates[macNorm] == BluetoothProfile.STATE_CONNECTED) {
        queue.forEachIndexed { index, msg ->
            mainHandler.postDelayed({
                val result = sendChunkedOrSingle(macNorm, "", msg)
                if (result.sent) {
                    remLog("INFO", "PENDING_QUEUE", "Mensaje encolado enviado a $macNorm")
                } else {
                    remLog("WARN", "PENDING_QUEUE", "Fallo enviando mensaje encolado a $macNorm")
                }
            }, index * 200L)
        }
    } else {
        remLog("WARN", "PENDING_QUEUE", "No se pudieron enviar ${queue.size} mensajes encolados, conexion no lista")
        queue.forEach { msg ->
            val q = pendingMessageQueue.getOrPut(macNorm) { mutableListOf() }
            q.add(msg)
        }
    }
}
