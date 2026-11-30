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
        const val MAX_CLIENT_LINKS = 7      // Android atiende ~7 enlaces: no se abre otro por encima de eso
        /** Espera entre escaneos: 20 s, 40 s, 80 s, 160 s y luego cada 5 min (n = escaneos ya hechos para lo que se busca ahora). */
        fun gapMs(n: Int): Long = minOf(300_000L, 20_000L * (1L shl minOf(maxOf(n - 1, 0), 4)))
        /**
         * 3280 + escalón 3 (DECISIONES_30-11 §3, dueño 30-11): cuando todo lo pendiente ya está a salvo en el buzón de internet (lo aceptó
         * un relé y solo falta que el otro lo baje), el calendario del dueño: cada 30 s los primeros ~5 min, luego +1, +2 … +9 min y PARA
         * (-1). PORQUÉ: parar no pierde nada (el mensaje está en el relé) y recibir no necesita escanear; antes seguía cada 15 min y luego
         * cada hora para siempre. Vuelve a empezar si cambia a quién se busca. Con prisa (ningún relé lo aceptó) sigue gapMs: ahí el
         * Bluetooth es el único camino.
         */
        fun calmGapMs(n: Int): Long = when {
            n < CALM_FAST_SCANS -> 30_000L
            n < CALM_FAST_SCANS + CALM_SLOW_SCANS -> (n - CALM_FAST_SCANS + 1) * 60_000L
            else -> -1L
        }
        const val CALM_FAST_SCANS = 10     // escaneos cada 30 s (~5 min)
        const val CALM_SLOW_SCANS = 9      // luego separaciones de 1 … 9 min (≈ 1 h en total) y se para
        const val WAKE_MIN_MS = 15_000L     // el despertador nunca antes de 15 s
        const val WAKE_MAX_MS = 300_000L    // ni después de 5 min
    }

    private var sig = ""
    private var scans = 0
    private var nextAt = 0L
    private val tried = HashMap<String, Long>()

    /**
     * want = contactos con algo pendiente y sin enlace listo. ¿Toca escanear ahora? (si devuelve true, se da por empezado)
     * urgent = algo suyo no tiene otro camino (ningún relé lo aceptó): ritmo normal; si no, el calmado (calmGapMs).
     */
    @Synchronized fun scanDue(want: Set<String>, urgent: Boolean = true): Boolean {
        if (want.isEmpty()) { sig = ""; scans = 0; nextAt = 0L; return false }
        val t = now()
        val s = want.sorted().joinToString(",")
        if (s != sig) { sig = s; scans = 0; nextAt = t + FIRST_MS } // a alguien nuevo se le busca enseguida
        if (t < nextAt) return false
        scans++
        val gap = if (urgent) gapMs(scans) else calmGapMs(scans)
        nextAt = if (gap < 0) Long.MAX_VALUE else t + SCAN_MS + gap // escalón 3: calendario terminado → no más hasta que cambie a quién se busca
        return true
    }

    /**
     * 3280: el DESPERTADOR. Con el teléfono dormido del todo los repasos no corren (el reloj del proceso se para): para que el próximo
     * escaneo ocurra hace falta una alarma. Devuelve en cuánto ponerla (ms), o -1 si no hace falta: nada que buscar, o lo pendiente ya
     * está a salvo en el buzón de internet (entonces basta la alarma de vigilancia de cada 15 min, que también repasa la bandeja).
     */
    @Synchronized fun wakeInMs(want: Set<String>, urgent: Boolean): Long {
        if (want.isEmpty() || !urgent) return -1L
        if (sig.isEmpty()) return WAKE_MIN_MS
        return (nextAt - now()).coerceIn(WAKE_MIN_MS, WAKE_MAX_MS)
    }

    /**
     * De lo visto en el aire (NEXO ID → dirección y cuándo), a quién conectar ahora: (NEXO ID, dirección). Solo quien tiene algo
     * pendiente, visto hace poco, sin enlace ni conexión en curso a esa dirección (busy), sin intento reciente y mientras haya sitio.
     */
    @Synchronized fun pick(want: Set<String>, seen: Map<String, Pair<String, Long>>, clientLinks: Int, busy: (String) -> Boolean): List<Pair<String, String>> {
        val t = now()
        val out = ArrayList<Pair<String, String>>()
        var links = clientLinks
        for (nx in want.sorted()) {
            if (links >= MAX_CLIENT_LINKS) break
            val (mac, at) = seen[nx] ?: continue
            if (t - at > SEEN_FRESH_MS || busy(mac)) continue
            if (t - (tried[mac] ?: 0L) < RETRY_MAC_MS) continue
            tried[mac] = t
            if (tried.size > 200) tried.clear()
            out.add(nx to mac); links++
        }
        return out
    }
}
