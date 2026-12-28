package com.nexo.ble

import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// B.2.10 (caminos nuevos, 07-12): lo que la app pide de los tres caminos nuevos (caminos_nuevos.js): estado, recibir (montar el lado de
// quien recibe y esperar), mandar y cancelar / confirmar. Cada camino vive en su archivo (PluginAware, PluginHotspot, PluginRfcomm); aquí
// solo se reparte por `k` y está la espera común de quien recibe (PayloadNet.serve, como Wi-Fi Direct y el canal rápido).

internal fun NexoBlePlugin.caminosStatusImpl(call: PluginCall) {
    call.resolve(JSObject().put("aware", awareEstado()).put("hotspot", hsEstado()).put("rfcomm", rfEstado()))
}

// F-30: Aware y el punto de acceso usan la misma radio: el grupo de Wi-Fi Direct preparado, si lo hay, se baja antes
private fun NexoBlePlugin.wdListoAntes(haz: () -> Unit) { if (wdListo == null) haz() else mainHandler.post { wdListoSoltar(haz) } }

internal fun NexoBlePlugin.caminoHostImpl(call: PluginCall) {
    when (call.getString("k")) {
        CaminoNuevo.AWARE -> wdListoAntes { if (call.getInt("enlace") == 1) awareEnlaceHostImpl(call) else awareHostImpl(call) } // enlace: F-38
        CaminoNuevo.HOTSPOT -> wdListoAntes { hsHostImpl(call) }
        CaminoNuevo.DIRECTO -> mainHandler.post { wdListoSoltar { wdEnlaceHostImpl(call) } }   // F-255: solo el enlace de una llamada
        CaminoNuevo.RFCOMM -> rfHostImpl(call)
        else -> call.reject("camino desconocido", "CN_KIND")
    }
}

internal fun NexoBlePlugin.caminoSendImpl(call: PluginCall) {
    when (call.getString("k")) {
        CaminoNuevo.AWARE -> wdListoAntes { if (call.getInt("enlace") == 1) awareEnlaceSendImpl(call) else awareSendImpl(call) }
        CaminoNuevo.HOTSPOT -> wdListoAntes { hsSendImpl(call) }
        CaminoNuevo.DIRECTO -> mainHandler.post { wdListoSoltar { wdEnlaceSendImpl(call) } }
        CaminoNuevo.RFCOMM -> rfSendImpl(call)
        else -> call.reject("camino desconocido", "CN_KIND")
    }
}

// Con `ack` (1 / 0): la app dice si pudo descifrar lo recibido (sale o no el byte de «recibido», T-E1). Sin él: quien envía se rindió y
// se cierra ya la espera de esa transferencia (eso termina PayloadNet.serve con error: aviso a la app y se desmonta el camino).
internal fun NexoBlePlugin.caminoCancelImpl(call: PluginCall) {
    if (call.getInt("enlace") == 1) { awareEnlaceCancelImpl(call); return } // F-38
    val k = call.getString("k") ?: ""
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val ack = call.getInt("ack")
    if (ack == 0 || ack == 1) { call.resolve(JSObject().put("acked", PayloadNet.ack(id, ack == 1))); return }
    val cerrar = CaminoNuevo.cierres.remove("$k:$id") ?: run { call.resolve(JSObject().put("cancelled", false)); return }
    remLog("INFO", "CAMINOS", "[$k] $id cancelado por quien envía: se cierra la espera")
    try { cerrar() } catch (e: Exception) {}
    call.resolve(JSObject().put("cancelled", true))
}

// Una conexión TCP aceptada (Aware, punto de acceso) como PayloadNet.Conn
internal fun caminoTcpAccept(server: java.net.ServerSocket): (Long) -> PayloadNet.Conn = { left ->
    server.soTimeout = left.coerceIn(1, Int.MAX_VALUE.toLong()).toInt()
    val s = server.accept()
    object : PayloadNet.Conn {
        override val input: java.io.InputStream = java.io.BufferedInputStream(s.getInputStream())
        override val output: java.io.OutputStream = s.getOutputStream()
        override fun limit(ms: Int) { s.soTimeout = ms }
        override fun close() { try { s.close() } catch (e: Exception) {} }
    }
}

// Un canal Bluetooth aceptado (RFCOMM) como PayloadNet.Conn: no tiene plazo de lectura propio, así que el plazo es un vigilante que lo
// cierra (eso desbloquea la lectura con error), como el canal rápido L2CAP
internal fun NexoBlePlugin.caminoBtConn(sock: android.bluetooth.BluetoothSocket): PayloadNet.Conn = object : PayloadNet.Conn {
    private var guard: Runnable? = null
    override val input: java.io.InputStream = java.io.BufferedInputStream(sock.inputStream)
    override val output: java.io.OutputStream = sock.outputStream
    override fun limit(ms: Int) {
        guard?.let { mainHandler.removeCallbacks(it) }
        val g = Runnable { try { sock.close() } catch (e: Exception) {} }
        guard = g
        mainHandler.postDelayed(g, ms.toLong())
    }
    override fun close() { guard?.let { mainHandler.removeCallbacks(it) }; try { sock.close() } catch (e: Exception) {} }
}

// Quien recibe, en su hilo: espera la conexión buena (id + token + el tamaño anunciado; una ajena se descarta y se sigue esperando),
// pasa el contenido a la app («onCaminoReceived») y manda el byte de «recibido» cuando la app lo descifró. `cerrar` corta la espera
// (cancelar); `fin` desmonta el camino (el servicio Aware, el punto de acceso). Suelta el turno de recibir de ese camino al acabar.
internal fun NexoBlePlugin.caminoServir(k: String, id: String, token: String, expect: Long, ventanaMs: Long,
                                        accept: (Long) -> PayloadNet.Conn, cerrar: () -> Unit, fin: () -> Unit) {
    CaminoNuevo.cierres["$k:$id"] = cerrar
    Thread {
        try {
            val res = PayloadNet.serve(accept, ventanaMs, id, token, expect, CaminoNuevo.MAX_BYTES, 60000 + (expect / 20).toInt(), { buf, readMs ->
                remLog("INFO", "CAMINOS", "[$k] Recibido $id (${buf.size} bytes) en $readMs ms: la app lo descifra antes de confirmar")
                notifyListeners("onCaminoReceived", JSObject().put("k", k).put("transferId", id).put("data", String(buf, Charsets.UTF_8))
                    .put("bytes", buf.size).put("readMs", readMs).put("ts", System.currentTimeMillis()), true)
            })
            remLog(if (res.delivered) "INFO" else "WARN", "CAMINOS", "[$k] $id " + (if (res.delivered) "confirmado" else "SIN confirmar (la app no lo pudo leer): quien envía sigue por otro camino") +
                (if (res.rejected > 0) " (${res.rejected} conexiones ajenas descartadas)" else ""))
        } catch (e: Exception) {
            remLog("WARN", "CAMINOS", "[$k] Recepción fallida de $id: ${e.message}")
            notifyListeners("onCaminoReceived", JSObject().put("k", k).put("transferId", id).put("error", e.message ?: "error"), true)
        } finally {
            CaminoNuevo.cierres.remove("$k:$id")
            try { cerrar() } catch (e: Exception) {}
            CaminoNuevo.turno(k).soltar("in", id)
            try { fin() } catch (e: Exception) {}
        }
    }.start()
}
