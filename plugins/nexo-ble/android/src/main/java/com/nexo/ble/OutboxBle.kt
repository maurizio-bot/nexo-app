package com.nexo.ble

import org.json.JSONObject

/**
 * 3269 (PRIORIDAD 1 del dueño, «Bluetooth entero en el servicio nativo», FASE 3; COLA 29): la BANDEJA DE SALIDA también por Bluetooth.
 *
 * La bandeja (NetOutbox) sube por internet lo que la app dejó pendiente. Pero NEXO es no quedarse sin camino: sin internet (el metro,
 * una multitud) el otro puede aparecer por Bluetooth cuando la app ya está dormida o cerrada. Entonces lo pendiente para él sale por
 * ese enlace, escrito por el nativo: es el MISMO paquete que mandaría la app (ya cifrado de punta a punta) y el otro lo confirma igual.
 *
 * De quién es cada enlace: lo que dijo la app al ocultarse (sus enlaces listos) y lo que el propio enlace dice después (el ping del
 * vigilante o el «quién soy» del otro traen su NEXO ID), igual que lo identifica la app. La confirmación (✓✓) que llega por Bluetooth
 * solo retira el mensaje si viene firmada con la clave de la pareja (si no, se sigue insistiendo y decide la app al volver).
 *
 * Sin Android (JVM: OutboxBleTest). La usan el plugin (app dormida o cerrada con el proceso vivo) y BleSinApp (sin la app).
 *
 * 3315 (COLA 1, puente nativo con la app dormida; dueño 13-11 «cualquier NEXO, esté dormido o no, tiene que servir de puente»): un paquete
 * Jump para OTRO teléfono ('to' ≠ yo) que llega con la app dormida o cerrada se quedaba aquí: nadie lo reenviaba, el que lo mandó reintentaba
 * ×8 y quedaba ⏳ (vivo nx09acdb61, 14-11). Ahora el nativo lo REENVÍA tal cual (ya va cifrado para el destino; solo sube 'hp') por el enlace
 * de ese destino si lo tiene, y si aún no, lo guarda unos minutos y sale en cuanto ese enlace hable. La ✓✓ del destino de vuelta al que lo
 * mandó viaja igual. SIN custodia ('rk'): el que lo mandó conserva su copia y sus otros caminos (internet, otro puente) hasta la ✓✓ de punta a
 * punta; en el peor caso queda como antes, nunca peor. Con poca batería no reenvía mensajes (la misma regla que el puente de la app).
 */
class OutboxBle(
    private val me: () -> String,
    private val bg: () -> NetBg?,
    private val keyOf: (String) -> ByteArray?,
    private val link: Link,
    /** 3315: ¿hay batería para hacer de puente? (como canRelay de la app: cargando, ≥ 15 % o ≥ 30 % en ahorro) */
    private val relayOk: () -> Boolean = { true },
    /** 14 E5c: el decisor único (gemelo de src/core/ruta/elegir.js); solo ORDENA. En las pruebas se inyecta uno que falla o da plan vacío. */
    private val planificar: (JSONObject, String) -> JSONObject = { h, tipo -> RutaElegir.elegir(h, tipo) },
    private val now: () -> Long = { System.currentTimeMillis() },
) {
    init { BlePerfil.registra("bandeja") { pending() }; BlePerfil.registra("reto") { val t = retoAt; t != 0L && now() - t < 60_000L } } // F7: con cola (propia o de relé) el escaneo/anuncio va en modo alto
    interface Link {
        /** ¿Se puede escribir ya por ese enlace? (conectado y, si es entrante, suscrito) */
        fun ready(mac: String): Boolean
        /** Escribe el paquete por ese enlace (lo parte según su MTU). false = cola llena: más tarde. */
        fun send(mac: String, json: String): Boolean
        fun log(msg: String)
        /** F-70: bytes que caben en una escritura por ese enlace (MTU - 3). */
        fun porEscritura(mac: String): Int = 20
    }

    companion object {
        /** Concierto (nativo, propuesta A): quien atiende la marca `cs` de «te busco» (ConciertoNative; null en las pruebas JVM). */
        @Volatile var ccHook: ((String, String) -> Unit)? = null
        /** La bandeja que está oyendo ahora (la del plugin o la de BleSinApp): por ella sale la ubicación del concierto. */
        @Volatile var current: OutboxBle? = null
        private val CS_RE = Regex("^gr[0-9a-z]{8}\\.\\d{1,15}\\.[A-Za-z0-9+/]{16}$")
        /** (de, marca) de un sobre de mensaje que trae la marca del concierto por fuera, o null. */
        fun ccMarkOf(json: String, me: String): Pair<String, String>? {
            if (json.length > 200_000 || !json.contains("\"cs\":\"gr")) return null
            return try {
                val o = JSONObject(json)
                val cs = o.optString("cs"); val from = o.optString("from").lowercase().trim()
                if (CS_RE.matches(cs) && Regex("^nx[0-9a-z]{8}$").matches(from) && o.optString("to").lowercase().trim() == me.lowercase().trim()) Pair(from, cs) else null
            } catch (e: Exception) { null }
        }
        const val MAX_LINKS = 64
        // 3315: el puente nativo (Jump con la app dormida)
        const val RELAY_MAX_HOPS = 8            // MAX_HOPS de la app
        const val RELAY_HOLD_MS = 10 * 60_000L  // sin enlace con el destino: se guarda 10 min (luego decide el que lo mandó, que lo sigue teniendo)
        const val RELAY_HOLD_MAX = 32
        const val APP_SKIP_MS = 60_000L         // 3331: la app no repite lo que el nativo reenvió hace < 1 min (sus reintentos siguen después)
        const val RELAY_AGAIN_MS = 30_000L      // el que lo mandó lo repite (no tiene custodia): reenviarlo otra vez solo pasados 30 s
        private val RELAY_TYPES = setOf("chat", "sx", "ack", "read_receipt")
        private val RELAY_ID = Regex("^[A-Za-z0-9_.:-]{4,96}$")
        /** Tope de lo que el puente sostiene de un mismo enlace a la vez (que uno solo no llene lo guardado). */
        const val RELAY_HOLD_PER_LINK = 8
        const val RQ_PER_LINK_MIN = 30          // como la app: búsquedas por minuto que se atienden de un mismo enlace
        const val RELAY_PER_LINK_MIN = 120      // 3320: paquetes para otros por minuto que se reenvían de un mismo enlace (que nadie gaste la batería del puente)
        // 3316: la tubería de flujos (textos largos y archivos por Jump)
        const val PIPE_MAX = 16
        const val PIPE_PER_LINK = 4
        const val PIPE_IDLE_MS = 120_000L       // sin trozos ni confirmaciones 2 min: se cierra
        const val PIPE_DONE_MS = 30_000L        // ya confirmado entero: 30 s por si se repite la confirmación final
        const val PIPE_MAX_CHUNKS = 200_000
        /** 3315 (paso 2): una búsqueda 'rq' bien formada: (id, quién busca, a quién) o null. */
        fun rqOf(json: String): Triple<String, String, String>? = try {
            val o = JSONObject(json)
            val id = o.optString("id"); val from = o.optString("from").trim().lowercase(); val dst = o.optString("dst").trim().lowercase()
            val nx = Regex("^nx[0-9a-z]{8}$")
            if (o.optString("type") != "rq" || id.isEmpty() || id.length > 96 || !nx.matches(from) || !nx.matches(dst)) null else Triple(id, from, dst)
        } catch (e: Exception) { null }
        /**
         * 3315: ¿es un paquete Jump para otro teléfono que el nativo puede reenviar? (destino, clave para no repetir, el paquete con 'hp'+1, ¿es
         * un mensaje? —para la regla de batería—) o null. Nunca se confía en lo que llega: tipos, ids, destino y saltos se comprueban.
         */
        fun relayOf(json: String, me: String): Relay? {
            if (json.length > 6000 || !json.startsWith("{") || !json.contains("\"to\"")) return null
            return try {
                val o = JSONObject(json)
                val type = o.optString("type")
                val to = o.optString("to").trim().lowercase()
                val id = o.optString("msgId")
                val my = me.trim().lowercase()
                if (type !in RELAY_TYPES || my.isEmpty() || to == my || !Regex("^nx[0-9a-z]{8}$").matches(to) || !RELAY_ID.matches(id)) return null
                val hp = maxOf(0, o.optInt("hp", 0)) + 1
                if (hp > RELAY_MAX_HOPS) return null
                // Seguridad 07-12: la clave lleva la huella del contenido (sin 'hp'): un paquete FALSO con el msgId real (va en claro) ya no
                // hace que el real se tome por «ya reenviado» (relayed/nativeSent) ni ocupa su sitio en lo guardado (held)
                o.remove("hp")
                val fp = fingerprint(o.toString())
                o.put("hp", hp)
                // primer salto de un mensaje no sellado: el enlace es de quien lo escribió (para devolverle su ✓✓ por aquí)
                val origin = if (hp == 1 && type != "sx") (o.optString("from").ifEmpty { o.optString("fromNexoId") }).trim().lowercase() else ""
                Relay(to, "$type:$id:$to#$fp", o.toString(), type == "chat" || type == "sx", hp, if (origin != my && Regex("^nx[0-9a-z]{8}$").matches(origin)) origin else "")
            } catch (e: Exception) { null }
        }
        /** Seguridad 07-12: huella (SHA-256, 128 bits en hex) de un paquete de paso. */
        fun fingerprint(s: String): String = java.security.MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8))
            .take(16).joinToString("") { "%02x".format(it) }
        const val CHALLENGE_RETRY_MS = 4000L
        private val rnd = java.security.SecureRandom()
        fun randomHex(bytes: Int): String { val b = ByteArray(bytes); rnd.nextBytes(b); return b.joinToString("") { "%02x".format(it) } }
        /** 3A: ¿la respuesta al reto es del contacto? (firma de la pareja de «or|reto|él|yo») */
        fun answerValid(json: String, n: String, nx: String, me: String, key: ByteArray?): Boolean {
            if (key == null || key.isEmpty()) return false
            return try {
                val o = JSONObject(json)
                if (o.optString("type") != "or" || o.optString("n") != n || (o.has("from") && o.optString("from").trim().lowercase() != nx)) return false // sin decir quién es: al reto que no lo dice
                val exp = NetBg.ackMac(key, "or|$n|$nx|${me.lowercase()}")
                java.security.MessageDigest.isEqual(exp.toByteArray(Charsets.UTF_8), o.optString("a").toByteArray(Charsets.UTF_8))
            } catch (e: Exception) { false }
        }
        /**
         * La confirmación (✓✓ o leído) que llegó por Bluetooth, si vale para retirar el mensaje: (quién confirma, msgId). Solo con la
         * firma de la pareja (la misma regla que la app con un contacto moderno: «type|msgId|quien confirma|yo»).
         */
        /**
         * Esperas eternas, punto 4: un paquete «acks» (varios acuses de un enlace juntos) como los acuses sueltos que lleva, en el mismo
         * formato (para comprobarlos con signedReceipt, uno por uno). Vacío si no es uno.
         */
        fun splitAcks(json: String): List<String> {
            if (json.length > 6000 || !json.startsWith("{") || !json.contains("\"acks\"")) return emptyList()
            return try {
                val o = JSONObject(json)
                if (o.optString("type") != "acks") return emptyList()
                val l = o.optJSONArray("l") ?: return emptyList()
                val from = o.optString("from")
                (0 until minOf(l.length(), 60)).mapNotNull { i ->
                    val it = l.optJSONObject(i) ?: return@mapNotNull null
                    val m = it.optString("m").takeIf { s -> s.isNotEmpty() && s.length <= 100 } ?: return@mapNotNull null
                    val r = JSONObject().put("v", 1).put("type", if (it.optString("t") == "r") "read_receipt" else "ack").put("msgId", m).put("from", from)
                    if (it.optString("a").isNotEmpty()) r.put("a", it.optString("a"))
                    if (it.optInt("g") == 1) r.put("got", 1)
                    r.toString()
                }
            } catch (e: Exception) { emptyList() }
        }
        fun signedReceipt(json: String, me: String, keyOf: (String) -> ByteArray?): Pair<String, String>? {
            val mid = NetOutbox.receiptOf(json) ?: return null
            return try {
                val o = JSONObject(json)
                val from = o.optString("from").trim().lowercase()
                val a = o.optString("a")
                val key = keyOf(from) ?: return null
                if (a.isEmpty() || me.isEmpty()) return null
                val exp = NetBg.ackMac(key, "${o.optString("type")}|$mid|$from|${me.lowercase()}")
                if (java.security.MessageDigest.isEqual(exp.toByteArray(Charsets.UTF_8), a.toByteArray(Charsets.UTF_8))) from to mid else null
            } catch (e: Exception) { null }
        }
    }

    /** 3315: un paquete Jump que el nativo reenvía (o guarda hasta que el enlace del destino hable). */
    class Relay(val to: String, val key: String, val json: String, val msg: Boolean, val hp: Int, val origin: String = "") {
        /** «tipo:msgId» para el registro (la clave lleva además destino y huella) */
        val name: String get() = key.substringBefore('#').substringBeforeLast(':')
        var from = ""      // enlace por el que llegó (no se le devuelve)
        var at = 0L        // cuándo llegó
    }
    private val held = LinkedHashMap<String, Relay>()   // clave → paquete esperando el enlace de su destino
    private val relayed = LinkedHashMap<String, Long>() // clave → cuándo se reenvió (para no repetirlo en cada reintento del que lo mandó)
    private val nativeSent = LinkedHashMap<String, Long>() // 3331: clave → cuándo lo reenvió el NATIVO (no la app)
    /** Cuántos paquetes de otros reenvió el nativo (para el registro y las pruebas). */
    @Volatile var relayedCount = 0
        private set

    private val linkNx = LinkedHashMap<String, String>() // enlace (dirección normalizada) → NEXO ID
    // Decisión del dueño 23-11 (3A, auditoría puntos 3/4/8 y S-B4): antes de escribir lo pendiente por un enlace que no identificó la app,
    // un RETO: el enlace tiene que contestar con la firma de la pareja (solo el contacto de verdad la tiene). Antes bastaba con que el
    // enlace DIJERA ser el contacto (o copiara su código del aire) para recibir el paquete cifrado y ver el sobre (de quién, para quién).
    private val proven = java.util.concurrent.ConcurrentHashMap<String, String>() // enlace → NEXO ID ya comprobado (la app o el reto); sin cerrojo: el puente lo lee con el suyo puesto (F-150)
    private val asked = HashMap<String, Pair<String, Long>>()      // enlace → (reto, cuándo se mandó)
    // F-157: el último, sin cerrojo. PORQUÉ: BlePerfil lo pregunta con el del plugin o el de la bandeja puestos, y desde aquí se piden esos dos: se cruzaban
    @Volatile private var retoAt = 0L
    private fun retos() { retoAt = asked.values.maxOfOrNull { it.second } ?: 0L }

    /** La app dice de quién es un enlace listo (al ocultarse): la app ya lo comprobó con el cifrado. */
    @Synchronized fun seed(mac: String, nx: String) { val n = nx.trim().lowercase(); learn(mac, n); if (linkNx[mac] == n) proven[mac] = n }
    /**
     * E3 dormida (02-12): un enlace que SOLO dice ser de ese contacto (una conexión de Wi-Fi local que la app no llegó a comprobar): se
     * anota, y antes de mandarle nada pasa el reto 3A como un enlace Bluetooth desconocido.
     */
    @Synchronized fun claim(mac: String, nx: String) { proven.remove(mac); asked.remove(mac); retos() /* F-69: es otra conexión: lo que demostró la anterior no vale */; learn(mac, nx.trim().lowercase()) }
    /**
     * El enlace que abrió el teléfono quedó listo. Con algo pendiente para él, como siempre (seed). F-BTSINRED-c: si se le buscaba solo por
     * estar sin internet, su código en el aire no basta: pasa el reto (quien lo copiara dejaría de hacer buscar al de verdad).
     */
    @Synchronized fun abierto(mac: String, nx: String) {
        val n = nx.trim().lowercase()
        if (n !in cerca(setOf(n))) { seed(mac, n); return }
        claim(mac, n)
        if (linkNx[mac] == n && link.ready(mac)) challenge(mac, n, now())
    }
    /** El enlace se cerró. */
    @Synchronized fun closed(mac: String) { linkNx.remove(mac); proven.remove(mac); asked.remove(mac); retos(); gw?.linkClosed(mac) }
    /** 3321: el puente a internet sin la app (lo pone quien crea esta bandeja). */
    @Volatile var gw: GwServe? = null
        set(v) { field = v; v?.contacto = { mac, from -> esDeContacto(mac, from) }; v?.espera = { mac, from -> sinProbar(mac, from) }; v?.dueno = { mac -> proven[mac] } }
    /** SEG-S: dice ser un contacto que entiende el reto nuevo y no lo ha demostrado: se le pide (true) y hasta entonces no se le contesta. */
    @Synchronized private fun sinProbar(mac: String, from: String): Boolean {
        val nx = linkNx[mac] ?: from
        if (b2Key(nx) == null || proven[mac] == nx) return false
        learn(mac, nx); return !challenge(mac, nx, now()) && nx in OutboxChallenge.nuevos // F-150: a uno de antes se le pide, pero no se le hace esperar
    }
    // F-124: el dueño que se le conoce al enlace; si aún no se sabe, quien dice ser
    @Synchronized private fun esDeContacto(mac: String, from: String) = b2Key(linkNx[mac] ?: from) != null
    @Synchronized fun nxOf(mac: String): String? = linkNx[mac]

    private fun learn(mac: String, nx: String): Boolean {
        if (mac.isEmpty() || !Regex("^nx[0-9a-z]{8}$").matches(nx)) return false
        if (linkNx[mac] == nx) return false
        linkNx.remove(mac); linkNx[mac] = nx
        while (linkNx.size > MAX_LINKS) linkNx.remove(linkNx.keys.first())
        return true
    }

    /**
     * Lo que llega por un enlace con la app dormida, cerrada o sin la app (un mensaje corto entero). Devuelve true si el nativo ya lo
     * REENVIÓ para otro (puente 3315/3316): entonces no es para este teléfono y no se le pasa a la app ni al aviso (la app dormida lo
     * habría vuelto a reenviar al despertar: doble envío y cola atrasada).
     */
    @Synchronized fun heard(mac: String, json: String): Boolean {
        // 3321: el puente a internet sin la app (alguien sin internet me pide prestado el mío)
        if (json.length > 20 && json.contains("\"ig\"")) gw?.let { if (it.handle(mac, json)) return true }
        val said = NetOutbox.linkNxOf(json)
        // 3316: un trozo de un flujo (texto largo o archivo) para otro, o la confirmación de su destino: por la tubería
        if (json.length > 20 && (json.contains("\"t\":\"c\"") || json.contains("\"t\":\"f\"") || json.contains("\"t\":\"ba\"") || json.contains("\"t\":\"n\""))) {
            pipeOf(mac, json)?.let { return it }
        }
        val r = relayOf(json, me())
        // 3316: lo que ya dio un salto (una ✓✓ que pasó por otro puente) no es de quien tiene este enlace: no enseña de quién es
        val hopped = said != null && json.contains("\"hp\"") && try { JSONObject(json).optInt("hp", 0) > 0 } catch (e: Exception) { true }
        // E3 dormida: un enlace de Wi-Fi local ya sabe de quién es (su saludo); lo que diga un paquete no lo cambia
        val fresh = said != null && !hopped && !OutboxLan.isLan(mac) && learn(mac, said)
        if (json.length < 600 && json.contains("\"type\":\"or\"")) { onAnswer(mac, json); return false } // 3A: respuesta al reto
        // 3315 (paso 2): «¿quién llega a X?» de un contacto: si X tiene enlace conmigo, «yo» (así se elige un puente dormido sin ruta previa)
        if (json.length < 2000 && json.contains("\"rq\"")) rqOf(json)?.let { onRq(mac, it); return false }
        // 3315: un paquete Jump para otro: a su destino (o a esperar su enlace; entonces también lo ve la app, que si está viva da custodia)
        if (r != null) { if (r.origin.isNotEmpty() && said == null) learn(mac, r.origin); return onRelay(mac, r) }
        // 3315: este enlace habló: lo que se guardó para su NEXO sale ya por él
        current = this
        // Concierto: «te busco» firmado por fuera (la app dormida no lo lee): el nativo lo comprueba y, si vale, manda la ubicación
        ccHook?.let { h -> ccMarkOf(json, me())?.let { (from, cs) -> try { h(from, cs) } catch (e: Throwable) {} } }
        if (held.isNotEmpty()) linkNx[mac]?.let { flushHeld(mac, it) }
        val b = bg() ?: return false
        // F-BTSINRED-c: a quien se busca sin tener nada para él también se le pide que demuestre quién es (si no, se le seguiría buscando enlazado)
        linkNx[mac]?.let { if (proven[mac] != it && link.ready(mac) && (it in b.outbox.seekNxs(now()) || it in b.outbox.nearNxs())) challenge(mac, it, now()) }
        if (b.outbox.size() == 0) return false
        signedReceipt(json, me(), keyOf)?.let { (from, mid) -> b.outboxConfirmed(from, mid, "por Bluetooth") }
        for (one in splitAcks(json)) signedReceipt(one, me(), keyOf)?.let { (from, mid) -> b.outboxConfirmed(from, mid, "por Bluetooth") }
        val nx = linkNx[mac] ?: return false
        if (proven[mac] == nx && (json.contains("\"t\":\"ba\"") || json.contains("\"t\":\"n\""))) trozos.oye(b.outbox, mac, nx, json) // F-70
        if (!b.outbox.hasFor(nx)) return false
        if (fresh) b.outbox.bleFresh(nx) // enlace nuevo con él: lo suyo sale ya (sin esperar el plazo del enlace anterior)
        sendVia(b, mac, nx, now())       // por ESTE enlace, que acaba de hablar (está vivo)
        return false
    }

    // ---------- 3316: la tubería de flujos (textos largos y archivos de Jump) con la app dormida ----------
    /** Un flujo para otro que pasa por aquí: de qué enlace viene, a cuál va, hasta cuándo. */
    class Pipe(val m: String, val dst: String, val fromMac: String, val toMac: String, val n: Int) {
        var last = 0L
        var done = false
    }
    private val pipes = LinkedHashMap<String, Pipe>()
    @Volatile var pipedCount = 0
        private set

    /**
     * 3316 (COLA 1, lo que faltaba del puente nativo): un texto largo o un archivo por Jump va en trozos ('c'/'f'; el 0 lleva el destino
     * 'dt' y los saltos 'hp') y el que lo recibe confirma con 'ba' (bloque, o final con 'f':1) y pide lo que falta con 'n'. Por Jump siempre
     * va en trozos de texto por GATT (sin binario, sin L2CAP ni Wi-Fi Direct: chat_stream.js, l2_fast.js, ble_ack_files.js), así que el
     * nativo hace de TUBERÍA: el trozo 0 abre el paso hacia el enlace listo del destino (a un contacto mío, solo comprobado: reto 3A), los
     * demás trozos de ese id siguen por él y las confirmaciones del destino vuelven al que lo manda. La ventana del que manda la marcan
     * las confirmaciones de punta a punta (aquí no se guarda nada). Sin enlace con el destino no se abre: el que lo manda no recibe
     * confirmación y busca otro camino, como antes. Devuelve true si salió por la tubería; null si no (entonces lo de siempre: lo ve la
     * app, que si está viva hace de puente ella).
     */
    private fun pipeOf(mac: String, json: String): Boolean? {
        val o = try { JSONObject(json) } catch (e: Exception) { return null }
        val t = o.optString("t")
        val m = o.optString("m")
        if (!RELAY_ID.matches(m)) return null
        val now = now()
        expirePipes(now)
        if (t == "ba" || t == "n") {
            val p = pipes[m] ?: return null
            if (mac != p.toMac) return null // solo las del destino, por su enlace
            p.last = now
            if (t == "ba" && o.optInt("f", 0) == 1) p.done = true
            return if (link.ready(p.fromMac) && link.send(p.fromMac, json)) true else null
        }
        if (t != "c" && t != "f") return null
        val i = o.optInt("i", -1); val n = o.optInt("n", -1)
        if (i < 0 || n < 1 || n > PIPE_MAX_CHUNKS || i >= n) return null
        val open = pipes[m]
        if (i > 0) {
            if (open == null || open.fromMac != mac || open.n != n) return null
            open.last = now
            return if (sendPipe(open, json)) true else null
        }
        val my = me().trim().lowercase()
        val dst = o.optString("dt").trim().lowercase()
        if (dst.isEmpty() || dst == my || my.isEmpty() || !Regex("^nx[0-9a-z]{8}$").matches(dst)) return null // para mí o directo: lo de siempre
        val hp = maxOf(0, o.optInt("hp", 0)) + 1
        if (hp > RELAY_MAX_HOPS) return null
        // primer salto: el enlace es de quien lo escribió (su ✓✓ vuelve por aquí: relayOf)
        if (hp == 1) o.optString("fr").trim().lowercase().let { if (it != my && Regex("^nx[0-9a-z]{8}$").matches(it) && linkNx[mac] == null) learn(mac, it) }
        o.put("hp", hp) // 'hp' no entra en la comprobación 'k' del trozo (ble_ack_shared _chunkCheck)
        val out = o.toString()
        if (open != null && open.fromMac == mac && open.dst == dst && open.n == n) { open.last = now; return if (sendPipe(open, out)) true else null } // el trozo 0 otra vez
        if (!relayOk()) { link.log("Puente sin la app: batería baja: no paso el flujo $m para $dst"); return null }
        if (!relayBudget(mac, now)) return null // 3320: tope por enlace (abrir tuberías también cuenta)
        val to = relayLink(dst, mac, now) ?: run {
            link.log("Puente sin la app: flujo $m para $dst: sin enlace comprobado con él ahora")
            return null
        }
        val mine = pipes.values.filter { it.fromMac == mac }
        if (mine.size >= PIPE_PER_LINK) pipes.remove(mine.first().m)
        while (pipes.size >= PIPE_MAX) pipes.remove(pipes.keys.first())
        val p = Pipe(m, dst, mac, to, n).also { it.last = now }
        pipes.remove(m); pipes[m] = p
        link.log("Puente sin la app: flujo $m ($n trozos) para $dst pasa de $mac a $to (salto $hp)")
        return if (sendPipe(p, out)) true else null
    }

    private fun sendPipe(p: Pipe, json: String): Boolean {
        if (!link.ready(p.toMac)) {
            link.log("Puente sin la app: se cayó el enlace de ${p.dst}: se cierra la tubería del flujo ${p.m} (el que lo manda busca otro camino)")
            pipes.remove(p.m); return false
        }
        // cola llena: el trozo se pierde como en el aire y el que lo manda lo repite (lo que falta lo pide el destino o vence su ventana)
        if (link.send(p.toMac, json)) pipedCount++
        return true
    }

    private fun expirePipes(t: Long) {
        val it = pipes.values.iterator()
        while (it.hasNext()) { val p = it.next(); if (t - p.last > (if (p.done) PIPE_DONE_MS else PIPE_IDLE_MS)) it.remove() }
    }

    /** 3316: flujos que pasan ahora por el nativo (para el registro y las pruebas). */
    @Synchronized fun pipeCount(): Int { expirePipes(now()); return pipes.size }

    /** F-70: fotos, voz, archivos y textos largos, en trozos. */
    val trozos = TrozosSalida(link, now)
    private fun sendVia(b: NetBg, mac: String, nx: String, t: Long): Int {
        if (!link.ready(mac)) return 0
        if (proven[mac] != nx && !challenge(mac, nx, t)) return 0
        var n = 0
        for (x in b.outbox.bleDue(nx, t)) {
            if (x.bt) continue // F-70: abajo, en trozos
            if (!link.send(mac, x.p)) break // cola llena: en el próximo repaso
            b.outbox.bleSent(x.id, t)
            n++
            link.log("Bandeja de salida: ${x.id} para $nx sale por Bluetooth sin la app" + if (x.bleTries > 1) " (intento nº ${x.bleTries})" else "")
        }
        return n + trozos.sirve(b.outbox, mac, nx, t)
    }

    /** Concierto: un paquete corto para nx por un enlace suyo ya listo (la ubicación cifrada para quien me busca). false = sin enlace. */
    @Synchronized fun sendRaw(nx: String, json: String): Boolean {
        val n = nx.lowercase()
        for ((mac, who) in linkNx.entries.toList().asReversed()) if (who == n && link.ready(mac) && link.send(mac, json)) return true
        return false
    }

    /** Repaso periódico: escribe lo que toca por los enlaces listos, el más reciente de cada contacto primero. Devuelve cuántos salieron. */
    @Synchronized fun pump(): Int {
        val b = bg() ?: return 0
        if (b.outbox.size() == 0) return 0
        val t = now()
        var n = 0
        for ((mac, nx) in ordenEnlaces(linkNx.entries.toList().asReversed())) n += sendVia(b, mac, nx, t)
        return n
    }

    /**
     * 14 E5c: pide a RutaElegir SOLO el orden de los caminos de cada contacto (Wi-Fi local «lan:» y Bluetooth, los hechos que el plugin
     * tiene: enlace listo de cada tipo) y reordena sus enlaces dentro de los mismos huecos. NUNCA quita ni cierra ninguno: lo que el plan no
     * nombra va al final; empates = el enlace más reciente primero (orden de entrada). Plan vacío o excepción → el orden de siempre.
     */
    private fun ordenEnlaces(links: List<Map.Entry<String, String>>): List<Pair<String, String>> {
        val base = links.map { it.key to it.value }
        try {
            val out = ArrayList(base)
            for (nx in base.map { it.second }.distinct()) {
                val pos = base.indices.filter { base[it].second == nx }
                val ready = pos.filter { link.ready(base[it].first) }
                val bles = ready.filter { !OutboxLan.isLan(base[it].first) }
                val h = JSONObject().put("lan", ready.any { OutboxLan.isLan(base[it].first) }).put("ble", bles.isNotEmpty())
                // como _rutaHechos (JS): con clave del contacto, ningún BLE listo suyo COMPROBADO = «visto», no «listo» → elegir() lo pone detrás
                if (bles.isNotEmpty() && b2Key(nx) != null && bles.none { proven[base[it].first] == nx }) h.put("sinProbar", JSONObject().put("ble", true))
                val arr = planificar(h, "text").optJSONArray("orden") ?: continue
                if (arr.length() == 0) continue
                val rank = (0 until arr.length()).map { arr.optString(it) }
                val sorted = pos.sortedBy { i -> rank.indexOf(if (OutboxLan.isLan(base[i].first)) "lan" else "ble").let { if (it < 0) Int.MAX_VALUE else it } }
                for (k in pos.indices) out[pos[k]] = base[sorted[k]]
            }
            return out
        } catch (e: Exception) {
            link.log("Bandeja de salida: el decisor de caminos falló (${e.javaClass.simpleName}): orden de siempre")
            return base
        }
    }

    // ---------- 3315: el puente nativo ----------
    private val relayRate = HashMap<String, ArrayList<Long>>() // 3320: enlace → reenvíos del último minuto
    private fun relayBudget(mac: String, t: Long): Boolean {
        val l = relayRate.getOrPut(mac) { ArrayList() }; l.removeAll { t - it >= 60_000L }
        if (l.size >= RELAY_PER_LINK_MIN) return false
        l.add(t); if (relayRate.size > MAX_LINKS) relayRate.remove(relayRate.keys.first())
        return true
    }

    private fun onRelay(mac: String, r: Relay): Boolean {
        val t = now()
        expireRelay(t)
        if (!relayBudget(mac, t)) return false // demasiados de un mismo enlace: lo ve la app (si está viva decide ella)
        if (r.msg && !relayOk()) { link.log("Puente sin la app: batería baja: no hago de puente para ${r.name}"); return false }
        val last = relayed[r.key]
        if (last != null && t - last < RELAY_AGAIN_MS) return true // ya salió hace poco: el reintento del que lo mandó no se reenvía otra vez
        r.from = mac; r.at = t
        val to = relayLink(r.to, mac, t)
        if (to != null && relaySend(to, r, t)) return true // si el envío falla (enlace ocupado), se guarda y sale cuando ese enlace hable
        if (held.containsKey(r.key)) return false
        // tope por enlace y total: sale lo más viejo (quien llena lo guardado se estorba a sí mismo)
        val mine = held.values.filter { it.from == mac }
        if (mine.size >= RELAY_HOLD_PER_LINK) held.remove(mine.first().key)
        while (held.size >= RELAY_HOLD_MAX) held.remove(held.keys.first())
        held[r.key] = r
        link.log("Puente sin la app: ${r.name} para ${r.to}: sin enlace con él ahora, espera a que aparezca (salto ${r.hp})")
        return false
    }

    private val rqSeen = LinkedHashMap<String, Long>()          // id de búsqueda → cuándo (se contesta una vez)
    private val rqRate = HashMap<String, ArrayList<Long>>()     // enlace → búsquedas del último minuto
    /**
     * 3315 (paso 2): la app del que busca camino pregunta a sus vecinos «¿quién llega a X?» ('rq'); un puente con la app dormida no
     * contestaba y nunca se le elegía. Ahora el nativo contesta «yo, a 1 salto» ('rp', lo mismo que la app) si X tiene un enlace listo con
     * él. Solo a quien es mi contacto (el 'rp' lleva mi NEXO ID: la misma regla que la prueba de vida y el «quién soy», decisión 12A) y con batería.
     * No sigue preguntando más allá (eso necesita la app): solo el último salto.
     */
    private fun onRq(mac: String, rq: Triple<String, String, String>) {
        val (id, from, dst) = rq
        val my = me().trim().lowercase()
        if (my.isEmpty() || from == my || dst == my || b2Key(from) == null || !relayOk()) return
        val t = now()
        if (rqSeen.containsKey(id)) return
        rqSeen[id] = t; while (rqSeen.size > 256) rqSeen.remove(rqSeen.keys.first())
        val l = rqRate.getOrPut(mac) { ArrayList() }; l.removeAll { t - it >= 60_000L }
        if (l.size >= RQ_PER_LINK_MIN) return
        l.add(t); if (rqRate.size > MAX_LINKS) rqRate.remove(rqRate.keys.first())
        val reach = linkNx.entries.any { it.value == dst && it.key != mac && link.ready(it.key) }
        if (!reach) return
        if (link.send(mac, JSONObject().put("v", 1).put("type", "rp").put("id", id).put("from", my).put("dst", dst).put("hops", 1).toString()))
            link.log("Puente sin la app: $from busca camino a $dst y tengo enlace con él: le contesto que por mí")
    }

    /** El enlace por el que se puede reenviar a ese NEXO (el más reciente, listo, que no es por donde llegó). A un contacto mío, solo comprobado. */
    private fun relayLink(nx: String, from: String, t: Long): String? {
        val contact = b2Key(nx) != null
        for ((mac, n) in linkNx.entries.toList().asReversed()) {
            if (n != nx || mac == from || !link.ready(mac)) continue
            if (contact && proven[mac] != nx) { challenge(mac, nx, t); continue } // 3A: que demuestre que es él (al contestar sale: flushHeld)
            return mac
        }
        return null
    }

    private fun relaySend(mac: String, r: Relay, t: Long): Boolean {
        if (!link.send(mac, r.json)) return false
        held.remove(r.key)
        relayed.remove(r.key); relayed[r.key] = t
        while (relayed.size > 256) relayed.remove(relayed.keys.first())
        nativeSent.remove(r.key); nativeSent[r.key] = t
        while (nativeSent.size > 256) nativeSent.remove(nativeSent.keys.first())
        relayedCount++
        link.log("Puente sin la app: ${r.name} para ${r.to} sale por $mac (salto ${r.hp})")
        return true
    }

    /**
     * 3331 (lo que quedaba de COLA 1): la app viva y el nativo veían los dos el paquete Jump guardado y lo reenviaban los dos (duplicado:
     * radio gastada, y en una multitud se multiplica). La app pasa por aquí cada paquete que escribe por Bluetooth. Si es uno que ELLA
     * reenvía para otro ('hp' ≥ 1) y el nativo ya lo sacó hace < 1 min, no se escribe (true = ya va); si no, el nativo lo da por salido y
     * deja de guardarlo (no lo repite al aparecer el destino). Lo propio de la app (sin 'hp') no se toca.
     */
    @Synchronized fun appSent(json: String): Boolean {
        val r = relayOf(json, me()) ?: return false
        if (r.hp < 2) return false
        val t = now()
        val n = nativeSent[r.key]
        if (n != null && t - n < APP_SKIP_MS) { link.log("Puente: ${r.name} para ${r.to} ya lo reenvió el nativo: la app no lo repite"); return true }
        if (held.remove(r.key) != null) link.log("Puente: ${r.name} para ${r.to} lo reenvió la app: el nativo ya no lo guarda")
        relayed.remove(r.key); relayed[r.key] = t
        while (relayed.size > 256) relayed.remove(relayed.keys.first())
        return false
    }

    private fun flushHeld(mac: String, nx: String) {
        val t = now()
        expireRelay(t)
        if (!link.ready(mac) || (b2Key(nx) != null && proven[mac] != nx)) {
            if (held.values.any { it.to == nx } && link.ready(mac)) challenge(mac, nx, t)
            return
        }
        for (r in held.values.filter { it.to == nx && it.from != mac }) if (!relaySend(mac, r, t)) break
    }

    private fun expireRelay(t: Long) {
        val it = held.values.iterator()
        while (it.hasNext()) if (t - it.next().at > RELAY_HOLD_MS) it.remove()
    }

    /** 3315: lo que espera el enlace de su destino (para el registro y las pruebas). */
    @Synchronized fun heldCount(): Int { expireRelay(now()); return held.size }

    /** 3271: contactos con algo pendiente y SIN enlace listo: a esos hay que buscarlos y conectar (OutboxDial). */
    @Synchronized fun wanting(): Set<String> {
        val b = bg() ?: return emptySet()
        // esperas eternas, puntos 1 y 2: también a quien la app pidió buscar (seek: algo suyo en su buzón sin ✓✓) aunque la bandeja esté vacía
        // F-BTSINRED-c: y, sin internet, a todos los contactos (near)
        val seek = b.outbox.seekNxs(now()) + b.outbox.nearNxs()
        if (b.outbox.size() == 0 && seek.isEmpty()) return emptySet()
        // 3A (auditoría S-B3/S-B4): solo cuenta un enlace COMPROBADO (la app o el reto); uno que solo dice ser él no frena la búsqueda del de verdad
        val linked = linkNx.entries.filter { link.ready(it.key) && proven[it.key] == it.value }.map { it.value }.toSet()
        return (b.outbox.nxs() + seek).filter { it !in linked }.toSet()
    }

    /**
     * 3280: ¿corre prisa buscar a alguno de esos? Sí si algo suyo aún no lo aceptó ningún relé (sin internet: metro, multitud): entonces
     * el Bluetooth es el único camino y se le busca seguido y con despertador. Si ya está a salvo en el buzón de internet se le busca
     * igual, pero más espaciado (OutboxDial).
     */
    fun urgent(want: Set<String>): Boolean = want.isNotEmpty() && bg()?.outbox?.unsentNxs()?.any { it in want } == true

    /** F-BTSINRED-c: de esos, a quiénes se busca SOLO por estar sin internet (nada suyo pendiente): otro calendario (OutboxDial) y sin prisa. */
    fun cerca(want: Set<String>): Set<String> {
        val o = bg()?.outbox ?: return emptySet()
        val fuertes = o.nxs() + o.seekNxs(now())
        return want.filter { it !in fuertes }.toSet()
    }
    /** F-BTSINRED-c: los enlaces listos y comprobados de ese contacto. */
    @Synchronized fun enlacesDe(nx: String): List<String> = linkNx.entries.filter { it.value == nx && proven[it.key] == nx && link.ready(it.key) }.map { it.key }

    /** ¿Queda algo que podría salir por Bluetooth? (para el repaso periódico) */
    fun pending(): Boolean = bg()?.outbox?.let { it.busca(now()) } ?: false

    // 3A: ¿se puede escribir ya? true = sin clave de ese contacto no hay con qué comprobar (como antes); false = se mandó (o espera) el reto
    private fun challenge(mac: String, nx: String, t: Long): Boolean {
        if (b2Key(nx) == null) { proven[mac] = nx; return true }
        val a = asked[mac]
        if (a != null && t - a.second < CHALLENGE_RETRY_MS) return false
        val n = randomHex(16)
        asked[mac] = n to t
        while (asked.size > MAX_LINKS) asked.remove(asked.keys.first())
        val reto = OutboxChallenge.reto(n, me(), nx, b2Key(nx)) ?: run { retos(); return false }
        retos(); BlePerfil.marca(t) // F7: kx/ack (reto) pendiente = modo alto
        if (!link.send(mac, reto)) { asked.remove(mac); retos(); return false } // no salió: el siguiente intento no espera
        link.log("Bandeja de salida: reto a $mac (dice ser $nx) antes de mandarle lo suyo")
        return false
    }
    // Seguridad 07-12: null SOLO = no es mi contacto (sin clave). Si leer la clave FALLA no se trata como «sin clave» (eso se saltaba el
    // reto y le entregaba lo suyo a cualquiera que dijera ser él): una clave vacía = contacto cuya firma no se puede comprobar → reto
    // obligatorio y ninguna respuesta vale (answerValid rechaza la clave vacía).
    private fun b2Key(nx: String): ByteArray? = try { keyOf(nx) } catch (e: Throwable) { ByteArray(0) }
    private fun onAnswer(mac: String, json: String) {
        val nx = linkNx[mac] ?: return
        val a = asked[mac] ?: return
        val ok = answerValid(json, a.first, nx, me(), b2Key(nx))
        if (!ok) { link.log("Bandeja de salida: $mac no supo contestar el reto de $nx: no se le manda nada"); return }
        asked.remove(mac); retos(); proven[mac] = nx
        link.log("Bandeja de salida: $mac es $nx (reto contestado)")
        flushHeld(mac, nx) // 3315
        gw?.probado(mac) // SEG-S: lo que preguntó mientras tanto
        val b = bg() ?: return
        sendVia(b, mac, nx, now())
    }
}

/** 3A: el reto antes de entregar sin la app (lo que se firma y quién contesta). */
object OutboxChallenge {
    /**
     * SEG-S: contactos cuya versión entiende el reto que no dice quién pregunta: {type:'oc', n, k}, k = firma de la pareja de «oc|n|yo|él». Solo ese
     * contacto, probando sus claves, sabe de quién es. A los demás (versión anterior), el de siempre, con `from`. Lo da la app con las claves.
     */
    val nuevos: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()
    private const val MAX_CLAVES = 3000; private const val POR_MINUTO = 30
    private val vistos = LinkedHashSet<String>()                    // retos ya contestados: repetido por otro no vale
    private val pruebas = LinkedHashMap<String, ArrayDeque<Long>>() // enlace → cuándo se probaron las claves
    @Synchronized private fun primera(n: String): Boolean { if (!vistos.add(n)) return false; if (vistos.size > 500) vistos.remove(vistos.first()); return true }
    @Synchronized private fun cabe(enlace: String, n: String): Boolean {
        if (n in vistos) return false
        val t = System.nanoTime() / 1_000_000; val l = pruebas.getOrPut(enlace) { ArrayDeque() }
        while (l.isNotEmpty() && t - l.first() > 60_000) l.removeFirst()
        if (pruebas.size > 100) pruebas.remove(pruebas.keys.first { it != enlace })
        if (l.size >= POR_MINUTO) return false
        l.addLast(t); return true
    }
    private val N = Regex("^[0-9a-f]{16,64}$"); private val NX = Regex("^nx[0-9a-z]{8}$")

    /** F-209: ¿es un reto? Lo atiende siempre el nativo y no es un mensaje. El tipo, el del paquete: no basta con que el texto lo lleve dentro. */
    fun es(json: String): Boolean = json.length < 400 && json.contains("\"type\":\"oc\"") && try { JSONObject(json).opt("type") == "oc" } catch (e: Exception) { false }

    /** El reto que se le manda a [nx]; null = lo entiende sin nombre pero su clave no se puede leer ahora: no se manda ninguno. */
    fun reto(n: String, me: String, nx: String, key: ByteArray?): String? {
        val o = JSONObject().put("v", 1).put("type", "oc").put("n", n); val yo = me.trim().lowercase()
        if (nx !in nuevos) return o.put("from", yo).toString()
        if (key == null || key.isEmpty()) return null
        return o.put("k", NetBg.ackMac(key, "oc|$n|$yo|$nx")).toString()
    }
    /**
     * La respuesta a un reto: la manda quien lo recibe si el que pregunta es su contacto (sign = firma de pareja). [ids] = mis contactos con clave.
     * De quien ya lo manda sin nombre, el de siempre no vale por Bluetooth (cualquiera puede decir que es él); por Wi-Fi local ([lan]) la app aún lo usa.
     * Al reto sin nombre se contesta también sin nombre: quien lo pregunta ya sabe a quién, y no enseña de quién es. Cada reto se contesta una vez.
     */
    fun answer(json: String, me: String, sinApp: Boolean = false, lan: Boolean = false, enlace: String = "", ids: () -> Collection<String> = { SobreOculto.claves.keys }, sign: (String, String) -> String?): String? = try {
        val o = JSONObject(json); val n = o.optString("n"); val yo = me.trim().lowercase(); val k = o.optString("k")
        if (o.optString("type") != "oc" || !N.matches(n)) null
        else {
            val from = if (k.isEmpty()) o.optString("from").trim().lowercase().takeIf { NX.matches(it) && (lan || it !in nuevos) }
                else if (!cabe(enlace, n)) null
                else ids().take(MAX_CLAVES).firstOrNull { nx -> try { sign(nx, "oc|$n|$nx|$yo")?.let { igual(it, k) } == true } catch (e: Exception) { false } }
            if (from == null) null
            else sign(from, "or|$n|$yo|$from")?.let { a ->
                if (k.isNotEmpty() && !primera(n)) return null
                val r = JSONObject().put("v", 1).put("type", "or").put("n", n).put("a", a); if (k.isEmpty()) r.put("from", yo)
                if (sinApp) sign(from, "ors|$n|$yo|$from")?.let { b -> r.put("s", b) }
                r.toString()
            }
        }
    } catch (e: Exception) { null }
    private fun igual(a: String, b: String) = java.security.MessageDigest.isEqual(a.toByteArray(Charsets.UTF_8), b.toByteArray(Charsets.UTF_8))
}

/**
 * E3 con la app DORMIDA (dueño 02-12: «NEXO = todos los caminos»): la bandeja de salida también por el WI-FI LOCAL. Antes, dormida, lo
 * pendiente solo salía por Bluetooth (OutboxBle) e internet (NetOutbox): con el otro en la misma Wi-Fi SIN internet (una red de evento
 * saturada, un router sin salida) y fuera del alcance del Bluetooth, quedaba ⏳ hasta abrir la app aunque la conexión Wi-Fi siguiera viva
 * (LanHub la sostiene en el nativo). Ahora cada conexión Wi-Fi es un enlace más de OutboxBle con nombre «lan:<NEXO ID>»: mismo paquete,
 * mismos reintentos, misma ✓✓ firmada para retirarlo y el mismo reto 3A si la app no la comprobó.
 */
object OutboxLan {
    const val PREFIX = "lan:"
    fun mac(nx: String) = PREFIX + nx.trim().lowercase()
    fun isLan(mac: String) = mac.startsWith(PREFIX)
    fun nxOf(mac: String): String? = if (isLan(mac)) mac.substring(PREFIX.length) else null
}
