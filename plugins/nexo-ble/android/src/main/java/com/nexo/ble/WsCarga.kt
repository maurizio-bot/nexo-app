package com.nexo.ble

/**
 * F-102 (26-12): lo grande que va saliendo por UNA conexión con un relé. Detrás de cada trozo va un latido con su número: su respuesta
 * dice que el relé ya lo tiene entero. Hasta entonces, que calle no quiere decir que se perdiera ni que la conexión esté muerta: con la
 * red muy lenta un trozo tarda más de lo que se esperaba su respuesta, se subía otra vez detrás de sí mismo, y un latido que hacía cola
 * detrás de él hacía cortar la conexión a medio trozo. La espera tiene tope, por si está muerta de verdad.
 */
internal class WsCarga {
    private class Trozo(val de: String, val n: Int, val bytes: Int, val t0: Long) { var llego = 0L }
    private val l = ArrayDeque<Trozo>(); private var n = 0; private var ultimo = 0L; private var ritmo = 0L // bytes por segundo, el último visto

    /** Se escribe [de] ya. Devuelve lo que lleva el latido que va detrás. */
    @Synchronized fun sale(de: String, bytes: Int, t: Long): ByteArray {
        l.removeAll { it.llego > 0 && t - it.llego !in 0..RESPUESTA_MS }; if (l.size >= MAX) l.removeFirst()
        l.addLast(Trozo(de, ++n, bytes, t)); return (MARCA + n).toByteArray()
    }
    /** ¿[de] ya se escribió y el relé aún no lo tiene? (escribirlo otra vez detrás de sí mismo no sirve: una conexión entrega en orden y todo) */
    @Synchronized fun enAire(de: String) = l.any { it.de == de && it.llego == 0L }
    /** ¿Se puede escribir otro? Si no hay ninguno en el aire, si todo junto son menos de SEGUIDO_MS a su ritmo, o si el de delante ya venció. */
    @Synchronized fun cabe(bytes: Int, t: Long): Boolean {
        val aire = l.filter { it.llego == 0L }; if (aire.isEmpty() || !espera(aire[0], t)) return true
        return ritmo > 0 && (aire.sumOf { it.bytes.toLong() } + bytes) * 1000 / ritmo <= SEGUIDO_MS
    }
    @Synchronized fun ocupada() = l.any { it.llego == 0L }
    /** Respuesta a un latido: todo lo de antes ya llegó (una conexión entrega en orden). */
    @Synchronized fun contesta(p: ByteArray, t: Long) {
        val k = String(p).takeIf { it.startsWith(MARCA) }?.removePrefix(MARCA)?.toIntOrNull() ?: return
        val van = l.filter { it.llego == 0L && it.n <= k }; if (van.isEmpty()) return
        ritmo = van.sumOf { it.bytes.toLong() } * 1000 / maxOf(1L, t - desde(van[0])); van.forEach { it.llego = t }; ultimo = t
    }
    private fun desde(primero: Trozo) = maxOf(primero.t0, ultimo)
    private fun espera(x: Trozo, t: Long): Boolean {
        val van = l.filter { it.llego == 0L && it.n <= x.n }
        return t - desde(van[0]) in 0..(van.sumOf { it.bytes.toLong() } * 1000 / maxOf(MINIMO, ritmo / 4)).coerceIn(ESPERA_MIN_MS, ESPERA_MAX_MS)
    }
    /** ¿[de] sigue en camino, o acaba de llegar y el relé aún puede contestar? */
    @Synchronized fun sigue(de: String, t: Long): Boolean { val x = l.lastOrNull { it.de == de } ?: return false; return if (x.llego > 0) t - x.llego in 0..RESPUESTA_MS else espera(x, t) }
    /** ¿Aún sale algo, o acaba de llegar y falta que el relé diga que lo guardó? */
    @Synchronized fun sube(t: Long) = saliendo(t) || (ultimo > 0 && t - ultimo in 0..COLETA_MS)
    /** ¿Hay algo saliendo que explique que el relé calle? */
    @Synchronized fun saliendo(t: Long): Boolean = l.firstOrNull { it.llego == 0L }?.let { espera(it, t) } ?: false

    companion object {
        const val RESPUESTA_MS = 15_000L                                  // con el trozo ya entero en el relé, lo que puede tardar en decir que lo guardó
        const val COLETA_MS = 3_000L
        const val ESPERA_MIN_MS = 4_000L; const val ESPERA_MAX_MS = 90_000L // como la app
        const val MINIMO = 1_024L                                         // sin ritmo visto: 1 KB/s (en 2G la línea se reparte entre los 3 relés)
        const val SEGUIDO_MS = 1_000L
        private const val MAX = 64; private const val MARCA = "nx-"
    }
}
