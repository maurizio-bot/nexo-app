package com.nexo.ble

import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import org.json.JSONArray

// F-36: los archivos de más de 1 MB de la bandeja de salida (BigSpool): la app da sus trozos por tandas, apunta los que sube ella y, si vuelve
// con el archivo a medias, lee de aquí los que faltan. Lo que manda la app nunca se confía (BigSpool.put, NetOutbox.chunkOf).

/** Una tanda de trozos {id, i, n, ev:[…]} → {ok} (ok solo con la tanda ya en disco). */
internal fun NexoBlePlugin.netOutboxPutImpl(call: PluginCall) {
    var ok = false
    try {
        val d = call.data; val o = netBg().outbox; val ev = d.optJSONArray("ev") ?: JSONArray()
        ok = o.spool?.put(d.optString("id"), d.optInt("i", -1), d.optInt("n"), (0 until minOf(ev.length(), BigSpool.MAX_BATCH + 1)).map { ev.optString(it) }, o.bigIds(), System.currentTimeMillis()) == true
    } catch (e: Exception) { }
    call.resolve(JSObject().put("ok", ok))
}

/** La app subió ella el trozo i. */
internal fun NexoBlePlugin.netOutboxUpImpl(call: PluginCall) {
    try { netBg().outboxBigUp(call.data.optString("id"), call.data.optInt("i", -1), call.data.optString("ev")) } catch (e: Exception) { }
    call.resolve()
}

/** El trozo i de un archivo de la bandeja, el mismo que dio la app ("" = no está). */
internal fun NexoBlePlugin.netOutboxEvImpl(call: PluginCall) {
    var ev = ""
    try { val o = netBg().outbox; o.get(call.data.optString("id"))?.takeIf { it.big }?.chunks?.getOrNull(call.data.optInt("i", -1))?.let { ev = o.chunkEv(it) ?: "" } } catch (e: Exception) { }
    call.resolve(JSObject().put("ev", ev))
}

/** La bandeja, con lo guardado de antes si este proceso acaba de nacer con la app (NetBgHome.adoptOutbox): se sigue donde iba. */
internal fun NexoBlePlugin.outboxAdopted(): NetBg = netBg().also { NetBgHome.adoptOutbox(appCtx ?: context, it) }

/** El elemento de un archivo grande: entra solo con TODOS sus trozos en disco (si no, sale en miss y la app los vuelve a dar). */
internal fun NexoBlePlugin.netOutboxBig(item: NetOutbox.Item, ids: JSONArray, up: JSONArray?, ck: Int) {
    item.big = true; item.stub = maxOf(1, ck)
    val o = netBg().outbox; val done = (0 until (up?.length() ?: 0)).map { up!!.optInt(it, -1) }
    if (o.get(item.id)?.big == true) { done.forEach { netBg().outboxBigUp(item.id, it, ids.optString(it)) }; return } // ya lo tiene, con su avance
    val l = (0 until minOf(ids.length(), NetOutbox.MAX_CHUNKS_BIG + 1)).map { ids.optString(it) }
    val chunks = NetOutbox.bigOf(item.id, l, done) ?: return
    if (o.spool?.complete(item.id, l) == true) item.chunks = chunks
}

/** F-70: lo mismo para Bluetooth y Wi-Fi local {id, h, d}: la cabecera del primer trozo y el contenido ya cifrado → {ok} (ya en disco). */
internal fun NexoBlePlugin.netOutboxBtImpl(call: PluginCall) {
    val ok = try { netBg().outbox.spool?.putBt(call.data.optString("id"), call.data.optString("h"), call.data.optString("d"), System.currentTimeMillis()) == true } catch (e: Exception) { false }
    call.resolve(JSObject().put("ok", ok))
}
