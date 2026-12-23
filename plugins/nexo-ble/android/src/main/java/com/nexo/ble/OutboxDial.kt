package com.nexo.ble

/**
 * 3271 (PRIORIDAD 1 del dueño, FASE 3: «conexiones salientes desde el servicio»; COLA 29): la bandeja de salida ABRE ella el enlace.
 *
 * Con 3269 el nativo escribe lo pendiente por un enlace que ya había o que abre el OTRO teléfono. Pero si los DOS tienen la app dormida
 * (lo normal: dos teléfonos en el bolsillo, en el metro, sin internet), ninguno abre nada: los dos anuncian y nadie conecta. Ahora,
 * mientras haya algo pendiente para un contacto sin enlace, el nativo lo BUSCA (escaneo corto y filtrado: solo anuncios de NEXO, que es
 * lo único que Android entrega con la pantalla apagada) y, si lo ve, CONECTA; al quedar listo el enlace, la bandeja escribe por él.
 *
 * Aquí, sin Android, el plan (JVM: OutboxDialTest): cuándo escanear (enseguida y luego cada vez más espaciado: la batería manda cuando
 * el otro no está), a quién conectar (visto hace poco, sin intento reciente) y el tope de enlaces de cliente abiertos por el nativo.
 */
class OutboxDial(private val now: () -> Long = { System.currentTimeMillis() }) {
    companion object {
        const val SCAN_MS = 4_000L          // lo que dura cada escaneo
        const val FIRST_MS = 3_000L         // el primero, a los 3 s de haber algo que buscar (la app aún puede estar despierta)
        const val SEEN_FRESH_MS = 60_000L   // un anuncio de hace más de 1 min ya no dice que esté cerca
        const val RETRY_MAC_MS = 30_000L    // no se insiste en la misma dirección antes de 30 s
        const val STRIKE_RESET_MS = 600_000L // M4c: una racha de hace > 10 min ya no cuenta
        const val RSSI_MALO = -92            // M4c: el «malo» del rango ble de la app (src/core/ruta/calidad.js)
        const val MAX_CLIENT_LINKS = 7      // Android atiende ~7 enlaces: no se abre otro por encima de eso
        /** Espera entre escaneos: 20 s, 40 s, 80 s, 160 s y luego cada 5 min (n = escaneos ya hechos para lo que se busca ahora). */
        fun gapMs(n: Int): Long = minOf(300_000L, 20_000L * (1L shl minOf(maxOf(n - 1, 0), 4)))
        /**
         * 3280 + escalón 3 (DECISIONES_30-11 §3, dueño 30-11): cuando todo lo pendiente ya está a salvo en el buzón de internet (lo aceptó
         * un relé y solo falta que el otro lo baje), el calendario del dueño: cada 30 s los primeros ~5 min, luego +1, +2 … +9 min y PARABA
         * (-1; desde «esperas eternas», cada 5 min: CALM_TAIL_MS; desde el 06-12, decisión del dueño, para a los 30 min: CALM_MAX_MS). PORQUÉ de entonces: parar no pierde nada (el mensaje está en el relé) y recibir no necesita escanear; antes seguía cada 15 min y luego
         * cada hora para siempre. Vuelve a empezar si cambia a quién se busca. Con prisa (ningún relé lo aceptó) sigue gapMs: ahí el
         * Bluetooth es el único camino.
         */
        fun calmGapMs(n: Int): Long = when {
            n < CALM_FAST_SCANS -> 30_000L
            n < CALM_FAST_SCANS + CALM_SLOW_SCANS -> (n - CALM_FAST_SCANS + 1) * 60_000L
            else -> CALM_TAIL_MS
        }
        // Esperas eternas, punto 1 (diag. 04-12: 3 archivos al S23 esperaron 3 h; el Bluetooth solo lo encontró al abrir la app): pasada la
        // hora ya NO se para: cada 5 min mientras siga pendiente (la app deja de pedirlo al día: NetOutbox.SEEK_TTL_MS; la bandeja, a los 7).
        // Que el mensaje llegue manda sobre el ahorro: el otro puede volver con su app cerrada (él no busca) y sin internet.
        const val CALM_TAIL_MS = 300_000L
        /**
         * Decisión del dueño 06-12: la búsqueda CALMADA (todo lo pendiente ya está a salvo en el buzón de internet) PARA a los 30 min de
         * empezar la racha, en vez de seguir cada 5 min sin fin (esperas eternas). Vuelve a empezar con una ocasión nueva: alguien nuevo a
         * quien buscar (otra racha), la app que se abre (`restart`) o algo que pasa a correr prisa. Con prisa (ningún relé lo aceptó) no
         * hay tope: ahí el Bluetooth es el único camino.
         */
        const val CALM_MAX_MS = 1_800_000L
        const val CALM_FAST_SCANS = 10     // escaneos cada 30 s (~5 min)
        const val CALM_SLOW_SCANS = 9      // luego separaciones de 1 … 9 min (≈ 1 h en total) y se para
        /**
         * F-BTSINRED-c (dueño 21-12): sin internet, a los contactos sin nada pendiente: 30 s × 10 y luego cada 5 min mientras siga sin
         * internet (sin el tope de 30 min). Es el mismo de la app a la vista (scan_cal.js SCAN_CAL_NONET): 21 la 1.ª hora y 12/h después.
         */
        fun cercaGapMs(n: Int): Long = if (n < CALM_FAST_SCANS) 30_000L else CALM_TAIL_MS
        const val CERCA_RESTART_MS = 300_000L // una red que parpadea (o la app que se abre y se oculta) no reinicia la ráfaga antes de 5 min
        const val WAKE_MIN_MS = 15_000L     // el despertador nunca antes de 15 s
        const val WAKE_MAX_MS = 300_000L    // ni después de 5 min
    }

    private var sig = ""
    private var scans = 0
    private var nextAt = 0L
    private var t0 = 0L                 // cuándo empezó la racha (para el tope de 30 min de la búsqueda calmada)
    // F-BTSINRED-c: racha APARTE de la de arriba: que un contacto entre o salga del alcance no la reinicia
    private var cercaOn = false; private var cercaOff = 0L; private var cercaN = 0; private var cercaAt = 0L
    private fun cercaNota(on: Boolean, t: Long) {
        if (!on) { if (cercaOn) { cercaOn = false; cercaOff = t }; return }
        if (cercaOn) return
        cercaOn = true
        if (cercaAt == 0L || t - cercaOff >= CERCA_RESTART_MS) { cercaN = 0; cercaAt = t + FIRST_MS }
    }
    private val tried = HashMap<String, Long>()

    // ---- M4c (03-12; CALIDAD_CAMINOS «calidad con la app dormida»): espaciar los reintentos a un Bluetooth MALO sin la app ----
    // Gemelo del rango `ble` de la app (src/core/ruta/calidad.js: rssiMalo −92) y de la racha de `ble_links` (20→60→180 s): con la app
    // dormida el servicio volvía a esa dirección cada 30 s aunque el enlace no llegara a abrirse o muriera (prueba de vida, M5b):
    // conexiones fallidas seguidas que gastan batería y el cupo de Android. Ahora: cada enlace que falla o muere suma una racha (60 s,
    // 3 min, 5 min); una señal mala vista en el escaneo pide al menos 60 s; un enlace que de verdad habla la borra.
    private class Racha(var n: Int, var at: Long)
    private val rachas = HashMap<String, Racha>()
    private val rssi = HashMap<String, Int>()
    /** Ese enlace no llegó a abrirse o murió (sin contestar). */
    @Synchronized fun bad(mac: String) {
        val t = now(); val r = rachas[mac]
        if (r == null || t - r.at > STRIKE_RESET_MS) rachas[mac] = Racha(1, t) else { r.n++; r.at = t }
        if (rachas.size > 200) rachas.clear()
    }
    /** Por ese enlace llegó algo de verdad: vuelve el ritmo normal. */
    @Synchronized fun good(mac: String) { rachas.remove(mac) }
    /** La señal con que se le oyó en el último escaneo. */
    @Synchronized fun heard(mac: String, dbm: Int) { rssi[mac] = dbm; if (rssi.size > 200) rssi.clear() }
    @Synchronized fun strikes(mac: String): Int = rachas[mac]?.let { if (now() - it.at > STRIKE_RESET_MS) 0 else it.n } ?: 0
    /** Lo que se espera antes de volver a intentar esa dirección. */
    @Synchronized fun retryMs(mac: String): Long {
        val n = strikes(mac)
        val porRacha = when { n <= 0 -> RETRY_MAC_MS; n == 1 -> 60_000L; n == 2 -> 180_000L; else -> 300_000L }
        val porSenal = if ((rssi[mac] ?: 0) <= RSSI_MALO) 60_000L else 0L
        return maxOf(porRacha, porSenal)
    }

    /**
     * want = contactos con algo pendiente y sin enlace listo. ¿Toca escanear ahora? (si devuelve true, se da por empezado)
     * urgent = algo suyo no tiene otro camino (ningún relé lo aceptó): ritmo normal; si no, el calmado (calmGapMs).
     * cerca = además se busca a contactos sin nada pendiente por estar sin internet (F-BTSINRED-c). Un escaneo sirve para las dos cosas.
     */
    @Synchronized fun scanDue(want: Set<String>, urgent: Boolean = true, cerca: Boolean = false): Boolean {
        val t = now()
        cercaNota(cerca, t)
        val toca = pendDue(want, urgent)
        if (!toca && !(cerca && t >= cercaAt)) return false
        if (cerca) { cercaN++; cercaAt = t + SCAN_MS + cercaGapMs(cercaN) }
        return true
    }
    private fun pendDue(want: Set<String>, urgent: Boolean): Boolean {
        if (want.isEmpty()) { sig = ""; scans = 0; nextAt = 0L; return false }
        val t = now()
        val s = want.sorted().joinToString(",")
        if (s != sig) { sig = s; scans = 0; nextAt = t + FIRST_MS; t0 = t } // a alguien nuevo se le busca enseguida
        if (!urgent && calmDone(t)) return false                            // dueño 06-12: la calmada para a los 30 min
        if (t < nextAt) return false
        scans++
        val gap = if (urgent) gapMs(scans) else calmGapMs(scans)
        nextAt = t + SCAN_MS + gap
        return true
    }

    /** ¿Pasaron los 30 min de la búsqueda calmada de esta racha? */
    private fun calmDone(t: Long): Boolean = t0 > 0 && t - t0 >= CALM_MAX_MS
    /** Ocasión nueva (la app se abrió): la próxima vez que se busque, racha nueva (y otros 30 min de calma). */
    @Synchronized fun restart() { sig = ""; scans = 0; nextAt = 0L; t0 = 0L; cercaNota(false, now()) }

    /**
     * 3280: el DESPERTADOR. Con el teléfono dormido del todo los repasos no corren (el reloj del proceso se para): para que el próximo
     * escaneo ocurra hace falta una alarma. Devuelve en cuánto ponerla (ms), o -1 si no hace falta: nada que buscar. (Esperas eternas: antes
     * también -1 con lo pendiente ya a salvo en el buzón de internet; dormido del todo, el escaneo calmado quedaba a la alarma de 15 min.)
     */
    @Synchronized fun wakeInMs(want: Set<String>, urgent: Boolean, cerca: Boolean = false): Long {
        val a = pendWake(want, urgent)
        if (!cerca) return a
        val b = if (!cercaOn) WAKE_MIN_MS else (cercaAt - now()).coerceIn(WAKE_MIN_MS, SCAN_MS + CALM_TAIL_MS) // hasta el siguiente, sin despertar antes de hora
        return if (a < 0) b else minOf(a, b)
    }
    private fun pendWake(want: Set<String>, urgent: Boolean): Long {
        if (want.isEmpty()) return -1L // esperas eternas: también sin prisa (lo calmado): dormido del todo, sin alarma no habría escaneo
        if (!urgent && sig.isNotEmpty() && calmDone(now())) return -1L // dueño 06-12: la calmada ya paró (30 min): sin despertador
        if (sig.isEmpty()) return WAKE_MIN_MS
        return (nextAt - now()).coerceIn(WAKE_MIN_MS, WAKE_MAX_MS)
    }

    /**
     * De lo visto en el aire (NEXO ID → dirección y cuándo), a quién conectar ahora: (NEXO ID, dirección). Solo quien tiene algo
     * pendiente, visto hace poco, sin enlace ni conexión en curso a esa dirección (busy), sin intento reciente y mientras haya sitio.
     */
    @Synchronized fun pick(want: Set<String>, seen: Map<String, Pair<String, Long>>, clientLinks: Int, max: Int = MAX_CLIENT_LINKS, busy: (String) -> Boolean): List<Pair<String, String>> {
        val t = now()
        val out = ArrayList<Pair<String, String>>()
        var links = clientLinks
        for (nx in want.sorted()) {
            if (links >= max) break
            val (mac, at) = seen[nx] ?: continue
            if (t - at > SEEN_FRESH_MS || busy(mac)) continue
            if (t - (tried[mac] ?: 0L) < retryMs(mac)) continue
            tried[mac] = t
            if (tried.size > 200) tried.clear()
            out.add(nx to mac); links++
        }
        return out
    }
}

/**
 * F-BTSINRED-c: cuánto gasta de verdad buscar contactos sin internet, para el diagnóstico: por día, escaneos pedidos y rato activo (ms). Se
 * guardan 7 días como texto («2026-12-23:33:5400000;…»): solo números. Puro (JVM: SinAppDialTest); lo guarda SinRedMedida.
 */
class SinRedCuenta(texto: String?) {
    private val dias = java.util.TreeMap<String, LongArray>()
    private var ultimo = 0L // último repaso con la búsqueda activa (0 = parada)
    init {
        texto?.split(';')?.forEach { x -> val p = x.split(':'); val n = p.getOrNull(1)?.toLongOrNull(); val ms = p.getOrNull(2)?.toLongOrNull(); if (p.size == 3 && DIA.matches(p[0]) && n != null && ms != null) dias[p[0]] = longArrayOf(n, ms) }
    }
    /** Un repaso. t = reloj que no salta (elapsedRealtime). Devuelve si hay que guardar (un escaneo, o acaba de parar). */
    @Synchronized fun paso(dia: String, t: Long, activa: Boolean, escaneo: Boolean): Boolean {
        val antes = ultimo
        ultimo = if (activa) t else 0L
        if (!activa && antes == 0L) return false
        val d = dias.getOrPut(dia) { longArrayOf(0L, 0L) }
        if (antes > 0L) d[1] += (t - antes).coerceIn(0L, HUECO_MS)
        if (activa && escaneo) d[0]++
        while (dias.size > 7) dias.remove(dias.firstKey())
        return !activa || escaneo
    }
    @Synchronized fun texto(): String = dias.entries.joinToString(";") { "${it.key}:${it.value[0]}:${it.value[1]}" }
    /** día → [escaneos, minutos activos] */
    @Synchronized fun porDia(): Map<String, List<Long>> = dias.mapValues { listOf(it.value[0], it.value[1] / 60_000L) }
    companion object { private val DIA = Regex("^\\d{4}-\\d{2}-\\d{2}$"); const val HUECO_MS = 1_800_000L } // más de 30 min sin repasar: el proceso no estaba
}
