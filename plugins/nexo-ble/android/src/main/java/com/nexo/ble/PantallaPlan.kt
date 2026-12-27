package com.nexo.ble

/**
 * F-210 (26-12), medida de la videollamada: ¿puede esta pantalla ir a [quiero] imágenes por segundo sin cambiar de tamaño? Sin dependencias de
 * Android: se prueba en JVM (PantallaPlanTest).
 */
object PantallaPlan {
    class Modo(val ancho: Int, val alto: Int, val hz: Float)

    /** Los Hz EXACTOS del modo (hay pantallas de 59,94 y de 60,000004: antes de Android 14 solo valen los de su lista); null: no hay. */
    fun elige(modos: List<Modo>, actual: Modo, quiero: Int): Float? =
        modos.filter { it.ancho == actual.ancho && it.alto == actual.alto && Math.abs(it.hz - quiero) <= 1f }.minByOrNull { Math.abs(it.hz - quiero) }?.hz

    /** ¿Hay algo que comparar? Una pantalla que ya solo va a 60, no. */
    fun masRapida(modos: List<Modo>, actual: Modo, quiero: Int): Boolean =
        modos.any { it.ancho == actual.ancho && it.alto == actual.alto && it.hz > quiero + 1f }
}
