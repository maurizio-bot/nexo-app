package com.nexo.ble

import android.bluetooth.BluetoothProfile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

/**
 * Fase 2 de Bluetooth, paso 1: el pegamento entre el plugin y LinkHost (el estado del Bluetooth por contacto).
 *
 * El plugin abre y cierra enlaces todavía desde muchos sitios; en vez de avisar a la máquina desde cada uno (y que el siguiente sitio
 * nuevo se olvide), tras CUALQUIER aviso de enlace se le pasan las tablas enteras (`linkSyncNow`) y ella saca la diferencia. La app
 * recibe `onContactLink` por cada contacto que cambia y pide la foto entera con `getLinkSnapshot` (al arrancar o al volver).
 */

/** La instancia del plugin que avisa a la app (una por proceso; al reabrir la app, la nueva). */
@Volatile internal var linkSinkOwner: NexoBlePlugin? = null

/** Avisos tras los que las tablas pueden haber cambiado (los mira NexoBlePlugin.notifyListeners). */
internal val LINK_EVENTS = setOf("onDeviceConnected", "onDeviceDisconnected", "onConnectionFailed", "onServicesReady",
    "onNotificationsEnabled", "onBluetoothStateChanged", "onServerReady")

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
        LinkHost.sync(cl, sv, System.currentTimeMillis())
    } catch (e: Throwable) { remLog("WARN", "LINK", "no se pudo poner al día el estado por contacto: ${e.javaClass.simpleName}") }
}

/** Esta instancia del plugin pasa a ser la que avisa a la app (la anterior, si la había, ya no tiene a quién). */
internal fun NexoBlePlugin.attachLinkSink() {
    linkSinkOwner = this
    LinkHost.sink = { s -> notifyListenersExt("onContactLink", linkJson(s)) }
}

internal fun linkJson(s: LinkFsm.Snap): JSObject = JSObject()
    .put("nx", s.nx).put("state", s.state.name).put("ready", s.ready)
    .put("link", s.link ?: "").put("role", s.role ?: "").put("mac", s.mac ?: "")
    .put("mtu", s.mtu).put("mtuExplicit", s.mtuExplicit).put("coded", s.coded)
    .put("near", s.near).put("seenAt", s.seenAt).put("rssi", s.rssi)
    .put("readySince", s.readySince).put("heardAt", s.heardAt).put("links", s.links)
    // 3184: `all` («enlace|estado|MTU|listoDesde» de CADA enlace del contacto) es lo que lee la vista de la app para marcar «listo»;
    // faltaba aquí (el simulador copia la foto entera y no lo notó): sin él la app nunca daba por listo un enlace Bluetooth.
    .put("all", JSArray().also { a -> for (t in s.all) a.put(t) })

/** La foto entera, ya al día. `my` (opcional): el NEXO ID de este teléfono, que la app dice al arrancar. */
internal fun NexoBlePlugin.getLinkSnapshotImpl(call: PluginCall) {
    val now = System.currentTimeMillis()
    val my = call.getString("my") ?: ""
    if (my.isNotEmpty()) LinkHost.setMy(my, now)
    linkSyncNow()
    LinkHost.clock(now)
    val arr = JSArray()
    for (s in LinkHost.snapshot(now)) arr.put(linkJson(s))
    call.resolve(JSObject().put("contacts", arr).put("at", now))
}

/** La app sabe de quién es una dirección (por el saludo, el intercambio de claves o el código rotativo) y lo dice aquí. */
internal fun NexoBlePlugin.setLinkIdentityImpl(call: PluginCall) {
    val mac = call.getString("deviceId") ?: ""
    val nx = call.getString("nx") ?: ""
    if (mac.isNotEmpty() && nx.isNotEmpty()) LinkHost.identified(normalizeMac(mac), nx, System.currentTimeMillis())
    call.resolve()
}
