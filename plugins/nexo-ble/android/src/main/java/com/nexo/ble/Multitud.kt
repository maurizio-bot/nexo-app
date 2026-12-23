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
        fun anuncio(nivel: Int, meBuscan: Boolean, agregando: Boolean): Pair<Boolean, Int> = true to 0
    }

    /** Modo concierto encendido: vigilando y listo. */
    @Volatile var concierto = false
    @Volatile var nivel = 0
        private set
    @Volatile var gente = 0
        private set
    @Volatile var epocaS = 900L
    @Volatile var alCambiar: ((Int, Int) -> Unit)? = null
    @Volatile var programa: ((Long, Runnable) -> Unit)? = null

    fun oido(codigo: String, now: Long) { }
    fun evalua(now: Long) { }
}
