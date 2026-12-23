package com.nexo.ble

/**
 * F-40 (dueño 22-12; docs/EDC_LIMITES.md cambio 6) — MODO MULTITUD de la radio: automático e invisible, sin GPS ni internet.
 * Con cientos de Nexbeat anunciando a la vez los anuncios chocan y nadie ve a nadie. Aquí se cuenta cuánta gente hay y se decide:
 *   nivel 0  normal: todo como siempre
 *   nivel 1  bastante gente (≥ 150): sin el anuncio de largo alcance (LE Coded, ocupa el aire 8 veces más)
 *   nivel 2  multitud (≥ 300): además, un anuncio cada 500 ms
 *   nivel 3  multitud grande (≥ 700): cada 1 s
 * Solo cambia CÓMO se anuncia: se sigue siendo visible y ningún camino se cierra. A quien están buscando en modo concierto y a quien
 * tiene «Agregar» abierto no se le baja nada ([anuncio]).
 *
 * CONTAR. Con los escaneos que ya se hacen (no se pide ninguno más): los códigos anunciados distintos en dos ventanas seguidas. El código y no
 * la dirección, porque un teléfono anuncia por dos direcciones y las cambia al reanunciar. Con choques se ven MENOS de los que hay: si de los
 * vistos en una ventana se repiten pocos en la siguiente, hay muchos más de los que se ven (captura y recaptura). Los códigos cambian a
 * la vez en todos los teléfonos cada `epocaS`: el par de ventanas que lo pilla en medio no cuenta. Solo números en memoria: no se guarda quién ni dónde.
 *
 * Sube con dos ventanas (~30 s de búsqueda); baja tras BAJA_MS sin confirmarse, y con el 70 % del umbral para no oscilar.
 * Puro (sin Android): MultitudTest. Los umbrales se ajustan en campo.
 */
class Multitud {
    companion object {
        const val VENTANA_MS = 15_000L
        const val VENTANA_CONCIERTO_MS = 8_000L  // vigilando: mide más seguido
        const val OIDO_MS = 4_000L               // búsqueda de verdad (sin los huecos entre búsquedas) que necesita una ventana
        const val HUECO_MS = 4_000L              // más que esto sin oír a nadie = no se estaba buscando
        const val CADUCA_MS = 120_000L           // una ventana que no se llena en esto se tira: la gente ya es otra
        const val BAJA_MS = 300_000L
        const val MARGEN_CODIGO_MS = 10_000L     // relojes que no van iguales
        const val TOPE = 4000
        val UMBRAL = intArrayOf(150, 300, 700)
        val UMBRAL_CONCIERTO = intArrayOf(100, 200, 450) // sube antes; con poca gente no baja nada
        /** El de la app: lo alimentan los dos que escuchan el escaneo (PluginScan, BleSinApp) y lo lee BleService al anunciar. */
        val shared = Multitud()

        /** Cómo anunciar: ¿con largo alcance?, y cada cuánto (0 = lo que diga BlePerfil, como siempre). */
        fun anuncio(nivel: Int, meBuscan: Boolean, agregando: Boolean): Pair<Boolean, Int> =
            if (nivel <= 0 || meBuscan || agregando) true to 0
            else false to (when (nivel) { 1 -> 0; 2 -> 500; else -> 1000 })
        fun nivelDe(n: Int, umbral: IntArray, factor: Double = 1.0): Int = umbral.count { n >= it * factor }

        /** Cuántos hay según dos ventanas seguidas (captura y recaptura, Chapman). Con pocos vistos no se extrapola, y nunca más de 4 veces. */
        fun cuenta(a: Set<Int>, b: Set<Int>): Int {
            val max = maxOf(a.size, b.size)
            if (minOf(a.size, b.size) < 40) return max
            val dos = b.count { it in a }
            return ((a.size + 1.0) * (b.size + 1.0) / (dos + 1.0) - 1).toInt().coerceIn(max, max * 4)
        }
    }

    /** Modo concierto encendido: vigilando y listo. */
    @Volatile var concierto = false
    @Volatile var nivel = 0
        private set
    @Volatile var gente = 0
        private set
    @Volatile var epocaS = 900L
    @Volatile var alCambiar: ((Int, Int) -> Unit)? = null
    /** Android lo pone (el Handler): volver a mirar dentro de `ms`, un solo aviso en cola. */
    @Volatile var programa: ((Long, Runnable) -> Unit)? = null
    @Volatile var cancela: ((Runnable) -> Unit)? = null

    private var antes: Set<Int>? = null       // la ventana anterior
    private var antesDesde = 0L
    private var ahora = HashSet<Int>()
    private var desde = 0L
    private var ultimo = 0L                   // último oído
    private var oidoMs = 0L                   // búsqueda acumulada en esta ventana
    private var confirmado = 0L               // la última vez que la cuenta sostuvo el nivel de ahora
    private var medido = 0L; private var medidoNivel = 0
    private val vuelve = Runnable { evalua(System.currentTimeMillis()) }

    /** Se oyó el código `codigo` (lo que anuncia un Nexbeat). */
    fun oido(codigo: String, now: Long) {
        val cerrada = synchronized(this) {
            val hueco = now - ultimo
            if (desde == 0L || hueco < 0 || now - desde > CADUCA_MS) { if (desde == 0L || hueco < 0 || hueco > CADUCA_MS) antes = null; vacia(now) }
            else if (hueco <= HUECO_MS) oidoMs += hueco
            ultimo = now
            val c = now - desde >= (if (concierto) VENTANA_CONCIERTO_MS else VENTANA_MS) && oidoMs >= OIDO_MS
            if (c) cierra(now)
            if (ahora.size < TOPE) ahora.add(codigo.hashCode())
            c
        }
        if (cerrada) evalua(now)
    }
    private fun vacia(now: Long) { ahora = HashSet(); desde = now; oidoMs = 0L }
    private fun cierra(now: Long) {
        val a = antes; val ini = antesDesde
        if (a != null && !cambioDeCodigo(ini, now)) {
            gente = cuenta(a, ahora)
            medido = now
            val u = if (concierto) UMBRAL_CONCIERTO else UMBRAL
            medidoNivel = maxOf(nivelDe(gente, u), minOf(nivel, nivelDe(gente, u, 0.7)))
        }
        antes = ahora; antesDesde = desde; vacia(now)
    }
    /** ¿Cambiaron los códigos (cada `epocaS`, todos a la vez) entre `ini` y `fin`? */
    private fun cambioDeCodigo(ini: Long, fin: Long): Boolean {
        val e = epocaS.coerceAtLeast(1L) * 1000
        return (ini - MARGEN_CODIGO_MS) / e != (fin + MARGEN_CODIGO_MS) / e
    }

    /** Sube ya; baja si en BAJA_MS nada sostuvo el nivel (al que diga la última cuenta; sin cuenta reciente, a normal). */
    fun evalua(now: Long) {
        val cambio = synchronized(this) {
            val era = nivel
            if (medido != 0L && medidoNivel >= nivel && medido > confirmado) { nivel = medidoNivel; confirmado = medido }
            else if (nivel > 0 && now - confirmado >= BAJA_MS) { nivel = if (now - medido < BAJA_MS) minOf(nivel, medidoNivel) else 0; confirmado = now }
            if (nivel != era) nivel to gente else null
        }
        cancela?.invoke(vuelve)
        if (nivel > 0) programa?.invoke((confirmado + BAJA_MS - now).coerceAtLeast(1_000L), vuelve)
        if (cambio != null) try { alCambiar?.invoke(cambio.first, cambio.second) } catch (e: Throwable) { }
    }
}
