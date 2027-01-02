package com.nexo.ble

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.util.Log
import java.io.File

/**
 * 3192 (#87, dueño 17-11 «Ok» a guardar cifrada la configuración): la escucha de internet (NetBg) es UNA por proceso y vive aquí, no en
 * el plugin: así puede arrancar SIN la app (proceso nuevo, sin WebView ni plugin) desde lo que la app dejó guardado y cifrado
 * (NetBgSaved): al volver NEXO sola (3189: reinicio, actualización, alarma de vigilancia), con un toque FCM o cuando Android reinicia el
 * servicio. Antes, en un proceso así el servicio estaba en marcha pero no recibía nada por internet ni avisaba.
 *
 * Relevo con la app (comprobado en NetBgSinAppTest con la misma NetBg):
 *  - La app (NexoBlePlugin.netBg) usa ESTA misma instancia: nunca hay dos escuchando. Al cargar el plugin (load) se suelta el WifiLock
 *    de aquí (appTookOver); la app para la escucha al ponerse a la vista (handleOnResume) y la vuelve a arrancar al ocultarse, como
 *    siempre. Lo recibido sin la app queda en la misma NetBg (keepForApp) y la app lo recoge con netBgDrain.
 *  - Lo que la escucha oye va a la app si su plugin vive (live u orphan: sus reglas de chat abierto, su despertar), y si no, aquí, con
 *    las MISMAS reglas y textos que la app cerrada con el proceso vivo (notifyMessage, requestNotify, nombres de contactos y grupos).
 * Registro nativo (el del diagnóstico, sin datos sensibles): «Internet sin la app: escuchando N contacto(s) en M relé(s) (tras <motivo>)»
 * y, si no se puede, por qué (sin configuración guardada, de otra cuenta, no se pudo leer o arrancar: solo el tipo de error).
 */
object NetBgHome {
    // Extra del intent a BleService del toque FCM (para el motivo en el registro)
    const val EXTRA_FCM = "nexo_netbg_fcm"
    private const val TAG = "NEXO_NET"
    private const val RX_WAKE_MS = 15000L // como NexoBlePlugin.rxWake

    @Volatile private var shared: NetBg? = null
    // La escucha corre sin la app (la arrancó startWithoutApp) y con el WifiLock de aquí
    private val relevo = RelevoNet(this) { host() != null } // F-155
    private var withoutApp: Boolean get() = relevo.sinApp; set(v) { relevo.sinApp = v }
    private val writer = NetBgSaved.Writer()
    @Volatile private var saveFailLogged = false
    @Volatile private var atRest: AtRestStore? = null; private val almacen = Any()
    private var rxDespierto: RxDespierto? = null
    @Volatile private var groups: Pair<Long, Map<String, String>>? = null
    // El mismo «no se puede» seguido (el toque FCM y el servicio que arranca lo intentan los dos) va una sola vez al registro
    private var lastNo: Pair<String, Long>? = null
    private fun logNo(ctx: Context, msg: String) {
        val now = System.currentTimeMillis(); val l = lastNo
        if (l != null && l.first == msg && now - l.second < 60_000) return
        lastNo = msg to now
        log(ctx, msg, "WARN")
    }

    fun peek(): NetBg? = shared
    /** F-213: la escucha no tiene nada que mandar ya (parada: lo lleva la app). En llamada no se acorta nada. */
    internal fun quieto(): Boolean = !BleService.inCall && shared?.let { !it.running || it.quieto() } != false
    // 06-12 (hallazgo 3): los puentes sin la app (GwServe) que esperan a que vuelva internet tras un cambio de red (débiles: uno por servicio)
    private val gwSinks = java.util.concurrent.CopyOnWriteArrayList<java.lang.ref.WeakReference<GwServe>>()
    fun gwListen(g: GwServe) { gwSinks.removeAll { it.get() == null }; gwSinks.add(java.lang.ref.WeakReference(g)) }
    private fun relayOpened() { gwSinks.forEach { w -> try { w.get()?.netChanged() } catch (e: Throwable) { } } }
    fun get(ctx: Context): NetBg = shared ?: synchronized(this) { shared ?: create(ctx.applicationContext ?: ctx).also { shared = it } }

    // El plugin que vive en este proceso (la app abierta o en segundo plano; o cerrada con el proceso vivo, ronda 2758)
    private fun host(): NexoBlePlugin? = NexoBlePlugin.live ?: NexoBlePlugin.orphan

    private val largos = AvisoTrozos() // D-8b: textos que llegan en trozos por internet, para su aviso
    private fun viejas(app: Context) { // F-176
        val p = app.getSharedPreferences(MsgNotifier.PREFS, Context.MODE_PRIVATE)
        NetBgViejas.lee = { p.getString("req_viejas", "") ?: "" }; NetBgViejas.guarda = { p.edit().putString("req_viejas", it).apply() }
    }
    private fun create(app: Context): NetBg = loadTor(app).also { viejas(app) }.also { loadMuted(app) }.also { medida(app) }.also { NetBgFichaHome.prepara(app) }.let { NetBg({ nx, name, msgId, isCall, group, video -> avisa(app, nx, name, msgId, isCall, group, video, "") }, { log(app, it) }, { nx, offer ->
        // 3087: el que llama colgó (sobre con ce, por internet) → deja de sonar ya
        if (MsgNotifier.get(app).cancelCallFor(nx, offer)) log(app, "$nx colgó: la llamada deja de sonar")
    }, { req -> requestNotify(app, req) }, { ts -> NetBgSaved.callTooOld(ts, System.currentTimeMillis()) },
        { json -> saveOutbox(app, json) }, { url, token -> wakePost(app, url, token) }, { reportNoInternet(app); NetDatosHome.sospecha(app, "ningún relé abre o un mensaje no sale") },
        { id, json -> saveBlob(app, id, json) }).also { oidoDisco(app, it); watchNet(app, it); it.escucha.alCambiar = ::escuchaCambio; it.escucha.alGuardar = ::escuchaGuardo; it.escucha.alTocar = ::escuchaToca; it.onRelayOpen = { relayOpened() }; it.sellada = { yo, s, pon -> AvisoLector.sellada(app, yo, s, pon) }; it.onSobre = { nx, name, id, g, v, p -> avisa(app, nx, name, id, false, g, v, p) }; it.onParte = { nx, p -> largos.llega(nx, p)?.let { e -> AvisoLector.largo(app, nx, e.msgId, e.grupo, true) { e.paquete } } }; it.spool = NetChunkSpool(java.io.File(app.filesDir, "nexo_netbg_chunks")); it.keep = NetForApp(java.io.File(app.filesDir, NetForApp.FILE)); bigFiles(app, it) } } // 3336; 03-12 keep
    // p = el sobre (D-8: su texto, si se puede abrir, va en el aviso)
    private fun avisa(app: Context, nx: String, name: String, msgId: String, isCall: Boolean, group: String, video: Boolean, p: String) {
        val h = host()
        if (h != null) h.netBgOnMessage(nx, name, msgId, isCall, group, video, BgInbox.paqueteDe(p))
        else {
            rxWake(app, isCall) // como la app en segundo plano (ronda 2774): despierto para avisar antes de que el teléfono vuelva a dormir (15 s como mucho: F-213)
            notifyMessage(app, nx, name, msgId, isCall, group, video, false, paquete = BgInbox.paqueteDe(p)) { groupName(app, it) } // sin la app no hay chat abierto
        }
    }
    /** F-226: hasta dónde oyó cada relé, en disco (cifrado). Si es de otra cuenta, no vale; pasando la cuenta a otro teléfono no se escribe. */
    private fun oidoDisco(app: Context, bg: NetBg) {
        bg.oido.guarda = { t -> val p = host(); if (p?.moveFrozen != true) save(app) { (p?.atRest() ?: store(app)).write(NetBgSaved.OIDO_FILE, t); true } }
        try { val st = host()?.atRest() ?: store(app); NetBgOido.deDisco(st.read(NetBgSaved.OIDO_FILE))?.takeIf { NetBgSaved.sameAccount(it.me, NetBgSaved.accountIdOf(st.read(RestartPolicy.NEXO_ID_FILE))) }?.let { bg.oido.retoma(it) } } catch (e: Throwable) { }
    }
    /** F-85 paso 1: lo medido (relés y red) se guarda para el día; solo nombres de relé y números. */
    private fun medida(app: Context) {
        val f = File(app.filesDir, "nexo_medida_red.json"); val t = File(app.filesDir, "nexo_medida_red.tmp")
        try { if (f.exists() && f.length() < 1_000_000) MedidaRed.carga(f.readText()) } catch (e: Throwable) { }
        MedidaRed.guarda = { x -> synchronized(t) { t.writeText(x); t.renameTo(f) } }
        val c = File(app.filesDir, "nexo_diag_cuenta.json"); val ct = File(app.filesDir, "nexo_diag_cuenta.tmp") // F-226
        CuentaRed.shared.conDisco(android.os.Process.getStartElapsedRealtime(), try { if (c.exists() && c.length() < 1_000_000) c.readText() else null } catch (e: Throwable) { null }) { x -> ct.writeText(x); ct.renameTo(c) }
        LibroRedHome.arranca(app); CuentaRed.shared.alEscribir = { LibroRedHome.vuelta() }
    }
    private fun loadTor(app: Context) = TorRoute.load(app.filesDir) // 13A: «Usar Tor siempre» guardado (la escucha sale por Tor o espera)

    // 3270 (COLA 27 sin la app; como PluginLan.reportNoInternetImpl con la app): el Wi-Fi no da internet → se le dice a Android para que
    // lo compruebe y pase a datos móviles. Solo con Wi-Fi como red activa; la escucha ya lo frena a una vez por minuto.
    private fun reportNoInternet(ctx: Context) {
        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val net = cm.activeNetwork ?: return
            val caps = cm.getNetworkCapabilities(net) ?: return
            if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return
            cm.reportNetworkConnectivity(net, false)
        } catch (e: Throwable) { log(ctx, "Internet en segundo plano: no se pudo avisar del Wi-Fi sin internet (${e.javaClass.simpleName})", "WARN") }
    }

    // ===== 3268 (PRIORIDAD 1, fase 3; COLA 29): bandeja de salida =====
    // Se guarda cifrada en reposo cada vez que cambia (algo salió, llegó su ✓✓, la app dio otra lista): así sigue saliendo aunque
    // Android mate el proceso y NEXO vuelva sola. Con la app viva en el proceso, con SU almacén (el mismo cerrojo que sus archivos).
    // Pasando la cuenta a otro teléfono no se escribe nada (moveFrozen, como la configuración).
    private val outLock = Any()
    internal fun saveOutbox(ctx: Context, json: String) {
        val p = host()
        if (p != null && p.moveFrozen) return
        save(ctx) { synchronized(outLock) { NetBgSaved.saveOut(p?.atRest() ?: store(ctx), writer, json) } }
        shared?.outbox?.let { OutboxWake.revisa(it) } // F-213
        AvisoBotonesHome.cambiaBandeja(ctx) // F-233
    }

    // 3281: los trozos de un archivo de la bandeja (ya cifrados y firmados por la app), cifrados en reposo como la lista; json null = borrar
    internal fun saveBlob(ctx: Context, id: String, json: String?) {
        val p = host()
        if (p != null && p.moveFrozen) return
        save(ctx) {
            synchronized(outLock) {
                val st = p?.atRest() ?: store(ctx); val name = NetBgSaved.blobFile(id)
                if (json == null) { st.delete(name); shared?.outbox?.spool?.delete(id); true } else { st.write(name, json); true }
            }
        }
    }
    // F-36: los archivos de más de 1 MB: sus trozos en disco (cifrados en reposo), solo por internet sin medir y con batería, y despierto con tope
    private fun bigFiles(app: Context, bg: NetBg) {
        fun st() = host()?.atRest() ?: store(app)
        val sp = BigSpool(object : BigSpool.Disk {
            override fun write(name: String, text: String) { if (host()?.moveFrozen == true) throw IllegalStateException("pasando la cuenta"); st().write(name, text) }
            override fun read(name: String): String? = st().read(name)
            override fun delete(name: String) { st().delete(name) }
            override fun names(prefix: String): List<String> = (app.filesDir.list() ?: emptyArray()).filter { it.startsWith(prefix) }.map { AtRestStore.tmpBase(it) ?: it }.distinct()
        })
        bg.outbox.spool = sp
        bg.outbox.sinRed = { salida.sinInternet(android.os.SystemClock.elapsedRealtime()) } // F-BTSINRED-c
        bg.outbox.bigOk = { relayPowerOk(app) && unmetered(app) }
        bg.onBigStep = { if (sp.awake(System.currentTimeMillis())) rxWake(app) }
    }
    /** ¿El internet de ahora no se mide? Lo dice Android (un Wi-Fi que es el punto de acceso de otro teléfono sí se mide); sin saberlo, se espera. */
    private fun unmetered(ctx: Context): Boolean = !NetDatosHome.activo() && try { // F-86: con el Wi-Fi sin internet lo grande saldría por datos
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
        caps != null && (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) ||
            (android.os.Build.VERSION.SDK_INT >= 30 && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_TEMPORARILY_NOT_METERED)))
    } catch (e: Throwable) { false }

    /** Trozos guardados que ya no son de nada de la bandeja (el proceso murió entre un paso y otro): fuera. */
    internal fun sweepBlobs(ctx: Context, keepIds: Set<String>) {
        val keep = keepIds.map { NetBgSaved.blobFile(it) }.toSet()
        val keepBig = (keepIds + (shared?.outbox?.spool?.arriving(System.currentTimeMillis()) ?: emptySet())).map { BigSpool.prefix(it) } // F-36
        save(ctx) {
            synchronized(outLock) {
                var n = 0
                try { (ctx.filesDir.listFiles() ?: emptyArray()).forEach { f -> if (f.isFile && f.name.startsWith(NetBgSaved.BLOB_PREFIX) && (AtRestStore.tmpBase(f.name) ?: f.name) !in keep && keepBig.none { p -> f.name.startsWith(p) } && f.delete()) n++ } } catch (e: Throwable) { }
                n > 0
            }
        }
    }

    // El «toque» que despierta al otro teléfono tras subir un mensaje de la bandeja: lo MISMO que hace la app (wake_post.js): un POST
    // con solo el token del otro (nunca el contenido) al enviador. En un hilo aparte (no se frena la escucha); si no sale, lo repite ToqueRepite.
    // Auditoría 23-11 (S-D5): solo a NUESTRO enviador (host fijo, TorRoute.WAKE_HOST) y sin seguir redirecciones (antes cualquier
    // https y HttpURLConnection seguía las redirecciones). Decisión 13A: con «Usar Tor siempre», por Tor; si Tor aún no está, espera
    // (como mucho 2 min) y si no llega, el toque no sale: nunca directo.
    private fun wakePost(ctx: Context, url: String, token: String) {
        if (!TorRoute.wakeUrlOk(url) || !url.startsWith("https://") || token.length < 20) { if (url.isNotEmpty()) log(ctx, "Bandeja de salida: toque a una dirección que no es la del enviador: no sale", "WARN"); return }
        Thread({
            try {
                if (TorRoute.always) torEnsureForBg(ctx) { log(ctx, it) }
                val via = TorRoute.awaitRoute(120000).getOrElse { log(ctx, "Bandeja de salida: el toque espera a Tor (Usar Tor siempre) y Tor no llegó: no sale", "WARN"); shared?.toqueFin(token, 0); return@Thread }
                val code = TorRoute.post(url, org.json.JSONObject().put("to", token).toString(), 10000 + (if (via != null) 20000 else 0), via)
                log(ctx, "Bandeja de salida: toque al otro teléfono" + (if (via != null) " (por Tor)" else "") + ": el enviador contestó $code")
                shared?.toqueFin(token, code)
            } catch (e: Throwable) {
                log(ctx, "Bandeja de salida: el toque no salió (${e.javaClass.simpleName}); se repite", "WARN"); shared?.toqueFin(token, 0)
            }
        }, "nexo-toque").apply { isDaemon = true }.start()
    }

    // 3204 (dueño 17-11 «Ok» a 2 conexiones con datos móviles; parte nativa de la 3193): la escucha ve ELLA el tipo de la red por defecto
    // (también sin la app, cuando no hay plugin que avise): con datos móviles escucha solo 2 relés (NetBg.listenPlan). Se mira ya (para
    // que la primera vuelta no abra todos para soltarlos enseguida) y se sigue con el aviso de Android de cambio de red por defecto (el
    // mismo tipo que NetChange da a la app). Una por proceso, como la escucha. Si no se puede, NetBg escucha todos, como siempre.
    private var netCb: ConnectivityManager.NetworkCallback? = null
    private fun netType(caps: NetworkCapabilities?): String = if (caps == null) "none" else NetChange.typeOf(
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI), caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR),
        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET), caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN), NetDatosHome.esSat(caps))
    /** F-BTSINRED-b: lo último que dijo Android de la red por defecto, con su VALIDATED (Wi-Fi sin salida = sin internet). */
    internal val salida = NetChange.Salida()
    private val apuntando = Any()
    private fun apunta(ctx: Context, bg: NetBg, lee: () -> NetworkCapabilities?) {
        synchronized(apuntando) { // de dos hilos, gana lo de ahora: la red se lee aquí dentro
            val caps = lee()
            val datos = NetDatosHome.activo() // F-86: Wi-Fi sin internet y lo de internet por datos móviles
            val t = if (NetDatosHome.cortada()) "none" else if (datos) "cell" else netType(caps) // F-146: bloqueada para la app = sin red
            salida.nota(t, datos || caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true, android.os.SystemClock.elapsedRealtime())
            bg.setNet(t)
        }
        sinRedAviso(ctx)
    }
    // F-BTSINRED-c: al quedarse sin internet, un repaso de la búsqueda por Bluetooth (NetChange.Aviso). Si el teléfono se duerme antes de
    // cumplirse el margen del Wi-Fi sin salida, lo hace la alarma de vigilancia (~15 min).
    private val aviso = NetChange.Aviso(); private val vuelve = OutboxRitmo.Vuelve()
    private fun sinRedAviso(ctx: Context) {
        when (aviso.toca(salida.sinInternet(android.os.SystemClock.elapsedRealtime()), salida.enDuda())) {
            NetChange.Aviso.YA -> aviso.dado(OutboxWake.fired(ctx))
            NetChange.Aviso.ESPERA -> android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ aviso.vencio(); sinRedAviso(ctx) }, NetChange.MARGEN_MS + 500L)
        }
    }
    /** F-86: lo de internet pasó a los datos móviles o volvió al Wi-Fi: la escucha se reabre por ahí. */
    internal fun redDatos(ctx: Context) {
        val bg = shared ?: return
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        apunta(ctx, bg) { cm.activeNetwork?.let { cm.getNetworkCapabilities(it) } }
        bg.reabre(NetDatosHome.solapa())
    }
    /** F-146: Android bloqueó la red para la app, o la soltó: al soltarla, los relés se reabren ya (setNet) y sale lo pendiente. */
    internal fun redUso(ctx: Context, ms: Long) {
        val bg = shared ?: return
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        var caps: NetworkCapabilities? = null
        apunta(ctx, bg) { caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }; caps }
        if (!NetDatosHome.cortada()) NetBgVida.trasCorte(bg, ms)
        if (caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true) bg.outboxKick("la red vuelve a estar libre")
    }
    @Synchronized private fun watchNet(ctx: Context, bg: NetBg) {
        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            apunta(ctx, bg) { cm.activeNetwork?.let { cm.getNetworkCapabilities(it) } }
            NetDatosHome.vigila(ctx)
            if (netCb != null) return
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                    NetDatosHome.aviso(network, caps); apunta(ctx, bg) { caps } // F-88: primero, ¿sigue por datos?
                    // F6 r1: internet de verdad (validado por Android), no solo «conectado»: lo pendiente sale ya, con la app cerrada
                    val ya = vuelve.valida(network.toString(), caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)); if (ya) bg.outboxKick("internet validado") // F-280
                    BuscaHome.red(network.toString(), ya) // dueño 2-01: la búsqueda, con el mismo aviso
                }
                // Al cambiar de red Android puede dar por perdida la vieja DESPUÉS de dar la nueva: «sin red» solo si de verdad no hay
                override fun onLost(network: Network) { try { if (cm.activeNetwork == null) { vuelve.fuera(); apunta(ctx, bg) { null }; BuscaHome.red(null, false) } } catch (e: Exception) { } }
            }
            cm.registerDefaultNetworkCallback(cb)
            netCb = cb
        } catch (e: Throwable) { log(ctx, "Internet en segundo plano: sin aviso del tipo de red (${e.javaClass.simpleName}): escucho todos los relés", "WARN") }
    }

    // Al registro nativo (el MISMO archivo que lee el diagnóstico, compartido con el plugin) y a logcat
    internal fun log(ctx: Context, msg: String, level: String = "INFO") {
        Log.i(TAG, msg)
        try {
            val l = NexoBlePlugin.nativeLogShared ?: synchronized(NexoBlePlugin::class.java) {
                NexoBlePlugin.nativeLogShared ?: NativeLog(File(ctx.filesDir, NexoBlePlugin.NATIVE_LOG_FILE)).also { NexoBlePlugin.nativeLogShared = it }
            }
            l.add(level, "NET", msg)
        } catch (e: Throwable) { }
    }

    // ===== Aviso de un sobre con un mensaje nuevo (antes dentro de NexoBlePlugin.netBg: las mismas reglas con y sin la app) =====
    // silent = su chat está abierto en un parpadeo a segundo plano (3172, lo decide la app viva); sin la app, false.
    // 3254: how = por dónde llegó (para el registro): «por internet» o «por Bluetooth sin la app» (BleSinApp)
    fun notifyMessage(ctx: Context, nx: String, name: String, msgId: String, isCall: Boolean, group: String, video: Boolean, silent: Boolean,
                      how: String = "por internet", paquete: String = "", dudoso: Boolean = false, repaso: Boolean = false, groupName: (String) -> String?) {
        // SEG-5 (07-12): sin quién ni grupo (sobre de grupo sin firma de su etiqueta, NetBg.onGrpEvent): el aviso que no promete nada
        if (nx.isEmpty() && group.isEmpty() && !isCall) {
            if (silent) return
            log(ctx, "sobre de grupo sin firma de su etiqueta (msgId $msgId): aviso genérico " + (MsgNotifier.get(ctx).maybeNew() ?: "puesto"))
            return
        }
        // Bloqueo (dueño 24-11): de un contacto bloqueado, fuera de un grupo, ni aviso ni llamada (la app tampoco lo guarda)
        MutedChats.ensureLoaded({ store(ctx).read(MutedChats.FILE) })
        if (MutedChats.ignores(nx, group) || (group.isEmpty() && MutedChats.deEntonces(nx, msgId))) { log(ctx, "sobre de $nx (msgId $msgId): contacto bloqueado o eliminado: sin aviso"); return }
        val seen = !isCall && !repaso && SeenMsgs.has(ctx, msgId, nx) // repaso (F-200): el aviso que se calló en el parpadeo; que la app ya lo guardara no lo quita
        if (group.isNotEmpty() && !isCall && !seen && !silent && MsgNotifier.get(ctx).callaOculto(group, nx, msgId)) return // D-11: aunque no se sepa su nombre
        val gname = if (isCall || seen || silent) null else groupName(group)
        // 3219: chat o grupo silenciado (la lista la da la app; sin la app, la de lo guardado)
        if (!isCall) MutedChats.ensureLoaded({ store(ctx).read(MutedChats.FILE) })
        val muted = !isCall && !seen && !silent && MutedChats.silences(false, nx, group, gname != null)
        when (NetBgSaved.notice(isCall, seen, silent, gname != null, muted)) {
            // #130b (dueño 31-10): una oferta de llamada/videollamada que llega por internet con la app en segundo plano o
            // congelada tiene que salir a PANTALLA COMPLETA (enciende el teléfono, Contestar/Rechazar), como la 1-a-1 por
            // Bluetooth y como las llamadas de grupo. Antes salía como «mensaje nuevo» porque NetBg solo miraba el msgId.
            NetBgSaved.Notice.CALL -> {
                log(ctx, "oferta de llamada de $nx por internet (msgId $msgId): pantalla de llamada")
                MsgNotifier.get(ctx).incomingCall(nx, name, video, msgId) // 3089: «Videollamada entrante» si lo es
            }
            // 3008: reenvío de un mensaje que este teléfono ya tiene → sin «Mensaje nuevo» (la ✓✓ sí se devuelve, para que el otro pare)
            NetBgSaved.Notice.OLD -> log(ctx, "sobre de $nx (msgId $msgId): ese mensaje ya estaba en el teléfono (reenvío): sin aviso").also {
                if (paquete.isNotEmpty()) AvisoLector.largo(ctx, nx, msgId, group, true) { paquete } } // D-8b: su aviso pudo salir con un trozo por otro camino
            NetBgSaved.Notice.OPEN_CHAT -> log(ctx, "sobre de $nx (msgId $msgId): su chat está abierto (parpadeo a segundo plano): sin aviso")
            NetBgSaved.Notice.MUTED -> { log(ctx, "sobre de $nx (msgId $msgId): chat silenciado: sin aviso"); AvisoLector.mencion(ctx, nx, msgId, group) { paquete } } // D-1
            // 3076: un mensaje de GRUPO avisa en el grupo, con su nombre y quién lo manda (como por Bluetooth: notifyMessage)
            NetBgSaved.Notice.GROUP -> {
                log(ctx, "sobre de $nx (msgId $msgId): aviso de mensaje nuevo $how (grupo $group)")
                AvisoLector.conTexto(ctx, nx, msgId, paquete, group) { MsgNotifier.get(ctx).message(group, gname!!, msgId, MutedChats.firma(nx, name) + it.ifEmpty { NativeLang.t(ctx, "msg_new") }, if (repaso) AvisoBotones.Viene.REPASO else AvisoBotones.Viene.TELEFONO, nx, dudoso, group) } // D-8b
            }
            NetBgSaved.Notice.CHAT -> {
                log(ctx, "sobre de $nx (msgId $msgId): aviso de mensaje nuevo $how")
                AvisoLector.conTexto(ctx, nx, msgId, paquete) { MsgNotifier.get(ctx).message(if (dudoso && peek()?.nameOf(nx) == null) "nexo_jump" else nx, name, msgId, it, if (repaso) AvisoBotones.Viene.REPASO else AvisoBotones.Viene.TELEFONO, nx, dudoso, group) } // D-8
            }
        }
    }

    // 3190 (dueño 17-11: «hay que poner esa notificación: hay un contacto que te quiere agregar»): NetBg oyó una solicitud de contacto en
    // mi buzón con la app en segundo plano o cerrada → aviso del teléfono («Ana (NX…) quiere agregarte en NEXO»), con freno anti-spam
    // (ReqNotifyPolicy: 1 por remitente cada 24 h, 3 por hora; el resto, en un aviso agrupado y callado). El freno se guarda en las
    // preferencias (sobrevive a un reinicio del proceso). Con la app a la vista no: ahí basta el aviso de dentro de la app. La
    // solicitud la guarda la app en «Solicitudes para ti» al abrirse (NetBg se la pasa con netBgDrain). Al registro: el NEXO ID, no el contenido.
    // 3192: movido tal cual desde PluginBackground.requestNotify (solo necesita Context: también sin la app).
    private const val PREF_REQ_NOTIFY = "req_notify_state"
    fun requestNotify(ctx: Context, req: NetBg.Req) {
        val lv = NexoBlePlugin.live
        // F-197: oída con la app recién vuelta: que la recoja ya; si sigue congelada, avisa el teléfono
        if (lv != null && !lv.closedMode && lv.relevoOyo { avisaSolicitud(ctx, req) }) return
        if (lv != null && !lv.appInBackground && !lv.closedMode) { log(ctx, "Solicitud de ${req.quien}: la app está a la vista: sin aviso del teléfono"); return }
        avisaSolicitud(ctx, req)
    }
    private fun avisaSolicitud(ctx: Context, req: NetBg.Req) {
        if (MsgNotifier.get(ctx).callaOculto(req.from, req.from)) return // D-11: ni aviso, ni cuenta en el agrupado, ni su ID en el registro
        val now = System.currentTimeMillis()
        val (verdict, grouped) = synchronized(ReqNotifyPolicy) {
            val prefs = ctx.getSharedPreferences(MsgNotifier.PREFS, Context.MODE_PRIVATE)
            val st = ReqNotifyPolicy.State.fromJson(prefs.getString(PREF_REQ_NOTIFY, null))
            val v = ReqNotifyPolicy.decide(st, req.from, now)
            prefs.edit().putString(PREF_REQ_NOTIFY, st.toJson()).apply()
            v to st.groupN
        }
        val what = if (req.kind == "acc" || req.kind == "ya") "aceptación" else if (req.kind == "inv") "aceptó mi enlace" else "solicitud"
        when (verdict) {
            ReqNotifyPolicy.Verdict.NOTIFY -> {
                val ok = MsgNotifier.get(ctx).contactRequest(req.from, ReqNotifyPolicy.body(NativeLang.get(ctx), req.name, req.from, req.kind == "acc", req.twin, req.kind))
                log(ctx, "Solicitud de ${req.quien} ($what${if (req.twin.isNotEmpty()) ", nombre de otro contacto" else ""}): " + if (ok) "aviso puesto" else "sin aviso (notificaciones desactivadas)")
            }
            ReqNotifyPolicy.Verdict.GROUP -> {
                MsgNotifier.get(ctx).contactRequestsGrouped(ReqNotifyPolicy.groupBody(NativeLang.get(ctx), grouped))
                log(ctx, "Solicitud de ${req.quien} ($what): frenado (tope de ${ReqNotifyPolicy.MAX_PER_WINDOW} por hora): va en el aviso agrupado ($grouped)")
            }
            ReqNotifyPolicy.Verdict.SAME_SENDER -> log(ctx, "Solicitud de ${req.quien} ($what): frenado (ya hubo aviso suyo en las últimas 24 h)")
        }
    }

    /** F-28: «Rechazar» en el aviso: el que llama lo sabe ya, aunque la app esté cerrada o congelada (viva, manda además su señal cifrada). */
    fun rejectCall(tap: CallTap) = Thread {
        try { CallReject.send(tap.from, tap.offer) { nx, f -> NexoBlePlugin.ackKeys[nx]?.let { NexoBlePlugin.ackTag(it, f) } } } catch (e: Throwable) { Log.w("NetBgHome", "rechazo sin salir por el enlace (${e.javaClass.simpleName})") }
        try { if (tap.offer.isNotEmpty()) CallReject.insist { peek()?.rejectCall(tap.from, tap.offer) == true } } catch (e: Throwable) { Log.w("NetBgHome", "rechazo sin salir por internet (${e.javaClass.simpleName})") }
    }.start()

    // ===== Guardar (lo llama la app: netBgConfigImpl / setAckKeysImpl, con SU AtRestStore: el mismo cerrojo que su migración) =====
    fun saveConfig(ctx: Context, st: AtRestStore, cfg: NetBgSaved.Config) = save(ctx) { NetBgSaved.saveConfig(st, writer, cfg) }
    fun saveAck(ctx: Context, st: AtRestStore, keys: Map<String, ByteArray>, desde: Map<String, Long>, miembros: Map<String, SobreOculto.Miembro>, retos: Set<String>) = save(ctx) { NetBgSaved.saveAck(st, writer, keys, desde, miembros, retos) }
    fun saveMute(ctx: Context, st: AtRestStore, m: Map<String, Long>) = save(ctx) { MutedChats.segura && MutedChats.save(st, writer, m) } // 3219; F-196: sin haber podido leerla, no se escribe encima
    fun saveAviso(ctx: Context, st: AtRestStore, a: AvisoTexto.Ajuste): Boolean { var ok = false; save(ctx) { val n = AvisoTexto.save(st, writer, a); ok = true; n }; return ok } // F-72
    /** Bloqueo (dueño 24-11): el servicio sin la app (BleSinApp) lee los silenciados y bloqueados guardados antes de clasificar lo que llega. */
    fun loadMuted(ctx: Context) { loadAck(ctx); try { MutedChats.ensureLoaded({ store(ctx).read(MutedChats.FILE) }) } catch (e: Throwable) { }; AvisoBotonesHome.mudosPendientes(ctx) }
    fun loadAviso(ctx: Context) { try { AvisoTexto.ensureLoaded { store(ctx).read(AvisoTexto.FILE) } } catch (e: Throwable) { } }
    fun loadAck(ctx: Context) { try { SobreOculto.asegura { store(ctx).read(NetBgSaved.ACK_FILE) } } catch (e: Throwable) { } }
    /** D-8: lo guardado por la app, para AvisoLector (solo lectura). */
    fun lee(ctx: Context, name: String): String? = store(ctx).read(name)
    private fun save(ctx: Context, op: () -> Boolean) {
        try { op() } catch (e: Throwable) {
            // Sin datos: solo el tipo de error, y una vez por proceso (la app la manda cada vez que se oculta)
            if (!saveFailLogged) { saveFailLogged = true; log(ctx, "Internet sin la app: no se pudo guardar la configuración (${e.javaClass.simpleName})", "WARN") }
        }
    }

    // Lo de NEXO de este proceso, cifrado en reposo con la clave que ya creó la app (AtRestKey, sin crear otra). Solo se lee.
    // F-154: con cerrojo propio, no el de NetBgHome: quien lee con otro cerrojo puesto no espera a que se cree o arranque la escucha
    private fun store(ctx: Context): AtRestStore = atRest ?: synchronized(almacen) { atRest ?: AtRestKey.store(ctx).also { atRest = it } } // S5: fábrica única

    // ===== Sin la app =====
    /** ¿Hace falta intentarlo? (barato, para no abrir un hilo en cada arranque del servicio con la app viva) */
    private fun appEscucha(): Boolean = NetBgSaved.appEscucha(NexoBlePlugin.live != null, NexoBlePlugin.live == null && NexoBlePlugin.orphan != null, NexoBlePlugin.live?.appInBackground == true, BleService.inCall)
    fun mayStart(): Boolean = !appEscucha() && shared?.running != true

    @Volatile private var outAdopted = false
    /** F-36: una vez por proceso, antes de contestar a la app por la bandeja (si no, «ya no lo tiene» y todo empezaba de cero). */
    internal fun adoptOutbox(app: Context, bg: NetBg) {
        if (outAdopted) return
        synchronized(this) {
            if (outAdopted) return
            outAdopted = true
            try {
                val st = host()?.atRest() ?: store(app)
                val n = NetBgSaved.adopt(bg, NetBgSaved.load(st), NetBgSaved.accountIdOf(st.read(RestartPolicy.NEXO_ID_FILE))) { id -> NetBgSaved.blobFrom(st.read(NetBgSaved.blobFile(id))) }
                if (n > 0) log(app, "Bandeja de salida: $n pendiente(s) de antes siguen donde iban")
            } catch (e: Throwable) { log(app, "Bandeja de salida: no se pudo leer lo guardado (${e.javaClass.simpleName})", "WARN") }
        }
    }

    /**
     * Arranca la escucha desde lo guardado si no hay app viva en este proceso. Devuelve si alguien escucha internet tras esto (la app,
     * la escucha que ya estaba o la nueva): el toque FCM pone el aviso genérico si no. Lee archivos y el Keystore: fuera del hilo principal.
     */
    @Synchronized
    fun startWithoutApp(ctx: Context, why: String): Boolean {
        val app = ctx.applicationContext ?: ctx
        // F-125: el plugin vive (app cerrada u oculta) y ya dio su configuración en este proceso: con esa misma, sin releer la guardada
        val h = host()
        if (h != null && !appEscucha() && shared?.let { !it.running && it.configured() } == true) return try {
            h.wifiLockHold(true); shared!!.start(); NetDatosHome.revisa()
            log(app, "Internet con la app cerrada u oculta: no escuchaba nadie, arranca (tras $why)")
            shared!!.running
        } catch (e: Throwable) { logNo(app, "Internet con la app cerrada u oculta: no se pudo arrancar (tras $why; ${e.javaClass.simpleName})"); false }
        var saved: NetBgSaved.Saved? = null
        val step = try {
            NetBgSaved.startStep(appEscucha(), shared?.running == true,
                { NetBgSaved.load(store(app)).also { saved = it }?.cfg },
                { NetBgSaved.accountIdOf(store(app).read(RestartPolicy.NEXO_ID_FILE)) })
        } catch (e: Throwable) {
            logNo(app, "Internet sin la app: no se pudo leer lo guardado (tras $why; ${e.javaClass.simpleName}): no se escucha hasta abrir NEXO")
            return false
        }
        when (step) {
            NetBgSaved.Start.APP_ALIVE -> return true
            NetBgSaved.Start.ALREADY -> { if (withoutApp) wifiHold(app, true); return true }
            NetBgSaved.Start.NO_CONFIG -> { logNo(app, "Internet sin la app: no hay configuración guardada (tras $why): no se escucha hasta abrir NEXO"); return false }
            NetBgSaved.Start.OTHER_ACCOUNT -> { logNo(app, "Internet sin la app: lo guardado no es de la cuenta de este teléfono (tras $why): no se escucha"); return false }
            NetBgSaved.Start.START -> {}
        }
        val s = saved ?: return false
        return try {
            // Decisión 13A: con «Usar Tor siempre» la escucha sale por Tor; sin la app se arranca aquí (hasta tenerlo, espera)
            TorRoute.load(app.filesDir)
            if (TorRoute.always) torEnsureForBg(app) { log(app, it) }
            val bg = get(app)
            outAdopted = true
            NetBgSaved.apply(bg, NetBgSaved.Saved(NetBgOido.alDia(s.cfg, bg.oido.disco()), s.ack, s.out)) { id -> NetBgSaved.blobFrom(store(app).read(NetBgSaved.blobFile(id))) }
            // Las claves del ✓✓ también para el plugin si carga después en este proceso (la app las vuelve a dar al arrancar)
            if (NexoBlePlugin.ackKeys.isEmpty()) { SelloMarcas.desde.putAll(s.desde); OutboxChallenge.nuevos.addAll(s.retos); if (SobreOculto.miembros.isEmpty()) SobreOculto.miembros = s.miembros; NexoBlePlugin.ackKeys.putAll(s.ack) }
            withoutApp = true
            wifiHold(app, true) // como la app en segundo plano (ronda 2785): la Wi-Fi despierta para que llegue lo del relé
            bg.start()
            if (!bg.running) throw IllegalStateException("no arrancó")
            NetDatosHome.revisa()
            log(app, NetBgSaved.startLine(s.cfg.contacts.size, s.cfg.relays.size, why))
            AvisoBotonesHome.reintenta(app) // F-233: lo contestado que el proceso anterior no llegó a mandar
            true
        } catch (e: Throwable) {
            withoutApp = false
            wifiHold(app, false)
            logNo(app, "Internet sin la app: no se pudo arrancar (tras $why; ${e.javaClass.simpleName})")
            false
        }
    }

    /** La app cargó en este proceso (NexoBlePlugin.load): la escucha sigue siendo esta misma, pero ahora la maneja ella. */
    fun appTookOver(ctx: Context) = relevo.tomaLaApp {
        wifiHold(ctx, false)
        log(ctx, "Internet sin la app: NEXO se abrió y la app toma el relevo (la misma escucha: lo recibido queda para la app)")
    }

    /** F-125: la ventana se cerró: si la escucha no llegó a tomar el relevo (tarda 3 s desde que se oculta), se arranca ya. En otro hilo: puede leer el disco. */
    fun alCerrar(ctx: Context) { val app = ctx.applicationContext ?: ctx; if (mayStart()) Thread({ try { if (BleService.live != null && mayStart()) startWithoutApp(app, "cerrar la app") } catch (e: Throwable) { } }, "nexo-netbg-cierre").start() }

    /** El servicio se paró o no pudo quedar en primer plano: sin él el proceso se congela; no se deja la Wi-Fi despierta. */
    fun stopWithoutApp(ctx: Context, why: String, sigueParado: () -> Boolean) = relevo.para(sigueParado) {
        try { shared?.stop() } catch (e: Throwable) { }
        NetDatosHome.revisa(); wifiHold(ctx, false)
        log(ctx, "Internet sin la app: parado ($why)")
    }

    /** La cuenta se borró de este teléfono (AccountMove.wipe al pasarla a otro): fuera la escucha y lo que recordaba de ella. */
    @Synchronized
    fun forget(ctx: Context) {
        writer.forget()
        shared?.let { bg -> try { bg.stop(); bg.configure("", emptyList(), 0L, emptyList()); bg.setAckKeys(emptyMap()); bg.outbox.clear() } catch (e: Throwable) { } }
        NetBgFichaHome.olvida(); SobreOculto.olvida(); GwVecinos.olvida(); SelloMarcas.desde.clear(); OutboxChallenge.nuevos.clear() // (NexoBlePlugin.ackKeys es SobreOculto.claves)
        NexoBlePlugin.addKeys.clear() // Arreglos 3247 (zona 6): las claves de agregados en curso de la cuenta borrada tampoco se quedan en memoria
        MutedChats.clear() // 3219
        AvisoTexto.clear(); ProgramadosHome.olvida(ctx); AvisoBotonesHome.libro(ctx).olvida(); AvisoBotonesHome.olvidaLlaves(ctx) // F-72; D-5; F-196; F-233
        if (withoutApp) { withoutApp = false; wifiHold(ctx, false) }; NetDatosHome.revisa()
    }

    // Nombre de un grupo (nexo_groups.json, cifrado en reposo) para el aviso sin la app; un minuto en memoria, como en la app
    fun groupNameOf(ctx: Context, gid: String): String? = groupName(ctx, gid) // 3254: para BleSinApp
    fun gruposMios(ctx: Context): Set<String> { groupName(ctx, "-"); return groups?.second?.keys ?: emptySet() } // D-11: para saber de cuál es una llamada
    private fun groupName(ctx: Context, gid: String): String? {
        if (gid.isEmpty()) return null
        val now = System.currentTimeMillis()
        val cached = groups
        val map = if (cached != null && now - cached.first < 60000) cached.second else try {
            NetBgSaved.groupNames(store(ctx).read("nexo_groups.json")).also { groups = now to it }
        } catch (e: Exception) { emptyMap() }
        return map[gid.lowercase()]
    }

    @Synchronized private fun rxWake(ctx: Context, llamada: Boolean = false) {
        try {
            (rxDespierto ?: RxDespierto(despiertoDe(ctx, "nexo:recibir", "recibir_sinapp"), RX_WAKE_MS, ::quieto, AvisoLector::tras).also { rxDespierto = it }).llega(llamada)
        } catch (e: Exception) { Log.w(TAG, "Despertar al recibir: ${e.message}") }
    }

    // Arreglos 3247 (zona 6): el lock es uno para todo el proceso (WifiShared), con la escucha sin la app como uno de sus dueños
    private fun wifiHold(ctx: Context, on: Boolean) {
        if (WifiShared.hold(ctx, "netbg", on)) log(ctx, if (on) "WifiLock tomado (Wi-Fi despierta para recibir por internet sin la app)" else "WifiLock soltado (la escucha sin la app deja de encargarse)")
    }
}
