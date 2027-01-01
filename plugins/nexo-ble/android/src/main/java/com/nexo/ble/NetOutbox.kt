package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * 3268 (PRIORIDAD 1 del dueño, «Bluetooth entero en el servicio nativo», FASE 3; COLA 29): BANDEJA DE SALIDA nativa.
 *
 * Lo que fallaba (diagnósticos «pendiente_viejo» del 20 y 21-11): un mensaje que se quedó ⏳ porque en ese momento no había camino (sin
 * señal, relés reconectando) no salía hasta que el usuario volvía a ABRIR NEXO. Reenviar era cosa de la app (la página), y Android la
 * duerme a los pocos segundos de bloquear el teléfono, o la cierra. El servicio nativo seguía vivo y con internet, pero no sabía qué
 * había pendiente.
 *
 * Ahora la app le entrega al nativo los TEXTOS pendientes ya cifrados de punta a punta (el mismo paquete que ella subiría al buzón de
 * los relés: el nativo no ve el contenido ni tiene las claves del mensaje) y la escucha de internet (NetBg) los sube en cuanto hay un
 * relé abierto: con la app dormida, cerrada o sin la app (quedan guardados cifrados en reposo: nexo_netbg_out.json). Insiste hasta que
 * llega la ✓✓ del otro (su confirmación entra por la misma escucha) o la app lo retira (lo mandó ella, se borró).
 * Un repetido no hace daño: el que recibe descarta por msgId y vuelve a confirmar.
 *
 * 3281 (remate de la fase 3): también FOTOS y notas de voz pequeñas (hasta 1 MB). La app las deja como las subiría ella al buzón de
 * archivos: el archivo cifrado UNA vez y partido en trozos, cada trozo ya firmado como evento del relé (Chunk), más el aviso para el
 * contacto (p: el puntero, cifrado de punta a punta). El nativo sube los trozos tal cual (no puede leerlos ni cambiarlos) y SOLO cuando
 * todos tienen al menos un relé que los guardó deja salir el aviso: quien lo reciba siempre encuentra el archivo entero.
 *
 * Esta clase es la lista y sus decisiones, sin Android ni red (se prueba en JVM: NetOutboxTest). Al registro va el msgId y el NEXO ID,
 * nunca el contenido.
 */
class NetOutbox {
    /** 14 E5b: el azar de las esperas (r ∈ [0,1); solo las acorta hasta un 10 %, ver RutaCalendario.esperaNet). Inyectable para pruebas. */
    @Volatile var rnd: () -> Double = { kotlin.random.Random.nextDouble() }
    /** p = el paquete ya cifrado para el contacto (va tal cual en el sobre); wake = su token del «toque» (o vacío);
     *  mine = SEG-1: MI boleto del toque para ESE contacto (s2.…), el que va en el sobre en vez del sello general (vacío = el general). */
    class Item(val id: String, val nx: String, val p: String, val addedAt: Long, val wake: String = "", val mine: String = "") {
        /** 3281: los trozos del archivo que hay que subir ANTES de que salga p (vacío = un texto). */
        var chunks: List<Chunk> = emptyList()
        /** La app dice «ya tienes sus N trozos» sin volver a mandarlos (solo vale si de verdad se tienen). */
        var stub = 0
        /** Hasta cuándo NO se empieza a subir (el margen para que lo termine la app si sigue despierta: FILE_GRACE_MS). */
        var holdUntil = 0L
        /** Fase 1b (29-11, testigo A.7.3): la app lo está subiendo AHORA: este margen (ms) se espera antes de subirlo aquí (un solo ejecutor). */
        var graceMs = 0L
        /** F-36: más de 1 MB: los trozos están en el disco (BigSpool) y aquí solo sus ids. */
        var big = false
        fun chunksLeft(): Int = chunks.count { !it.ok }
        /** F-75b: los relés que nombra su puntero: el otro busca ahí los trozos y uno guardado en otro no cuenta (vacío = la app no lo dijo). */
        var rl: List<String> = emptyList()
        /** F-70: su contenido está también partible para Bluetooth y Wi-Fi local (BigSpool.putBt, TrozosSalida). */
        var bt = false
        /** F-70: por internet no puede salir desde aquí (p vacío, o los relés no guardaron sus trozos): solo Bluetooth y Wi-Fi local. */
        var soloBt = p.isEmpty()
        fun porEnlace() = bt || (!soloBt && chunksLeft() == 0)
        var tries = 0
        var nextAt = 0L
        /** Cuándo lo aceptó un relé (0 = aún no): desde ahí está a salvo en el buzón y solo se insiste de tarde en tarde. */
        var okAt = 0L
        var evId = ""
        var woke = false
        /** 3269: por Bluetooth (aparte de internet): cuántas veces se escribió por un enlace y cuándo toca otra vez. */
        var bleTries = 0
        var bleNextAt = 0L
    }

    /** 3281: un trozo de un archivo: el evento del relé ya firmado por la app (se sube tal cual) y su id. */
    /** ev null = de un archivo grande (F-36): se lee del disco al subirlo (own = su mensaje, k = su puesto). */
    class Chunk(val id: String, val ev: String?, val own: String = "", val k: Int = 0) {
        var ok = false
        var sentAt = 0L
        var tries = 0
        /** F-102: por cada conexión por la que salió: ¿sigue en camino a esa hora? (WsCarga) */
        var por: List<(Long) -> Boolean> = emptyList()
        /** ¿Aún no toca darlo por perdido? */
        fun vuela(t: Long) = sentAt > 0L && (t - sentAt < chunkRetryMs(tries) || por.any { it(t) })
    }

    companion object {
        const val MAX_SEEK = 50               // esperas eternas: contactos a buscar (seek) como mucho
        const val MAX_NEAR = 200              // F-BTSINRED-c: contactos a buscar sin internet, como mucho
        const val SEEK_TTL_MS = 24 * 3_600_000L // y durante un día como mucho (como el calendario de la app: _pendingAgeOf)
        const val MAX_ITEMS = 100
        // 3281: archivos
        const val MAX_CHUNKS = 26               // 1 MB en trozos de 40 KB (como OUT_FILE_MAX_BYTES de la app)
        const val MAX_CHUNKS_BIG = 132          // F-36: 5 MB (MAILBOX_MAX_BYTES de la app, el tope del buzón por relés)
        const val MAX_CHUNK_EV = 70_000         // un evento-trozo entero (40 KB en base64 + firma)
        const val MAX_FILE_ITEMS = 4
        const val CHUNK_KIND = 1064             // BLOB_KIND de la app
        const val CHUNK_WINDOW = 3              // trozos subiéndose a la vez (PUBLISH_PARALLEL de la app)
        const val CHUNK_MAX_TRIES = 10          // un trozo que ningún relé guarda tras 10 intentos: lo manda la app al abrirse
        /**
         * La app entrega el archivo al ocultarse aunque ella misma lo esté subiendo en ese momento (lo normal: mandar una foto y
         * bloquear el teléfono). Si sigue despierta lo termina ella y lo retira de aquí; si Android la durmió, a los 20 s empieza el
         * nativo. Así no se sube dos veces lo que la app iba a terminar sola.
         */
        const val FILE_GRACE_MS = 20_000L
        const val TEXT_GRACE_MAX_MS = 30_000L // fase 1b: lo más que se espera a la app por un texto que ella está subiendo
        /** Cuánto esperar la respuesta del relé antes de volver a subir un trozo: 15 s, 30 s, 1 min, 2 min y luego cada 5 min. */
        fun chunkRetryMs(tries: Int): Long = when { tries <= 1 -> 15_000L; tries == 2 -> 30_000L; tries == 3 -> 60_000L; tries == 4 -> 120_000L; else -> 300_000L }
        private val HEX64 = Regex("^[0-9a-f]{64}$")
        private val HEX128 = Regex("^[0-9a-f]{128}$")
        /** El trozo que manda la app (nunca se confía): un evento de relé bien formado, del tipo de los trozos y dentro de los topes. */
        fun chunkOf(ev: String?): Chunk? {
            if (ev == null || ev.length < 100 || ev.length > MAX_CHUNK_EV || !ev.startsWith("{")) return null
            return try {
                val o = JSONObject(ev)
                val id = o.optString("id")
                val content = o.optString("content")
                if (!HEX64.matches(id) || !HEX64.matches(o.optString("pubkey")) || !HEX128.matches(o.optString("sig"))) null
                else if (o.optInt("kind") != CHUNK_KIND || content.isEmpty() || content.length > 60_000 || o.optLong("created_at") <= 0L) null
                else Chunk(id, ev)
            } catch (e: Exception) { null }
        }
        /** Los trozos de un archivo: todos válidos, sin repetidos y dentro del tope; null si algo no cuadra. */
        fun chunksOf(evs: List<String>?): List<Chunk>? {
            if (evs == null || evs.isEmpty() || evs.size > MAX_CHUNKS) return null
            val out = ArrayList<Chunk>()
            for (e in evs) out.add(chunkOf(e) ?: return null)
            return if (out.map { it.id }.toSet().size == out.size) out else null
        }

        /** F-75b: los relés del puntero que da la app (o lo guardado): nunca se confía. */
        fun relesDe(a: JSONArray?): List<String> = (0 until minOf(a?.length() ?: 0, 8)).map { a!!.optString(it) }.filter { it.length < 200 && (it.startsWith("wss://") || it.startsWith("ws://")) }
        fun idOk(id: String): Boolean = ID.matches(id)
        /** F-36: los trozos de un archivo grande por sus ids (el contenido ya está en el disco); up = los que ya subió la app. */
        fun bigOf(own: String, ids: List<String>?, up: Collection<Int> = emptyList()): List<Chunk>? {
            if (ids == null || ids.isEmpty() || ids.size > MAX_CHUNKS_BIG || !ids.all { HEX64.matches(it) } || ids.toSet().size != ids.size) return null
            return ids.mapIndexed { k, id -> Chunk(id, null, own, k).also { it.ok = k in up } }
        }

        /** Tope del paquete: con el sobre, el cifrado y el base64 tiene que entrar en un evento de relé (NetBg.MAX_CONTENT). */
        const val MAX_P = 40000
        const val MAX_AGE_MS = 7 * 86400_000L   // como el buzón de los relés (TTL_MSG): más viejo ya no se guarda allí
        private val NX = Regex("^nx[0-9a-z]{8}$")
        private val ID = Regex("^[A-Za-z0-9_.:-]{4,96}$")
        private val RID_KEY = Regex("^[0-9a-f]{64}(,[0-9a-f]{64})?$") // seguridad 07-12: «v2,v1» (OutboxRid prueba las dos)

        /**
         * Cuánto esperar (SIN azar: el tope) para volver a subirlo; lo que se usa es RutaCalendario.esperaNet con azar hacia abajo. Sin aceptar por ningún relé: 20 s, 40 s… hasta 5 min. Aceptado (a salvo en el buzón) pero
         * sin ✓✓: a los 15 min, a la hora y luego cada 6 h (por si el relé lo perdió; el otro descarta el repetido).
         */
        fun retryMs(tries: Int, accepted: Boolean): Long = RutaCalendario.esperaNetBase(tries, accepted)

        /**
         * 3269: cuánto esperar para volver a escribirlo por Bluetooth si no llega su ✓✓ por ese enlace: 8 s, 16 s, 32 s, 1 min, 2 min y
         * luego cada 5 min (el enlace puede estar a medias; no se martilla).
         */
        fun bleRetryMs(tries: Int): Long = RutaCalendario.esperaBleBase(tries)

        /**
         * 3269: de quién es el enlace por el que llegó este mensaje corto (prueba de vida `lp`/`lpa`: fr —paso 2 de la fase 2 de
         * Bluetooth; antes el ping del vigilante—; «quién soy» o confirmación: from). Es lo mismo que cree la app al identificar un
         * enlace; lo que se manda por él ya va cifrado para su destinatario.
         */
        fun linkNxOf(json: String): String? {
            if (json.length > 6000 || !json.startsWith("{")) return null
            return try {
                val o = JSONObject(json)
                val nx = when (o.optString("type")) {
                    "lp", "lpa" -> o.optString("fr")
                    "kx", "ack", "read_receipt", "acks" -> o.optString("from")
                    else -> ""
                }.trim().lowercase()
                if (NX.matches(nx)) nx else null
            } catch (e: Exception) { null }
        }

        /** ¿Vale como elemento de la bandeja? (lo que manda la app o lo leído del disco: nunca se confía) */
        fun valid(id: String, nx: String, p: String, bt: Boolean = false): Boolean = ID.matches(id) && NX.matches(nx) && (bt || p.isNotEmpty()) && p.length <= MAX_P

        /** msgId que confirma este paquete si es una confirmación de entrega o de lectura (✓✓); null si es otra cosa. */
        fun receiptOf(p: String): String? {
            if (p.length > 2000 || !p.startsWith("{") || !p.contains("\"msgId\"")) return null
            return try {
                val o = JSONObject(p)
                val type = o.optString("type")
                if (type == "ack" || type == "read_receipt") o.optString("msgId").takeIf { it.isNotEmpty() } else null
            } catch (e: Exception) { null }
        }
    }

    private val items = LinkedHashMap<String, Item>()
    /** F-36: el disco de los archivos grandes (null = no hay: esos los manda la app) y si AHORA conviene subirlos (internet sin medir y batería). */
    @Volatile var spool: BigSpool? = null
    @Volatile var bigOk: () -> Boolean = { true }
    /** Mi token del «toque» (va en el sobre de un mensaje nuevo, como hace la app) y la dirección del enviador de toques. */
    @Volatile var myToken = ""; private set
    @Volatile var wakeUrl = ""; private set
    /**
     * 3279: la clave de los códigos rotativos de cada contacto con algo pendiente (NEXO ID → hex 64) y lo que dura una época, para
     * reconocerlo en el aire al buscarlo por Bluetooth (OutboxRid). Solo de quien tiene algo en la bandeja.
     */
    private val rid = HashMap<String, String>()
    @Volatile var ridEpochS = 900L; private set
    @Synchronized fun ridKeys(): Map<String, String> { val nxs = items.values.map { it.nx }.toSet() + seekNxs() + nearNxs(); return rid.filterKeys { it in nxs } }
    private fun ridTodas(): Map<String, String> { val nxs = items.values.map { it.nx }.toSet() + seekNxs() + near; return rid.filterKeys { it in nxs } } // las que se guardan

    /**
     * Esperas eternas, puntos 1 y 2 (diag. 04-12: 3 archivos al S23 esperaron 3 h y el Bluetooth solo lo encontró al abrir la app): lo
     * que ya está en su buzón de internet (✓, sin ✓✓) no está en esta bandeja y el nativo no buscaba a ese contacto por Bluetooth. La
     * app da también a QUIÉN buscar (seek: contactos con algo suyo aún sin ✓✓, hasta SEEK_TTL_MS): el nativo lo busca (OutboxBle.wanting,
     * al ritmo calmado de OutboxDial) y, con el enlace abierto, lo entrega la app. Reemplaza a la lista anterior.
     */
    private val seek = HashMap<String, Long>()
    @Synchronized fun setSeek(nxs: Collection<String>, t: Long = System.currentTimeMillis()): Boolean {
        val next = nxs.map { it.trim().lowercase() }.filter { NX.matches(it) }.take(MAX_SEEK).associateWith { seek[it] ?: (t + SEEK_TTL_MS) }
        val changed = next.keys != seek.keys
        seek.clear(); seek.putAll(next)
        return changed
    }
    @Synchronized fun seekNxs(t: Long = System.currentTimeMillis()): Set<String> { seek.entries.removeAll { it.value <= t }; return seek.keys.toSet() }

    /**
     * F-BTSINRED-c (dueño 21-12): sin internet se busca por Bluetooth a los contactos aunque no haya nada pendiente, también con la app
     * oculta o cerrada. near = todos mis contactos con clave (los da la app); en disco y sin caducar, pero solo cuentan mientras [sinRed]
     * (NetBgHome.salida: sin red, o Wi-Fi sin salida). Con internet es como si no existieran.
     */
    private val near = LinkedHashSet<String>()
    private var nearNuevo = false
    @Volatile var sinRed: () -> Boolean = { false }
    @Synchronized fun setNear(nxs: Collection<String>): Boolean {
        val next = nxs.map { it.trim().lowercase() }.filter { NX.matches(it) }.take(MAX_NEAR).toSet()
        if (next == near) return false
        near.clear(); near.addAll(next); nearNuevo = true
        return true
    }
    @Synchronized fun nearNxs(): Set<String> = if (near.isNotEmpty() && sinRed()) near.toSet() else emptySet()
    /** ¿Hay alguien a quien buscar por Bluetooth ahora? (algo pendiente, alguien que pidió la app, o los contactos si no hay internet) */
    @Synchronized fun busca(t: Long = System.currentTimeMillis()): Boolean = items.isNotEmpty() || seekNxs(t).isNotEmpty() || nearNxs().isNotEmpty()

    @Synchronized fun size() = items.size
    /** F-213: lo que va por internet lo guardó ya algún relé y no toca repetirlo. */
    @Synchronized fun nadaPorSubir(t: Long) = items.values.all { it.soloBt || (it.okAt > 0L && it.nextAt > t) }
    @Synchronized fun ids(): List<String> = items.keys.toList()
    @Synchronized fun get(id: String): Item? = items[id]
    /** F-233: lo que hay y, detrás, lo recién contestado (dos respuestas seguidas salen en orden). Si no cabe todo, cede lo último que dejó la app: lo suyo sale al abrirse. */
    @Synchronized fun con(l: List<Item>): List<Item> = items.values.toList().let { h -> val ids = l.map { it.id }.toSet(); h.filter { it.id !in ids }.take(maxOf(0, MAX_ITEMS - l.size)) + l }
    /** F-233: ¿queda alguna copia de ese mensaje (o de su grupo) que aún no tiene ningún relé ni salió por un enlace? */
    @Synchronized fun faltaSalir(id: String): Boolean = items.values.any { (it.id == id || it.id.startsWith(id + "_")) && it.okAt == 0L && it.bleTries == 0 }

    /**
     * La app da la lista ENTERA de lo pendiente (reemplaza a la anterior). Lo que ya estaba conserva su cuenta de intentos (no se vuelve
     * a subir en el acto lo recién subido). Devuelve si cambió algo que haya que guardar.
     */
    @Synchronized fun set(list: List<Item>, myToken: String = "", wakeUrl: String = "", ridKeys: Map<String, String>? = null, epochS: Long = 0L, t: Long = System.currentTimeMillis()): Boolean {
        val next = LinkedHashMap<String, Item>()
        var files = 0; var conBt = false
        for (it in list) {
            if (next.size >= MAX_ITEMS) break
            if (!valid(it.id, it.nx, it.p, it.bt) || next.containsKey(it.id)) continue
            val old = items[it.id]; if (old == null) LibroRed.shared.bandeja(it.id, false, t)
            // F-70: estaba solo para Bluetooth y ahora trae también TODO lo de internet (con «ya los tienes» no basta: sale en miss y se queda el de antes)
            val x = if (old != null && old.nx == it.nx && !(old.soloBt && it.p.isNotEmpty() && (it.chunks.isNotEmpty() || it.stub == 0))) old else it
            if (old != null && x === it) { conBt = true; it.bt = it.bt || old.bt }
            if (x !== it && x.rl.isEmpty() && x.p == it.p) x.rl = it.rl // F-75b: uno guardado por la versión anterior
            if (x !== it && it.bt && !x.bt) { x.bt = true; conBt = true }
            if (x === it && it.bt) x.holdUntil = t + FILE_GRACE_MS // F-70: la app puede estar mandándolo ella
            // 3281: un archivo. «Ya lo tienes» (stub) solo vale si de verdad se tiene; como mucho MAX_FILE_ITEMS a la vez
            if (x === it && it.stub > 0 && it.chunks.isEmpty()) continue
            if (x.chunks.isNotEmpty()) { if (x.chunks.size > (if (x.big) MAX_CHUNKS_BIG else MAX_CHUNKS) || files >= MAX_FILE_ITEMS) continue; files++; if (x === it) x.holdUntil = t + FILE_GRACE_MS }
            // Fase 1b (testigo): la app lo tiene en vuelo al ocultarse: se le deja terminar (si lo guarda, lo retira; si no, sale aquí)
            if (x === it && it.graceMs > 0) x.nextAt = t + minOf(it.graceMs, TEXT_GRACE_MAX_MS)
            next[it.id] = x
        }
        val tok = if (myToken.length in 20..4096) myToken else ""
        val url = if (wakeUrl.startsWith("https://") && wakeUrl.length <= 300) wakeUrl else ""
        // 3279: las claves de los códigos (ridKeys null = no se dijo nada: se conservan las de quien sigue en la lista)
        val nxs = next.values.map { it.nx }.toSet()
        val seekNow = seekNxs(t)
        val nextRid = (ridKeys ?: rid).filter { (nx, k) -> (nx in nxs || nx in seekNow || nx in near) && RID_KEY.matches(k) }
        val ep = if (epochS > 0) epochS else ridEpochS
        val changed = conBt || nearNuevo || next.keys.toList() != items.keys.toList() || tok != this.myToken || url != this.wakeUrl || nextRid != ridTodas() || ep != ridEpochS
        nearNuevo = false
        val nuevo = next.keys.any { it !in items }
        items.clear(); items.putAll(next)
        if (nuevo) hayNuevo = true
        rid.clear(); rid.putAll(nextRid); ridEpochS = ep
        this.myToken = tok; this.wakeUrl = url
        return changed
    }

    /** La app lo retira (lo mandó ella, llegó su ✓✓ o se borró). */
    private var hayNuevo = false
    /** ¿Entró algo nuevo desde la última vez? (F-157: el modo del Bluetooth lo sube NetBg.outboxSet, ya sin este cerrojo) */
    @Synchronized fun tomaNuevo(): Boolean = hayNuevo.also { hayNuevo = false }
    @Synchronized fun drop(id: String): Boolean = (items.remove(id) != null).also { if (it) LibroRed.shared.quita(id, System.currentTimeMillis()) }

    @Synchronized fun clear(): Boolean { val had = items.isNotEmpty() || near.isNotEmpty() || myToken.isNotEmpty(); items.clear(); rid.clear(); near.clear(); myToken = ""; wakeUrl = ""; return had }

    /** Lo que toca subir ahora. De paso tira lo caducado (más de 7 días: el buzón ya no lo guardaría); expired recibe sus ids. */
    @Synchronized fun due(t: Long, expired: ((String) -> Unit)? = null): List<Item> {
        val it = items.values.iterator()
        while (it.hasNext()) { val x = it.next(); if (t - x.addedAt > MAX_AGE_MS) { it.remove(); expired?.invoke(x.id) } }
        return items.values.filter { x -> x.nextAt <= t && !x.soloBt && x.chunksLeft() == 0 && !(x.big && x.holdUntil > t) } // 3281: el aviso de un archivo, solo con todos sus trozos subidos
    }

    // ---------- 3281: los trozos de los archivos ----------
    /** Trozos que toca subir ahora (sin respuesta del relé y fuera de plazo), sin pasar de CHUNK_WINDOW en vuelo a la vez.
     *  F-75b: con [abiertos] (los relés a los que se puede publicar), el que no tiene ninguno de su puntero espera sin tapar a los demás. */
    @Synchronized fun chunksDue(t: Long, abiertos: Set<String>? = null): List<Chunk> {
        var flying = 0
        val out = ArrayList<Chunk>()
        // F-36: lo pequeño primero (no espera detrás de un archivo de 5 MB) y lo grande solo si conviene ahora
        val big by lazy(LazyThreadSafetyMode.NONE) { try { bigOk() } catch (e: Exception) { false } }
        for (x in items.values.sortedBy { it.big }) for (c in x.chunks) {
            if (x.soloBt || c.ok || x.holdUntil > t || (x.big && !big)) continue
            if (c.vuela(t)) { flying++; continue }
            if (c.tries < CHUNK_MAX_TRIES && (abiertos == null || x.rl.isEmpty() || x.rl.any { it in abiertos })) out.add(c)
        }
        return out.take(maxOf(0, CHUNK_WINDOW - flying))
    }
    @Synchronized fun relesDeTrozo(id: String): List<String> = items.values.firstOrNull { x -> x.chunks.any { it.id == id } }?.rl ?: emptyList()
    @Synchronized fun chunkSent(c: Chunk, t: Long) { c.sentAt = t; c.tries++ }
    @Synchronized fun chunkPor(id: String, sigue: (Long) -> Boolean) { items.values.forEach { x -> x.chunks.firstOrNull { it.id == id }?.let { it.por = it.por.takeLast(5) + sigue } } }
    /** Un relé guardó ese trozo. Devuelve su archivo si es la PRIMERA vez que se guarda ese trozo (para seguir con el siguiente).
     *  F-75b: solo cuenta en un relé de su puntero. */
    @Synchronized fun chunkAccepted(evId: String, url: String = ""): Item? {
        if (evId.isEmpty()) return null
        for (x in items.values) for (c in x.chunks) if (c.id == evId) { if (c.ok || (x.rl.isNotEmpty() && url !in x.rl)) return null; c.ok = true; if (x.chunksLeft() == 0) x.nextAt = 0L; return x }
        return null
    }
    /** Archivos con un trozo que ningún relé guardó tras todos los intentos: no pueden salir desde aquí (los manda la app al abrirse). */
    @Synchronized fun chunkStuck(t: Long): List<Item> = items.values.filter { x ->
        !x.soloBt && x.chunks.any { c -> !c.ok && c.tries >= CHUNK_MAX_TRIES && !c.vuela(t) }
    }
    /** Lo que hay que tener guardado aparte (id del mensaje → sus eventos-trozo): son grandes y no van en el archivo de la lista. */
    @Synchronized fun chunkFiles(): Map<String, List<String>> = items.values.filter { it.chunks.isNotEmpty() }.associate { it.id to it.chunks.mapNotNull { c -> c.ev } }
    /** F-70: los que tienen en disco su contenido para Bluetooth y Wi-Fi local (BigSpool.putBt). */
    @Synchronized fun btIds(): Set<String> = items.values.filter { it.bt }.map { it.id }.toSet()
    @Synchronized fun bigIds(): Set<String> = items.values.filter { it.big }.map { it.id }.toSet()
    /** F-36: la app subió ese trozo: el nativo no lo repite y, mientras ella siga avanzando, le cede el archivo (un solo ejecutor). ¿Cambió algo? */
    @Synchronized fun bigUp(id: String, k: Int, ev: String, t: Long): Boolean {
        val x = items[id]?.takeIf { it.big } ?: return false
        val c = x.chunks.getOrNull(k)?.takeIf { it.id == ev } ?: return false // de ESTE cifrado, no de uno anterior
        x.holdUntil = t + FILE_GRACE_MS
        if (c.ok) return false
        c.ok = true
        return true
    }
    /** F-36: los puestos ya subidos de un archivo grande (la app sigue con los demás); null si no lo es. */
    @Synchronized fun bigDone(id: String): List<Int>? = items[id]?.takeIf { it.big }?.chunks?.filter { it.ok }?.map { it.k }
    /** El evento de ese trozo, de la memoria o del disco. */
    fun chunkEv(c: Chunk): String? = c.ev ?: spool?.read(c.own, c.k, c.id)
    /** F-102: el trozo de ese evento, si su mensaje sigue en la bandeja. */
    fun chunkTexto(id: String): String? = synchronized(this) { items.values.firstNotNullOfOrNull { x -> x.chunks.firstOrNull { it.id == id } } }?.let { chunkEv(it) }
    /** Para la app: cuántos trozos tiene ese archivo y cuántos están ya en los relés. */
    @Synchronized fun chunkState(id: String): Pair<Int, Int> { val x = items[id] ?: return 0 to 0; return x.chunks.size to (x.chunks.size - x.chunksLeft()) }

    /** Se subió a los relés abiertos (aún sin saber si lo aceptaron). */
    /** Va a salir con ese evento (se anota ANTES: el relé puede contestar antes de que acabe el envío). Devuelve el de antes, por si no sale. */
    @Synchronized fun sale(id: String, evId: String): String { val x = items[id] ?: return ""; val antes = x.evId; x.evId = evId; return antes }
    @Synchronized fun published(id: String, evId: String, t: Long) {
        val x = items[id] ?: return
        x.tries++
        x.evId = evId
        x.nextAt = t + RutaCalendario.esperaNet(x.tries, x.okAt > 0, rnd())
    }

    /** SEG-3 (07-12, = net_cal.calListaNueva): el contacto anunció OTRA lista de dónde lee: lo ya aceptado por un relé y aún sin ✓✓ sale
     *  ya otra vez (irá a su lista nueva); lo que espera su primer envío no cambia. Devuelve cuántos. */
    @Synchronized fun leeNueva(nx: String, t: Long): Int { var n = 0; items.values.forEach { if (it.nx == nx && it.okAt > 0 && it.chunksLeft() == 0 && it.nextAt > t) { it.nextAt = t; n++ } }; return n }

    /** Un relé aceptó el evento evId. Devuelve el elemento si es la PRIMERA vez que un relé lo acepta (para el toque y el registro). */
    @Synchronized fun accepted(evId: String, t: Long): Item? {
        if (evId.isEmpty()) return null
        val x = items.values.firstOrNull { it.evId == evId } ?: return null
        if (x.okAt > 0) return null
        x.okAt = t; LibroRed.shared.bandeja(x.id, true, t)
        x.nextAt = t + RutaCalendario.esperaNet(1, true, rnd())
        return x
    }

    /** Llegó la confirmación (✓✓ o leído) de ese contacto para ese mensaje: fuera. */
    @Synchronized fun confirmed(nx: String, msgId: String): Boolean {
        val x = items[msgId] ?: return false
        if (x.nx != nx.lowercase()) return false
        items.remove(msgId); LibroRed.shared.quita(msgId, System.currentTimeMillis(), acuse = true)
        return true
    }

    // ---------- 3269: por Bluetooth ----------
    // (3281: de un archivo que aún está subiendo sus trozos no sale el aviso; con su contenido a mano (bt, F-70) sale él entero, en trozos)
    @Synchronized fun nxs(): Set<String> = items.values.filter { it.porEnlace() }.map { it.nx }.toSet()
    /** F-210: todos los que tienen algo aquí, salga por donde salga. */
    @Synchronized fun conAlgo(): Set<String> = items.values.map { it.nx }.toSet()
    /** 3280: contactos con algo que AÚN no aceptó ningún relé (no está a salvo en el buzón de internet): el Bluetooth es su único camino ahora. */
    @Synchronized fun unsentNxs(): Set<String> = items.values.filter { it.okAt == 0L && it.porEnlace() }.map { it.nx }.toSet()
    /** ¿Hay algo pendiente para ese contacto? */
    @Synchronized fun hasFor(nx: String): Boolean = items.values.any { it.nx == nx && it.porEnlace() }
    /** Lo que toca escribir ahora por un enlace Bluetooth de ese contacto. */
    @Synchronized fun bleDue(nx: String, t: Long): List<Item> = items.values.filter { it.nx == nx && it.bleNextAt <= t && it.porEnlace() && !(it.bt && it.holdUntil > t) }
    /** Se escribió por Bluetooth (aún sin su ✓✓). */
    @Synchronized fun bleSent(id: String, t: Long) {
        val x = items[id] ?: return
        x.bleTries++; LibroRed.shared.enlace(id, t)
        x.bleNextAt = t + RutaCalendario.esperaBle(x.bleTries, rnd())
    }
    // ---- F-70 (TrozosSalida) ----
    /** El otro va confirmando trozos: la cuenta de intentos empieza de nuevo. */
    @Synchronized fun bleAvanza(id: String) { items[id]?.let { it.bleTries = 0; it.bleNextAt = 0L } }
    /** La app lo está mandando ella: se le deja un rato (se renueva mientras siga). */
    @Synchronized fun cede(id: String, t: Long) { items[id]?.let { it.holdUntil = t + FILE_GRACE_MS } }
    /** Su contenido ya no está en el disco: por enlace no puede salir. */
    @Synchronized fun btPerdido(id: String) { items[id]?.let { it.bt = false } }
    /** Por internet no hay manera: si tiene su contenido a mano se queda para Bluetooth y Wi-Fi local. false = no lo tiene (fuera). */
    @Synchronized fun quedaBt(id: String): Boolean { val x = items[id]?.takeIf { it.bt } ?: return false; x.soloBt = true; x.chunks = emptyList() /* la app los da otra vez si los tiene */; return true }

    /** El enlace con ese contacto se rehízo: lo suyo puede salir ya por el nuevo (sin esperar el plazo del anterior). */
    @Synchronized fun bleFresh(nx: String) { items.values.forEach { if (it.nx == nx) it.bleNextAt = 0L } }

    /** ¿Puede mandarse ya el toque a ese contacto? (uno por mensaje y, por contacto, como mucho cada 8 s: igual que la app) */
    private val wokeAt = HashMap<String, Long>()
    @Synchronized fun wakeDue(x: Item, t: Long): Boolean {
        if (x.woke || x.wake.isEmpty() || wakeUrl.isEmpty()) return false
        x.woke = true
        if (t - (wokeAt[x.nx] ?: 0L) < 8000L) return false
        wokeAt[x.nx] = t
        return true
    }

    /** F-100: los toques de lo que está en el buzón y sigue sin ✓✓. */
    @Synchronized fun tokensSinAcuse(): Set<String> = items.values.filter { it.okAt > 0 && it.wake.isNotEmpty() }.map { it.wake }.toSet()

    // ---------- en disco (el texto que se cifra en reposo) ----------
    @Synchronized fun toJson(): String = JSONObject().put("v", 1).put("f", myToken).put("url", wakeUrl).put("rk", JSONObject(ridTodas())).put("ep", ridEpochS).put("near", JSONArray(near))
        .put("items", JSONArray(items.values.map { x ->
            JSONObject().put("id", x.id).put("nx", x.nx).put("p", x.p).put("at", x.addedAt).put("wk", x.wake).put("mf", x.mine).put("ok", x.okAt).also { o ->
                // 3281: de un archivo, aquí solo qué trozos tiene y cuáles están ya subidos (los trozos en sí se guardan aparte: chunkFiles)
                if (x.bt) o.put("bt", 1)
                if (x.soloBt) o.put("sb", 1)
                if (x.big) o.put("big", 1)
                if (x.rl.isNotEmpty()) o.put("rl", JSONArray(x.rl))
                if (x.chunks.isNotEmpty()) o.put("ck", JSONArray(x.chunks.map { c -> JSONArray().put(c.id).put(if (c.ok) 1 else 0) }))
            }
        })).toString()

    /** Lo guardado (al arrancar sin la app). Lo que no cuadra se salta; lo aceptado antes por un relé no se vuelve a subir en el acto. */
    @Synchronized fun load(text: String?, t: Long, chunkLoader: ((String) -> List<String>?)? = null): Int {
        items.clear(); rid.clear(); near.clear(); myToken = ""; wakeUrl = ""
        if (text.isNullOrEmpty()) return 0
        try {
            val o = JSONObject(text)
            val list = ArrayList<Item>()
            o.optJSONArray("items")?.let { a ->
                for (i in 0 until a.length()) {
                    val x = a.optJSONObject(i) ?: continue
                    val it = Item(x.optString("id"), x.optString("nx").lowercase(), x.optString("p"), x.optLong("at", t), x.optString("wk"), x.optString("mf"))
                    it.rl = relesDe(x.optJSONArray("rl"))
                    it.bt = x.optInt("bt") == 1 && spool?.hasBt(it.id) == true
                    if (x.optInt("sb") == 1) { it.soloBt = true; if (!it.bt) continue; list.add(it); continue }
                    val ok = x.optLong("ok", 0L)
                    if (ok > 0) { it.okAt = ok; it.tries = 1; it.woke = true; it.nextAt = maxOf(t, ok + RutaCalendario.esperaNet(1, true, rnd())) }
                    // 3281: un archivo: sus trozos se leen de donde se guardaron; si faltan o no cuadran con lo apuntado, no se carga
                    // (lo manda la app al abrirse: nunca sale un aviso de un archivo que no se puede terminar de subir)
                    val ck = x.optJSONArray("ck")
                    if (ck != null && ck.length() > 0 && x.optInt("big") == 1) { // F-36: solo si siguen todos en el disco
                        val ids = (0 until ck.length()).map { k -> ck.optJSONArray(k)?.optString(0) ?: "" }
                        val up = (0 until ck.length()).filter { k -> ck.optJSONArray(k)?.optInt(1) == 1 }
                        val chunks = bigOf(it.id, ids, up) ?: continue
                        if (spool?.complete(it.id, ids) != true) continue
                        it.chunks = chunks; it.big = true
                    } else if (ck != null && ck.length() > 0) {
                        val chunks = chunksOf(try { chunkLoader?.invoke(it.id) } catch (e: Exception) { null }) ?: emptyList()
                        var same = chunks.size == ck.length()
                        if (same) for (k in chunks.indices) { val c = ck.optJSONArray(k); if (c == null || c.optString(0) != chunks[k].id) { same = false; break }; chunks[k].ok = c.optInt(1) == 1 }
                        if (same) it.chunks = chunks else if (it.bt) it.soloBt = true /* F-70 */ else continue
                    }
                    list.add(it)
                }
            }
            o.optJSONArray("near")?.let { a -> setNear((0 until minOf(a.length(), MAX_NEAR)).map { a.optString(it) }) }
            val keys = HashMap<String, String>()
            o.optJSONObject("rk")?.let { r -> r.keys().forEach { nx -> keys[nx.lowercase()] = r.optString(nx) } }
            set(list, o.optString("f"), o.optString("url"), keys, o.optLong("ep", 900L), t)
            items.values.forEach { it.holdUntil = 0L } // sin la app no hay a quién esperar: los trozos que falten salen ya
        } catch (e: Exception) { items.clear(); rid.clear(); near.clear() }
        return items.size
    }
}
