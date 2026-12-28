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
 *
 * Paso 3: el RECONECTOR ÚNICO vive en la máquina (LinkDial). La app ya no conecta ni corta: manda su lista de deseos (`setLinkWants`),
 * suelta (`dropLink`) y dice a quién ve (`linkSeen`); la bandeja nativa suma sus deseos (`linkTrayWants`). Aquí se ejecuta lo que la
 * máquina decide: abrir un enlace de cliente (`linkConnect`: la única llamada a conectar con la app abierta) y cortar los dos papeles
 * de una dirección por el motivo que sea. La memoria de fallos se guarda pequeña en las preferencias (`linkMemSave`).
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
// La diferencia entre la hora de pared y el reloj de la máquina se mide CADA vez (antes: una sola vez por proceso). PORQUÉ: diag. vivo
// 01-12 11:43 (3196): «congelado … no se le llama hasta 5:08 a.m.» con el congelado aún en curso = la foto llegó a la app ~6–7 h
// corrida. El servicio vive días; si nació con el reloj del teléfono mal (antes de la hora de red) o la hora cambió, TODAS las horas
// de la foto (visto, listo desde, oído, perdido, pausa, congelado) llegaban corridas y la app las comparaba con su Date.now().
internal fun linkWall(t: Long): Long = if (t <= 0L) 0L else t + (System.currentTimeMillis() - SystemClock.elapsedRealtime())

/** Las tablas pueden haber cambiado: se mira enseguida, una sola vez aunque lo pidan varios seguidos. El margen deja que quien
 *  avisó termine de limpiar sus tablas (los avisos de Android llegan por otros hilos). */
internal fun NexoBlePlugin.linkSyncSoon() {
    mainHandler.removeCallbacks(linkSyncRun)
    mainHandler.postDelayed(linkSyncRun, 40)
}

internal fun NexoBlePlugin.linkSyncNow() {
    // Paso 5: con la app cerrada esta instancia SIGUE llevando la cuenta (la misma máquina del proceso). Solo calla la instancia que ya
    // se retiró (la app se abrió otra vez y la nueva adoptó sus enlaces): sus tablas vacías borrarían los enlaces de la que atiende.
    if (retired) return
    try {
        if (linkSinkOwner !== this) attachLinkSink()
        val cl = ArrayList<LinkFsm.In>()
        for ((mac, st) in HashMap(clientConnectionStates)) {
            if (!gattClients.containsKey(mac)) continue
            if (st != BluetoothProfile.STATE_CONNECTING && st != BluetoothProfile.STATE_CONNECTED) continue
            cl.add(LinkFsm.In(mac, st == BluetoothProfile.STATE_CONNECTED, clientNotifOn[mac] == true, clientMtu[mac] ?: 0, codedLinks.contains(mac), outDialNx[mac] ?: linkDialNx[mac] ?: ""))
        }
        // lo de un enlace de cliente que ya no existe no debe heredarlo el siguiente a esa dirección
        val live = cl.map { it.mac }.toSet()
        clientNotifOn.keys.retainAll(live); clientMtu.keys.retainAll(live); linkDialNx.keys.retainAll(live)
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
    LinkHost.awake = { on -> lpWakeHold(on) }
    LinkHost.saver = { txt -> linkMemSave(txt) }
    linkMemLoadOnce()
    linkDiaOnce(); LinkHost.diaSaver = { linkDiaSave() }
}

// ── paso 3: la memoria del reconector se guarda pequeña (un reinicio del proceso no olvida quién está congelado) ──
private const val LINK_PREFS = "nexo_link"
@Volatile private var linkMemLoaded = false
@Volatile private var linkMemPending: String? = null

private fun NexoBlePlugin.linkMemLoadOnce() {
    if (linkMemLoaded) return
    linkMemLoaded = true
    try {
        val txt = (appCtx ?: return).getSharedPreferences(LINK_PREFS, android.content.Context.MODE_PRIVATE).getString("mem", null) ?: return
        val n = LinkHost.memLoad(txt, linkNow(), System.currentTimeMillis())
        if (n > 0) remLog("INFO", "LINK", "memoria del reconector: $n contacto(s) con fallos recientes recordados de antes")
    } catch (e: Throwable) { }
}

/** La memoria cambió: se escribe como mucho una vez cada 2 s (lo último gana). */
private fun NexoBlePlugin.linkMemSave(txt: String) {
    val first = linkMemPending == null
    linkMemPending = txt
    if (!first) return
    mainHandler.postDelayed({
        val t = linkMemPending; linkMemPending = null
        try { if (t != null) appCtx?.getSharedPreferences(LINK_PREFS, android.content.Context.MODE_PRIVATE)?.edit()?.putString("mem", t)?.apply() } catch (e: Throwable) { }
    }, 2000)
}

// ── F-92 C33: la cuenta del Bluetooth de hoy (también números y NEXO ID, junto a la memoria del reconector) ──
@Volatile private var linkDiaCargada = false
@Volatile private var linkDiaPend = false
@Volatile private var linkDiaTxt = ""

private fun NexoBlePlugin.linkDiaOnce() {
    if (linkDiaCargada) return
    val c = appCtx ?: return
    linkDiaCargada = true
    LinkHost.diaDe = { t -> LinkDia.dia(linkWall(t)) }
    try { LinkHost.diaLoad(c.getSharedPreferences(LINK_PREFS, android.content.Context.MODE_PRIVATE).getString("dia", null)) } catch (e: Throwable) { }
}

/** Pudo cambiar: se mira y se escribe como mucho una vez cada 15 s (no despierta al teléfono: si está dormido, al despertar). */
private fun NexoBlePlugin.linkDiaSave() {
    if (linkDiaPend || !linkDiaCargada) return
    linkDiaPend = true
    mainHandler.postDelayed({
        linkDiaPend = false
        try {
            val t = LinkHost.diaTexto(linkNow()) { linkWall(it) }
            if (t != linkDiaTxt) { linkDiaTxt = t; appCtx?.getSharedPreferences(LINK_PREFS, android.content.Context.MODE_PRIVATE)?.edit()?.putString("dia", t)?.apply() }
        } catch (e: Throwable) { }
    }, 15_000)
}

/** La foto de un contacto para la app. Los campos los pone LinkHost.snapMap (probado en JVM contra lo que lee la app); aquí solo se
 *  pasan al formato del puente. */
internal fun linkJson(s: LinkCore.Snap): JSObject {
    val o = JSObject()
    for ((k, v) in LinkHost.snapMap(s) { linkWall(it) }) {
        if (v is List<*>) o.put(k, JSArray(v)) else o.put(k, v)
    }
    return o
}

// ── paso 2: lo que la máquina manda hacer ──

/** El despertador de la máquina: UNO para todos sus plazos (−1 = ninguno). Paso 5: también con la app cerrada. */
private fun NexoBlePlugin.linkArm(ms: Long) {
    mainHandler.removeCallbacks(linkTickRun)
    if (ms >= 0L && !retired) mainHandler.postDelayed(linkTickRun, ms)
}

/** Suena el despertador (o la app vuelve y se mira ya). */
internal fun NexoBlePlugin.linkTick() {
    if (retired) return
    try { LinkHost.tick(linkNow()) } catch (e: Throwable) { remLog("WARN", "LINK", "repaso de enlaces: ${e.javaClass.simpleName}") }
}

/** Ejecuta una decisión de la máquina. Siempre en el hilo principal, como todo lo que toca las colas y las tablas de enlaces (la
 *  decisión puede nacer en el hilo de un aviso de Android). */
private fun NexoBlePlugin.linkAct(a: LinkCore.Out) {
    if (retired) return
    mainHandler.post {
        try {
            if (retired) return@post
            when (a) {
                is LinkCore.Out.SendLp -> linkSendLp(a)
                is LinkCore.Out.Cut -> {
                    remLog(if (a.why == "medio_muerto" || a.why == "sin_respuesta") "WARN" else "INFO", "LINK", "Enlace ${a.mac}: ${linkCutTxt(a.why)}; se cortan sus dos papeles")
                    cutBothRoles(a.mac, a.why, true)
                }
                is LinkCore.Out.Connect -> linkConnect(a)
                else -> Unit
            }
        } catch (e: Throwable) { remLog("WARN", "LINK", "no se pudo ejecutar una decisión del enlace: ${e.javaClass.simpleName}") }
    }
}

/** El motivo de un corte que decidió la máquina, para el registro (lo lee el desarrollador en el diagnóstico). */
private fun linkCutTxt(why: String): String = when (why) {
    "medio_muerto" -> "medio muerto (dos preguntas sin respuesta y sin oír nada)"
    "sin_respuesta" -> "sin respuesta a la primera pregunta"
    "conexion" -> "el intento lleva ${LinkConf.T_CONNECT_MS / 1000} s sin conectar"
    "a_medias" -> "conectó y en ${LinkConf.T_SETUP_MS / 1000} s nadie terminó la puesta en marcha"
    "repetido" -> "ya hay otro enlace listo con ese contacto (se queda el que abrió el NEXO ID menor)"
    "tope" -> "tope de enlaces: hace sitio a quien tiene más prisa, o sobra y lleva callado"
    "cede" -> "intento sin prisa: cede el paso a un contacto con mensajes esperando"
    "suelta" -> "lo soltó la app"
    "identidad" -> "no probó ser de ese contacto y ese teléfono ya tiene otro enlace que sí lo probó"
    else -> why
}

/**
 * Paso 3: la máquina manda abrir un enlace de cliente con esa dirección. Es la ÚNICA llamada a conectar con la app abierta (antes:
 * connectToDevice desde nueve sitios de la app, el reintento del nativo y la bandeja). No lleva plazos ni reintentos: los lleva la
 * máquina (T_CONNECT, T_SETUP y la memoria de fallos); si aquí no arranca, ella lo nota porque el enlace no sale en las tablas.
 */
private fun NexoBlePlugin.linkConnect(a: LinkCore.Out.Connect) {
    val mac = a.mac
    val st = clientConnectionStates[mac]
    if (gattClients.containsKey(mac) && (st == BluetoothProfile.STATE_CONNECTING || st == BluetoothProfile.STATE_CONNECTED)) return
    val ctx = appCtx ?: return
    val adapter = (ctx.getSystemService(android.content.Context.BLUETOOTH_SERVICE) as? android.bluetooth.BluetoothManager)?.adapter ?: return
    if (!adapter.isEnabled) return
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S && !isGranted(ctx, android.Manifest.permission.BLUETOOTH_CONNECT)) return
    // el teléfono tal como lo dio el escaneo; si ya no está en la lista de vistos, se le pide a Android por su dirección (3264: en MAYÚSCULAS)
    val device = scannedDevices[mac] ?: try { formatMacForAndroid(mac)?.let { adapter.getRemoteDevice(it.uppercase()) } } catch (e: Exception) { null }
    if (device == null) { remLog("WARN", "LINK", "no se puede llamar a $mac: dirección no válida para Android"); return }
    // un resto de un enlace anterior a esa dirección que ya no está ni conectando ni conectado: se cierra antes de abrir el nuevo
    gattClients.remove(mac)?.let { old -> try { old.disconnect(); old.close() } catch (e: Exception) { } }
    val nx = if (LinkDial.esNx(a.nx)) a.nx else ""
    val gatt = try { connectLe(ctx, device, mac) } catch (e: SecurityException) { null }
    if (gatt == null) { remLog("WARN", "LINK", "no se pudo iniciar la conexión con $mac"); return }
    gattClients[mac] = gatt
    clientConnectionStates[mac] = BluetoothProfile.STATE_CONNECTING
    clientNotifOn.remove(mac); clientMtu.remove(mac)
    // de quién es el enlace, DESPUÉS de apuntarlo en las tablas (el repaso de las tablas borra lo de direcciones sin enlace)
    if (nx.isNotEmpty()) {
        if (linkDialNx.size > 64) linkDialNx.clear()
        linkDialNx[mac] = nx // las tablas dicen de quién es el enlace desde el primer momento (linkSyncNow)
        // con la app oculta o cerrada (paso 5) y algo suyo en la bandeja nativa: al quedar listo, lo pendiente sale ya por él (outboxDialed, 3271)
        if (appInBackground || closedMode) try { if (outBle().wanting().contains(nx)) { if (outDialNx.size > 64) outDialNx.clear(); outDialNx[mac] = nx } } catch (e: Throwable) { }
    } else linkDialNx.remove(mac)
    remLog("INFO", "LINK", "Llamando a ${nx.ifEmpty { "un NEXO sin identificar" }} ($mac)" + if (a.coded) " por largo alcance" else "")
    if (appInBackground || closedMode) try { OutboxWake.conecta(ctx, nx) } catch (e: Throwable) { } // 3280: despierto mientras conecta y escribe
    linkSyncSoon()
}

/** Firma de pareja con ese contacto (la del ✓✓), o null si aún no hay clave. */
// Diag. 3232: la clave del contacto o, si aún no lo es, la de un agregado de cerca en curso (NexoBlePlugin.addKeys). PORQUÉ: mientras dos
// teléfonos se agregan, uno ya firma y el otro contestaba sin firma → «no probó ser él» → enlace sin dueño → 2.º enlace MTU 23.
// Solo para CONTESTAR (y reconocer una pregunta firmada): mis PREGUNTAS van con la clave de contacto (linkSignAsk). PORQUÉ (reconecta.js
// S17): si quien pide agregar preguntaba firmado con la del agregado antes de que el otro tuviera la suya, el otro contestaba sin firma
// → «no probó ser él» al revés. Contestar firmado solo a quien ya firma no crea ese hueco.
// Seguridad 07-12: null SOLO = sin clave; con clave y firma imposible LANZA (LinkLp lo cuenta como firma mala al comprobar y como
// «sin firma» al preguntar). Antes un error salía como «sin clave» y la respuesta valía sin comprobarse.
private fun linkSign(nx: String, fields: String): String? = (ackKeys[nx] ?: NexoBlePlugin.addKeys.get(nx, android.os.SystemClock.elapsedRealtime()))?.let { ackTag(it, fields) }
private fun linkSignAsk(nx: String, fields: String): String? = ackKeys[nx]?.let { ackTag(it, fields) }

/** La pregunta `lp` sale por la cola de siempre, delante de todo lo encolado (WritePacing.urgentIndex). Si ya no hay enlace con esa
 *  dirección no se encola nada (la máquina lo sabrá con las tablas). */
private fun NexoBlePlugin.linkSendLp(a: LinkCore.Out.SendLp) {
    if (!gattClients.containsKey(a.mac) && !serverConnectedDevices.containsKey(a.mac)) return
    val json = LinkHost.lpJson(a, linkMe(), linkAwake()) { nx, f -> linkSignAsk(nx, f) }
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
 * nuestra pasa a la máquina. Paso 5: con la app cerrada es la misma máquina (`aw` va en falso: no hay app a la vista).
 */
internal fun NexoBlePlugin.linkLpRx(macNorm: String, source: String, json: String) {
    try {
        val me = linkMe()
        val keysLoaded = ackKeys.isNotEmpty()
        val reply = if (retired) LinkLp.read(json)?.let { if (it.ack) null else LinkLp.answer(it, me, false, keysLoaded) { nx, f -> linkSign(nx, f) } }
        else LinkHost.lpRx(if (source == "gatt_server") "s" else "c", macNorm, json, me, linkAwake(), keysLoaded, { nx, f -> linkSign(nx, f) }, linkNow())
        if (reply != null) { EnlaceHabla.pregunta(macNorm, linkNow()); sendChunkedOrSingle(macNorm, macNorm, reply, true) }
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

/** M9c: las medidas del Bluetooth para el diagnóstico (solo lee: no repasa ni cambia nada). */
internal fun NexoBlePlugin.getLinkStatsImpl(call: PluginCall) {
    val o = JSObject()
    for ((k, v) in LinkHost.statsMap(linkNow()) { linkWall(it) }) when (v) {
        is List<*> -> o.put(k, JSArray(v))
        is Map<*, *> -> { val m = JSObject(); for ((a, b) in v) m.put(a.toString(), if (b is List<*>) JSArray(b) else b); o.put(k, m) }
        else -> o.put(k, v)
    }
    // M1c / M9c (§5.7): escaneos de todo el proceso (en 30 s, máximo visto, por hora, negados por el cupo y quién arrancó)
    try {
        val sc = JSObject()
        for ((k, v) in ScanHub.shared.stats(System.currentTimeMillis())) if (v is Map<*, *>) { val m = JSObject(); for ((a, b) in v) m.put(a.toString(), b); sc.put(k, m) } else sc.put(k, v)
        sc.put("hoy", o.opt("escHoy")); sc.put("hoyMax", o.opt("escMax")) // F-92 C33: los de todo el día
        o.put("scan", sc)
    } catch (e: Throwable) { }
    // F-BTSINRED-c: día → [escaneos, minutos] buscando contactos sin internet con la app oculta o cerrada
    try { appCtx?.let { c -> val m = JSObject(); for ((d, v) in SinRedMedida.porDia(c)) m.put(d, JSArray(v)); o.put("sinRed", m) } } catch (e: Throwable) { }
    linkDiaSave() // los escaneos no pasan por LinkHost: se guardan con la lectura de cada minuto
    call.resolve(o)
}

/** La app sabe de quién es una dirección (por el saludo, el intercambio de claves o el código rotativo) y lo dice aquí. */
internal fun NexoBlePlugin.setLinkIdentityImpl(call: PluginCall) {
    val mac = call.getString("deviceId") ?: ""
    val nx = call.getString("nx") ?: ""
    if (mac.isNotEmpty() && nx.isNotEmpty()) LinkHost.identified(normalizeMac(mac), nx, linkNow())
    call.resolve()
}

/** P3 gemelo: la app recibió el «est» de un contacto (enlaces usados, tope, batería baja, internet prestado) y lo deja aquí para la bandeja sin la app. */
internal fun NexoBlePlugin.setPeerEstImpl(call: PluginCall) {
    val nx = call.getString("nx") ?: ""
    if (nx.isNotEmpty()) EstRegla.peers.put(nx, EstRegla.Est(call.getInt("l") ?: 0, call.getInt("L") ?: 0, call.getInt("b") ?: 0, call.getString("i") == "p"), System.currentTimeMillis())
    call.resolve()
}

// ── paso 3: la entrada única de la app (declarativa) ──

/**
 * La app manda su lista ENTERA de deseos cada vez que cambia: `wants` = [{ nx, prio, why, manual, alive }] (`nx` = contacto o
 * «a:<dirección>» para una conexión de paso; `prio` 0–4 como LinkCap; `manual` y `alive` = la hora del gesto del usuario / de la
 * última vez que se le oyó por otro camino, 0 si no; `carga` y `eq`, solo en las de paso: LinkDial.WantIn) y `addOpenUntil` = hasta cuándo está «Agregar» abierto (hora de pared, 0 = no).
 */
internal fun NexoBlePlugin.setLinkWantsImpl(call: PluginCall) {
    val now = linkNow()
    jsBeatAt = now
    val list = ArrayList<LinkDial.WantIn>()
    try {
        val arr = call.getArray("wants")
        if (arr != null) for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            list.add(LinkDial.WantIn(o.optString("nx"), o.optInt("prio"), o.optString("why"), o.optLong("manual"), o.optLong("alive"), o.optBoolean("carga"), o.optString("eq")))
        }
    } catch (e: Throwable) { }
    // «Agregar» abierto hasta: de hora de pared al reloj de la máquina
    val until = call.getLong("addOpenUntil") ?: 0L
    val untilM = if (until > 0L) now + (until - System.currentTimeMillis()) else 0L
    if (!closedMode) try { if (linkSinkOwner !== this) attachLinkSink(); LinkHost.setWants("app", list, now, untilM) } catch (e: Throwable) { remLog("WARN", "LINK", "deseos de enlace: ${e.javaClass.simpleName}") }
    call.resolve(JSObject().put("wants", list.size))
}

/** La app suelta a un contacto (o una conexión de paso «a:<dirección>»): se cortan sus enlaces y no se le llama en un rato. No es un fallo. */
internal fun NexoBlePlugin.dropLinkImpl(call: PluginCall) {
    val nx = call.getString("nx") ?: ""
    val why = call.getString("why") ?: ""
    if (nx.isNotEmpty() && !closedMode) try { LinkHost.drop(nx, why, linkNow()) } catch (e: Throwable) { }
    call.resolve()
}

/** La app reconoció en el escaneo a un contacto (por su código rotativo) en esa dirección: la máquina lo apunta como visto (cerca). */
internal fun NexoBlePlugin.linkSeenImpl(call: PluginCall) {
    val mac = call.getString("deviceId") ?: ""
    val nx = call.getString("nx") ?: ""
    val rssi = call.getInt("rssi") ?: 0
    val coded = call.getBoolean("coded") ?: false
    if (mac.isNotEmpty() && nx.isNotEmpty() && !closedMode) try { LinkHost.seen(nx, normalizeMac(mac), rssi, coded, linkNow()) } catch (e: Throwable) { }
    call.resolve()
}

/** La bandeja nativa como un deseo más: los contactos con algo pendiente suyo y sin enlace listo (vacío con la app a la vista). */
internal fun NexoBlePlugin.linkTrayWants(nxs: Set<String>, cerca: Set<String> = emptySet()) {
    if (retired) return
    val sig = nxs.sorted().joinToString(",") { if (it in cerca) "$it~" else it }
    if (sig == linkTraySig) return
    linkTraySig = sig
    try {
        if (linkSinkOwner !== this) attachLinkSink()
        LinkHost.setWants("tray", nxs.map { if (it in cerca) LinkDial.WantIn(it, LinkCap.CERCA, "sin internet") else LinkDial.WantIn(it, LinkCap.PENDIENTE, "bandeja") }, linkNow())
    } catch (e: Throwable) { }
}
