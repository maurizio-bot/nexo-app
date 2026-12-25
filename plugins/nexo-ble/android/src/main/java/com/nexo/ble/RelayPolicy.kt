package com.nexo.ble

// Fase 1 (internet) del contrato de los caminos (docs/CONTRATO_CAMINOS_28-11.md §B.5, decisión del dueño 28-11): la MISMA política de relés
// que la app (src/core/ruta/politica_reles.js), copiada línea a línea. Pura: sin red ni reloj propio. Las dos se prueban con los mismos
// vectores (tests/vectores/politica_reles.json; RelayPolicyTest.kt y tests/sim/politicareles.js): si una se separa, fallan las dos.
// PORQUÉ: hasta la 3167 esta parte nativa (app oculta o cerrada) ignoraba el «OK false» de un relé y le seguía mandando todo al que ya
// limitaba o castigaba (cada sobre más es otra infracción → «banned»), y publicaba en todos los relés aunque el otro no leyera ahí.
object RelayPolicy {
    const val RATE_COOL_MS = 20_000L; const val RATE_COOL_MAX_MS = 600_000L
    const val BAN_COOL_MS = 600_000L; const val BAN_COOL_MAX_MS = 7_200_000L
    const val POLICY_COOL_MS = 6 * 3_600_000L
    const val POLICY_SONDEO_MS = 900_000L // 29-11: lo ligero se vuelve a probar a los 15 min, 30, 60… (nunca 6 h de golpe)
    const val POLICY_MAX_MS = 7 * 24 * 3_600_000L // 30-11: si sigue diciendo que no, se dobla hasta 7 días (ese relé queda para escuchar)
    const val LIMIT_FORGET_MS = 1_800_000L
    const val LIMIT_BURST_MS = 5_000L // los «no» de una misma ráfaga cuentan como UNO (diag. 28-11: «37.ª vez» por ×35 sobres en camino)
    const val LECTURAS_VIGENCIA_MS = 24 * 3_600_000L
    const val LECTURAS_MAX = 12
    const val LEE_CAIDO_MS = 30_000L; const val LEE_FIRME_MS = 15_000L; const val LEE_ASIENTA_MS = 300_000L
    /** SEG-3 (07-12, = net_publish.myReads/_readsChanged): dónde digo que leo SIN los relés que llevan > 30 s caídos (con otro abierto; sin
     *  ninguno abierto no cambia nada: es falta de internet), y cuándo decírselo a todos: el mismo conjunto ≥ 15 s (que no baile al abrir). */
    class LeeVigia {
        private val down = HashMap<String, Long>(); private var said: String? = null; private var cand: String? = null; private var candAt = 0L
        @Synchronized fun reads(base: List<String>, open: Set<String>, now: Long): List<String> {
            if (open.isEmpty()) { down.clear(); return base }
            return base.filter { u -> if (u in open) { down.remove(u); true } else now - down.getOrPut(u) { now } <= LEE_CAIDO_MS }.ifEmpty { base }
        }
        /** true = cambió dónde leo y siguió igual ≥ 15 s: hay que anunciarlo a todos los contactos. La primera vez solo se apunta. F-143: si no
         *  urge(dicho, ahora) (urgeDecirlo), a los 5 min igual: un relé que va y viene no es una noticia. */
        fun changed(k: String, online: Boolean, now: Long, urge: (List<String>, List<String>) -> Boolean = { _, _ -> true }): Boolean {
            val (dicho, asentado) = firme(k, online, now) ?: return false
            if (!asentado && !urge(dicho.split(","), k.split(","))) return false // fuera del cerrojo: urge toma el de NetBg, y ese pide reads
            synchronized(this) { said = k; cand = null }; return true
        }
        @Synchronized private fun firme(k: String, online: Boolean, now: Long): Pair<String, Boolean>? {
            if (!online) return null
            val d = said ?: run { said = k; return null }
            if (k.isEmpty() || k == d) { cand = null; return null }
            if (cand != k) { cand = k; candAt = now; return null }
            return if (now - candAt < LEE_FIRME_MS) null else Pair(d, now - candAt >= LEE_ASIENTA_MS)
        }
    }

    // ===== SEG-3 (07-12): reparto de etiquetas entre relés (= src/core/ruta/reparto.js, mismo hash y orden; vector común) =====
    const val REPARTO_K = 2
    private fun sha256Hex(s: String): String = java.security.MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    /** Los REPARTO_K relés de la lista común `u` en los que se escucha (y se publica) la etiqueta `tag`. Con ≤ K relés, todos. */
    fun reparto(tag: String, u: List<String>): List<String> {
        val l = u.take(LECTURAS_MAX)
        if (l.size <= REPARTO_K) return l
        // F-32: depende solo de la etiqueta y la lista: se saca una vez. El repaso de la escucha lo pide cada 5 s por etiqueta y por relé
        synchronized(sacados) { if (sacadosDe != l) { sacados.clear(); sacadosDe = l }; sacados[tag] }?.let { return it }
        val r = saca(tag, l)
        synchronized(sacados) { if (sacadosDe == l) { if (sacados.size >= SACADOS_MAX) sacados.clear(); sacados[tag] = r } }
        return r
    }
    private val sacados = HashMap<String, List<String>>(); private var sacadosDe: List<String> = emptyList(); private const val SACADOS_MAX = 4000
    private fun saca(tag: String, l: List<String>): List<String> {
        return l.map { it to sha256Hex("nexo-rep1|$tag|$it") }
            .sortedWith(Comparator { a, b -> if (a.second != b.second) b.second.compareTo(a.second) else a.first.compareTo(b.first) })
            .take(REPARTO_K).map { it.first }
    }
    /** F-143, como urgeDecirlo de src/core/ruta/reparto.js: ¿algún contacto se queda sin ningún relé donde yo lea? */
    fun urgeDecirlo(dicho: List<String>, leo: List<String>, pares: List<List<String>>): Boolean {
        val fuera = dicho.filter { it !in leo }
        if (fuera.size == dicho.size) return true
        // vuelve uno de su par: yo escucharé solo en el par y él, sin saberlo entero, publica en cualquiera de los dichos
        if (pares.any { p -> p.isNotEmpty() && p.any { it !in dicho } && p.all { it in leo } }) return true
        if (fuera.isEmpty()) return false
        return pares.any { p -> val suyos = p.filter { it in dicho }; if (suyos.isNotEmpty()) suyos.none { it in leo } else fuera.size >= REPARTO_K }
    }
    /** Huella de la lista común (8 hex), la misma que anuncia la app (ts / tk). */
    fun huellaUniverso(u: List<String>): String = sha256Hex("nexo-rep1|" + u.joinToString(",")).take(8)
    /** Quien recibe (como escuchaEn de src/core/ruta/reparto.js): ¿escucho la etiqueta en el relé `url`? leo = dónde leo ahora; hist = las
     *  listas que anuncié en las últimas 24 h. Fuera de la lista común, o si falta uno de los suyos en lo que leo, o alguien puede tener una
     *  lista vieja sin ninguno de los suyos: en todos (como antes). */
    fun escuchaEn(tag: String, u: List<String>, leo: List<String>, hist: List<List<String>>, url: String): Boolean {
        if (url !in u) return true
        val r = reparto(tag, u)
        if (r.size < REPARTO_K || r.size >= u.size) return true
        if (r.any { it !in leo }) return true
        if (hist.any { l -> r.none { it in l } }) return true
        return url in r
    }
    /** Quien manda: de su lista (lee), los que son de la etiqueta; si ninguno, toda su lista (como antes). */
    fun destinosReparto(tag: String, u: List<String>, lee: List<String>?): List<String>? {
        if (lee.isNullOrEmpty()) return lee
        // 09-12 (gemelo de reparto.js): falta alguno de su par en su lee → toda su lee; si no, su par + los suyos fuera de la lista
        // común (propio, reserva: ahí escucha todo). Antes solo el par: con el par caído desde mi red no salía (diag. S24 c283 3251).
        val r = reparto(tag, u)
        if (r.any { it !in lee }) return lee
        return lee.filter { it in r || it !in u }
    }

    // La pausa de un relé para publicar: tipo de «no», cuántos seguidos, cuándo fue el último y hasta cuándo dura (ms)
    data class Pause(val kind: String, val n: Int, val at: Long, val hasta: Long, val pesado: Boolean = false)
    // Lo que la política necesita de cada relé (en el orden de mi lista)
    data class View(val url: String, val abierto: Boolean, val hasta: Long = 0L, val soloLeer: Boolean = false, val puente: Boolean = false, val hastaPesado: Long = 0L)
    data class Targets(val publicar: List<String>, val pausados: List<String>, val motivo: String)

    private val NOT_LIMIT = Regex("^(duplicate|invalid|auth-required|error):", RegexOption.IGNORE_CASE)
    // 30-11: también «no quiero archivos» (damus: «files on nostr is dumb») es política
    private val POLICY = Regex("web of trust|not in our|\\bpolicy\\b|pubkey is not|whitelist|allowlist|\\bpaid\\b|\\bpayment\\b|^pow:|\\bfiles?\\b|too (large|big)|max(imum)? (event )?size", RegexOption.IGNORE_CASE) // 29-11: palabras enteras
    private val BAN = Regex("banned|^restricted:|^blocked:", RegexOption.IGNORE_CASE)
    private val RATE = Regex("rate.?limit|slow down|too many|too fast", RegexOption.IGNORE_CASE)

    fun limitKind(msg: String?): String {
        val m = msg ?: ""
        if (NOT_LIMIT.containsMatchIn(m)) return ""
        if (POLICY.containsMatchIn(m)) return "policy"
        if (BAN.containsMatchIn(m)) return "ban"
        if (RATE.containsMatchIn(m)) return "rate"
        return ""
    }

    // pesado (29-11): el «no» fue a un evento pesado. Lo LIGERO con «no» de política se sondea (15 min, 30, 60… 6 h), como en la app
    fun coolMs(kind: String, n0: Int, pesado: Boolean = false): Long {
        val n = maxOf(1, n0)
        val f = 1L shl minOf(n - 1, 30)
        return when (kind) {
            "policy" -> minOf((if (pesado) POLICY_COOL_MS else POLICY_SONDEO_MS) * f, POLICY_MAX_MS) // 30-11: se dobla hasta 7 días
            "ban" -> minOf(BAN_COOL_MS * f, BAN_COOL_MAX_MS)
            "rate" -> minOf(RATE_COOL_MS * f, RATE_COOL_MAX_MS)
            else -> 0L
        }
    }

    // Un relé dijo «no» (msg) a las `now`: su pausa tras ese «no», o null si no es un límite (queda como estaba)
    fun note(prev: Pause?, msg: String?, now: Long, pesado: Boolean = false): Pause? {
        val kind = limitKind(msg); if (kind.isEmpty()) return null
        if (prev != null && prev.kind == kind && now >= prev.at && now < prev.hasta && now - prev.at < LIMIT_BURST_MS) return prev // misma ráfaga: sin doblar
        // 29-11: el olvido cuenta desde el FIN de la pausa
        val n = if (prev != null && prev.kind == kind && now - maxOf(prev.hasta, prev.at) < LIMIT_FORGET_MS) prev.n + 1 else 1
        return Pause(kind, n, now, now + coolMs(kind, n, pesado), pesado)
    }

    // Juntar las pausas de la app y del nativo: por relé, la que dure más (nunca se acorta). Las vencidas hace más de 30 min se olvidan.
    fun merge(a: Map<String, Pause>?, b: Map<String, Pause>?, now: Long): Map<String, Pause> {
        val out = LinkedHashMap<String, Pause>()
        for (m in listOf(a ?: emptyMap(), b ?: emptyMap())) for ((u, x) in m) {
            if (now - maxOf(x.hasta, x.at) > LIMIT_FORGET_MS) continue
            val y = out[u]
            if (y == null || x.hasta > y.hasta || (x.hasta == y.hasta && x.n > y.n)) out[u] = x
        }
        return out
    }

    // Dónde lee un contacto según su anuncio, solo con los relés que conozco (pool); caducado, del futuro o sin cruce: null (= no lo sé)
    fun readsOf(lee: List<String>?, at: Long, pool: Collection<String>, now: Long): List<String>? {
        if (lee == null) return null
        if (now - at > LECTURAS_VIGENCIA_MS || at - now > 600_000L) return null
        val out = ArrayList<String>()
        for (u in lee.take(LECTURAS_MAX)) if (u in pool && u !in out) out.add(u)
        return out.ifEmpty { null }
    }

    // A qué relés publicar un sobre para un contacto (lee = sus lecturas o null). Igual que destinos() de la app.
    fun targets(relays: List<View>, lee: List<String>?, now: Long, pesado: Boolean = false): Targets {
        val abiertos = relays.filter { it.abierto && !it.puente }
        if (abiertos.isEmpty()) return Targets(emptyList(), emptyList(), "sin_reles")
        val cand = if (lee != null) abiertos.filter { it.url in lee } else abiertos.filter { !it.soloLeer }
        val enPausa = { r: View -> r.hasta > now || (pesado && r.hastaPesado > now) }
        val libres = cand.filter { !enPausa(it) }
        val pausados = cand.filter { enPausa(it) }.map { it.url }
        if (libres.isNotEmpty()) return Targets(libres.map { it.url }, pausados, if (lee != null) "suyos" else "sin_anuncio")
        if (pausados.isNotEmpty()) return Targets(emptyList(), pausados, "en_pausa")
        return Targets(emptyList(), emptyList(), if (lee != null) "ninguno_suyo" else "sin_reles")
    }

    fun givesSaved(url: String, lee: List<String>?): Boolean = lee == null || url in lee

    // 02-12 (diag. S24: relay.damus.io 39 castigos en 24 h, «rate-limited: you are noting too much»; noteguard cuenta ≈6 sobres/min por
    // IP): TOPE de sobres por minuto POR RELÉ, el conocido (damus) o el aprendido al primer «rate-limited» (uno menos de lo que aceptó en ese
    // minuto, nunca más que el anterior). Copia línea a línea de politica_reles.cupoRele / aprenderCupo / cabeEnRele (mismos vectores).
    const val CUPO_RELE_MIN = 3; const val CUPO_RELE_MAX = 60
    const val CUPO_RELE_SUBE_MS = 6 * 3_600_000L; const val CUPO_RELE_VIGENCIA_MS = 7 * 24 * 3_600_000L
    val CUPO_CONOCIDO: Map<String, Int> = mapOf("relay.damus.io" to 6)
    data class Cupo(val cap: Int, val at: Long)
    // El tope de ese relé ahora (sobres/min; 0 = sin tope)
    fun cupoRele(est: Cupo?, host: String, now: Long): Int {
        val base = CUPO_CONOCIDO[host] ?: 0
        if (est == null || est.cap <= 0 || est.at <= 0 || now - est.at > CUPO_RELE_VIGENCIA_MS) return base
        var cap = est.cap + (maxOf(0L, now - est.at) / CUPO_RELE_SUBE_MS).toInt()
        if (base > 0) cap = minOf(cap, base)
        return if (cap >= CUPO_RELE_MAX) 0 else cap
    }
    fun aprenderCupo(est: Cupo?, host: String, aceptados: Int, now: Long): Cupo? {
        if (aceptados < 1) return est // rechaza TODO: no hay ritmo que aprender (lo cubre la pausa)
        val actual = cupoRele(est, host, now).takeIf { it > 0 } ?: CUPO_RELE_MAX
        return Cupo(maxOf(CUPO_RELE_MIN, minOf(actual - 1, aceptados - 1)), now)
    }
    // ¿Es el «no» de un tope de sobres POR MINUTO (noteguard)? Solo ese enseña un tope (politica_reles.topeDeRitmo)
    private val TOPE_RITMO = Regex("noting too much|notes? per minute|too many (notes|events) per", RegexOption.IGNORE_CASE)
    fun topeDeRitmo(msg: String?): Boolean = TOPE_RITMO.containsMatchIn(msg ?: "")
    // ¿Cabe otro sobre este minuto? baja = saludo (solo la mitad del tope)
    fun cabeEnRele(enviados: Int, cap: Int, baja: Boolean): Boolean {
        if (cap <= 0) return true
        return enviados < (if (baja) maxOf(1, cap / 2) else cap)
    }

    // 06-12 (docs/PRESENCIA_RELES.md (e)): CUPO CON PRIORIDADES, copia de politica_reles.CUPO_PARTE / limitePrio / cabePrio (mismos vectores).
    // Mensaje, saludo y ✓✓ = «alta» (todo el tope); estados hasta el 80 %; la sincronía, la mitad. Antes la mitad era del saludo
    // (cabeEnRele baja): el nativo recortaba el saludo y la app ya no.
    val CUPO_PARTE: Map<String, Double> = mapOf("alta" to 1.0, "estado" to 0.8, "sincro" to 0.5, "pesado" to 0.5) // 09-12 (b)8: trozos de archivos, la mitad
    fun limitePrio(cap: Int, prio: String): Int {
        if (cap <= 0) return 0
        val parte = CUPO_PARTE[prio] ?: 1.0
        return if (parte >= 1.0) cap else maxOf(1, Math.floor(cap * parte).toInt())
    }
    fun cabePrio(enviados: Int, cap: Int, prio: String): Boolean { val l = limitePrio(cap, prio); return l <= 0 || enviados < l }

    // 06-12 (condición 8; diag. S24 3229 «too many gift wraps»): HASTA 2 COPIAS aceptadas por sobre, no a todos los relés del contacto.
    // Copia línea a línea de reles_puntos.COPIAS / cercaDelTope / elegirCopias (mismos vectores). Las N primeras son las copias; el resto,
    // la reserva (si una no da OK en OK_MS o dice que no, la siguiente).
    const val COPIAS_N = 2; const val COPIAS_OK_MS = 4_000L; const val COPIAS_ROT_MARGEN = 0.2; const val COPIAS_CERCA_PARTE = 0.2
    // ¿Está cerca de su tope este minuto? lim = lo que puede usar esta clase (0 = sin tope). Cerca = le queda ≤ 20 % (mín. 1)
    fun cercaDelTope(enviados: Int, lim: Int): Boolean {
        if (lim <= 0) return false
        return lim - enviados <= maxOf(1, Math.ceil(lim * COPIAS_CERCA_PARTE).toInt())
    }
    // libre = sitio este minuto (Int.MAX_VALUE = sin tope); p = puntuación (0,5 = sin datos)
    data class Cand(val u: String, val p: Double = 0.5, val cerca: Boolean = false, val libre: Int = Int.MAX_VALUE)
    fun elegirCopias(cand: List<Cand>, rot: Int): List<String> {
        if (cand.isEmpty()) return emptyList()
        val l = cand.withIndex().sortedWith(Comparator { a, b ->
            val ca = if (a.value.cerca) 1 else 0; val cb = if (b.value.cerca) 1 else 0
            if (ca != cb) return@Comparator ca - cb
            if (a.value.p != b.value.p) return@Comparator if (b.value.p > a.value.p) 1 else -1
            if (a.value.libre != b.value.libre) return@Comparator if (b.value.libre > a.value.libre) 1 else -1
            a.index - b.index
        }).map { it.value }
        val best = l[0]; var k = 0
        while (k < l.size && l[k].cerca == best.cerca && best.p - l[k].p <= COPIAS_ROT_MARGEN + 1e-9) k++
        val n = maxOf(0, rot) % k
        val grupo = l.subList(0, k)
        return (grupo.subList(n, k) + grupo.subList(0, n) + l.subList(k, l.size)).map { it.u }
    }

    // El reparto de las copias de UN sobre (puro; NetBg pone la red y el reloj). orden = elegirCopias; need = copias aceptadas que hacen
    // falta (2, o las que haya). Como _publishNow de la app: las `need` primeras salen ya; una que dice que no o no da OK en OK_MS deja
    // sitio a la siguiente de la reserva (una tardía que luego dice OK también cuenta). Se acaba con `need` OK o sin nada en camino ni reserva.
    class Copias(orden: List<String>, n: Int = COPIAS_N) {
        val need = minOf(n, orden.size)
        private val reserva = ArrayDeque(orden.drop(need)); private val primeras = orden.take(need)
        private val vivos = HashSet<String>(); private val esperan = HashSet<String>()
        var oks = 0; private set
        var fin = false; private set
        fun hayReserva() = reserva.isNotEmpty()
        /** Las primeras copias (salen ya). */
        fun primeras(): List<String> = primeras
        /** Salió (o no se pudo mandar: enviado = false) una copia a u. */
        fun enviado(u: String, ok: Boolean) { if (ok) { vivos.add(u); esperan.add(u) } }
        /** Contestó u (ok o no); luego, siguiente() dice si sale otra de la reserva. */
        fun respuesta(u: String, ok: Boolean) { if (fin || u !in esperan) return; esperan.remove(u); vivos.remove(u); if (ok) oks++ }
        /** u no dio OK a tiempo: deja de contar como «en camino» (si luego dice OK, igual cuenta). */
        fun tarde(u: String) { if (!fin) vivos.remove(u) }
        /** La siguiente de la reserva si hace falta otra copia (null = no hace falta o no queda). Quien llama la manda y avisa con enviado(). */
        fun siguiente(): String? {
            if (fin) return null
            if (oks + vivos.size < need && reserva.isNotEmpty()) return reserva.removeFirst()
            if (oks >= need || (esperan.isEmpty() && reserva.isEmpty())) fin = true
            return null
        }
        fun cerrar() { fin = true }
    }
}
