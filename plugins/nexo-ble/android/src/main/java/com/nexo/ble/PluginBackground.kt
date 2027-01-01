package com.nexo.ble

import android.content.Context
import android.util.Base64
import android.util.Log
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.io.File
import org.json.JSONObject
import com.nexo.ble.NexoBlePlugin.Companion.orphan
import com.nexo.ble.NexoBlePlugin.Companion.netBgShared
import com.nexo.ble.NexoBlePlugin.Companion.ackKeys
import com.nexo.ble.NexoBlePlugin.Companion.ackTag
import com.nexo.ble.NexoBlePlugin.Companion.BG_NOTIFY_DELAY_MS

// App cerrada y segundo plano: recibir con la app cerrada, avisos de respaldo, ✓✓ y saludo nativos, FCM e internet en segundo plano (NetBg).
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

private fun NexoBlePlugin.inbox(): BgInbox = BgInbox(File((appCtx ?: activity.applicationContext).filesDir, BgInbox.FILE))

// Lo llama el JS (ble_ack.js) al recibir bloques de un archivo GRANDE por internet (tomar) y al completarlo (soltar).
internal fun NexoBlePlugin.xferKeepAwakeImpl(call: PluginCall) {
    xferAwakeHold(call.getBoolean("on") ?: false)
    call.resolve()
}

internal fun NexoBlePlugin.groupName(gid: String): String? {
    if (gid.isEmpty()) return null
    val now = System.currentTimeMillis()
    val cached = groupNames
    val map = if (cached != null && now - cached.first < 60000) cached.second else try {
        val m = NetBgSaved.groupNames(atRest().read("nexo_groups.json")) // 3192: el mismo análisis que el aviso sin la app (NetBgHome)
        groupNames = now to m; m
    } catch (e: Exception) { emptyMap() }
    return map[gid.lowercase()]
}

// Aviso de "solo notificación" (BgInbox.Kind.NOTIFY_ONLY): sin remitente (Jump con remitente oculto) va a un chat
// aparte que la app quita al abrirse (no es un contacto)
private fun NexoBlePlugin.notifyOnly(ctx: Context, info: BgInbox.Info) {
    if (info.quiet) return
    if (info.what == "call") { MsgNotifier.get(ctx).incomingCall(info.from, netBgShared?.nameOf(info.from) ?: "Nexbeat", info.video, info.msgId, info.group); return }
    if (mutedNotice(info, groupName(info.group) != null)) return // 3219: chat o grupo silenciado: sin aviso
    val chat = SobreOculto.chat(info, netBgShared?.nameOf(info.from) != null)
    val gname = groupName(info.group) // ronda 2763: de un grupo, en el chat del grupo con su nombre
    AvisoTexto.ensureLoaded { atRest().read(AvisoTexto.FILE) }
    val what = when (info.what) { "image" -> NativeLang.t(ctx, "msg_photo"); "video" -> NativeLang.t(ctx, "msg_video"); "audio" -> NativeLang.t(ctx, "msg_voice"); "call" -> NativeLang.t(ctx, "call_in"); "text" -> ""; else -> NativeLang.t(ctx, "msg_file") }.takeUnless { (AvisoTexto.oculto(if (gname != null) info.group else info.from) || (gname == null && info.group.isNotEmpty() && AvisoTexto.oculto(info.group))) } ?: "" // 3122: en el idioma de la app; F-72: con el texto oculto, genérico
    if (gname != null) { val who = netBgShared?.nameOf(info.from); MsgNotifier.get(ctx).message(info.group, gname, info.msgId, if (who != null) MutedChats.firma(info.from, who) + what.ifEmpty { NativeLang.t(ctx, "msg_new") } else what, AvisoBotones.Viene.TELEFONO, info.from, info.dudoso, info.group) }
    else MsgNotifier.get(ctx).message(chat, if (info.from.isEmpty()) "Nexbeat" else netBgShared?.nameOf(info.from) ?: "Nexbeat", info.msgId, what, AvisoBotones.Viene.TELEFONO, info.from, info.dudoso, info.group)
    AvisoLector.largo(ctx, info, false) // D-8b: si ya está entero, el aviso dice su texto
}

// D-8b: si su aviso ya salió, genérico, con un trozo y ahora llega entero por otro camino, que diga su texto
internal fun NexoBlePlugin.conSuTexto(ctx: Context, info: BgInbox.Info) {
    if (info.paquete.isNotEmpty() && MsgNotifier.get(ctx).book.esDe(info.msgId, info.from)) AvisoLector.largo(ctx, info.from, info.msgId, info.group, true) { info.paquete }
}

// Ronda 2760: con la app en segundo plano el aviso lo da la app (notify.js), pero algunos teléfonos (Vivo del dueño)
// congelan la app en segundo plano y no avisaba nadie. Ahora el nativo mira lo que llega (Bluetooth o Wi-Fi) y, si
// a los 4 s la app no ha avisado de ese mensaje, avisa él (sin texto: va cifrado). Mismo msgId = un solo aviso.
// 3016: lanNx = llegó por Wi-Fi local desde ese NEXO ID (la confirmación vuelve por esa misma conexión)
// datos: los de un trozo binario (json es entonces su cabecera)
// F-213: true = un mensaje entero del que aquí se sabrá si acabó (su turno espera por él); false = no se sabe
internal fun NexoBlePlugin.backgroundNotify(json: String, deviceId: String? = null, lanNx: String? = null, datos: ByteArray? = null): Boolean {
    if (!appInBackground || closedMode) return false
    val ctx = appCtx ?: return false
    MutedChats.ensureLoaded({ atRest().read(MutedChats.FILE) }) // bloqueo (24-11): classify ignora lo de un bloqueado
    NetBgHome.loadAck(ctx)
    val info = BgInbox.classify(json, nexoAdvertisingId ?: "")
    val trozo = TrozosBt.parece(json); val entero = info.kind == BgInbox.Kind.MESSAGE || info.enteroPorPuente(sealGood(json, info)) // F-251
    if (info.kind == BgInbox.Kind.IGNORE) (deviceId ?: lanNx?.let { "lan:$it" })?.let { evidLlega(it, json) } // F-91
    if (info.msgId.isEmpty() && !trozo) return false
    if (!sealOk(json, info)) { remLog("WARN", "BG", "Mensaje que dice ser de ${info.from} sin su sello de pareja: sin aviso ni ✓✓"); ConfirmaDormida.nota(info.from, ConfirmaDormida.Que.SELLO); return false } // 2A (23-11)
    if (trozo) (deviceId ?: lanNx?.let { "lan:$it" })?.let { link -> // F-37 parte 2 y F-68: con la app congelada, guardado y confirmado sin ella
        trozoDormida(link, if (datos != null) TrozosBt.conDatos(json, datos) else json, info, sealGood(json, info))
    }
    if (info.msgId.isEmpty()) return false
    val link = deviceId ?: lanNx?.let { "lan:$it" }
    // 3034 (diagnóstico S24 12-11 17:54, «reenvio_sin_fin» con …db61): una acción OCULTA (estado, foto de perfil, me gusta;
    // marca q:1) que llega con la app en segundo plano/congelada no se avisa, pero tampoco se CONFIRMABA (solo los textos,
    // al avisar, desde 2833) → el otro la reenviaba sin fin hasta que esta app volviera. Ahora se confirma igual, sin aviso
    // (como con la app cerrada, closedReceive).
    if (info.quiet) {
        // 3087: el que llama colgó (la app dormida no lo puede leer) → deja de sonar ya
        if (info.kind == BgInbox.Kind.MESSAGE && info.callEnd.isNotEmpty()) MsgNotifier.get(ctx).cancelCallFor(info.from, info.callEnd)
        if (entero && !info.call && link != null) {
            enteroDormida(link, json, info)
            mainHandler.postDelayed({ enteroDormida(link, json, info, repaso = true) }, BG_NOTIFY_DELAY_MS)
        }
        return false
    }
    // #dueño 08-11: si tenés ABIERTO el chat de este remitente (o grupo), NO avisar: lo estás leyendo. Solo acá (aviso de
    // respaldo de 2.º plano); con la app CERRADA (closedReceive) sí se avisa, porque ahí no hay un chat abierto a la vista.
    // 3086 (diagnósticos S24 08:09 y vivo 08:49 del 14-11): solo en un parpadeo a segundo plano (BgNotifyPolicy) y solo el AVISO:
    // la confirmación de entrega sale siempre (antes se saltaba todo, para siempre, y el otro reenviaba sin fin).
    val silent = BgNotifyPolicy.silentFor(activeChatNx, info.from, info.group, System.currentTimeMillis() - bgSinceMs)
    if (info.kind != BgInbox.Kind.MESSAGE && info.kind != BgInbox.Kind.NOTIFY_ONLY) return false
    // Llamada: suena ya (si la app está viva también la avisa: es el mismo aviso, no sale dos veces)
    if (info.call || info.what == "call") { callVia(info, deviceId, lanNx); if (!silent) MsgNotifier.get(ctx).incomingCall(info.from, netBgShared?.nameOf(info.from) ?: "Nexbeat", info.video, info.msgId, info.group); return false }
    if (entero && link != null) enteroDormida(link, json, info) // F-173
    val hecho = RxTurno.otra()
    mainHandler.postDelayed({
        // M10c (03-12): un aviso ya dado por un TROZO de ese mensaje (solo-aviso, sin texto) no frena el mensaje ENTERO que llega luego
        // (el rescate de chat_stream_path._btWholeRescue): se guarda y se confirma sin avisar otra vez. Antes «ya avisado» lo tiraba y
        // el otro no veía nunca la ✓✓ de su texto largo hasta que esta app abría.
        val seen = MsgNotifier.get(ctx).book.esDe(info.msgId, info.from)
        val soloAviso = seen && synchronized(bgOnlyIds) { SeenMsgs.esta(bgOnlyIds, info.msgId, info.from) }
        if (!appInBackground || (seen && !(soloAviso && entero))) { if (seen && link != null && enteroHecho(link, json, info)) hecho(); return@postDelayed }
        if (entero) {
            if (!silent && !seen) notifyMessage(ctx, info)
            else if (!seen) luegoDelMargen { if (!MsgNotifier.get(ctx).book.esDe(info.msgId, info.from)) notifyMessage(ctx, info, repaso = true) } // F-200
            else if (seen) conSuTexto(ctx, info) // D-8b
            // #87 / dueño 29-10 (2833): el JS no confirmó en 4 s (lo normal: lo confirma él, pero algunos teléfonos —
            // el Vivo del dueño— congelan la app y el JS no corre). Al avisar, mandar también la confirmación de
            // ENTREGA firmada por Bluetooth, para que el emisor vea el ✓✓ sin esperar a que la app vuelva.
            // 3016 (diagnóstico S23 del dueño 12-11): por Wi-Fi local NO se confirmaba («esa vía confirma por su cuenta»
            // era falso con el JS congelado) y el emisor reenviaba sin fin; ahora vuelve por la misma conexión Wi-Fi.
            // F-173: la confirmación ya no espera al aviso (enteroDormida, arriba); aquí solo un repaso, por si se congeló entretanto.
            if (link != null) { enteroDormida(link, json, info, repaso = true); if ((!silent || seen) && enteroHecho(link, json, info)) hecho() } // F-213: con la app congelada; si la recibe ella, no se sabe: hasta el tope
        } else if (silent) luegoDelMargen { if (!MsgNotifier.get(ctx).book.esDe(info.msgId, info.from)) notifyOnly(ctx, info) } // F-200
        else { notifyOnly(ctx, info); synchronized(bgOnlyIds) { bgOnlyIds.add(SeenMsgs.clave(info.from, info.msgId)); if (bgOnlyIds.size > 200) bgOnlyIds.remove(bgOnlyIds.first()) } }
    }, BG_NOTIFY_DELAY_MS)
    return true
}

// 3333 (🔴 1, Bluetooth en el servicio): con la app congelada el nativo da la ✓✓ por ella, pero el mensaje solo estaba en la cola
// del WebView (memoria): si Android mataba el proceso antes de descongelarla, el mensaje se perdía con el emisor viendo ✓✓. Ahora
// se guarda ANTES en el buzón en disco (el mismo de la app cerrada); se entrega a la app al volver (handleOnResume) o al abrirse
// de nuevo (takeOverFromClosed), y lo que ya tenía lo descarta el cifrado como repetido. Con el buzón lleno no hay ✓✓ (el otro reintenta).
// F-65 (22-12): también lo que llega por Wi-Fi (deviceId «lan:<NEXO ID>», como lo nombra la app); antes se confirmaba sin guardar.
internal fun NexoBlePlugin.frozenKeep(deviceId: String, json: String, info: BgInbox.Info): Boolean {
    val ok = try { inbox().add(deviceId, json) } catch (e: Exception) { false }
    if (!ok) ConfirmaDormida.nota(info.from, ConfirmaDormida.Que.LLENO)
    if (!ok) remLog("WARN", "BG", "Buzón lleno: mensaje de ${info.from} con la app congelada sin guardar (sin ✓✓: el otro reintenta)")
    else frozenKept = true
    return ok
}

// 3333: la app vuelve al primer plano: lo guardado mientras estaba congelada se le entrega (lo repetido lo descarta el cifrado)
internal fun NexoBlePlugin.frozenDeliver() {
    trozosAlVolver() // F-37: antes de mirar si hay algo guardado, para no dejar nada detrás
    if (!frozenKept || closedMode) return
    frozenKept = false
    val (list, marca) = try { inbox().da() } catch (e: Exception) { return }
    if (list.isNotEmpty()) remLog("INFO", "BG", "Con la app congelada se guardaron ${list.size} mensaje(s) con ✓✓ nativa: se entregan a la app")
    boxToApp(list, marca, "frozen")
}

// F-73: lo del buzón pasa a la app y sigue en disco; el último lleva la marca (caja) con la que ella dirá que ya lo guardó (rxGuardado)
private fun NexoBlePlugin.boxToApp(list: List<BgInbox.Item>, marca: Long, source: String) {
    if (list.isEmpty()) { if (marca > 0) try { inbox().guardado(marca) } catch (e: Exception) { }; return } // solo líneas ilegibles: nada que esperar
    val now = System.currentTimeMillis()
    list.forEachIndexed { i, item ->
        val o = JSObject().put("deviceId", item.deviceId).put("content", item.json).put("data", item.json)
            .put("source", source).put("timestamp", if (item.ts in 1..now) item.ts else now).put("reassembled", true).put("entero", item.entero)
        if (i == list.size - 1) o.put("caja", marca)
        notifyListeners("onPayloadReceived", o, true)
    }
}

// F-73: la app ya tiene en su disco lo que se le dio hasta esas marcas (caja: buzón de Bluetooth/Wi-Fi; red y trozos: internet): se quita
internal fun NexoBlePlugin.rxGuardadoImpl(call: PluginCall) {
    val caja = call.data.optLong("caja", 0L); val red = call.data.optLong("red", 0L); val trozos = call.data.optLong("trozos", 0L)
    try { if (caja > 0) inbox().guardado(caja) } catch (e: Exception) { remLog("WARN", "BG", "Buzón: no se pudo quitar lo ya guardado (${e.message})") }
    val quedan = HashSet<String>(); call.data.optJSONArray("quedan")?.let { a -> for (i in 0 until a.length()) quedan.add(a.optString(i)) } // F-125
    if (red > 0 || trozos > 0) netBgShared?.guardadoForApp(red, trozos, quedan) ?: NetForApp.guardadoFile((appCtx ?: activity.applicationContext).filesDir, red, quedan)
    call.resolve()
}

// 3334: un toque FCM con la app viva (oculta o a la vista): que la app compruebe sus relés y vuelva a pedir lo pendiente
internal fun NexoBlePlugin.wakeTouchToApp(n: Long = 0L) {
    if (closedMode) return
    remLog("INFO", "FCM", "Toque FCM con la app viva: se le avisa para que compruebe sus relés")
    notifyListeners("onWakeTouch", JSObject().put("ts", System.currentTimeMillis()).put("deg", NexoFcmService.degradado(context)).put("n", n)) // n: el número del toque (toqueOido)
}

// F-161: la app viva atendió el toque n (oyó a un relé después): el guardado de ese toque no despierta otra vez
internal fun NexoBlePlugin.toqueOidoImpl(call: PluginCall) {
    try { NexoFcmService.oido(context, call.data.optLong("n", 0L)) } catch (e: Exception) { }
    call.resolve()
}

// 2A (23-11): ¿pasa el sello de pareja? Sin clave de ese contacto no se puede comprobar (vale, como antes); con clave, tiene que cuadrar.
private fun NexoBlePlugin.sealOk(json: String, info: BgInbox.Info): Boolean {
    if (info.from.isEmpty() || (info.kind != BgInbox.Kind.MESSAGE && info.kind != BgInbox.Kind.NOTIFY_ONLY)) return true
    val me = nexoAdvertisingId ?: return true
    return BgInbox.sealCheck(json, me, SelloMarcas.de(info.from)) { f -> ackKeys[info.from]?.let { k -> ackTag(k, f) } } != false
}
// F-37: para guardar trozos sin la app, el sello tiene que cuadrar de verdad (sin clave no basta)
private fun NexoBlePlugin.sealGood(json: String, info: BgInbox.Info): Boolean {
    val me = nexoAdvertisingId ?: return false
    if (info.paso?.oculto == true) return true // F-251: ya lo comprobó classify
    return info.kind == BgInbox.Kind.NOTIFY_ONLY && BgInbox.sealCheck(json, me, SelloMarcas.de(info.from)) { f -> ackKeys[info.from]?.let { k -> ackTag(k, f) } } == true
}

// Lo que llega con la app cerrada: al buzón, confirmación de entrega y notificación (ver BgInbox)
// F-213: true = ya no queda nada por hacer con ello (salvo lo apuntado en su turno); false = no se sabe, no se pudo, o es una llamada
internal fun NexoBlePlugin.closedReceive(deviceId: String, json: String): Boolean {
    MutedChats.ensureLoaded({ atRest().read(MutedChats.FILE) }) // bloqueo (24-11): classify ignora lo de un bloqueado
    val ctx = appCtx ?: return false
    NetBgHome.loadAck(ctx)
    val info = BgInbox.classify(json, nexoAdvertisingId ?: "")
    if (!sealOk(json, info)) { nlog()?.add("WARN", "BT_CERRADA", "mensaje que dice ser de ${info.from} sin su sello de pareja: descartado"); return false } // 2A (23-11)
    val lan = porLan(deviceId) // F-69: por Wi-Fi, las respuestas solo al mismo contacto de esa conexión
    val trozo = trozoCerrada(deviceId, json, info, sealGood(json, info) && (info.paso != null || lan?.equals(info.from, true) != false)) // F-37: guardado y confirmado sin la app
    if (info.kind == BgInbox.Kind.IGNORE) evidLlega(deviceId, json) // F-91
    if (trozo && info.kind == BgInbox.Kind.IGNORE) return false
    // Ronda 2785 (#87): dejar constancia en el registro nativo (persiste con la app cerrada; sin contenido)
    nlog()?.add("INFO", "BT_CERRADA", "llega por ${if (lan != null) "Wi-Fi" else "Bluetooth"}: ${info.kind} de ${info.from.ifEmpty { "?" }}${if (info.msgId.isNotEmpty()) " (msgId ${info.msgId})" else ""}${if (info.call) " [llamada]" else ""}")
    return when (info.kind) {
        BgInbox.Kind.MESSAGE -> {
            if (!inbox().add(deviceId, json)) { Log.w("NEXO_REM", "Buzón lleno: mensaje de ${info.from} sin guardar"); return false }
            sendDeliveredAck(deviceId, info)
            // 3087: el que llama colgó → deja de sonar ya
            if (info.callEnd.isNotEmpty() && MsgNotifier.get(ctx).cancelCallFor(info.from, info.callEnd)) nlog()?.add("INFO", "BT_CERRADA", "${info.from} colgó: la llamada deja de sonar")
            // Ronda 2763: una llamada suena como una llamada del teléfono (aviso con tono, Contestar / Rechazar)
            if (info.call) callVia(info, deviceId.takeIf { lan == null }, lan)
            if (info.call) MsgNotifier.get(ctx).incomingCall(info.from, netBgShared?.nameOf(info.from) ?: "Nexbeat", info.video, info.msgId, info.group)
            else if (!info.quiet) notifyMessage(ctx, info)
            !info.call
        }
        BgInbox.Kind.RECEIPT -> inbox().add(deviceId, json)
        BgInbox.Kind.NOTIFY_ONLY -> { if (info.what == "call") callVia(info, deviceId.takeIf { lan == null }, lan)
            val ya = info.enteroPorPuente(sealGood(json, info)) && SobreOculto.guardaUna(info, json) { inbox().add(deviceId, json) }; if (ya) sendDeliveredAck(deviceId, info) // F-251
            if (ya && !info.call) { if (!info.quiet) notifyMessage(ctx, info) } else notifyOnly(ctx, info)
            ya && !info.call }
        BgInbox.Kind.IGNORE -> !trozo && !TrozosBt.parece(json)
    }
}

// #87 (C1, ronda 2777): confirmación de ENTREGA firmada al emisor (el mensaje ya está a salvo en este teléfono). La
// usan el modo cerrado (closedReceive) y, desde 2833, el aviso de respaldo en segundo plano (backgroundNotify) cuando
// el teléfono congela la app (p. ej. el Vivo del dueño) y el JS no pudo confirmar: así el emisor ve el ✓✓ aunque el
// JS no corra. Se firma con la clave de la pareja (si la app nos la dio) para que el emisor sepa que es de verdad y no
// de un tercero que espió el msgId. El emisor deduplica por tipo+id (un ack doble es inofensivo); sin la clave va sin
// firma y el emisor proto-2 lo ignora (se recupera al reabrir, cuando el JS manda el ack firmado del buzón).
private fun NexoBlePlugin.kxCardPrefs() = (appCtx ?: context).getSharedPreferences("nexo_ble_prefs", Context.MODE_PRIVATE)
// 3A (23-11): contesta el reto de la bandeja de salida de un contacto (solo si es mi contacto: sin su clave de pareja no hay respuesta)
internal fun NexoBlePlugin.nativeChallenge(deviceId: String, json: String) {
    val me = nexoAdvertisingId ?: return
    OutboxChallenge.answer(json, me, enlace = normalizeMac(deviceId)) { from, fields -> ackKeys[from]?.let { ackTag(it, fields) } }?.let {
        try { sendChunkedOrSingle(normalizeMac(deviceId), deviceId, it) } catch (e: Exception) { }
    }
}

// 12A (23-11): la tarjeta «quién soy» (NEXO ID y clave) solo a quien dice ser un contacto (con las claves cargadas; sin ellas, como antes)
internal fun NexoBlePlugin.kxFromContact(json: String): Boolean {
    if (ackKeys.isEmpty()) return true
    return try { val f = JSONObject(json).optString("from").trim().lowercase(); f.isNotEmpty() && ackKeys.containsKey(f) } catch (e: Exception) { false }
}

internal fun NexoBlePlugin.nativeKx(deviceId: String) {
    try {
        val mac = normalizeMac(deviceId)
        val now = System.currentTimeMillis()
        if (now - (kxCardSentAt[mac] ?: 0L) < 8000) return
        val card = kxCard ?: try { kxCardPrefs().getString("kx_card", null) } catch (e: Exception) { null }
        if (card.isNullOrEmpty()) return
        kxCardSentAt[mac] = now
        if (kxCardSentAt.size > 200) kxCardSentAt.clear()
        sendChunkedOrSingle(mac, deviceId, card)
        remLog("INFO", "SEND", "kx nativo (app dormida o cerrada) a $mac")
    } catch (e: Exception) { }
}

internal fun NexoBlePlugin.setKxCardImpl(call: PluginCall) {
    val card = call.getString("card") ?: ""
    // Solo un kx bien formado y corto (datos públicos); nada más se guarda ni se contesta
    val ok = card.length in 40..1500 && try { val o = JSONObject(card); o.optString("type") == "kx" && o.optString("from").length == 10 && o.optString("pk").isNotEmpty() && !o.has("rq") } catch (e: Exception) { false }
    if (!ok) { call.reject("tarjeta no válida"); return }
    kxCard = card
    try { kxCardPrefs().edit().putString("kx_card", card).apply() } catch (e: Exception) { }
    call.resolve(JSObject().put("ok", true))
}

private fun NexoBlePlugin.deliveredAckJson(info: BgInbox.Info): String? {
    val me = (nexoAdvertisingId ?: "").lowercase()
    if (me.isEmpty() || info.from.isEmpty()) return null
    val ackObj = JSONObject().put("v", 1).put("type", "ack").put("msgId", info.msgId).put("from", me).put("ts", System.currentTimeMillis())
    val k = ackKeys[info.from]
    if (k != null) ackObj.put("a", ackTag(k, "ack|${info.msgId}|$me|${info.from}"))
    return ackObj.toString()
}

// F-28: por dónde llegó la oferta que suena, para contestar «Rechazar» por ahí (por Wi-Fi, solo al mismo NEXO de esa conexión)
private fun NexoBlePlugin.callVia(info: BgInbox.Info, deviceId: String?, lanNx: String?) {
    val nx = lanNx?.lowercase()
    if (deviceId == null && nx != info.from.lowercase()) return
    CallReject.cameFrom(info.from, info.msgId, nexoAdvertisingId ?: "", deviceId ?: "lan") { json ->
        if (deviceId != null) sendChunkedOrSingle(normalizeMac(deviceId), deviceId, json)
        else lanHub?.let { hub -> lanSendExec.execute { try { hub.send(nx!!, json) } catch (e: Exception) { } } }
    }
}

// F-251: ya en disco: «lo tengo» al puente que lo trajo (y la ✓✓ para quien lo mandó, si el puente ya ve quién es)
private fun NexoBlePlugin.contestaAlPuente(link: String, info: BgInbox.Info) =
    SobreOculto.respuestas(info, nexoAdvertisingId ?: "", System.currentTimeMillis()) { f -> ackKeys[info.from]?.let { ackTag(it, f) } }.forEach { j ->
        porLan(link)?.let { lanManda(it, j) } ?: sendChunkedOrSingle(normalizeMac(link), link, j) }
internal fun NexoBlePlugin.sendDeliveredAck(deviceId: String, info: BgInbox.Info) {
    if (info.paso != null) { contestaAlPuente(deviceId, info); return }
    porLan(deviceId)?.let { sendDeliveredAckLan(it, info); return } // F-69
    val json = deliveredAckJson(info) ?: return
    sendChunkedOrSingle(normalizeMac(deviceId), deviceId, json)
}

// 3016: confirmación de entrega por Wi-Fi local, solo al mismo NEXO que lo mandó por esa conexión (remitente = par)
internal fun NexoBlePlugin.sendDeliveredAckLan(nx: String, info: BgInbox.Info) {
    val peer = nx.lowercase(); if (info.paso != null) { contestaAlPuente("lan:$peer", info); return }
    val json = if (peer.isEmpty() || info.from.lowercase() != peer) null else deliveredAckJson(info)
    if (json == null) RxTurno.falla() else lanManda(peer, json)
}
internal fun NexoBlePlugin.lanManda(nx: String, json: String) {
    val hecho = RxTurno.otra() // F-213: hasta que esté escrito
    val hub = lanHub ?: return
    lanSendExec.execute { try { if (hub.send(nx, json)) hecho() } catch (e: Exception) { } }
}

// La app se abre: la instancia anterior (si siguió recibiendo) se retira y lo guardado se entrega a la app
internal fun NexoBlePlugin.takeOverFromClosed() {
    // 3254: si el servicio recibía por Bluetooth sin la app (BleSinApp), deja de atender; lo que guardó en el buzón se entrega aquí abajo
    // paso 5: los enlaces de cliente LISTOS que abrió el servicio pasan a esta instancia sin cerrarse; el resto lo cierra stopForApp
    val keptSin = try { BleSinApp.handToApp { h -> adoptClientLink(normalizeMac(h.gatt.device?.address ?: ""), h.gatt, h.rx, h.tx, h.mtu, false, h.nx, 1, h.relay) } } catch (e: Throwable) { 0 }
    if (keptSin > 0) { remLog("INFO", "LIFECYCLE", "la app se abre: $keptSin enlace(s) Bluetooth que abrió el servicio sin la app siguen abiertos (no se rehacen)"); linkSyncSoon() }
    try { BleSinApp.stopForApp() } catch (e: Throwable) { }
    val old = orphan
    if (old != null && old !== this) {
        orphan = null
        // paso 5: sus enlaces de cliente listos pasan a esta instancia SIN cerrarse (antes se cerraban todos al abrir la app)
        old.retired = true
        try { ScanRunner.unlisten(old.scanSinkKey()) } catch (e: Throwable) { } // M1c paso B: los resultados del escáner, a esta instancia
        try { old.mainHandler.removeCallbacks(old.linkSyncRun); old.mainHandler.removeCallbacks(old.linkTickRun) } catch (e: Throwable) { }
        val kept = try { adoptClientLinksFrom(old) } catch (e: Throwable) { 0 }
        if (kept > 0) remLog("INFO", "LIFECYCLE", "la app se abre: $kept enlace(s) Bluetooth que abrió este teléfono siguen abiertos (no se rehacen)")
        try { old.endClosedMode() } catch (e: Exception) { }
        if (kept > 0) linkSyncSoon()
    }
    // 3263 (fase 2): el servidor GATT que ya estuviera abierto (el del servicio sin la app o el de la instancia anterior) pasa a esta
    // instancia SIN cerrarse y con sus enlaces: antes se cerraba y se abría otro, y cada vez que el usuario abría NEXO se cortaba el
    // Bluetooth con todos sus contactos cercanos (o quedaban enlaces a medias)
    try { if (bluetoothGattServer != null) adoptGattServer("la app se abre") } catch (e: Throwable) { }
    val (list, marca) = try { inbox().da() } catch (e: Exception) { Pair(emptyList<BgInbox.Item>(), 0L) }
    if (list.isNotEmpty()) remLog("INFO", "FILE_IO", "Con la app cerrada llegaron ${list.size} mensaje(s)/confirmación(es) por Bluetooth")
    boxToApp(list, marca, "closed")
}

// La instancia vieja deja el Bluetooth a la nueva (paso 5: sus enlaces de cliente LISTOS ya los adoptó la nueva; aquí cierra los que
// quedaron a medias; el servidor y el anuncio siguen en el proceso)
private fun NexoBlePlugin.endClosedMode() {
    lanAlAbrir() // F-69: y closedMode = false
    trozosAlAbrir() // F-37
    retired = true
    cleanupAllConnections()
    try { unregisterServerReceivers() } catch (e: Exception) { }
    try { unregisterBluetoothStateReceiver() } catch (e: Exception) { }
    // 3263 (fase 2): el servidor GATT NO se cierra ni se cortan sus enlaces (antes 3251 los cortaba para que reconectaran al servidor
    // nuevo): esta instancia solo deja de atender y la nueva se engancha al mismo servidor (GattServerHost). Sus enlaces de CLIENTE sí se
    // cerraron arriba (sus avisos llegan a esta instancia, que se va).
    GattServerHost.detach(gattServerCallback)
    writeQueues.clear(); writeQueueProcessing.clear()
    writeQueueTimeouts.forEach { (_, r) -> mainHandler.removeCallbacks(r) }; writeQueueTimeouts.clear()
}

// FCM «despertador» (#87): apunta en el diagnóstico el token de este teléfono (su "dirección" para despertarlo; NO
// es secreto). Fase 1: sirve para mandarle un "toque" de prueba desde la consola de Firebase/el enviador y ver que
// NEXO cerrada despierta. Defensivo: si Firebase/Play Services no está, solo deja un aviso (no afecta al resto).
internal fun NexoBlePlugin.logFcmToken() {
    try {
        com.google.firebase.messaging.FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            // SEC-3 (03-11): el token COMPLETO ya no va al diagnóstico. Es la «dirección» para despertar este
            // teléfono; un diagnóstico compartido (con soporte, un foro…) lo filtraría y cualquiera podría despertarlo
            // (gasto de batería). Solo un prefijo + largo, para confirmar que hay token sin que sea usable.
            if (task.isSuccessful) remLog("INFO", "FCM", "Token FCM: ${task.result?.take(12)}... (${task.result?.length} car.)")
            else remLog("WARN", "FCM", "Token FCM no disponible: ${task.exception?.message}")
        }
    } catch (e: Throwable) { remLog("WARN", "FCM", "FCM no inicializado (¿sin Play Services?): ${e.message}") }
}

// FCM «despertador» (#87, Fase 2): la app (net_link.js) pide el token de ESTE teléfono para compartirlo con sus
// contactos (en el saludo cifrado) y que puedan despertarlo con el app cerrada. El token NO es secreto. Se da el
// fresco de FirebaseMessaging; si no hay (sin Play Services), el guardado por onNewToken, o vacío.
internal fun NexoBlePlugin.getFcmTokenImpl(call: PluginCall) {
    val prefs = try { context.getSharedPreferences(NexoFcmService.PREFS, Context.MODE_PRIVATE) } catch (e: Exception) { null }
    try {
        com.google.firebase.messaging.FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            val tok = if (task.isSuccessful) (task.result ?: "") else ""
            if (tok.isNotEmpty()) {
                try { prefs?.edit()?.putString(NexoFcmService.PREF_TOKEN, tok)?.apply() } catch (e: Exception) {}
                // 14A: el sello, solo si es de ESTE token (si el token cambió, la app pide otro)
                val sealed = try { if (prefs?.getString(NexoFcmService.PREF_SEALED_FOR, "") == tok) prefs?.getString(NexoFcmService.PREF_SEALED, "") ?: "" else "" } catch (e: Exception) { "" }
                // SEG-1: con el sello, la llave de boletos (la app hace con ella un boleto por contacto)
                val sk = try { if (sealed.isNotEmpty()) prefs?.getString(NexoFcmService.PREF_SEAL_K, "") ?: "" else "" } catch (e: Exception) { "" }
                call.resolve(JSObject().put("token", tok).put("sealed", if (NexoFcmService.sealOk(sealed)) sealed else "").put("sk", if (NexoFcmService.sealKeyOk(sk)) sk else "").put("deg", NexoFcmService.degradado(context)))
            } else {
                val saved = try { prefs?.getString(NexoFcmService.PREF_TOKEN, "") ?: "" } catch (e: Exception) { "" }
                call.resolve(JSObject().put("token", saved).put("error", task.exception?.message ?: "sin token"))
            }
        }
    } catch (e: Throwable) {
        val saved = try { prefs?.getString(NexoFcmService.PREF_TOKEN, "") ?: "" } catch (e2: Exception) { "" }
        call.resolve(JSObject().put("token", saved).put("error", e.message ?: "FCM no disponible"))
    }
}

// ===== Internet en segundo plano (NetBg): escucha los relés mientras la app no está a la vista =====
// Una por proceso: sigue aunque se cierre la actividad mientras el servicio de Bluetooth mantiene el proceso.
// 3192 (#87): vive en NetBgHome (no en el plugin) para poder arrancar también SIN la app desde lo guardado (servicio o toque FCM en un
// proceso nuevo); la app usa esa misma instancia (nunca dos escuchando) y lo que oye llega aquí si el plugin vive (netBgOnMessage).
internal fun NexoBlePlugin.netBg(): NetBg = NetBgHome.get(appCtx ?: context)

// Lo que NetBg oyó con la app viva (abierta, en segundo plano o cerrada con el proceso vivo). El aviso, con las mismas reglas y textos
// que sin la app: NetBgHome.notifyMessage (antes estaba aquí dentro).
internal fun NexoBlePlugin.netBgOnMessage(nx: String, name: String, msgId: String, isCall: Boolean, group: String, video: Boolean, paquete: String = "") {
    // Ronda 2774 (el dueño: con la pantalla apagada no llegan por Wi-Fi/internet): al recibir por internet en segundo
    // plano se renueva el wakelock (rxWake), igual que por Bluetooth y Wi-Fi, para que dé tiempo a avisar antes de que
    // el teléfono vuelva a dormir.
    if (appInBackground) { RecibeQue.despierta("internet", paquete); rxWake(isCall) } // F-267
    if (relevoOyo { netBgAvisa(nx, name, msgId, isCall, group, video, paquete) }) return // F-197: la app está a la vista: que lo recoja ella
    netBgAvisa(nx, name, msgId, isCall, group, video, paquete)
}
private fun NexoBlePlugin.netBgAvisa(nx: String, name: String, msgId: String, isCall: Boolean, group: String, video: Boolean, paquete: String) {
    // 3172 (dueño 17-11): como por Bluetooth (backgroundNotify), el chat ABIERTO no avisa en un parpadeo a segundo plano (< 15 s,
    // BgNotifyPolicy): lo está leyendo y la app lo muestra al volver. Pasado ese margen (pantalla apagada) avisa como siempre.
    // Las llamadas suenan igual (perder una es peor que un aviso de más; la app no la duplica).
    val silent = !closedMode && BgNotifyPolicy.silentFor(activeChatNx, nx, group, System.currentTimeMillis() - bgSinceMs)
    // F-200: callado, no perdido. Lo que ya estaba en el teléfono (reenvío) no; después la app viva ya lo habrá guardado, y eso no cuenta
    if (silent && !isCall && !SeenMsgs.has(appCtx ?: context, msgId, nx)) { val hecho = RxTurno.otra(); luegoDelMargen { // F-213: hasta entonces, despierto
        if (!MsgNotifier.get(appCtx ?: context).book.esDe(msgId, nx)) /* F-196: la app pudo avisarlo ya en su grupo, y haberse contestado */ NetBgHome.notifyMessage(appCtx ?: context, nx, name, msgId, false, group, video, false, paquete = paquete, repaso = true) { groupName(it) }
        hecho()
    } }
    NetBgHome.notifyMessage(appCtx ?: context, nx, name, msgId, isCall, group, video, silent, paquete = paquete) { groupName(it) }
}

// F-200: lo que se calló por tener su chat abierto en un parpadeo a segundo plano avisa al acabar el margen, si la app no volvió. El
// candado de recibir (rxWake, 15 s) cubre la espera.
internal fun NexoBlePlugin.luegoDelMargen(avisa: () -> Unit) {
    val desde = bgSinceMs
    mainHandler.postDelayed({ val v = NexoBlePlugin.live ?: this /* cerrada y vuelta a abrir: manda la ventana nueva */; if (BgNotifyPolicy.avisaLuego(v.appInBackground, v.closedMode, desde, v.bgSinceMs)) try { avisa() } catch (e: Exception) { remLog("WARN", "AVISO", "aviso al acabar el margen: ${e.message}") } },
        BgNotifyPolicy.faltaMs(System.currentTimeMillis() - desde))
}

// 3190: el aviso de una solicitud de contacto (con su freno) está en NetBgHome.requestNotify (3192: también sin la app)

internal fun NexoBlePlugin.netBgConfigImpl(call: PluginCall) {
    // 3192: se lee con NetBgSaved.fromApp (lo mismo que se leía aquí: «falta me» / «configuración ilegible»). 3190: para el aviso de una
    // solicitud de contacto (NetBg.onReqEvent): todos mis contactos (NEXO ID → nombre: «ya es contacto» y el aviso de posible impostor),
    // a quién mandé yo una solicitud y desde cuándo la app ya no escucha su buzón
    val cfg = try { NetBgSaved.fromApp(call.data) } catch (e: NetBgSaved.BadConfig) { call.reject(e.message); return }
    netBg().configure(cfg.me, cfg.relays, cfg.since, cfg.contacts, cfg.known, cfg.reqOut, cfg.reqSince, cfg.lo, cfg.cool, cfg.gtags, cfg.ru, cfg.rh, cfg.sb, cfg.vis, cfg.una, cfg.mg, cfg.entera, cfg.at, cfg.co); netBg().atraso.deLaApp(cfg.atr)
    netBg().gwHelp = cfg.gwHelp // 3323
    netBg().setAckKeys(HashMap(ackKeys))   // #87: para confirmar la ENTREGA (✓✓) con la app cerrada
    // 3192 (#87, dueño 17-11 «Ok»): y se guarda CIFRADA en el teléfono (solo si cambió) para que la escucha arranque aunque Android haya
    // cerrado NEXO (NetBgHome.startWithoutApp). Pasando la cuenta a otro teléfono no se escribe nada (moveFrozen, como saveToFile).
    if (!moveFrozen) NetBgHome.saveConfig(appCtx ?: context, atRest(), cfg)
    // 3190: también sin contactos por internet (escucha mi buzón de solicitudes): basta con mi ID y los relés
    if (appInBackground && netBg().configured()) { wifiLockHold(true); netBg().start() }
    call.resolve(JSObject().put("contacts", cfg.contacts.size).put("running", netBg().running))
}

// 3033: lo que la escucha de internet en segundo plano recibió (eventos del relé, cifrados) para que la app lo procese
// al volver sin esperar a los relés (ver NetBg.daForApp)
internal fun NexoBlePlugin.netBgDrainImpl(call: PluginCall) {
    // 03-12: sin escucha viva (el proceso murió y la app arranca en frío) lo guardado en disco se recoge igual
    relevoRecoge() // antes de leer: lo que entre después cuenta como no recogido
    val ent = try { NetBgOido.paraApp(netBg()) } catch (e: Exception) { null } // F-215: lo guardado y hasta dónde oyó a cada relé (F-226: también la escucha del proceso que murió)
    val tanda = try { ent?.tanda ?: NetForApp.daFile((appCtx ?: activity.applicationContext).filesDir) } catch (e: Exception) { NetForApp.Tanda(emptyList()) }
    val arr = JSArray()
    for (s in tanda.evs) arr.put(s)
    // 3205: y los relés que soltó con datos móviles sin pedirles aún lo suyo (url → desde cuándo, ms): se lo pide la app (net_relays._bgGaps)
    val gaps = JSObject()
    try { ent?.gaps?.forEach { (u, at) -> gaps.put(u, at) } } catch (e: Exception) { }
    // Fase 1 (28-11): y las pausas de los relés que limitaron con la app oculta (la app no les manda nada hasta que venzan)
    val cool = JSObject()
    try { netBgShared?.pausesForApp()?.forEach { (u, p) -> cool.put(u, JSObject().put("kind", p.kind).put("n", p.n).put("at", p.at).put("hasta", p.hasta)) } } catch (e: Exception) { }
    // 06-12 (auditoría, hallazgo 8): y cuándo oyó a cada contacto (nx → ms; saludos incluidos, que no pasan a la app)
    val rx = JSObject()
    try { netBgShared?.rxForApp()?.forEach { (nx, t) -> rx.put(nx, t) } } catch (e: Exception) { }
    // 10-12 ((b)8): y mi cuenta de sobres del último minuto (url → [ms]) y el tope aprendido (url → {cap, at}) de cada relé
    val sent = JSObject(); val cupo = JSObject()
    try { netBgShared?.sentForApp()?.forEach { (u, l) -> val a = JSArray(); l.forEach { a.put(it) }; sent.put(u, a) } } catch (e: Exception) { }
    try { netBgShared?.cupoForApp()?.forEach { (u, c) -> cupo.put(u, JSObject().put("cap", c.cap).put("at", c.at)) } } catch (e: Exception) { }
    val oido = JSObject(); ent?.oido?.forEach { (u, at) -> oido.put(u, at) }
    val acuses = JSObject(); try { ent?.acuses?.forEach { (nx, l) -> acuses.put(nx, JSArray(l)) } } catch (e: Exception) { } // F-212: las ✓✓ que ya di yo
    call.resolve(JSObject().put("events", arr).put("acuses", acuses).put("oido", oido).put("atr", JSObject((netBgShared?.atraso?.let { NetBgAtraso.json(it.paraApp()) } ?: org.json.JSONObject()).toString())).put("gaps", gaps).put("cool", cool).put("rx", rx).put("sent", sent).put("cupo", cupo).put("red", tanda.red).put("trozos", tanda.trozos))
}

// 3268 (PRIORIDAD 1, fase 3; COLA 29): la app da la lista ENTERA de sus textos pendientes ya cifrados de punta a punta
// ({items:[{id, nx, p, wk}], f, url}; reemplaza a la anterior) para que la escucha de internet los suba aunque la app se duerma, se
// cierre o Android mate el proceso (NetOutbox). items vacío = nada pendiente. Devuelve cuántos quedaron (n) y cuáles ya aceptó un relé.
internal fun NexoBlePlugin.netOutboxSetImpl(call: PluginCall) {
    outboxAdopted()
    val list = ArrayList<NetOutbox.Item>(); val sinBt = ArrayList<String>(); fun bgSpool() = netBg().outbox.spool
    val now = System.currentTimeMillis()
    try {
        call.data.optJSONArray("items")?.let { a ->
            for (i in 0 until a.length()) {
                val o = a.optJSONObject(i) ?: continue
                val id = o.optString("id"); val nx = o.optString("nx").lowercase(); val p = o.optString("p")
                val bt = o.optInt("bt") == 1 && bgSpool()?.hasBt(id) == true // F-70 (sin él, sale en btNo y la app lo vuelve a dar)
                if (o.optInt("bt") == 1 && !bt) sinBt.add(id)
                if (!NetOutbox.valid(id, nx, p, bt)) continue
                val at = o.optLong("at", now).let { if (it in 1..now) it else now }
                val item = NetOutbox.Item(id, nx, p, at, o.optString("wk"), o.optString("mf").let { if (it.startsWith("s2.") && it.length in 40..6200) it else "" }) // SEG-1
                item.bt = bt
                item.graceMs = o.optLong("h", 0L).coerceIn(0L, NetOutbox.TEXT_GRACE_MAX_MS) // fase 1b (testigo): la app lo está subiendo ahora
                // 3281: un archivo pequeño: ev = sus trozos (eventos ya cifrados y firmados por la app; se suben antes que su aviso p);
                // ck sin ev = «ya tienes sus trozos de antes» (si no se tienen, sale en miss y la app los vuelve a dar)
                item.rl = NetOutbox.relesDe(o.optJSONArray("rl")) // F-75b: los relés que nombra su puntero
                val ev = o.optJSONArray("ev"); val ids = o.optJSONArray("ids")
                if (ids != null) netOutboxBig(item, ids, o.optJSONArray("up"), o.optInt("ck", 0)) // F-36: más de 1 MB
                else if (ev != null && ev.length() > 0) {
                    item.chunks = NetOutbox.chunksOf((0 until minOf(ev.length(), NetOutbox.MAX_CHUNKS + 1)).map { ev.optString(it) }) ?: continue
                } else item.stub = o.optInt("ck", 0).coerceAtLeast(0)
                list.add(item)
            }
        }
    } catch (e: Exception) { call.reject("bandeja ilegible"); return }
    val bg = netBg()
    // 3279: la clave de los códigos rotativos de cada contacto con algo pendiente (rk: {nx: hex}; ep = segundos de una época), para
    // reconocerlo en el aire al buscarlo por Bluetooth (OutboxRid). Sin rk (una app anterior) se conservan las que hubiera.
    val rk: Map<String, String>? = try {
        call.data.optJSONObject("rk")?.let { o -> HashMap<String, String>().also { m -> o.keys().forEach { nx -> m[nx.lowercase()] = o.optString(nx) } } }
    } catch (e: Exception) { null }
    // esperas eternas, puntos 1 y 2: a quién buscar aunque lo suyo ya esté en su buzón (antes de outboxSet: sus claves de código se conservan)
    val seek = try { call.data.optJSONArray("seek")?.let { a -> (0 until a.length()).map { a.optString(it) } } } catch (e: Exception) { null }
    if (seek != null) bg.outbox.setSeek(seek, now)
    // F-BTSINRED-c: mis contactos, para buscarlos sin internet aunque no haya nada pendiente (también antes de outboxSet)
    try { call.data.optJSONArray("near")?.let { a -> bg.outbox.setNear((0 until a.length()).map { a.optString(it) }) } } catch (e: Exception) { }
    val n = bg.outboxSet(list, call.data.optString("f"), call.data.optString("url"), rk, call.data.optLong("ep", 0L))
    // 3269: los enlaces Bluetooth listos de esos contactos (los identificó la app): por ellos también sale lo pendiente
    try {
        call.data.optJSONArray("links")?.let { a ->
            for (i in 0 until minOf(a.length(), OutboxBle.MAX_LINKS)) { val o = a.optJSONObject(i) ?: continue; outBle().seed(normalizeMac(o.optString("mac")), o.optString("nx")) }
        }
    } catch (e: Exception) { }
    // E3 dormida (02-12): las conexiones de Wi-Fi local vivas también (comprobadas por la app = listas; si no, pasarán el reto)
    try { lanHub?.let { hub -> hub.peers().forEach { nx -> if (hub.isVerified(nx)) outBle().seed(OutboxLan.mac(nx), nx) else outBle().claim(OutboxLan.mac(nx), nx) } } } catch (e: Exception) { }
    if ((n > 0 || outBle().pending()) && (appInBackground || closedMode)) outboxBleTick()
    val sent = JSArray()
    bg.outbox.ids().forEach { id -> if ((bg.outbox.get(id)?.okAt ?: 0L) > 0) sent.put(id) }
    // 3281: de los archivos, cuáles tiene con sus trozos (have) y cuáles dijo la app que tenía y no (miss: que los vuelva a dar)
    val have = JSArray(); val miss = JSArray()
    val files = bg.outbox.chunkFiles().keys
    files.forEach { have.put(it) }
    list.forEach { if (it.bt || (it.big && it.id in files)) bg.outbox.spool?.taken(it.id) }
    list.forEach { if (it.stub > 0 && bg.outbox.get(it.id)?.chunks.isNullOrEmpty()) miss.put(it.id) }
    try { appCtx?.let { NetBgHome.sweepBlobs(it, files + bg.outbox.btIds()) } } catch (e: Exception) { }
    call.resolve(JSObject().put("n", n).put("sent", sent).put("have", have).put("miss", miss).put("btNo", JSArray(sinBt)))
}

// 3269: la bandeja de salida también por Bluetooth (OutboxBle), con los enlaces de la app (dormida o cerrada con el proceso vivo)
internal fun NexoBlePlugin.outBle(): OutboxBle = outBleRef ?: synchronized(this) {
    outBleRef ?: run {
        val lk = object : OutboxBle.Link {
            override fun ready(mac: String) = OutboxLan.nxOf(mac)?.let { lanHub?.isReady(it) == true } // F-26: un dormido callado, no
                ?: ((serverConnectedDevices[mac] != null && serverNotificationEnabled.getOrDefault(mac, false)) || clientRxCharacteristics[mac] != null)
            override fun send(mac: String, json: String): Boolean {
                // E3 dormida: la conexión de Wi-Fi local (LanHub) escribe en su hilo (nunca red en el principal)
                OutboxLan.nxOf(mac)?.let { nx -> val hub = lanHub ?: return false; if (!hub.isUp(nx)) return false
                    lanSendExec.execute { try { hub.send(nx, json) } catch (e: Exception) { } }; return true }
                return sendChunkedOrSingle(mac, mac, json).sent
            }
            override fun log(msg: String) { nlog()?.add("INFO", "BANDEJA", msg) }
            override fun porEscritura(mac: String) = (negotiatedMtu[mac] ?: 23) - 3
        }
        val rok = { appCtx?.let { relayPowerOk(it) } ?: true }
        OutboxBle({ nexoAdvertisingId ?: "" }, { netBgShared }, { NexoBlePlugin.ackKeys[it] }, lk, relayOk = rok)
            .also { it.gw = gwServeFor(appCtx ?: context, { nexoAdvertisingId ?: "" }, lk, rok) } // 3321: el puente a internet sin la app
            .also { outBleRef = it }
    }
}
// Repaso cada 10 s mientras la app no está a la vista y queda algo en la bandeja (los enlaces que hablan la mueven al momento: outboxHeard)
internal fun NexoBlePlugin.outboxBleTick() {
    if (outTickOn) return
    outTickOn = true
    val run = object : Runnable {
        override fun run() {
            // F-BTSINRED-c: al volver internet (o la app) no quedan llamadas a los contactos ni despertador
            if (!(appInBackground || closedMode) || !outBle().pending()) { outTickOn = false; try { outboxDialStep() } catch (e: Throwable) { }; return }
            try { outBle().pump() } catch (e: Throwable) { }
            try { outboxDialStep() } catch (e: Throwable) { } // 3271: y si su contacto no tiene enlace, se le busca y se conecta
            mainHandler.postDelayed(this, 10_000L)
        }
    }
    mainHandler.postDelayed(run, 2_000L)
}
// 3280: sonó el despertador (OutboxWake; hilo principal): un repaso YA y, si el repaso periódico se había parado, vuelve a andar
internal fun NexoBlePlugin.outboxKick() {
    if (!(appInBackground || closedMode) || !outBle().pending()) { appCtx?.let { OutboxWake.cancel(it) }; return }
    try { outBle().pump() } catch (e: Throwable) { }
    try { outboxDialStep() } catch (e: Throwable) { }
    outboxBleTick()
}
// 3271 (fase 3: conexiones salientes): para quien tiene algo pendiente y ningún enlace listo, el nativo lo busca (escaneo corto y
// filtrado, lo único que Android entrega con la pantalla apagada) y conecta él. El plan (cuándo, a quién, tope) es OutboxDial (JVM).
internal fun NexoBlePlugin.outboxDialStep() {
    // dueño 06-12: con la app a la vista busca ella (su calendario); al volver a ocultarse, la bandeja empieza racha nueva (otros 30 min de calma)
    if (!(appInBackground || closedMode)) { linkTrayWants(emptySet()); appCtx?.let { SinRedMedida.nota(it, false, false) }; outDial.restart(); appCtx?.let { OutboxWake.cancel(it) }; return }
    val want = outBle().wanting()
    // paso 3: con la app oculta la bandeja es un deseo más de la máquina del enlace (ella llama, con su memoria y su tope)
    val cerca = outBle().cerca(want) // F-BTSINRED-c: solo por estar sin internet (nada suyo pendiente)
    linkTrayWants(want, cerca)
    linkTick() // este repaso lo despierta la alarma con el teléfono dormido: que la máquina mire también sus plazos (su despertador no corre dormido)
    if (want.isEmpty()) { appCtx?.let { SinRedMedida.nota(it, false, false) }; outDial.scanDue(want); appCtx?.let { OutboxWake.cancel(it) }; return }
    val ctx = appCtx ?: return
    // 3280: ¿corre prisa? (algo sin otro camino: ningún relé lo aceptó). Entonces ritmo normal y despertador para el próximo escaneo
    val urgent = outBle().urgent(want)
    val adapter = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? android.bluetooth.BluetoothManager)?.adapter ?: return
    if (!adapter.isEnabled) return
    // Paso 5: con la app oculta O cerrada llama la máquina del enlace (el deseo de arriba + lo visto en el escaneo, que PluginScan le
    // pasa con LinkHost.seen): una sola forma de llamar, con su memoria de fallos y su tope. Antes, cerrada, llamaba la bandeja (outDial.pick).
    val now = System.currentTimeMillis()
    val scanNow = now >= outScanUntil && outDial.scanDue(want - cerca, urgent, cerca.isNotEmpty())
    OutboxWake.set(ctx, outDial.wakeInMs(want - cerca, urgent, cerca.isNotEmpty())) // con el teléfono dormido del todo este repaso no corre solo: que lo despierte la alarma
    SinRedMedida.nota(ctx, cerca.isNotEmpty(), scanNow)
    if (!scanNow) return
    // M1c paso B (06-12): la bandeja ya no arranca su escaneo: lo PIDE al único escáner del proceso (si la app o la búsqueda rápida ya
    // escanean, entra en ese; si no cabe en el cupo de Android, lo arranca el plan solo a su hora). Lo visto llega por el mismo callback
    // de siempre (PluginScan → LinkHost.seen) y el repaso de cuando acaba lo pone a conectar.
    try {
        ScanRunner.listen(scanSinkKey(), scanSink())
        val ya = ScanRunner.request(ctx, ScanPlan.Who.BANDEJA, OutboxDial.SCAN_MS) == 0L
        outScanUntil = now + OutboxDial.SCAN_MS
        val acabo = OutboxWake.escanea(ctx, cerca.size == want.size, want) // 3280: despierto lo que dura el escaneo
        // F-213: después de lo que la máquina mande hacer (va por esta misma cola); si le queda algo por hacer pronto, hasta el tope
        mainHandler.postDelayed({ try { outboxDialStep() } catch (e: Throwable) { }; mainHandler.post { if (ya && !LinkHost.esperaAlgo(OutboxWake.AWAKE_MS, linkNow())) acabo() } }, OutboxDial.SCAN_MS + 200) // lo que se vio en este escaneo: a conectar
    } catch (e: Throwable) { nlog()?.add("WARN", "BANDEJA", "no se pudo buscar por Bluetooth (${e.javaClass.simpleName})") }
}
// El enlace de cliente quedó listo (MTU y notificaciones): si lo abrió la bandeja, es de ese contacto y lo suyo sale ya
internal fun NexoBlePlugin.outboxDialed(macNorm: String) {
    val nx = outDialNx.remove(macNorm) ?: return
    try { outBle().abierto(macNorm, nx); mainHandler.post { try { outBle().pump() } catch (e: Throwable) { } } } catch (e: Throwable) { }
}

// Lo que llega por un enlace Bluetooth con la app dormida o cerrada (PluginRx): de quién es el enlace, ✓✓ de lo de la bandeja y a escribir
// 3316: true = el nativo ya lo reenvió para otro (puente con la app dormida): no se le pasa a la app ni al aviso
internal fun NexoBlePlugin.outboxHeard(macNorm: String, json: String): Boolean {
    if (json.length > 6000 && !(json.length < 80_000 && json.contains("\"type\":\"ig\""))) return false // 3321: trozos por el puente a internet
    return try { outBle().heard(macNorm, json) } catch (e: Throwable) { false }
}

// Lo que el nativo tiene a su cargo (al arrancar la app: para ponerse de acuerdo con lo guardado de la sesión anterior)
internal fun NexoBlePlugin.netOutboxListImpl(call: PluginCall) {
    val arr = JSArray()
    try { val o = outboxAdopted().outbox; o.ids().forEach { id -> o.get(id)?.let { val (ck, up) = o.chunkState(id); arr.put(JSObject().put("id", it.id).put("nx", it.nx).put("ok", it.okAt > 0).put("okAt", it.okAt).put("ck", ck).put("up", up).also { j -> o.bigDone(id)?.let { l -> j.put("ui", JSArray(l)) } }) } } } catch (e: Exception) { }
    call.resolve(JSObject().put("items", arr))
}

// La app retira uno (lo mandó ella, llegó su ✓✓ o se borró)
internal fun NexoBlePlugin.netOutboxDropImpl(call: PluginCall) {
    val id = call.getString("id") ?: ""
    if (id.isNotEmpty()) netBg().outboxDrop(id)
    call.resolve()
}

// 3219 (dueño 17-11, funciones de WhatsApp): ¿se calla el aviso de este mensaje porque su chat (o su grupo, si se conoce) está
// SILENCIADO? Las llamadas nunca. Queda en el registro nativo (sin contenido) para el diagnóstico.
internal fun NexoBlePlugin.mutedNotice(info: BgInbox.Info, groupKnown: Boolean): Boolean {
    MutedChats.ensureLoaded({ atRest().read(MutedChats.FILE) })
    if (info.group.isNotEmpty() && !info.call && info.what != "call" && MsgNotifier.get(appCtx ?: context).callaOculto(info.group, info.from, info.msgId)) return true // D-11: aunque no se sepa su nombre
    if (!MutedChats.silences(info.call || info.what == "call", info.from, info.group, groupKnown)) return false
    nlog()?.add("INFO", "AVISO", "mensaje de ${info.from.ifEmpty { "?" }}${if (info.msgId.isNotEmpty()) " (msgId ${info.msgId})" else ""}: chat silenciado, sin aviso")
    return true
}

// 3219: la app da los chats silenciados [{id, until}] (until en ms; 0 = siempre), al arrancar y cada vez que cambian: en memoria del
// proceso (la usa el aviso con la app cerrada o congelada) y cifrada en el teléfono (para la escucha de internet sin la app). Se
// reemplaza la lista entera en cada llamada. Pasando la cuenta a otro teléfono no se escribe nada (moveFrozen, como setAckKeys).
// Bloqueo (dueño 24-11): con «blocked» [NEXO ID] da también los contactos bloqueados; lo que no viene (chats o blocked) se queda como estaba.
internal fun NexoBlePlugin.setMutedChatsImpl(call: PluginCall) {
    try {
        MutedChats.ensureLoaded({ atRest().read(MutedChats.FILE) })
        val m = AvisoBotones.conMudos(if (call.data.has("chats")) MutedChats.fromApp(call.getArray("chats"), System.currentTimeMillis()) else MutedChats.all(), AvisoBotonesHome.libro(appCtx ?: context).mudos()) // F-196
        val b = if (call.data.has("blocked")) MutedChats.blockedFromApp(call.getArray("blocked")) else MutedChats.blocked()
        if (call.data.has("removed")) MutedChats.setRemoved(MutedChats.blockedFromApp(call.getArray("removed")), MutedChats.blockedFromApp(call.getArray("removedGrp"))) // F-90
        if (call.data.has("comun")) MutedChats.setComun(MutedChats.comunFromApp(call.getArray("comun"))) // SEG-R 10
        if (call.data.has("sinMn")) MutedChats.setSinMn(MutedChats.gruposFromApp(call.getArray("sinMn"))) // D-1
        if (call.data.has("sinSello")) MutedChats.sinSello = call.getBoolean("sinSello", true) != false
        if (call.data.has("blockedPast")) MutedChats.setPast(MutedChats.pastFromApp(call.getArray("blockedPast")))
        if (call.data.has("evid")) MutedChats.setEvid(MutedChats.blockedFromApp(call.getArray("evid"))) // F-91
        if (call.data.has("ocultos")) { // D-11: y de los que callan se quita lo que ya estuviera puesto
            MutedChats.setOcultos(MutedChats.ocultosFromApp(call.getArray("ocultos")), MutedChats.gruposYPersonas(call.getArray("ocultosAb")))
            val av = MsgNotifier.get(appCtx ?: context); val v = AvisoLector.aLaVista()
            MutedChats.ocultos().forEach { if (MutedChats.ocultoCallado(it, v)) { av.clear(it); av.quitaProgramado(it) } }
        }
        MutedChats.set(m, b); AvisoBotonesHome.libro(appCtx ?: context).otraVezMudos() // F-196: «Silenciar» tocado mientras tanto
        listOf("chats", "blocked", "removed", "ocultos").forEach { if (call.data.has(it)) MutedChats.dio(it) }
        if (!moveFrozen) NetBgHome.saveMute(appCtx ?: context, atRest(), MutedChats.all())
        var avisos = true // F-72; D-8: sin guardar, la app lo vuelve a dar
        AvisoTexto.fromApp(call.getObject("avisos"))?.let { AvisoTexto.set(it); MsgNotifier.get(appCtx ?: context).book.ocultar(AvisoTexto::oculto); AvisoBotonesHome.cambianAvisos(appCtx ?: context); avisos = !moveFrozen && NetBgHome.saveAviso(appCtx ?: context, atRest(), it) }
        call.resolve(JSObject().put("chats", m.size).put("blocked", b.size).put("avisos", avisos))
    } catch (e: Exception) { call.reject("lista de silenciados ilegible") }
}

// Auditoría C1 (ronda 2777): la app nos da, por contacto, la clave con la que firmar la confirmación (✓✓) del modo
// cerrado (ver closedReceive). La clave (base64) la deriva la app del secreto de la pareja; aquí se guarda en memoria del
// proceso (y, desde la 3192, cifrada en el teléfono para la escucha sin la app). Se reemplaza el conjunto en cada llamada.
// Diag. 3232: las claves de los agregados de cerca en curso (ver NexoBlePlugin.addKeys). Se reemplaza el conjunto; solo en memoria.
internal fun NexoBlePlugin.setAddKeysImpl(call: PluginCall) {
    try {
        val arr = call.getArray("keys")
        val m = HashMap<String, ByteArray>()
        if (arr != null) for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val nx = o.getString("nx").lowercase()
            val key = Base64.decode(o.getString("key"), Base64.NO_WRAP)
            if (Regex("^nx[0-9a-z]{8}$").matches(nx) && key.isNotEmpty()) m[nx] = key
        }
        NexoBlePlugin.addKeys.replace(m, android.os.SystemClock.elapsedRealtime()) // S24: re-darlas renueva el TTL
        // como con setAckKeys: lo que falló por identidad se vuelve a probar y lo verificado sin clave se pregunta ya firmado
        if (!retired) try { LinkHost.keys(linkNow()) } catch (e: Throwable) { }
        call.resolve(JSObject().put("keys", m.size))
    } catch (e: Exception) { call.reject("claves de agregado ilegibles") }
}

internal fun NexoBlePlugin.setAckKeysImpl(call: PluginCall) {
    try {
        val arr = call.getArray("keys")
        val claves = HashMap<String, ByteArray>() // el mapa vivo no se vacía: lo que llega mientras tanto también se comprueba
        val desde = HashMap<String, Long>(); val retos = HashSet<String>()
        val miembros = if (call.data.has("miembros")) NetBgSaved.miembrosFrom(call.data) { Base64.decode(it, Base64.NO_WRAP) } else null // las de los grupos: aparte, solo para comprobar sellos
        if (arr != null) for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val nx = o.getString("nx").lowercase()
            val key = Base64.decode(o.getString("key"), Base64.NO_WRAP)
            if (Regex("^nx[0-9a-z]{8}$").matches(nx) && key.isNotEmpty()) { o.optLong("d").let { if (it > 0L) { desde[nx] = it; SelloMarcas.desde[nx] = it } }; if (o.optInt("r") == 1) retos.add(nx); claves[nx] = key }
        }
        if (miembros == null) NetBgHome.loadAck(appCtx ?: context) // las guardadas no se pierden
        OutboxChallenge.nuevos.addAll(retos) // antes que las claves: ningún reto sale mientras tanto con el nombre
        SobreOculto.pon(claves, miembros)
        SelloMarcas.desde.keys.retainAll(desde.keys); OutboxChallenge.nuevos.retainAll(retos)
        netBgShared?.setAckKeys(HashMap(ackKeys))   // #87: que el modo cerrado por internet también pueda firmar el ✓✓
        // 3192 (#87, dueño 17-11 «Ok»): y cifradas en el teléfono (solo si cambiaron), para el ✓✓ de la escucha sin la app
        if (!moveFrozen && SobreOculto.sabidas()) NetBgHome.saveAck(appCtx ?: context, atRest(), HashMap(ackKeys), desde, SobreOculto.miembros, retos)
        // paso 2: con claves nuevas, lo que falló la prueba de identidad se vuelve a probar y lo verificado sin clave se pregunta ya firmado
        if (!retired) try { LinkHost.keys(linkNow()) } catch (e: Throwable) { }
        call.resolve(JSObject().put("keys", ackKeys.size))
    } catch (e: Exception) { call.reject("claves de confirmación ilegibles") }
}

// E3 dormida (02-12): la conexión de Wi-Fi local con un contacto subió, bajó o habló con la app oculta: la bandeja la usa como un enlace más.
// Devuelve true si el nativo ya lo atendió (reto, o reenviado para otro) y no hay que pasárselo a la app.
internal fun NexoBlePlugin.outboxLanUp(nx: String) {
    if (!(appInBackground || closedMode)) return
    try {
        val hub = lanHub ?: return
        val mac = OutboxLan.mac(nx)
        if (hub.isVerified(nx)) outBle().seed(mac, nx) else outBle().claim(mac, nx)
        netBgShared?.outbox?.bleFresh(nx.lowercase()) // conexión nueva: lo suyo sale ya
        mainHandler.post { try { outBle().pump() } catch (e: Throwable) { } }
        outboxBleTick()
    } catch (e: Throwable) { }
}
internal fun NexoBlePlugin.outboxLanDown(nx: String) { try { outBle().closed(OutboxLan.mac(nx)) } catch (e: Throwable) { } }
internal fun NexoBlePlugin.outboxLanHeard(nx: String, text: String): Boolean {
    // el reto 3A de la bandeja de un contacto que llega por Wi-Fi: lo contesta el nativo (la app puede estar dormida)
    if (text.length < 400 && text.contains("\"type\":\"oc\"")) {
        val me = nexoAdvertisingId ?: return true
        OutboxChallenge.answer(text, me, sinApp = appInBackground || closedMode, lan = true, enlace = nx) { from, fields -> NexoBlePlugin.ackKeys[from]?.let { ackTag(it, fields) } }?.let { a ->
            val hub = lanHub ?: return true
            lanSendExec.execute { try { hub.send(nx.lowercase(), a) } catch (e: Exception) { } }
        }
        return true
    }
    if (!(appInBackground || closedMode)) return false
    return try { outBle().heard(OutboxLan.mac(nx), text) } catch (e: Throwable) { false }
}

// F1 E3: sin parámetros → la subllave de presencia de este teléfono (Keystore) para que la identidad la certifique; con presK/sub/cert/
// desde/hasta → el nativo publica el aviso de presencia con la app oculta (NetBgPres). presK solo queda en memoria.
internal fun NexoBlePlugin.netBgPresImpl(call: PluginCall) {
    NetBgPres.keys = NetBgPresKs
    if (call.getBoolean("borrar", false) == true) { NetBgPres.borrar(); call.resolve(JSObject().put("ok", true)); return } // CAMBIOS r3
    val presK = call.getString("presK")
    if (presK.isNullOrEmpty()) { call.resolve(JSObject().put("sub", NetBgPresKs.subPub() ?: "")); return }
    val ok = NetBgPres.config(presK, call.getString("sub") ?: "", call.getString("cert") ?: "", call.getLong("desde") ?: 0L, call.getLong("hasta") ?: 0L)
    call.resolve(JSObject().put("ok", ok))
}

// F-196: la app recoge lo tocado en los avisos (respuestas y silencios) y dice cuáles ya cuida ella
internal fun NexoBlePlugin.avisoBotonesImpl(call: PluginCall) {
    fun ids(k: String) = call.getArray(k)?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList()
    val l = AvisoBotonesHome.libro(appCtx ?: context).recoge(ids("hechas"), ids("mudosHechos"), ids("noSalen"), ids("sinChat"))
    // F-233: llaves: las que aparta la app para contestar sin ella (RespLlaves). Devuelve cuántas quedan de cada contacto
    val ll = AvisoBotonesHome.llaves(appCtx ?: context); var quedan: org.json.JSONObject? = null
    if (!moveFrozen) try { call.getObject("llaves")?.let { ll.pon(it) }; quedan = ll.quedan(System.currentTimeMillis()) } catch (e: Exception) { nlog()?.add("WARN", "AVISO", "Llaves para contestar sin la app: ${e.javaClass.simpleName}") }
    fun arr(c: List<AvisoBotones.Cosa>) = org.json.JSONArray(c.map { org.json.JSONObject(AvisoBotones.json(it)) })
    call.resolve(JSObject().put("resp", arr(l.filterIsInstance<AvisoBotones.Resp>())).put("mudos", arr(l.filterIsInstance<AvisoBotones.Mudo>())).put("quedan", quedan))
}

// D-5: la app da los mensajes programados que siguen esperando ([{id, chat, name, at}], sin su texto) al arrancar y cada vez que cambian. A su
// hora los manda ella; si no pudo, avisa el nativo (ProgramadosHome). Los chats que ya no tienen ninguno vencido pierden su aviso.
internal fun NexoBlePlugin.setProgramadosImpl(call: PluginCall) {
    val ctx = appCtx ?: context
    val l = try { Programados.leer(call.getArray("lista")) } catch (e: Exception) { call.reject("lista de programados ilegible"); return }
    if (moveFrozen) { call.resolve(JSObject().put("ok", false)); return }
    val fuera = call.getArray("fuera")?.let { a -> (0 until a.length()).map { a.optString(it).lowercase() } } ?: emptyList()
    ProgramadosHome.pon(ctx, l, fuera) { ok -> call.resolve(JSObject().put("ok", ok)) }
}
