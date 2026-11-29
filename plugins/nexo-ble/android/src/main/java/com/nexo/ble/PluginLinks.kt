package com.nexo.ble

import android.bluetooth.BluetoothProfile
import android.os.SystemClock
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.nexo.ble.NexoBlePlugin.Companion.ackKeys
import com.nexo.ble.NexoBlePlugin.Companion.ackTag

/**
 * Fase 2 de Bluetooth: el pegamento entre el plugin y LinkHost (el estado del Bluetooth por contacto).
 *
 * Paso 1: el plugin abre y cierra enlaces todavía desde muchos sitios; en vez de avisar a la máquina desde cada uno (y que el siguiente
 * sitio nuevo se olvide), tras CUALQUIER aviso de enlace se le pasan las tablas enteras (`linkSyncNow`) y ella saca la diferencia. La
 * app recibe `onContactLink` por cada contacto que cambia y pide la foto entera con `getLinkSnapshot` (al arrancar o al volver).
 *
 * Paso 2: la máquina DECIDE y aquí se EJECUTA, con la fontanería de siempre (las colas de escritura y los cortes que ya funcionan en
 * teléfonos): mandar la pregunta `lp` por delante de todo (`linkSendLp`), cortar los dos papeles de una dirección medio muerta
 * (`cutBothRoles`, PluginGatt.kt) y UN despertador para todos sus plazos (`linkArm`). Lo que llega de la prueba de vida lo atiende
 * siempre el nativo (`linkLpRx`, desde PluginRx.kt) y no sube a la app.
 */

/** La instancia del plugin que avisa a la app y ejecuta lo que decide la máquina (una por proceso; al reabrir la app, la nueva). */
@Volatile internal var linkSinkOwner: NexoBlePlugin? = null

/** Avisos tras los que las tablas pueden haber cambiado (los mira NexoBlePlugin.notifyListeners). */
internal val LINK_EVENTS = setOf("onDeviceConnected", "onDeviceDisconnected", "onConnectionFailed", "onServicesReady",
    "onNotificationsEnabled", "onBluetoothStateChanged", "onServerReady")

/** El reloj de la máquina del enlace (§5.2): el que ni se para con el teléfono dormido ni salta si alguien cambia la hora. */
internal fun linkNow(): Long = SystemClock.elapsedRealtime()
/** De ese reloj a la hora de pared, para lo que cruza a la app. La diferencia se toma UNA vez por proceso: así la misma hora de la
 *  máquina da siempre el mismo número (la app distingue una pérdida de otra por su hora). */
private val linkWallOffset: Long by lazy { System.currentTimeMillis() - SystemClock.elapsedRealtime() }
internal fun linkWall(t: Long): Long = if (t <= 0L) 0L else t + linkWallOffset

/** Las tablas pueden haber cambiado: se mira enseguida, una sola vez aunque lo pidan varios seguidos. El margen deja que quien
 *  avisó termine de limpiar sus tablas (los avisos de Android llegan por otros hilos). */
internal fun NexoBlePlugin.linkSyncSoon() {
    mainHandler.removeCallbacks(linkSyncRun)
    mainHandler.postDelayed(linkSyncRun, 40)
}

internal fun NexoBlePlugin.linkSyncNow() {
    // Con la app cerrada esta instancia no lleva la cuenta (sus tablas de cliente son solo suyas y pisarían las de la app que abra
    // después): la foto se pone al día en cuanto la app vuelve y pide getLinkSnapshot. La misma máquina con la app cerrada es el paso 5.
    if (closedMode) return
    try {
        if (linkSinkOwner !== this) attachLinkSink()
        val cl = ArrayList<LinkFsm.In>()
        for ((mac, st) in HashMap(clientConnectionStates)) {
            if (!gattClients.containsKey(mac)) continue
            if (st != BluetoothProfile.STATE_CONNECTING && st != BluetoothProfile.STATE_CONNECTED) continue
            cl.add(LinkFsm.In(mac, st == BluetoothProfile.STATE_CONNECTED, clientNotifOn[mac] == true, clientMtu[mac] ?: 0, codedLinks.contains(mac), outDialNx[mac] ?: ""))
        }
        // lo de un enlace de cliente que ya no existe no debe heredarlo el siguiente a esa dirección
        val live = cl.map { it.mac }.toSet()
        clientNotifOn.keys.retainAll(live); clientMtu.keys.retainAll(live)
        val sv = serverConnectedDevices.keys.map { LinkFsm.In(it, true, serverNotificationEnabled[it] == true, GattServerHost.mtu[it] ?: 0) }
        LinkHost.sync(cl, sv, linkNow())
    } catch (e: Throwable) { remLog("WARN", "LINK", "no se pudo poner al día el estado por contacto: ${e.javaClass.simpleName}") }
}

/** Esta instancia del plugin pasa a ser la que avisa a la app y la que ejecuta (la anterior, si la había, ya no tiene a quién). */
internal fun NexoBlePlugin.attachLinkSink() {
    linkSinkOwner = this
    LinkHost.sink = { s -> notifyListenersExt("onContactLink", linkJson(s)) }
    LinkHost.actor = { a -> linkAct(a) }
    LinkHost.timer = { ms -> linkArm(ms) }
}

/** La foto de un contacto para la app. Los campos los pone LinkHost.snapMap (probado en JVM contra lo que lee la app); aquí solo se
 *  pasan al formato del puente. */
internal fun linkJson(s: LinkFsm.Snap): JSObject {
    val o = JSObject()
    for ((k, v) in LinkHost.snapMap(s) { linkWall(it) }) {
        if (v is List<*>) o.put(k, JSArray(v)) else o.put(k, v)
    }
    return o
}

// ── paso 2: lo que la máquina manda hacer ──

/** El despertador de la máquina: UNO para todos sus plazos (−1 = ninguno). Con la app cerrada no se arma (paso 5). */
private fun NexoBlePlugin.linkArm(ms: Long) {
    mainHandler.removeCallbacks(linkTickRun)
    if (ms >= 0L && !closedMode) mainHandler.postDelayed(linkTickRun, ms)
}

/** Suena el despertador (o la app vuelve y se mira ya). */
internal fun NexoBlePlugin.linkTick() {
    if (closedMode) return
    try { LinkHost.tick(linkNow()) } catch (e: Throwable) { remLog("WARN", "LINK", "repaso de enlaces: ${e.javaClass.simpleName}") }
}

/** Ejecuta una decisión de la máquina. Siempre en el hilo principal, como todo lo que toca las colas y las tablas de enlaces (la
 *  decisión puede nacer en el hilo de un aviso de Android). */
private fun NexoBlePlugin.linkAct(a: LinkFsm.Action) {
    if (closedMode) return
    mainHandler.post {
        try {
            when (a) {
                is LinkFsm.Action.SendLp -> linkSendLp(a)
                is LinkFsm.Action.Cut -> {
                    remLog("WARN", "LINK", "Enlace ${a.mac} ${if (a.why == "medio_muerto") "medio muerto (dos preguntas sin respuesta y sin oír nada)" else "sin respuesta a la primera pregunta"}: se cortan sus dos papeles")
                    cutBothRoles(a.mac, a.why, true)
                }
                else -> Unit
            }
        } catch (e: Throwable) { remLog("WARN", "LINK", "no se pudo ejecutar una decisión del enlace: ${e.javaClass.simpleName}") }
    }
}

/** Firma de pareja con ese contacto (la del ✓✓), o null si aún no hay clave. */
private fun linkSign(nx: String, fields: String): String? = try { ackKeys[nx]?.let { ackTag(it, fields) } } catch (e: Throwable) { null }

/** La pregunta `lp` sale por la cola de siempre, delante de todo lo encolado (WritePacing.urgentIndex). Si ya no hay enlace con esa
 *  dirección no se encola nada (la máquina lo sabrá con las tablas). */
private fun NexoBlePlugin.linkSendLp(a: LinkFsm.Action.SendLp) {
    if (!gattClients.containsKey(a.mac) && !serverConnectedDevices.containsKey(a.mac)) return
    val json = LinkHost.lpJson(a, linkMe(), linkAwake()) { nx, f -> linkSign(nx, f) }
    sendChunkedOrSingle(a.mac, a.mac, json, true)
}

/** Mi NEXO ID: el que la app le dio a ESTA instancia del plugin o, si aún no (app recién reabierta), el que ya sabía el proceso. */
private fun NexoBlePlugin.linkMe(): String = (nexoAdvertisingId ?: "").ifEmpty { LinkHost.my() }

/** «Mi app está despierta» (`aw`): a la vista y su JS llamó al nativo hace poco (linkBeat). Una página colgada con la app delante
 *  cuenta como dormida. */
private fun NexoBlePlugin.linkAwake(): Boolean = !closedMode && !appInBackground && linkNow() - jsBeatAt < LinkConf.T_AWAKE_MS

/**
 * Llegó por un enlace algo de la prueba de vida (LinkLp.looksLike). Lo atiende SIEMPRE el nativo: con la app a la vista, oculta o
 * cerrada. Una pregunta se contesta por el mismo enlace (`aw` = app a la vista y su JS latiendo); una respuesta a una pregunta
 * nuestra pasa a la máquina. Con la app cerrada solo se contesta (esta instancia no lleva la máquina: paso 5).
 */
internal fun NexoBlePlugin.linkLpRx(macNorm: String, source: String, json: String) {
    try {
        val me = linkMe()
        val keysLoaded = ackKeys.isNotEmpty()
        val reply = if (closedMode) LinkLp.read(json)?.let { if (it.ack) null else LinkLp.answer(it, me, false, keysLoaded) { nx, f -> linkSign(nx, f) } }
        else {
            LinkHost.lpRx(if (source == "gatt_server") "s" else "c", macNorm, json, me, linkAwake(), keysLoaded, { nx, f -> linkSign(nx, f) }, linkNow())
        }
        if (reply != null) sendChunkedOrSingle(macNorm, macNorm, reply, true)
    } catch (e: Throwable) { }
}

/** El JS de la app está vivo y a la vista (lo llama cada pocos segundos mientras se ve): de aquí sale `aw` en nuestras respuestas. */
internal fun NexoBlePlugin.linkBeatImpl(call: PluginCall) {
    jsBeatAt = linkNow()
    call.resolve()
}

/** La foto entera, ya al día. `my` (opcional): el NEXO ID de este teléfono, que la app dice al arrancar. */
internal fun NexoBlePlugin.getLinkSnapshotImpl(call: PluginCall) {
    val now = linkNow()
    jsBeatAt = now
    val my = call.getString("my") ?: ""
    if (my.isNotEmpty()) LinkHost.setMy(my, now)
    linkSyncNow()
    LinkHost.clock(now)
    linkTick() // al volver a la app se mira YA lo que esté callado (el despertador no corre con el teléfono dormido)
    val arr = JSArray()
    for (s in LinkHost.snapshot(now)) arr.put(linkJson(s))
    call.resolve(JSObject().put("contacts", arr).put("at", System.currentTimeMillis()))
}

/** La app sabe de quién es una dirección (por el saludo, el intercambio de claves o el código rotativo) y lo dice aquí. */
internal fun NexoBlePlugin.setLinkIdentityImpl(call: PluginCall) {
    val mac = call.getString("deviceId") ?: ""
    val nx = call.getString("nx") ?: ""
    if (mac.isNotEmpty() && nx.isNotEmpty()) LinkHost.identified(normalizeMac(mac), nx, linkNow())
    call.resolve()
}
