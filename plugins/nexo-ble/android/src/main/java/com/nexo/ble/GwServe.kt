package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * 3321 (dueño 24-11, prueba real: S24 solo con Bluetooth, la tablet con Wi-Fi y la app cerrada al lado, y el mensaje al S23 no salió:
 * «nx1e29ab2f no contesta en 5 s (dormido o sin servicio)»). El PUENTE A INTERNET (gw_link.js: un NEXO cercano presta su internet al que
 * no tiene) solo lo atendía la app: con la app dormida o cerrada nadie contestaba. Ahora el nativo hace de puente con la misma regla de
 * paquetes ({type:'ig', op…}) y los mismos topes: contesta «¿tienes internet?» con los relés que su escucha nativa (NetBg) tiene
 * abiertos, abre su propia conexión al relé elegido y pasa los frames NIP-01 en los dos sentidos. No lee nada: el sobre va cifrado para
 * el contacto. Lo que sube solo puede ser un evento de mensaje privado (1059) o un trozo del buzón de archivos (1064), una
 * suscripción a esos mensajes o por ids, AUTH (22242) y CLOSE. Con poca batería o sin internet propio contesta «no».
 *
 * Sin Android (JVM: GwServeTest): el enlace (OutboxBle.Link), la escucha nativa y el socket se inyectan.
 */
class GwServe(
    private val me: () -> String,
    private val urls: () -> List<String>,          // relés abiertos ahora por la escucha nativa
    private val wifi: () -> Boolean,
    private val link: OutboxBle.Link,
    private val relayOk: () -> Boolean = { true },
    private val wake: (String) -> Boolean = { false }, // «toque» FCM al token (el despertador del contacto)
    /** 3323 (reciprocidad, decisión B del dueño 24-11): ¿me ayudó en los últimos 30 días? Si no, solo textos. */
    private val helped: (String) -> Boolean = { true },
    /** Abre la conexión al relé (bloquea hasta abrirla; null o excepción = no se pudo). */
    private val sockOf: (url: String, onText: (String) -> Unit, onClose: () -> Unit) -> Sock? = { _, _, _ -> null },
    private val now: () -> Long = { System.currentTimeMillis() },
    private val async: (() -> Unit) -> Unit = { Thread(it, "nexo-gw").start() },
    /** 29-11 (contrato G.3): los relés de mi lista (abiertos o no): se acepta abrir sesión con cualquiera de ellos. */
    private val known: () -> List<String> = { emptyList() },
    /** 06-12: esperar (hilo aparte). Inyectado para la prueba en JVM (reloj falso). */
    private val sleep: (Long) -> Unit = { Thread.sleep(it) },
    /** F-150: la cuenta de lo que presto y de lo que no (GwRecipCaja). */
    private val cuenta: Cuenta? = null,
    /** F-150: desde cuándo está en marcha la escucha (0 = parada): sin relés porque acaba de arrancar no es «sin internet». */
    private val escucha: () -> Long = { 0L },
    /** F-150: lo que nos decimos un contacto y yo de nuestra compañía, cifrado (GwVecinos). */
    private val vecinos: Vecinos? = null,
    /** F-150 (dueño 25-12): ¿lo que preste ahora saldría por mis datos en roaming? Entonces no presto, para que no me cobren de más. */
    private val roaming: () -> Boolean = { false },
    /** F-184: lo gastado de los topes de archivos, uno para la app y para este puente. */
    private val topes: GwTopes = GwTopes.suelta(),
    /** F-192: la marca de quien está de paso (GwMarca): el mismo teléfono al reconectar. */
    private val marcas: Marcas? = null,
) {
    interface Marcas { /** null = no se le dice nada */ fun ofrece(enlace: String, e: String): GwMarca.Oferta?; fun recibe(enlace: String, d: String); /** la de hoy */ fun de(enlace: String): String?; fun olvida(enlace: String) }
    interface Vecinos { /** null = nada que decirle */ fun dice(a: String, abre: Boolean): String?; fun oye(de: String, enlace: String, d: String) }
    interface Cuenta { fun falla(); fun presto(de: String); /** suma y devuelve lo que subió hoy esa persona */ fun sube(de: String, bytes: Int): Int
        // El comprobante de app oficial (GwPrueba): ¿lo dio?; el reto para pedírselo, si toca; su respuesta (tarda: la implementación la lleva a otro hilo)
        fun comprobado(de: String): Boolean; fun pide(de: String, archivo: Boolean = false): String?; /** ya = lo dio y vale */ fun comprueba(de: String, d: String, ya: () -> Unit)
        // F-178: los archivos. Un trozo de otro que el relé aceptó; ¿cabe en mis datos móviles del mes?; ¿y en la bolsa de hoy de quien no dio el comprobante?
        fun presta(bytes: Long) {}; fun datos(bytes: Long): Boolean = true; fun bolsa(bytes: Long): Boolean = true; /** la gastada hoy */ fun bolsaHoy(): Long = 0L; /** lo que me queda este mes */ fun datosQuedan(): Long = Long.MAX_VALUE }
    interface Sock { fun send(text: String): Boolean; fun close() }

    companion object {
        const val KIND_MSG = 1059
        const val KIND_BLOB = 1064
        const val KIND_AUTH = 22242
        const val INSISTE_MS = 4_100L // algo más que OutboxBle.CHALLENGE_RETRY_MS
        const val PREGUNTA_MS = 60_000L // GW_REPITE_MS de la app
        const val SRV_MAX_SESSIONS = 4
        const val SRV_IDLE_MS = 10 * 60_000L
        const val SRV_EV_PER_MIN = 40
        const val SRV_EV_PER_DAY = 1500
        const val SRV_UP_MAX = 70_000
        const val SRV_DOWN_MAX = 200_000
        const val SRV_BYTES_MIN = 4096
        const val SRV_BLOB_PER_HOUR = 2L * 1024 * 1024
        const val SRV_BLOB_PER_DAY = 10L * 1024 * 1024
        const val SRV_WIFI_PER_HOUR = 20L * 1024 * 1024
        const val SRV_WIFI_PER_DAY = 100L * 1024 * 1024
        const val SRV_WAKE_MIN_MS = 8000L
        const val SRV_WAKE_PER_HOUR = 60
        const val IDS_MAX = 48
        const val VECINO_MS = 10 * 60_000L // F-150: cada cuánto le digo a un contacto cómo va mi compañía (GW_VECINO_MS de la app)
        const val ESCUCHA_MS = 60_000L // F-150: lo que se le da a la escucha recién arrancada para abrir algún relé
        const val TEXT_MAX = 16384 // hasta aquí es un texto; de ahí en adelante, y los trozos del buzón, archivo (F-178)
        // 06-12 (auditoría, hallazgo 3): los MISMOS tiempos que el puente de la app (gw_link.js GW_SRV_CONF; vector tests/vectores/gw_puente.json).
        // Antes el nativo cerraba las sesiones al primer «sin internet» (un cambio de Wi-Fi a datos: sus relés vuelven en < 1 s) y su cola
        // soltaba un frame a los 10 s de cola llena; la app espera 15 s y 60 s.
        const val SRV_BLIP_MS = 15_000L     // un «sin internet» del que presta se espera esto antes de cortar (y una sesión pedida en ese rato espera)
        const val TX_BUSY_MS = 400L         // cola del Bluetooth llena: se reintenta el MISMO frame cada esto, en orden
        const val TX_BUSY_MAX_MS = 60_000L  // y hasta esto; luego el enlace no avanza: se cierran sus sesiones (el que pide reabre y vuelve a pedir)
        const val TX_QUEUE_MAX = 400        // tope de la fila por enlace: lleno = contrapresión (la sesión se cierra con «reabre ya», nada se tira en silencio)
        private val NX = Regex("^nx[0-9a-z]{8}$")
        private val HEX64 = Regex("^[0-9a-f]{64}$")
        private val HEX128 = Regex("^[0-9a-f]{128}$")
        private val SID = Regex("^[0-9a-f]{12}$")

        /** reserva = con un Wi-Fi sin internet, saliendo por los datos (F-86). Por Wi-Fi o cable no hay roaming que pagar. */
        fun roamingPaga(roaming: Boolean, wifi: Boolean, cable: Boolean, reserva: Boolean) = roaming && (reserva || (!wifi && !cable))
        private fun evOk(ev: Any?, kinds: Set<Int>): Boolean {
            val e = ev as? JSONObject ?: return false
            return HEX64.matches(e.optString("id")) && HEX64.matches(e.optString("pubkey")) && HEX128.matches(e.optString("sig")) &&
                e.optInt("kind", -1) in kinds && e.opt("tags") is JSONArray && e.opt("content") is String && e.opt("created_at") is Number
        }

        /** Lo que se deja subir al relé (como gwAllowUp de la app): "EVENT", "BLOB", "AUTH", "CLOSE", "REQ" o "" (no). */
        fun allowUp(s: String): String {
            if (s.length > SRV_UP_MAX || !s.startsWith("[")) return ""
            val m = try { JSONArray(s) } catch (e: Exception) { return "" }
            val t = m.opt(0) as? String ?: return ""
            when (t) {
                "EVENT" -> {
                    if (m.length() != 2) return ""
                    val ev = m.opt(1)
                    if (evOk(ev, setOf(KIND_MSG))) return "EVENT"
                    if (evOk(ev, setOf(KIND_BLOB))) return "BLOB"
                    return ""
                }
                "AUTH" -> return if (m.length() == 2 && evOk(m.opt(1), setOf(KIND_AUTH))) "AUTH" else ""
                "CLOSE" -> return if (m.length() == 2 && (m.opt(1) as? String)?.let { it.length <= 64 } == true) "CLOSE" else ""
                "REQ" -> {
                    if (m.length() != 3 || (m.opt(1) as? String)?.let { it.length <= 64 } != true) return ""
                    val f = m.opt(2) as? JSONObject ?: return ""
                    for (k in f.keys()) {
                        val v = f.opt(k)
                        when (k) {
                            "kinds" -> { val a = v as? JSONArray ?: return ""; if (a.length() != 1 || a.optInt(0, -1) != KIND_MSG || a.opt(0) !is Number) return "" }
                            "#p" -> { val a = v as? JSONArray ?: return ""; if (a.length() > 400) return ""; for (i in 0 until a.length()) if (!HEX64.matches(a.opt(i) as? String ?: return "")) return "" }
                            "ids" -> { val a = v as? JSONArray ?: return ""; if (a.length() == 0 || a.length() > IDS_MAX) return ""; for (i in 0 until a.length()) if (!HEX64.matches(a.opt(i) as? String ?: return "")) return "" }
                            "since", "limit" -> { val n = v as? Number ?: return ""; if (n.toDouble() < 0 || n.toDouble().isNaN() || n.toDouble().isInfinite()) return "" }
                            else -> return ""
                        }
                    }
                    if (!((f.has("kinds") && f.has("#p")) || f.has("ids"))) return ""
                    return "REQ"
                }
            }
            return ""
        }
    }

    private class Sess(val from: String, val sid: String, val mac: String, val url: String) {
        var sock: Sock? = null
        @Volatile var open = false
        @Volatile var closed = false
        var rxAt = 0L; var cabe = false // F-182: lo último que le dije de sus archivos (f)
        val evMin = ArrayList<Long>()
        val subidos = LinkedHashSet<String>(); var prestoDia = -1L // F-150
        val trozos = LinkedHashMap<String, Int>() // F-178: trozos de archivo que subí y el relé aún no contestó
    }

    private val sess = LinkedHashMap<String, Sess>()            // from|sid → sesión
    private val daily = HashMap<String, Pair<Long, Int>>()     // from o enlace → (día, eventos)
    private val wakes = HashMap<String, ArrayList<Long>>()
    private val wakeAt = HashMap<String, Long>()
    private val totals = HashMap<String, Pair<Long, Long>>() // tope diario de todo lo que presta este teléfono: "ev", "wake" (los bytes: GwTopes)
    private fun totalHoy(k: String): Long = totals[k]?.takeIf { it.first == day(now()) }?.second ?: 0L
    private fun totalLeft(k: String, n: Long, max: Long): Boolean {
        val c = totalHoy(k); if (c + n > max) return false
        totals[k] = day(now()) to c + n; return true
    }
    @Volatile var served = 0; private set                       // frames subidos (registro y pruebas)

    private fun day(t: Long) = t / 86_400_000L
    /** El día del teléfono: el de los topes por enlace, como en la app (gw_presta.js) y en lo guardado por persona. */
    private fun diaLocal(t: Long) = Math.floorDiv(t + java.util.TimeZone.getDefault().getOffset(t), 86_400_000L)
    // EN ORDEN y sin perder por la cola llena (como _tx de la app): un EOSE no se adelanta a los trozos que bajan
    private val txq = HashMap<String, ArrayDeque<String>>()
    private val txBusy = HashSet<String>()
    private val txLock = Any()
    // F-124: a quien no es contacto (o pregunta sin decir quién es, pa:1) no se le dice quién soy: un nombre al azar por enlace, que dura lo
    // que el enlace (linkClosed) aunque a mitad pregunte de otra manera
    /** (enlace, quién dice ser) → ¿es de un contacto? Lo pone OutboxBle, que lleva los enlaces. */
    @Volatile var contacto: (String, String) -> Boolean = { _, _ -> true }
    /** SEG-S: (enlace, quién dice ser) → ¿le falta demostrar que es ese contacto? (y se le pide). Lo pone OutboxBle. */
    @Volatile var espera: (String, String) -> Boolean = { _, _ -> false }
    /** F-150: quién demostró ser el del otro lado de ese enlace (null = nadie aún). Lo que diga el paquete no basta. Lo pone OutboxBle. */
    @Volatile var dueno: (String) -> String? = { null }
    private fun esEl(mac: String, from: String): Boolean = synchronized(paso) { mac !in paso } && dueno(mac) == from
    /** 3323: ¿me ayudó quien está al otro lado de ese enlace? */
    private fun ayudo(mac: String, from: String): Boolean = helped(from) && esEl(mac, from)
    private val porSaber = LinkedHashMap<String, ArrayList<Pair<String, Long>>>() // enlace → lo que preguntó mientras no lo demuestra
    private fun guardaPregunta(mac: String, json: String, t: Long) {
        if (mac !in porSaber) insiste(mac)
        val l = porSaber.getOrPut(mac) { ArrayList() }; l.removeAll { it.first == json || t - it.second > PREGUNTA_MS }; l.add(json to t)
        if (l.size > 4) l.removeAt(0)
        if (porSaber.size > 50) porSaber.remove(porSaber.keys.first())
    }
    /** El reto o su respuesta se pueden perder: se le vuelve a pedir mientras espere. Sin el cerrojo de aquí al pedirlo (el de OutboxBle va antes). */
    private fun insiste(mac: String) = async {
        val fin = now() + PREGUNTA_MS
        while (now() < fin) {
            try { sleep(INSISTE_MS) } catch (e: InterruptedException) { break }
            val from = synchronized(this) { porSaber[mac]?.lastOrNull()?.first }?.let { JSONObject(it).optString("from").trim().lowercase() } ?: break
            try { if (!espera(mac, from)) break } catch (e: Throwable) { break }
        }
    }
    /** Demostró quién es: se le contesta lo que preguntó. */
    @Synchronized fun probado(mac: String) { val t = now(); porSaber.remove(mac)?.forEach { (j, at) -> if (t - at <= PREGUNTA_MS) handle(mac, j) } }
    private val paso = LinkedHashMap<String, String>()
    private val azar = java.security.SecureRandom()
    private fun dePaso(mac: String, from: String, pa: Boolean) {
        if (!pa && contacto(mac, from)) return
        val usados = sess.values.map { it.mac }.toSet()
        synchronized(paso) {
            if (mac in paso) return
            if (paso.size > 100) paso.keys.firstOrNull { it !in usados }?.let { paso.remove(it) }
            paso[mac] = "nx" + (1..8).map { "0123456789abcdefghijklmnopqrstuvwxyz"[azar.nextInt(36)] }.joinToString("")
        }
    }
    /** La sesión de quien habla por ese enlace: quién dice ser puede cambiar a mitad; el enlace y la sesión, no. */
    private fun clave(mac: String, from: String, sid: String): String = "$from|$sid".let { k -> if (k in sess) k else sess.entries.firstOrNull { it.value.mac == mac && it.value.sid == sid }?.key ?: k }
    /** Encola un frame para el enlace. false = la fila de ese enlace está llena (contrapresión: quien llama decide, nada se tira en silencio). */
    private fun tx(mac: String, o: JSONObject): Boolean {
        val yo = synchronized(paso) { paso[mac] }
        o.put("v", 1); o.put("type", "ig"); o.put("from", yo ?: me()); if (yo != null) o.put("pa", 1)
        val str = o.toString()
        synchronized(txLock) {
            val q = txq.getOrPut(mac) { ArrayDeque() }
            if (q.size >= TX_QUEUE_MAX) return false
            q.addLast(str)
            if (!txBusy.add(mac)) return true
        }
        pumpTx(mac)
        return true
    }
    private fun pumpTx(mac: String) {
        while (true) {
            val head = synchronized(txLock) { txq[mac]?.firstOrNull() ?: run { txBusy.remove(mac); txq.remove(mac); null } } ?: return
            if (try { link.send(mac, head) } catch (e: Throwable) { false }) { synchronized(txLock) { txq[mac]?.removeFirstOrNull() }; continue }
            // cola del Bluetooth llena: el MISMO frame se reintenta en orden (hilo aparte) cada TX_BUSY_MS hasta TX_BUSY_MAX_MS, como la app.
            // Si en ese rato no sale, el enlace no avanza: se vacía su fila y se cierran sus sesiones (nunca se salta un frame del medio).
            async {
                val t0 = now()
                var ok = false
                while (!ok && now() - t0 < TX_BUSY_MAX_MS) { try { sleep(TX_BUSY_MS) } catch (e: InterruptedException) { break }; ok = try { link.send(mac, head) } catch (e: Throwable) { false } }
                if (ok) { synchronized(txLock) { txq[mac]?.removeFirstOrNull() }; pumpTx(mac) }
                else { synchronized(txLock) { txq.remove(mac); txBusy.remove(mac) }; stuck(mac) }
            }
            return
        }
    }
    @Synchronized private fun stuck(mac: String) {
        sess.entries.filter { it.value.mac == mac }.map { it.key }.forEach { close(it, "el Bluetooth no avanza", true) }
    }
    private fun canShare(): String = when {
        urls().isEmpty() -> "sin internet"
        roaming() -> "roaming"
        !relayOk() -> "batería baja"
        else -> "ok"
    }

    /**
     * Un paquete 'ig' que llegó por un enlace con la app dormida o cerrada. true = lo atendió el nativo (no se le pasa a la app);
     * false = no es para el que presta, o es de una sesión que abrió la app (lo de siempre: lo ve la app).
     */
    @Synchronized fun handle(mac: String, json: String, ownedOnly: Boolean = false): Boolean {
        val o = try { JSONObject(json) } catch (e: Exception) { return false }
        if (o.optString("type") != "ig") return false
        val from = o.optString("from").trim().lowercase()
        val my = me().trim().lowercase()
        if (!NX.matches(from) || from == my) return false
        val t = now()
        tick(t)
        // ownedOnly (la app volvió a la vista): solo lo de las sesiones que abrió el nativo; lo nuevo ya lo atiende la app
        if (ownedOnly && o.optString("op") !in setOf("f", "c")) return false
        if (o.optString("op") in setOf("q", "o", "w") && o.optInt("pa", 0) != 1 && synchronized(paso) { mac !in paso } && espera(mac, from)) { if (json.length < 6000) guardaPregunta(mac, json, t); return true }
        if (o.optString("op") == "c") porSaber[mac]?.removeAll { (j, _) -> JSONObject(j).let { it.optString("op") == "o" && it.optString("s") == o.optString("s") } } // la cerró antes de abrirse
        if (o.optString("op") in setOf("q", "o")) dePaso(mac, from, o.optInt("pa", 0) == 1) // F-124
        when (o.optString("op")) {
            "q" -> { ask(mac, from, o.optInt("n", 0) == 1, o.optString("e")); return true }
            "m" -> { marcas?.recibe(mac, o.optString("d")); return true } // F-192: a quien no se le ofreció, no vale; la pregunta pudo atenderla la app
            "o" -> { open(mac, from, o); return true }
            "f" -> { val s = sess[clave(mac, from, o.optString("s"))] ?: return false; up(s, mac, o.optString("d"), t); return true }
            "c" -> { val k = clave(mac, from, o.optString("s")); val s = sess[k] ?: return false; if (s.mac == mac) close(k, "el otro la cerró", true); return true }
            "r" -> { if (o.optInt("pa", 0) != 1 && synchronized(paso) { mac !in paso }) vecinos?.oye(from, mac, o.optString("d")); return true }
            "cp" -> { if (o.optInt("pa", 0) != 1 && esEl(mac, from)) cuenta?.comprueba(from, o.optString("d")) { yaComprobado(mac, from) }; return true }
            "w" -> { wakeTok(mac, from, o.optString("t"), t); return true }
        }
        return false
    }

    // 29-11 (contrato G.3; diag. S24 28-11 16:44: el puente contestaba «relé desconocido» 1 h): lo que ofrecí a cada enlace, para aceptarlo
    // aunque ese relé ya no esté abierto cuando pida la sesión (la sesión abre su propia conexión al relé)
    private val offered = HashMap<String, Pair<List<String>, Long>>()
    private fun knows(mac: String, url: String): Boolean {
        if (url in urls()) return true
        val of = synchronized(offered) { offered[mac] }
        if (of != null && now() - of.second < 600_000L && url in of.first) return true
        return try { url in known() } catch (e: Throwable) { false }
    }

    private fun ask(mac: String, from: String, conAlgo: Boolean, e: String = "") {
        val share = canShare(); val ok = share == "ok"; val t = now(); val corte = blip(share, t)
        // F-150: me pide con algo que mandar y no tengo internet (pasado el margen de un cambio de red y con la escucha ya asentada)
        if (conAlgo && share == "sin internet" && !corte) { val d = escucha(); if (d > 0 && t - d >= ESCUCHA_MS) cuenta?.falla() }
        val mine = if (ok) urls() else emptyList<String>()
        if (ok) synchronized(offered) { if (offered.size > 50) offered.clear(); offered[mac] = Pair(ArrayList(mine), now()) }
        val o = JSONObject().put("op", "a").put("u", JSONArray(mine)).put("wd", 0).put("w", if (ok && wifi()) 1 else 0)
            .put("f", if (ok) diceSi(mac, from) else 0) // f:0 = solo textos (F-178: a todos, mientras quepa)
        // F-192: a quien está de paso y manda su llave; una versión anterior no la manda. A un contacto, nada: su cuenta va por persona
        if (ok && e.isNotEmpty() && synchronized(paso) { mac in paso }) marcas?.ofrece(mac, e)?.let { o.put("e", it.e).put("t", it.t) }
        if (ok) o.put("h", t / 60_000L) // F-150: mi hora, en minutos: quien no tiene internet no puede comprobar la suya
        link.log("Puente a internet sin la app: $from pregunta; " + (if (ok) "le ofrezco ${urls().size} relé(s)" else "no puedo (${canShare()})"))
        tx(mac, o)
        diceRed(mac, from, ok, t)
    }
    private val dichoA = LinkedHashMap<String, Long>()
    private fun diceRed(mac: String, from: String, abre: Boolean, t: Long) {
        val v = vecinos ?: return
        if (synchronized(paso) { mac in paso } || (!abre && aunNoSeSabe(t))) return
        dichoA[from]?.let { if (t - it < VECINO_MS) return }
        val d = v.dice(from, abre) ?: return
        dichoA.remove(from); dichoA[from] = t; while (dichoA.size > 50) dichoA.remove(dichoA.keys.first())
        tx(mac, JSONObject().put("op", "r").put("d", d))
    }
    /** ¿Aún no se puede decir que no abre ningún relé? (batería baja, un corte breve o la escucha recién arrancada) */
    private fun aunNoSeSabe(t: Long): Boolean { val d = escucha(); return canShare() != "sin internet" || blip("sin internet", t) || d <= 0 || t - d < ESCUCHA_MS }

    private fun open(mac: String, from: String, p: JSONObject) {
        val sid = p.optString("s"); val url = p.optString("u")
        if (!SID.matches(sid)) return
        val no = { why: String -> tx(mac, JSONObject().put("op", "k").put("s", sid).put("ok", 0).put("why", why)); Unit }
        val why = canShare()
        // 06-12 (hallazgo 3, como la app): pedida durante un «sin internet» reciente (cambio de red), no se dice «no»: espera a que vuelva
        if (why != "ok" && blip(why, now())) { holdOpen(mac, from, p); return }
        if (why != "ok") return no(why)
        // 29-11: si de verdad no lo conozco, el «no» lleva mi lista de ahora para que siga con ella
        if (!knows(mac, url)) { tx(mac, JSONObject().put("op", "k").put("s", sid).put("ok", 0).put("why", "relé desconocido").put("u", JSONArray(urls()))); return }
        sess.entries.filter { it.value.mac == mac }.map { it.key }.forEach { close(it, "sesión nueva", false) } // una por enlace
        if (sess.size >= SRV_MAX_SESSIONS) return no("ocupado")
        val key = "$from|$sid"
        val s = Sess(from, sid, mac, url).also { it.rxAt = now() }
        sess[key] = s
        async {
            val sock = try {
                sockOf(url, { d -> down(key, s, d) }, {
                    synchronized(this) {
                        // 06-12: como la app: si estaba abierta, «reabre ya» (r:1): el que pide la reabre en ~1 s
                        if (sess[key] === s) { sess.remove(key); tx(s.mac, JSONObject().put("op", if (s.open) "x" else "k").put("s", sid).put("ok", 0).also { if (s.open) it.put("r", 1) }) }
                        s.closed = true
                    }
                })
            } catch (e: Throwable) { null }
            synchronized(this) {
                if (sock == null) { if (sess[key] === s) { sess.remove(key); no("no conecta") }; return@synchronized }
                if (s.closed || sess[key] !== s) { try { sock.close() } catch (e: Throwable) { }; return@synchronized }
                s.sock = sock; s.open = true; s.rxAt = now()
                link.log("Puente a internet sin la app: presto internet a $from (relé ${NetBg.host(url)})")
                tx(mac, JSONObject().put("op", "k").put("s", sid).put("ok", 1).put("f", if (archivosPara(mac, from).also { s.cabe = it }) 1 else 0))
                // F-178: al abrirle y no con su primer archivo, como la app: con la bolsa agotada se le dice f:0, no manda ninguno y nunca se le pediría
                cuenta?.let { c -> if (esEl(mac, from) && !c.comprobado(from)) pideComprobante(c, s, mac, true) }
            }
        }
    }

    private fun down(key: String, s: Sess, d: String) {
        synchronized(this) {
            if (sess[key] !== s || d.length > SRV_DOWN_MAX) return
            baja(s, d)
            val n = d.length.toLong()
            if (n > SRV_BYTES_MIN && !hayTope(s.from, s.mac, n)) return
            if (n > TEXT_MAX && !cabeArchivo(s, s.mac, n)) return // lo que baja también gasta (F-178)
            if (n > SRV_BYTES_MIN) spend(s.from, s.mac, n)
            s.rxAt = now()
            // 06-12 (hallazgo 3): fila llena = contrapresión: la sesión se cierra con «reabre ya» y el que pide vuelve a suscribirse (el relé
            // le manda otra vez lo guardado). Antes el frame se tiraba en silencio y el mensaje no llegaba hasta otra suscripción.
            if (!tx(s.mac, JSONObject().put("op", "e").put("s", s.sid).put("d", d))) closeReopen(key, "fila del Bluetooth llena")
        }
    }

    private fun up(s: Sess, mac: String, d: String, t: Long) {
        if (!s.open || s.mac != mac) return
        s.rxAt = t
        val kind = allowUp(d)
        if (kind.isEmpty()) return
        val id = { try { JSONArray(d).optJSONObject(1)?.optString("id") ?: "" } catch (e: Exception) { "" } }
        val refuse = { why: String -> tx(s.mac, JSONObject().put("op", "e").put("s", s.sid).put("d", JSONArray().put("OK").put(id()).put(false).put(why).toString())); Unit }
        // Primero se mira todo y luego se gasta: lo que se niega no gasta nada (igual en la app: gw_link.js, _srvUp)
        val n = d.length.toLong(); val archivo = kind == "BLOB" || (kind == "EVENT" && n > TEXT_MAX); val pesa = kind == "BLOB" || (kind == "EVENT" && n > SRV_BYTES_MIN)
        val lleno = { refuse("rate-limited: tope de archivos del puente"); avisa(s) } // F-182: y que ya no me caben, para que no insista
        if (pesa && !hayTope(s.from, mac, n)) return lleno()
        val dk = day(t); val evs = { k: String -> daily[k]?.takeIf { it.first == dk }?.second ?: 0 }
        if (kind == "EVENT") {
            s.evMin.removeAll { t - it >= 60_000L }
            if (s.evMin.size >= SRV_EV_PER_MIN || evs(s.from) >= SRV_EV_PER_DAY || evs("l|$mac") >= SRV_EV_PER_DAY || totalHoy("ev") >= 4L * SRV_EV_PER_DAY) return refuse("rate-limited: tope del puente")
        }
        if (archivo) { if (!cabeArchivo(s, mac, n)) return lleno() }
        else if (kind == "EVENT" && !cabe(s, mac, d.length, diaLocal(t))) return refuse("rate-limited: tope de textos del puente")
        if (pesa) spend(s.from, mac, n)
        if (archivo) id().let { if (it.isNotEmpty() && it !in pagados) { s.trozos[it] = d.length; if (s.trozos.size > 60) s.trozos.remove(s.trozos.keys.first()) } }
        if (kind == "EVENT") {
            if (!archivo) id().let { if (it.isNotEmpty()) { s.subidos.add(it); if (s.subidos.size > 60) s.subidos.remove(s.subidos.first()) } }
            totalLeft("ev", 1, 4L * SRV_EV_PER_DAY); s.evMin.add(t); daily[s.from] = dk to evs(s.from) + 1; daily["l|$mac"] = dk to evs("l|$mac") + 1
            while (daily.size > 400) daily.remove(daily.keys.first())
        }
        val sock = s.sock ?: return
        if (try { sock.send(d) } catch (e: Throwable) { false }) served++
    }

    // F-150: a quien no me ha ayudado, 50 KB de textos al día, por persona (guardado) y por enlace (decir otro nombre no da otros 50). El que
    // cruza el tope sale. Gemelo en la app: gw_presta.js
    private val subeEnlace = HashMap<String, Pair<Long, Int>>()
    private fun cabe(s: Sess, mac: String, n: Int, dk: Long): Boolean {
        val c = cuenta ?: return true
        if (ayudo(mac, s.from)) return true
        // F-192: quien está de paso, por la marca de su teléfono y no por conexión: reconectar no da otros 50. Sin marca, una cuenta entre todos
        // Un contacto que preguntó de paso (versión anterior, sin saber quién soy) lleva la suya al probar que es él
        val amigo = dueno(mac)?.takeIf { contacto(mac, it) }
        if (amigo == null && synchronized(paso) { mac in paso }) {
            val k = marca(mac) ?: GwRecipCaja.SIN_MARCA
            if (c.sube(k, 0) >= GwRecip.BYTES_DIA) return false
            c.sube(k, n); return true
        }
        val suyo = esEl(mac, s.from) // con el nombre de otro: ni se le cree ni se le pide nada
        if (suyo && c.comprobado(s.from)) return true
        val e = subeEnlace[mac]?.takeIf { it.first == dk }?.second ?: 0
        if (e >= GwRecip.BYTES_DIA || c.sube(s.from, 0) >= GwRecip.BYTES_DIA) { if (suyo) pideComprobante(c, s, mac); return false }
        c.sube(s.from, n)
        subeEnlace[mac] = dk to e + n; if (subeEnlace.size > 300) subeEnlace.remove(subeEnlace.keys.first())
        if (suyo) pideComprobante(c, s, mac)
        return true
    }
    // F-178 (dueño 25-12): los archivos se prestan a todos. A quien dio el comprobante de app oficial lo limita su propia cuenta, y aquí los topes de
    // siempre; los demás (desconocidos, o un teléfono que no lo puede dar) salen de una bolsa común al día (10 MB), entera para uno si nadie más la usa. Con mis
    // datos móviles, además, un máximo al mes entre todos. Gemelo en la app: gw_presta.js
    private val pagados = LinkedHashSet<String>() // trozos ya contados como prestados: el mismo por dos sesiones es uno
    private fun comprobado(mac: String, from: String): Boolean = esEl(mac, from) && cuenta?.comprobado(from) == true
    /** ¿Me queda sitio este mes en mis datos móviles? En Wi-Fi no se gastan. */
    private fun misDatos(c: Cuenta, n: Long): Boolean = wifi() || c.datosQuedan() >= n
    /** ¿Le digo que le paso archivos? Si cabe al menos un trozo más: en los topes por hora y día (F-182), en mis datos del mes y, sin comprobante, en la bolsa. */
    private fun archivosPara(mac: String, from: String): Boolean { if (!hayTope(from, mac, SRV_UP_MAX.toLong())) return false; val c = cuenta ?: return true; return misDatos(c, SRV_UP_MAX.toLong()) && (comprobado(mac, from) || c.bolsaHoy() + SRV_UP_MAX <= GwCuenta.BOLSA_DIA) }
    private fun cabeArchivo(s: Sess, mac: String, n: Long): Boolean {
        val c = cuenta ?: return true
        if (!comprobado(mac, s.from)) {
            if (esEl(mac, s.from)) pideComprobante(c, s, mac, true)
            if (!misDatos(c, n) || !c.bolsa(n)) return false
        }
        return wifi() || c.datos(n)
    }
    /** Dio el comprobante: que sepa que ya le paso archivos, sin esperar a que vuelva a preguntar. */
    @Synchronized private fun yaComprobado(mac: String, from: String) {
        if (canShare() == "ok" && esEl(mac, from)) ofrece(mac, from)
    }
    /** F-182: con la sesión abierta, si cambió lo que le cabe, se le dice con otra oferta. Igual en la app: gw_presta.js, avisa. */
    private fun avisa(s: Sess) { if (!s.open || canShare() != "ok") return; val c = archivosPara(s.mac, s.from); if (c != s.cabe) ofrece(s.mac, s.from) }
    /** Lo que se le dice en una oferta queda apuntado en su sesión: ni se repite ni se calla si cambia. */
    @Synchronized private fun diceSi(mac: String, from: String): Int { val c = archivosPara(mac, from); sess.values.forEach { if (it.mac == mac && it.from == from) it.cabe = c }; return if (c) 1 else 0 }
    private fun ofrece(mac: String, from: String) {
        tx(mac, JSONObject().put("op", "a").put("u", JSONArray(urls())).put("wd", 0).put("w", if (wifi()) 1 else 0).put("f", diceSi(mac, from)).put("h", now() / 60_000L))
    }
    private fun pideComprobante(c: Cuenta, s: Sess, mac: String, archivo: Boolean = false) { c.pide(s.from, archivo)?.let { tx(mac, JSONObject().put("op", "ct").put("d", it)) } }
    // El préstamo cuenta cuando el relé ACEPTA lo que subí por él, no por abrir la sesión
    private fun baja(s: Sess, d: String) {
        if ((s.subidos.isEmpty() && s.trozos.isEmpty()) || !d.startsWith("[\"OK\"")) return
        val a = try { JSONArray(d) } catch (e: Exception) { return }
        s.trozos.remove(a.optString(1))?.let { n -> if (a.optBoolean(2, false) && pagados.add(a.optString(1))) { if (pagados.size > 2000) pagados.remove(pagados.first()); cuenta?.presta(n.toLong()); cuenta?.presto(s.from) }; return }
        if (!s.subidos.remove(a.optString(1)) || !a.optBoolean(2, false)) return
        val dk = day(now())
        if (s.prestoDia != dk) { s.prestoDia = dk; cuenta?.presto(s.from) }
    }

    private fun marca(mac: String): String? = marcas?.de(mac)?.let { "m|$it" }
    private fun quien(from: String, mac: String) = listOf(from, (if (synchronized(paso) { mac in paso }) marca(mac)?.let { "link|$it" } else null) ?: GwTopes.enlace(if (synchronized(paso) { mac in paso }) null else dueno(mac), mac))
    /** ¿Caben n bytes en los topes por hora y por día de esa persona y ese enlace, y en el total del día? Sin gastarlos. */
    private fun hayTope(from: String, mac: String, n: Long): Boolean {
        val w = wifi(); val ph = if (w) SRV_WIFI_PER_HOUR else SRV_BLOB_PER_HOUR; val pd = if (w) SRV_WIFI_PER_DAY else SRV_BLOB_PER_DAY
        return topes.cabe(quien(from, mac), n, ph, pd, now())
    }
    private fun spend(from: String, mac: String, n: Long) { topes.gasta(quien(from, mac), n, now()) }

    private fun wakeTok(mac: String, from: String, tok: String, t: Long) {
        if (tok.length < 20 || tok.length > 4096 || canShare() != "ok") return
        if (t - (wakeAt[tok] ?: 0L) < SRV_WAKE_MIN_MS) return
        val lists = listOf("h|$from", "l|$mac").map { k -> wakes.getOrPut(k) { ArrayList() }.also { l -> l.removeAll { t - it >= 3_600_000L } } }
        if (lists.any { it.size >= SRV_WAKE_PER_HOUR } || !totalLeft("wake", 1, 500)) return
        lists.forEach { it.add(t) }; wakeAt[tok] = t
        if (wakeAt.size > 500) wakeAt.remove(wakeAt.keys.first())
        if (wakes.size > 500) wakes.remove(wakes.keys.first())
        try { wake(tok) } catch (e: Throwable) { }
    }

    private fun close(key: String, why: String, quiet: Boolean) {
        val s = sess.remove(key) ?: return
        s.closed = true
        try { s.sock?.close() } catch (e: Throwable) { }
        if (!quiet) tx(s.mac, JSONObject().put("op", "x").put("s", s.sid))
        link.log("Puente a internet sin la app: dejo de prestar internet a ${s.from} ($why)")
    }

    private fun closeReopen(key: String, why: String) {
        val s = sess.remove(key) ?: return
        s.closed = true
        try { s.sock?.close() } catch (e: Throwable) { }
        val mark = "\"s\":\"${s.sid}\""
        synchronized(txLock) { txq[s.mac]?.removeAll { it.contains(mark) && it.contains("\"op\":\"e\"") } } // lo suyo ya no sirve: hueco para el aviso
        tx(s.mac, JSONObject().put("op", "x").put("s", s.sid).put("ok", 0).put("r", 1))
        link.log("Puente a internet sin la app: cierro la sesión de ${s.from} ($why): que la reabra")
    }

    // 06-12 (hallazgo 3): ¿un «sin internet» de hace menos de SRV_BLIP_MS? (cambio de red del que presta: sus relés suelen volver en segundos)
    private var noShareAt = 0L
    private fun blip(share: String, t: Long): Boolean {
        if (share != "sin internet") { noShareAt = 0L; return false }
        if (noShareAt == 0L) noShareAt = t
        return t - noShareAt < SRV_BLIP_MS
    }
    // Sesiones pedidas durante el corte: se abren al volver su internet (netChanged / tick) o, pasado SRV_BLIP_MS, «no»
    private val held = LinkedHashMap<String, Triple<String, String, JSONObject>>()
    private fun holdOpen(mac: String, from: String, p: JSONObject) {
        if (held.size >= SRV_MAX_SESSIONS * 2) held.remove(held.keys.first())
        held["$mac|${p.optString("s")}"] = Triple(mac, from, p)
        link.log("Puente a internet sin la app: $from pide sesión y acabo de perder internet: espero hasta ${SRV_BLIP_MS / 1000} s a que vuelva")
        val left = SRV_BLIP_MS - (now() - noShareAt)
        async { try { sleep(maxOf(0L, left) + 50L) } catch (e: InterruptedException) { }; tick() } // respaldo: sin aviso de la red, se resuelve al vencer
    }
    private fun releaseHeld(share: String, blipping: Boolean) {
        if (held.isEmpty() || (share != "ok" && blipping)) return
        val l = held.values.toList(); held.clear()
        l.forEach { (mac, from, p) -> open(mac, from, p) }  // con internet: se abre; sin él y vencido: open() dice «no»
    }

    /** La escucha nativa abrió un relé (vuelve el internet tras un cambio de red): lo que esperaba sale ya. */
    @Synchronized fun netChanged() = tick(now())

    /** Repaso: sin internet (pasado el margen de un cambio de red) o sin batería se cierran las sesiones; las calladas 10 min, también. */
    @Synchronized fun tick(t: Long = now()) {
        val share = canShare()
        val blipping = blip(share, t)
        releaseHeld(share, blipping)
        if (sess.isEmpty()) return
        sess.entries.toList().forEach { (k, s) ->
            if (share != "ok" && !blipping) close(k, share, false)
            else if (t - s.rxAt > SRV_IDLE_MS) close(k, "sin actividad", false)
            else if (share == "ok") avisa(s)
        }
    }

    /** El enlace se cerró: sus sesiones también. */
    @Synchronized fun linkClosed(mac: String) {
        sess.entries.filter { it.value.mac == mac }.map { it.key }.forEach { close(it, "se fue el enlace", true) }
        porSaber.remove(mac)
        held.values.removeAll { it.first == mac } // F-124: lo que esperaba era de ese enlace, y su nombre también
        synchronized(paso) { paso.remove(mac) }
        marcas?.olvida(mac)
    }

    @Synchronized fun sessions(): Int = sess.size
}
