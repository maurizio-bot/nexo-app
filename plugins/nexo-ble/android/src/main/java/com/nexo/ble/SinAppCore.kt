package com.nexo.ble

import org.json.JSONObject

/**
 * 3254 (PRIORIDAD 1 del dueño, 19-11: «Bluetooth en el servicio nativo», fase 1; #87): recibir por Bluetooth SIN la app.
 *
 * Hasta ahora el servidor GATT vivía en el plugin (la app). Si Android mataba el proceso y NEXO volvía sola (3189: reinicio del
 * teléfono, actualización, alarma de vigilancia, toque FCM), el servicio estaba en marcha y escuchaba internet (3192), pero por
 * Bluetooth no anunciaba ni recibía nada hasta que alguien abría la app (Marcos 17-11: «Bluetooth muerto tras reiniciar»).
 *
 * Esta clase es lo que hace el servicio con lo que llega por su propio servidor GATT cuando no hay app en el proceso. Es lo MISMO
 * que la app cerrada con el proceso vivo (closedReceive, ronda 2758), sin depender del plugin:
 *  - junta los trozos de cada enlace (texto JSON y trozos binarios, como PluginRx);
 *  - contesta la prueba de vida del enlace (`lp` → `lpa` con `aw:0`: no hay app; fase 2 de Bluetooth, paso 2; antes el pong del ping
 *    del vigilante, 3009) y «quién soy» (kx con rq:1 → tarjeta guardada, 3012);
 *  - un mensaje entero: al buzón (BgInbox, lo recoge la app al abrir), confirmación de entrega firmada (✓✓) y aviso;
 *  - lo que llega en trozos (foto, voz, archivo, texto largo): al buzón, confirmado trozo a trozo (TrozosBt, F-37);
 *  - confirmaciones: al buzón; lo que llega por Jump para mí: solo aviso (el otro lo reenvía al abrir).
 * Sin Android: se prueba en JVM (SinAppCoreTest). El servidor GATT y los avisos de verdad están en BleSinApp.
 */
class SinAppCore(private val me: String, private val sink: Sink, private val now: () -> Long = { System.currentTimeMillis() }) {

    interface Sink {
        /** Manda un mensaje corto por el mismo enlace (respuesta a la prueba de vida, tarjeta, confirmación). */
        fun send(link: String, json: String)
        /** Guarda en el buzón; false = lleno. */
        fun store(link: String, json: String): Boolean
        /** F-37: varios trozos de un envío, de una vez (TrozosBt). */
        fun storeAll(link: String, from: String, trozos: List<String>): Boolean = trozos.all { store(link, it) }
        fun saved(msgId: String, from: String): List<String> = emptyList()
        /** Ese envío entero en disco, ¿es el que mandó? Si no, se quita (BgInbox.integro). */
        fun intact(msgId: String, from: String, marca: String, n: Int): Boolean
        fun fits(from: String, msgId: String, marca: String, suyo: Long, total: Long): Boolean = true
        fun later(ms: Long, f: () -> Unit) = f()
        /** Aviso al usuario. only = solo aviso (no quedó guardado: el otro lo reenvía). */
        fun notify(info: BgInbox.Info, only: Boolean)
        /** D-8b: el mensaje que llegaba en trozos ya está entero en el buzón. */
        fun whole(info: BgInbox.Info) {}
        /** El que llamaba colgó: que deje de sonar. */
        fun callEnded(from: String, offer: String)
        /** F-28: suena una llamada que llegó por este enlace; [reply] escribe por él (CallReject). */
        fun callVia(info: BgInbox.Info, link: String, reply: (String) -> Unit) {}
        /** La tarjeta «quién soy» que dejó la app (datos públicos) o null. */
        fun kxCard(): String?
        /** 12A (23-11): ¿el nativo tiene ya las claves de pareja de los contactos? (sin ellas no se sabe quién es contacto) */
        fun hasKeys(): Boolean = false
        /** Firma de la confirmación de entrega para ese contacto, o null si no hay clave. */
        fun ackSign(from: String, fields: String): String?
        /** F-155: las claves y los bloqueados guardados, si aún no se pudieron leer (ya leídos no cuesta nada). */
        fun asegura() {}
        fun selloDesde(from: String): Long = 0L // SelloMarcas: desde cuándo pone el segundo sello
        fun log(level: String, msg: String)
        /** F-91: algo que se ignora; si es de un bloqueado con evidencia, se guarda aparte (EvidCaja). */
        fun evid(link: String, json: String) {}
        /** 3269: llegó un mensaje corto entero por ese enlace (para la bandeja de salida por Bluetooth: OutboxBle). true = el nativo ya
         *  lo reenvió para otro (puente 3315/3316): no es para este teléfono. */
        fun heard(link: String, json: String): Boolean = false
    }

    companion object {
        const val REASSEMBLY_TIMEOUT_MS = 5000L   // como PluginRx: sin trozos nuevos, lo pendiente se tira
        // lo pendiente que no forma mensaje en 60 s era un mensaje cortado. 03-12 (btcopias.js, MTU 23): 10 s era menos de lo que tarda en llegar un mensaje largo por el Bluetooth más lento (~2 KB = ~115 escrituras de 20 bytes, más la cola de lo urgente): se tiraba A MEDIAS siempre, su resto llegaba sin cabeza y el emisor agotaba los 5 reintentos (la foto de B, 112 trozos). Lo que este tope arreglaba (un resto cortado que se traga lo que viene detrás) ya lo resuelve 3059 al llegar el principio del mensaje siguiente; queda de último recurso.
        const val MAX_PENDING_MS = 60000L
        const val BUFFER_MAX_CHARS = 2 * 1024 * 1024 // S-B5 (23-11): antes 8 M; lo que viaja entero por Bluetooth es mucho menor (lo largo va en trozos)
        const val KX_GAP_MS = 8000L

        /** Primer JSON completo del búfer (respeta cadenas y escapes) y lo que sobra; null si aún no hay ninguno. */
        fun extract(buffer: String): Pair<String, String>? {
            if (buffer.isBlank()) return null
            var i = 0
            while (i < buffer.length) {
                while (i < buffer.length && buffer[i] != '{') i++
                if (i >= buffer.length) return null
                val start = i
                var depth = 0; var inString = false; var esc = false
                var j = i
                var retry = false
                while (j < buffer.length) {
                    val c = buffer[j]
                    if (esc) { esc = false; j++; continue }
                    if (c == '\\') { esc = true; j++; continue }
                    if (c == '"') { inString = !inString; j++; continue }
                    if (!inString) {
                        if (c == '{') depth++
                        else if (c == '}') {
                            depth--
                            if (depth == 0) {
                                val cand = buffer.substring(start, j + 1)
                                // Auditoría 23-11 (S-B5): un bloque que SafeJson rechaza (muy anidado o enorme) se salta ENTERO; antes se
                                // reintentaba desde la llave siguiente y con {{{…}}} el coste era cuadrático (decenas de segundos de CPU)
                                if (SafeJson.reject(cand)) { i = j + 1; retry = true; break }
                                val ok = try { JSONObject(cand); true } catch (e: Throwable) { false }
                                if (ok) return cand to buffer.substring(j + 1)
                                i = start + 1; retry = true
                                break
                            }
                        }
                    }
                    j++
                }
                if (!retry) return null
            }
            return null
        }
    }

    private val bin = BinAssembler()
    private val trozos = TrozosBt({ l, q, x -> sink.storeAll(l, q, x) }, { m, q -> sink.saved(m, q) }, { q, m, a, s, x -> sink.fits(q, m, a, s, x) }, { l, j -> sink.send(l, j) },
        { m, q, a, n -> sink.intact(m, q, a, n) }, { l, i -> received++; ack(l, i); sink.whole(i) }, { ms, f -> sink.later(ms, f) }, { n, m -> sink.log(n, m) }, now) // F-37
    private val buffers = HashMap<String, StringBuilder>()
    private val since = HashMap<String, Long>()
    private val lastChunk = HashMap<String, Long>()
    private val kxSent = HashMap<String, Long>()
    /** Mensajes recibidos (para el registro: «N mensaje(s) por Bluetooth sin la app»). */
    @Volatile var received = 0
        private set

    /** El enlace se cerró: fuera lo pendiente suyo. */
    @Synchronized fun linkClosed(link: String) { buffers.remove(link); since.remove(link); lastChunk.remove(link); bin.reset(link); vida.closed(link) }

    // M5b: la prueba de vida de los enlaces sin la app (SinAppVida). `nxOf` = de quién es el enlace (vacío si no se sabe: va sin firma).
    val vida = SinAppVida(now)
    private val nxDe = HashMap<String, String>()
    /** El repaso de la prueba de vida: manda las preguntas que tocan y devuelve los enlaces medio muertos que hay que cortar. */
    @Synchronized fun vidaTick(live: Collection<String>, slow: (String) -> Boolean, nxOf: (String) -> String): List<String> {
        val (ask, cut) = vida.tick(live, slow)
        for ((link, id) in ask) {
            val nx = nxOf(link); if (nx.isNotEmpty()) nxDe[link] = nx else nxDe.remove(link)
            sink.send(link, LinkLp.build(id, me, nx, false) { n, f -> sink.ackSign(n, f) })
        }
        for (l in cut) nxDe.remove(l)
        return cut
    }

    /** Lo que llega por un enlace (una escritura GATT). */
    @Synchronized fun onBytes(link: String, value: ByteArray) {
        vida.heard(link) // M5b: oír algo por el enlace = vive
        val out = bin.feed(link, value, now())
        out.frames.forEach { handle(link, TrozosBt.conDatos(it.header, it.data)) }
        val text = out.text ?: return
        onChunk(link, String(text, Charsets.UTF_8))
    }

    /** F-69: un mensaje entero por el Wi-Fi local (LanHub ya lo da completo; link = «lan:<NEXO ID>» de la conexión). */
    @Synchronized fun onJson(link: String, json: String) { if (!SafeJson.reject(json)) handle(link, json) }
    /** Por Wi-Fi solo se contesta a lo que manda el mismo contacto de esa conexión. */
    private fun suyo(link: String, from: String): Boolean = OutboxLan.nxOf(link)?.let { it == from.lowercase() } ?: true

    private fun onChunk(link: String, chunk: String) {
        val t = now()
        val pend = buffers[link]
        if (pend != null && pend.isNotEmpty()) {
            val stale = t - (lastChunk[link] ?: t) > REASSEMBLY_TIMEOUT_MS || t - (since[link] ?: t) > MAX_PENDING_MS
            // 3059: si empieza un mensaje nuevo y con lo pendiente no se forma ninguno, lo pendiente era un resto cortado
            // (08-12: salvo que lo pendiente acabe donde toca un valor: el trozo puede ser un objeto interno, SafeJson.expectsValue)
            val cut = !stale && SafeJson.startsMessage(chunk) && !SafeJson.expectsValue(pend) && extract(pend.toString() + chunk) == null
            if (stale || cut) { buffers.remove(link); since.remove(link) }
        }
        lastChunk[link] = t
        if (buffers[link].isNullOrEmpty()) since[link] = t
        val buf = buffers.getOrPut(link) { StringBuilder() }
        buf.append(chunk)
        if (buf.length > BUFFER_MAX_CHARS) { buffers.remove(link); since.remove(link); sink.log("WARN", "búfer de $link pasó el tope sin formar mensaje: descartado"); return }
        var rest = buf.toString()
        while (true) {
            val ex = extract(rest) ?: break
            try { handle(link, ex.first) } catch (e: Throwable) { sink.log("WARN", "mensaje de $link sin procesar (${e.javaClass.simpleName})") }
            rest = ex.second
            since[link] = t
        }
        if (rest.isEmpty()) { buffers.remove(link); since.remove(link) } else buffers[link] = StringBuilder(rest)
    }

    private fun handle(link: String, json: String) {
        sink.asegura()
        // 3321: los frames del puente a internet ('ig') pueden ser trozos de archivo (hasta ~70 KB)
        if (json.length < 6000 || (json.length < 80_000 && json.contains("\"type\":\"ig\""))) try { if (sink.heard(link, json)) return } catch (e: Throwable) { } // 3316: reenviado para otro: nada más
        // Paso 2: la prueba de vida del enlace la contesta siempre el nativo (aquí no hay app: `aw` 0) y no va al buzón ni al aviso
        if (LinkLp.looksLike(json)) { lp(link, json); return }
        if (json.length < 400 && json.contains("\"type\":\"oc\"")) { OutboxChallenge.answer(json, me, sinApp = true, lan = OutboxLan.isLan(link), enlace = link) { f, fields -> sink.ackSign(f, fields) }?.let { sink.send(link, it) }; return } // 3A
        if (json.length < 6000 && json.contains("\"type\":\"kx\"") && json.contains("\"rq\":1") && forContact(json)) kx(link)
        val info = BgInbox.classify(json, me)
        // 2A (23-11): de un contacto cuya clave tenemos, solo con el sello de pareja bueno (si no: ni buzón, ni aviso, ni ✓✓)
        val sello = if ((info.kind == BgInbox.Kind.MESSAGE || info.kind == BgInbox.Kind.NOTIFY_ONLY) && info.from.isNotEmpty())
            BgInbox.sealCheck(json, me, sink.selloDesde(info.from)) { sink.ackSign(info.from, it) } else null
        val suyo = suyo(link, info.from)
        if (sello == false) {
            sink.log("WARN", "mensaje que dice ser de ${info.from} sin su sello de pareja: descartado"); return
        }
        if (info.kind != BgInbox.Kind.IGNORE && suyo && (info.call || info.what == "call")) sink.callVia(info, link) { sink.send(link, it) }
        if (TrozosBt.parece(json)) trozos.llega(link, json, info.takeIf { it.kind == BgInbox.Kind.NOTIFY_ONLY }, (sello == true && suyo) || (info.paso != null && (info.paso.oculto || sello == true))) // F-37, F-251
        when (info.kind) {
            BgInbox.Kind.MESSAGE -> {
                if (!sink.store(link, json)) { sink.log("WARN", "buzón lleno: mensaje de ${info.from} sin guardar"); return }
                received++
                sink.log("INFO", "llega por ${if (OutboxLan.isLan(link)) "Wi-Fi" else "Bluetooth"} sin la app: mensaje de ${info.from} (msgId ${info.msgId})" + if (info.call) " [llamada]" else "")
                ack(link, info)
                if (info.callEnd.isNotEmpty()) sink.callEnded(info.from, info.callEnd)
                if (info.call || !info.quiet) sink.notify(info, false)
            }
            BgInbox.Kind.RECEIPT -> sink.store(link, json)
            BgInbox.Kind.NOTIFY_ONLY -> {
                val entero = info.enteroPorPuente(sello) && SobreOculto.guardaUna(info, json) { sink.store(link, json) } // F-251
                if (entero) { received++; sink.log("INFO", "llega por un puente sin la app: mensaje de ${info.from} (msgId ${info.msgId})"); ack(link, info) }
                if (!info.quiet) sink.notify(info, !entero)
            }
            BgInbox.Kind.IGNORE -> sink.evid(link, json) // F-91
        }
    }

    // Decisión del dueño 23-11 (12A, auditoría S-B8): la tarjeta «quién soy» lleva mi NEXO ID: solo a quien dice ser un contacto
    // (con las claves ya cargadas; sin ellas, como antes, para no romper el vigilante de enlaces de un contacto de verdad)
    private fun forContact(json: String): Boolean {
        if (!sink.hasKeys()) return true
        return try {
            val o = JSONObject(json)
            val from = (o.optString("fromNexoId").ifEmpty { o.optString("from") }).trim().lowercase()
            from.isNotEmpty() && sink.ackSign(from, "who") != null
        } catch (e: Exception) { false }
    }

    private fun lp(link: String, json: String) {
        val p = LinkLp.read(json) ?: return
        if (p.ack) { // M5b: la respuesta a la prueba de vida del servicio
            val ok = LinkLp.check(p, me, nxDe[link] ?: "") { nx, fields -> sink.ackSign(nx, fields) } != LinkLp.Check.MALA
            vida.answered(link, p.id, ok); return
        }
        sink.send(link, LinkLp.answer(p, me, false, sink.hasKeys()) { nx, fields -> sink.ackSign(nx, fields) })
    }

    private fun kx(link: String) {
        val t = now()
        if (t - (kxSent[link] ?: 0L) < KX_GAP_MS) return
        val card = sink.kxCard()
        if (card.isNullOrEmpty()) return
        kxSent[link] = t
        if (kxSent.size > 200) kxSent.clear()
        sink.send(link, card)
    }

    private fun ack(link: String, info: BgInbox.Info) {
        if (info.paso != null) { SobreOculto.respuestas(info, me, now()) { sink.ackSign(info.from, it) }.forEach { sink.send(link, it) }; return } // F-251
        val my = me.lowercase()
        if (my.isEmpty() || info.from.isEmpty() || !suyo(link, info.from)) return
        val o = JSONObject().put("v", 1).put("type", "ack").put("msgId", info.msgId).put("from", my).put("ts", now())
        val a = try { sink.ackSign(info.from, "ack|${info.msgId}|$my|${info.from}") } catch (e: Throwable) { null } // sin firma: el emisor la ignora
        if (a != null) o.put("a", a)
        sink.send(link, o.toString())
    }
}
