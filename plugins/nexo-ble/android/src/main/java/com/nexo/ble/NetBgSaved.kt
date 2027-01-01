package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

// 3192 (#87, dueño 17-11 «Ok» a guardar cifrada la configuración): NEXO recibe por internet aunque Android la haya cerrado.
// Una actualización de Android System WebView mató a NEXO en la tableta del dueño a las 23:56 y no volvió hasta que la abrió a las
// 04:46. Desde la 3189 vuelve sola (BleService), pero en un proceso nuevo, sin la app, la escucha de internet (NetBg) no tenía qué
// escuchar: su configuración (mi NEXO ID, los relés y, por contacto, el secreto de la pareja) y las claves del ✓✓ solo vivían en la
// memoria del proceso. Ahora se guardan en el teléfono con el MISMO cifrado en reposo que los contactos y el ratchet (AtRestStore:
// clave de datos envuelta por una del Android Keystore; sin Keystore, en claro como los demás archivos) y NetBgHome arranca la
// escucha desde aquí sin la app (vuelta sola 3189, toque FCM, reinicio del servicio).
// Aquí, sin Android, lo que se guarda, cómo se lee y lo que se decide (se prueba en JVM: NetBgSavedTest, NetBgSinAppTest).
//  - Dos archivos (cada llamada de la app escribe el suyo, sin leer el otro): nexo_netbg_cfg.json (netBgConfig) y nexo_netbg_ack.json
//    (setAckKeys). Empiezan por «nexo_»: los cifra también la migración (AtRestStore.migrateAll) si se escribieron sin clave.
//  - No viajan al pasar la cuenta a otro teléfono (AccountMove.travels: la app del nuevo los vuelve a escribir al abrirse) y se
//    borran con la cuenta (AccountMove.wipe).
object NetBgSaved {
    const val CFG_FILE = "nexo_netbg_cfg.json"
    const val ACK_FILE = "nexo_netbg_ack.json"
    /** 3268 (fase 3): la bandeja de salida (NetOutbox.toJson): textos pendientes ya cifrados de punta a punta, para subirlos sin la app. */
    const val OUT_FILE = "nexo_netbg_out.json"
    const val OIDO_FILE = "nexo_netbg_oido.json" // F-226: hasta dónde oyó la escucha cada relé (NetBgOido.aDisco)
    /**
     * 3281: los trozos (eventos ya firmados y cifrados por la app) de un archivo de la bandeja de salida, un archivo por mensaje. El
     * nombre sale de la huella del id del mensaje (el id no se usa tal cual: no es un nombre de archivo). Empieza por PREFIX: no viaja
     * al pasar la cuenta a otro teléfono y se borra con ella.
     */
    const val BLOB_PREFIX = "nexo_netbg_blob_"
    fun blobFile(id: String): String = BLOB_PREFIX + Secp256k1.hex(java.security.MessageDigest.getInstance("SHA-256").digest(id.toByteArray(Charsets.UTF_8))).substring(0, 24) + ".json"
    /** Lo guardado de un archivo: sus eventos-trozo, o null si no está o no se entiende. */
    fun blobFrom(text: String?): List<String>? = try {
        if (text.isNullOrEmpty()) null else org.json.JSONArray(text).let { a -> (0 until a.length()).map { a.getString(it) } }
    } catch (e: Exception) { null }
    private const val PREFIX = "nexo_netbg_"
    /** ¿Es uno de los archivos de la escucha sin la app? (también su temporal .nxtmp) */
    fun isFile(name: String): Boolean = name.startsWith(PREFIX)

    private val NX = Regex("^nx[0-9a-z]{8}$")
    private val HEX = Regex("^(?:[0-9a-f]{2}){1,64}$")

    class Config(val me: String, val relays: List<String>, val since: Long, val contacts: List<NetBg.Contact>,
                 val known: Map<String, String> = emptyMap(), val reqOut: Set<String> = emptySet(), val reqSince: Long = 0L,
                 val gwHelp: Set<String> = emptySet(), // 3323: los que me ayudaron (reciprocidad del puente a internet)
                 val lo: List<String> = emptyList(), // fase 1 (28-11): los de reserva que solo se escuchan (la misma escucha que la app)
                 val cool: Map<String, RelayPolicy.Pause> = emptyMap(), // fase 1: las pausas de la app (no se guardan en disco)
                 val gtags: Map<String, NetBgGrp.Tag> = emptyMap(), // 07-12: etiquetas públicas de los sobres de mis grupos (NetBgGrp)
                 val ru: List<String> = emptyList(), // SEG-3 (07-12): la lista común de relés con la que se reparten las etiquetas
                 val rh: List<List<String>> = emptyList(), // SEG-3 (07-12): las listas que anuncié en las últimas 24 h (escuchaEn)
                 val sb: Map<String, Long> = emptyMap(), // F-25: hasta dónde oyó la app a los relés que no iban al día (url → ms)
                 val vis: Set<String> = emptySet(), // y los sobres que ya abrió desde entonces (principio del id, VIS letras): no se avisan otra vez
                 val una: List<String> = emptyList(),
                 val mg: Long = 0L, val entera: Boolean = true, val at: Long = 0L, val atr: Map<String, NetBgAtraso.De> = emptyMap(),
                 val co: Map<String, Long> = emptyMap()) // co (F-266): desde dónde basta pedir si la app sigue viva; no va a disco, ahí manda sb. atr: quién tiene el reloj atrasado (NetBgAtraso). F-215 (NetBgOido): margen por relojes (ms), ¿van todos los contactos y grupos?, y cuándo la hizo la app. una: F-170: relés de una identificación por conexión
    class Saved(val cfg: Config, val ack: Map<String, ByteArray>, val out: String? = null, val desde: Map<String, Long> = emptyMap(), val miembros: Map<String, SobreOculto.Miembro> = emptyMap(), val retos: Set<String> = emptySet())
    class BadConfig(msg: String) : Exception(msg)

    // Lo que manda la app (net_link.js _bgConfig → netBgConfig), leído como lo leía netBgConfigImpl hasta la 3191: sin mi ID,
    // «falta me»; relés o contactos que no se entienden, «configuración ilegible»; known/reqOut (3190) mal formados se ignoran.
    fun fromApp(o: JSONObject): Config {
        val me = o.optString("me", "")
        if (!o.has("me") || o.isNull("me") || me.isEmpty()) throw BadConfig("falta me")
        val relays = ArrayList<String>(); val list = ArrayList<NetBg.Contact>()
        try {
            o.optJSONArray("relays")?.let { for (i in 0 until it.length()) relays.add(it.getString(i)) }
            o.optJSONArray("contacts")?.let {
                for (i in 0 until it.length()) {
                    val c = it.getJSONObject(i)
                    val nx = c.optString("nx", ""); val kraw = c.optString("kraw", "")
                    if (nx.isEmpty() || kraw.isEmpty()) throw BadConfig("configuración ilegible")
                    list.add(NetBg.Contact(nx.lowercase(), c.optString("name"), Secp256k1.unhex(kraw), urls(c.optJSONArray("lee")), c.optInt("rep", 0) == 1, c.optInt("rf", 0) == 1, c.optInt("gm", 0) == 1))
                }
            }
        } catch (e: Exception) { throw BadConfig("configuración ilegible") }
        val cool = HashMap<String, RelayPolicy.Pause>()
        try { o.optJSONObject("cool")?.let { m -> m.keys().forEach { u -> val x = m.optJSONObject(u) ?: return@forEach; if (WsClient.urlOk(u) && x.has("hasta")) cool[u] = RelayPolicy.Pause(x.optString("kind"), maxOf(1, x.optInt("n", 1)), x.optLong("at"), x.optLong("hasta")) } } } catch (e: Exception) { }
        val known = HashMap<String, String>(); val reqOut = HashSet<String>()
        try {
            o.optJSONArray("known")?.let { for (i in 0 until it.length()) { val k = it.optJSONObject(i) ?: continue; val nx = k.optString("nx").lowercase(); if (nx.isNotEmpty()) known[nx] = k.optString("name") } }
            o.optJSONArray("reqOut")?.let { for (i in 0 until it.length()) { val nx = it.optString(i).lowercase(); if (nx.isNotEmpty()) reqOut.add(nx) } }
        } catch (e: Exception) { }
        val gt = try { NetBgGrp.parse(o.optJSONArray("gt")) } catch (e: Exception) { emptyMap() }
        return Config(me, relays, o.optLong("since", 0L), list, known, reqOut, o.optLong("reqSince", 0L), helpOf(o), urls(o.optJSONArray("lo")), cool, gt, urls(o.optJSONArray("ru")), hists(o.optJSONArray("rh")), marcas(o.optJSONObject("sb")), vistos(o.optJSONArray("vis")), urls(o.optJSONArray("una")), o.optLong("mg", 0L), o.optInt("inc", 0) != 1, o.optLong("at", 0L), NetBgAtraso.lee(o.optJSONObject("atr")), marcas(o.optJSONObject("co")))
    }
    // SEG-3 (07-12): las listas anunciadas en 24 h (como mucho 20)
    private fun hists(a: JSONArray?): List<List<String>> {
        val out = ArrayList<List<String>>()
        try { a?.let { for (i in 0 until minOf(it.length(), 20)) out.add(urls(it.optJSONArray(i))) } } catch (e: Exception) { }
        return out
    }
    const val VIS = 16
    private fun vistos(a: JSONArray?): Set<String> {
        val s = HashSet<String>()
        if (a != null) for (i in 0 until minOf(a.length(), 1000)) a.optString(i).let { if (it.length == VIS) s.add(it) }
        return s
    }
    private fun marcas(o: JSONObject?): Map<String, Long> {
        val m = HashMap<String, Long>()
        try { o?.keys()?.forEach { u -> val t = o.optLong(u); if (m.size < RelayPolicy.LECTURAS_MAX && u.length < 200 && t > 0) m[u] = t } } catch (e: Exception) { }
        return m
    }
    // Fase 1: una lista de relés (wss:// o, en pruebas, ws://), como mucho RelayPolicy.LECTURAS_MAX
    private fun urls(a: JSONArray?): List<String> {
        val out = ArrayList<String>()
        try { a?.let { for (i in 0 until minOf(it.length(), RelayPolicy.LECTURAS_MAX)) { val u = it.optString(i); if ((u.startsWith("wss://") || u.startsWith("ws://")) && u.length < 200 && u !in out) out.add(u) } } } catch (e: Exception) { }
        return out
    }

    // ---------- en disco (el texto que se cifra) ----------
    fun configJson(c: Config): String = JSONObject()
        .put("v", 1).put("me", c.me.lowercase()).put("relays", JSONArray(c.relays)).put("since", c.since).put("reqSince", c.reqSince)
        .put("contacts", JSONArray(c.contacts.map { JSONObject().put("nx", it.nx).put("name", it.name).put("kraw", Secp256k1.hex(it.kraw)).put("lee", JSONArray(it.lee)).put("rep", if (it.rep) 1 else 0).put("rf", if (it.rf) 1 else 0).apply { if (it.gm) put("gm", 1) } }))
        .put("rh", JSONArray(c.rh.map { JSONArray(it) }))
        .put("ru", JSONArray(c.ru))
        .put("una", JSONArray(c.una)).put("sb", JSONObject(c.sb.toSortedMap() as Map<*, *>)).put("vis", JSONArray(c.vis.sorted()))
        .put("lo", JSONArray(c.lo)).put("mg", c.mg).put("inc", if (c.entera) 0 else 1).put("at", c.at).put("atr", NetBgAtraso.json(c.atr))
        .put("known", JSONArray(c.known.entries.sortedBy { it.key }.map { JSONObject().put("nx", it.key).put("name", it.value) }))
        .put("reqOut", JSONArray(c.reqOut.sorted()))
        .put("gwHelp", JSONArray(c.gwHelp.sorted()))
        .put("gt", NetBgGrp.toJson(c.gtags))
        .toString()
    private fun helpOf(o: JSONObject): Set<String> {
        val h = HashSet<String>()
        try { o.optJSONArray("gwHelp")?.let { for (i in 0 until minOf(it.length(), 500)) { val nx = it.optString(i).lowercase(); if (NX.matches(nx)) h.add(nx) } } } catch (e: Exception) { }
        return h
    }

    // null si no se entiende (o le falta mi ID o los relés): sin configuración, la escucha sin la app no arranca. Lo que no cuadra se salta.
    fun configFrom(text: String): Config? = try {
        if (SafeJson.reject(text)) null else {
            val o = JSONObject(text)
            val me = o.optString("me").lowercase()
            val relays = ArrayList<String>()
            o.optJSONArray("relays")?.let { for (i in 0 until it.length()) { val u = it.optString(i); if (u.startsWith("wss://") || u.startsWith("ws://")) relays.add(u) } }
            val list = ArrayList<NetBg.Contact>()
            o.optJSONArray("contacts")?.let {
                for (i in 0 until it.length()) {
                    val c = it.optJSONObject(i) ?: continue
                    val nx = c.optString("nx").lowercase(); val k = c.optString("kraw").lowercase()
                    if (NX.matches(nx) && HEX.matches(k)) list.add(NetBg.Contact(nx, c.optString("name"), Secp256k1.unhex(k), urls(c.optJSONArray("lee")), c.optInt("rep", 0) == 1, c.optInt("rf", 0) == 1, c.optInt("gm", 0) == 1))
                }
            }
            val known = HashMap<String, String>()
            o.optJSONArray("known")?.let { for (i in 0 until it.length()) { val k = it.optJSONObject(i) ?: continue; val nx = k.optString("nx").lowercase(); if (NX.matches(nx)) known[nx] = k.optString("name") } }
            val reqOut = HashSet<String>()
            o.optJSONArray("reqOut")?.let { for (i in 0 until it.length()) { val nx = it.optString(i).lowercase(); if (NX.matches(nx)) reqOut.add(nx) } }
            if (!NX.matches(me) || relays.isEmpty()) null
            else Config(me, relays, o.optLong("since", 0L), list, known, reqOut, o.optLong("reqSince", 0L), helpOf(o), urls(o.optJSONArray("lo")), gtags = NetBgGrp.parse(o.optJSONArray("gt")), ru = urls(o.optJSONArray("ru")), rh = hists(o.optJSONArray("rh")), sb = marcas(o.optJSONObject("sb")), vis = vistos(o.optJSONArray("vis")), una = urls(o.optJSONArray("una")), mg = o.optLong("mg", 0L), entera = o.optInt("inc", 1) != 1, at = o.optLong("at", 0L), atr = NetBgAtraso.lee(o.optJSONObject("atr")))
        }
    } catch (e: Exception) { null }

    fun ackJson(m: Map<String, ByteArray>, desde: Map<String, Long> = emptyMap(), miembros: Map<String, SobreOculto.Miembro> = emptyMap(), retos: Set<String> = emptySet()): String = JSONObject().put("v", 1)
        .put("keys", JSONArray(m.entries.sortedBy { it.key }.map { JSONObject().put("nx", it.key).put("key", Secp256k1.hex(it.value)).apply { desde[it.key]?.let { d -> put("d", d) }; if (it.key in retos) put("r", 1) } }))
        .put("miembros", JSONArray(miembros.entries.sortedBy { it.key }.map { JSONObject().put("nx", it.key).put("key", Secp256k1.hex(it.value.clave)).put("g", JSONArray(it.value.grupos.sorted())) })).toString()

    /** SobreOculto.miembros: lo que da la app (setAckKeys, base64) o lo guardado (hex). Una entrada que no se entiende se salta. */
    fun miembrosFrom(o: JSONObject, clave: (String) -> ByteArray): Map<String, SobreOculto.Miembro> {
        val m = HashMap<String, SobreOculto.Miembro>(); val a = o.optJSONArray("miembros") ?: return m
        for (i in 0 until a.length()) try {
            val k = a.getJSONObject(i); val nx = k.getString("nx").lowercase(); val key = clave(k.getString("key")); val g = k.getJSONArray("g")
            if (NX.matches(nx) && key.isNotEmpty()) m[nx] = SobreOculto.Miembro(key, (0 until g.length()).map { g.getString(it).lowercase() }.toSet())
        } catch (e: Exception) { }
        return m
    }
    fun miembrosFrom(text: String): Map<String, SobreOculto.Miembro> = try {
        if (text.isEmpty() || SafeJson.reject(text)) emptyMap() else miembrosFrom(JSONObject(text)) { h -> h.lowercase().let { if (HEX.matches(it)) Secp256k1.unhex(it) else ByteArray(0) } }
    } catch (e: Exception) { emptyMap() }

    fun ackFrom(text: String): Map<String, ByteArray> = try {
        val m = HashMap<String, ByteArray>()
        if (!SafeJson.reject(text)) JSONObject(text).optJSONArray("keys")?.let {
            for (i in 0 until it.length()) {
                val k = it.optJSONObject(i) ?: continue
                val nx = k.optString("nx").lowercase(); val key = k.optString("key").lowercase()
                if (NX.matches(nx) && HEX.matches(key)) m[nx] = Secp256k1.unhex(key)
            }
        }
        m
    } catch (e: Exception) { emptyMap() }

    /** SelloMarcas: desde cuándo pone cada contacto el segundo sello (guardado junto a su clave). */
    fun desdeFrom(text: String): Map<String, Long> = try {
        val m = HashMap<String, Long>()
        if (!SafeJson.reject(text)) JSONObject(text).optJSONArray("keys")?.let { for (i in 0 until it.length()) { val k = it.optJSONObject(i) ?: continue; val nx = k.optString("nx").lowercase(); if (NX.matches(nx) && k.optLong("d") > 0L) m[nx] = k.optLong("d") } }
        m
    } catch (e: Exception) { emptyMap() }

    /** OutboxChallenge.nuevos: qué contactos entienden el reto que no dice quién pregunta (guardado junto a su clave). */
    fun retosFrom(text: String): Set<String> = try {
        val s = HashSet<String>()
        if (text.isNotEmpty() && !SafeJson.reject(text)) JSONObject(text).optJSONArray("keys")?.let { for (i in 0 until it.length()) { val k = it.optJSONObject(i) ?: continue; val nx = k.optString("nx").lowercase(); if (NX.matches(nx) && k.optInt("r") == 1) s.add(nx) } }
        s
    } catch (e: Exception) { emptySet() }

    // Solo se escribe si cambió (por proceso): la app manda la configuración cada vez que se oculta (since nuevo) y al cambiar
    // contactos o relés, y las claves al arrancar. Devuelve si escribió. forget() tras borrar la cuenta (la próxima se escribe).
    class Writer {
        private val last = HashMap<String, String>()
        @Synchronized fun write(st: AtRestStore, name: String, text: String): Boolean {
            if (last[name] == text) return false
            st.write(name, text)
            last[name] = text
            return true
        }
        @Synchronized fun forget() { last.clear() }
    }
    fun saveConfig(st: AtRestStore, w: Writer, c: Config): Boolean = w.write(st, CFG_FILE, configJson(c))
    fun saveAck(st: AtRestStore, w: Writer, m: Map<String, ByteArray>, desde: Map<String, Long> = emptyMap(), miembros: Map<String, SobreOculto.Miembro> = emptyMap(), retos: Set<String> = emptySet()): Boolean = w.write(st, ACK_FILE, ackJson(m, desde, miembros, retos))
    fun saveOut(st: AtRestStore, w: Writer, json: String): Boolean = w.write(st, OUT_FILE, json)

    /** Lo guardado (null = no hay configuración o no se entiende). Un archivo cifrado sin clave lanza IOException (AtRestStore). */
    fun load(st: AtRestStore): Saved? {
        val cfg = st.read(CFG_FILE)?.let { configFrom(it) } ?: return null
        val ackT = try { st.read(ACK_FILE) } catch (e: Exception) { null } ?: ""
        val ack = ackFrom(ackT)
        val out = try { st.read(OUT_FILE) } catch (e: Exception) { null }
        return Saved(cfg, ack, out, desdeFrom(ackT), miembrosFrom(ackT), retosFrom(ackT))
    }

    /** La escucha con lo guardado, igual que netBgConfigImpl + setAckKeysImpl con la app (sin arrancarla). */
    fun apply(bg: NetBg, s: Saved, chunkLoader: ((String) -> List<String>?)? = null) {
        val c = s.cfg
        bg.configure(c.me, c.relays, c.since, c.contacts, c.known, c.reqOut, c.reqSince, c.lo, gtags = c.gtags, ru = c.ru, rh = c.rh, sb = c.sb, vis = c.vis, una = c.una, mg = c.mg, entera = c.entera, at = c.at, co = c.co); bg.atraso.deLaApp(c.atr)
        bg.gwHelp = c.gwHelp
        bg.setAckKeys(s.ack)
        bg.outboxLoad(s.out, chunkLoader) // 3268: lo que quedó pendiente de salir (se sube en cuanto haya un relé abierto); 3281: con los trozos de sus archivos
    }

    /** F-36: la app abre en un proceso nuevo: la bandeja guardada, si es de esta cuenta y nadie la cargó ni la llenó ya. Devuelve cuántos. */
    fun adopt(bg: NetBg, s: Saved?, accountId: String?, chunkLoader: ((String) -> List<String>?)? = null): Int =
        if (s == null || bg.outbox.size() > 0 || !sameAccount(s.cfg.me, accountId)) 0 else bg.outboxLoad(s.out, chunkLoader)

    // ---------- decisiones ----------
    // La cuenta de este teléfono: el NEXO ID guardado por la app (nexo_advertising_id.json: {"nexoId":…}). Lo guardado de la escucha
    // tiene que ser de ESA cuenta (p. ej. tras recuperar otra cuenta con Fénix sin que la app llegara a guardar la nueva configuración).
    fun accountIdOf(idFile: String?): String? = try {
        if (idFile == null || SafeJson.reject(idFile)) null else JSONObject(idFile).optString("nexoId").trim().lowercase().takeIf { NX.matches(it) }
    } catch (e: Exception) { null }
    fun sameAccount(me: String, accountId: String?): Boolean = accountId != null && NX.matches(me.lowercase()) && me.lowercase() == accountId.lowercase()

    // Qué hacer al arrancar el servicio o al llegar un toque FCM. appAlive = el plugin vive en este proceso (la app abierta, en segundo
    // plano o cerrada con el proceso vivo, ronda 2758): la escucha la maneja ella. running = la escucha ya está en marcha en este proceso
    // (una sola por proceso: NetBgHome). Lo guardado se lee solo si hace falta (lazy).
    /** ¿Escucha internet la app? [viva] = su ventana existe; [cerrada] = la ventana ya no, pero el plugin sigue atendiendo Bluetooth/Wi-Fi.
     *  F-125: solo a la vista o en llamada. Cerrada u oculta escucha el nativo: si no está en marcha, se arranca (antes «ya escucha la app»). */
    fun appEscucha(viva: Boolean, cerrada: Boolean, oculta: Boolean, enLlamada: Boolean): Boolean = viva && !cerrada && (!oculta || enLlamada)
    enum class Start { APP_ALIVE, ALREADY, NO_CONFIG, OTHER_ACCOUNT, START }
    fun startStep(appAlive: Boolean, running: Boolean, saved: () -> Config?, accountId: () -> String?): Start {
        if (appAlive) return Start.APP_ALIVE
        if (running) return Start.ALREADY
        val c = saved() ?: return Start.NO_CONFIG
        return if (sameAccount(c.me, accountId())) Start.START else Start.OTHER_ACCOUNT
    }
    /** ¿Alguien escucha internet tras esto? (la app, la escucha que ya estaba o la que acaba de arrancar) */
    fun listening(step: Start, started: Boolean): Boolean = step == Start.APP_ALIVE || step == Start.ALREADY || (step == Start.START && started)

    // Por qué arrancó (para el registro nativo): la vuelta sola de la 3189 trae su motivo; el toque FCM, su marca; sin intent, Android
    // reinició el servicio (START_STICKY) tras matar el proceso.
    fun why(restartWhy: String?, fcm: Boolean, noIntent: Boolean): String = restartWhy
        ?: if (fcm) "un toque FCM" else if (noIntent) "un reinicio del servicio por Android" else "un arranque del servicio"
    fun startLine(contacts: Int, relays: Int, why: String): String = "Internet sin la app: escuchando $contacts contacto(s) en $relays relé(s) (tras $why)"

    // Lo que se avisa de un sobre con un mensaje nuevo (las MISMAS reglas con la app viva y sin ella: NetBgHome.notifyMessage).
    //  CALL: oferta de llamada → pantalla de llamada (#130b); OLD: ese mensaje ya estaba en el teléfono (reenvío, 3008): sin aviso;
    //  OPEN_CHAT: su chat está abierto en un parpadeo a segundo plano (3172, BgNotifyPolicy): sin aviso; MUTED: el chat (o el grupo) está
    //  SILENCIADO (3219, MutedChats): sin aviso, pero una llamada suena igual; GROUP / CHAT: aviso (3076).
    enum class Notice { CALL, OLD, OPEN_CHAT, MUTED, GROUP, CHAT }
    fun notice(isCall: Boolean, alreadyHere: Boolean, silent: Boolean, inGroup: Boolean, muted: Boolean = false): Notice = when {
        isCall -> Notice.CALL
        alreadyHere -> Notice.OLD
        silent -> Notice.OPEN_CHAT
        muted -> Notice.MUTED
        inGroup -> Notice.GROUP
        else -> Notice.CHAT
    }

    // Una oferta de llamada vieja ya no suena: sin la app, la escucha nueva vuelve a leer lo del relé desde lo último que vio la app
    // (las ofertas que sonaron en el proceso de antes también). El mismo margen que la app (calls.js OFFER_MAX_AGE_MS = 10 min:
    // tolera relojes desfasados); ella la apunta como perdida al abrirse. tsMs = created_at del evento (0 = sin fecha: suena).
    const val CALL_MAX_AGE_MS = 600_000L
    fun callTooOld(tsMs: Long, nowMs: Long): Boolean = tsMs > 0 && nowMs - tsMs > CALL_MAX_AGE_MS

    // Nombres de los grupos (nexo_groups.json: {"groups":{gid:{name}}}) para el aviso de un mensaje de grupo (ronda 2763). Lanza si
    // no se entiende (quien llama no lo guarda en caché). F-218: los que dejé (left, kicked) no: si vuelven a invitarme, avisa como la 1.ª vez.
    fun groupNames(json: String?): Map<String, String> {
        val g = JSONObject(json ?: "{}").optJSONObject("groups")
        val m = HashMap<String, String>()
        g?.keys()?.forEach { k -> g.optJSONObject(k)?.takeIf { !it.optBoolean("left") && !it.optBoolean("kicked") }?.optString("name")?.takeIf { it.isNotEmpty() }?.let { m[k.lowercase()] = it } }
        return m
    }
}
