package com.nexo.ble

import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * F-73 (22-12): lo recibido con la app dormida o cerrada (con su ✓✓ ya dada por el nativo) se borraba del disco al DÁRSELO a la app; si
 * ella moría antes de guardarlo, se perdía. Ahora dárselo no borra: la app dice hasta dónde lo guardó (rxGuardado) y ahí se quita.
 *
 * La marca es la cuenta absoluta de líneas de ese archivo desde que arrancó el proceso (las ya quitadas + las que se le dieron): lo que
 * llegó después de dárselo no se toca, y una marca repetida o vieja no quita nada. Si el proceso muere, la cuenta empieza de cero y todo
 * lo no confirmado se le vuelve a dar (lo repetido lo descarta ella). Se usa con el cerrojo del archivo (AtRestStore.fileLock) tomado.
 */
internal object LoDado {
    private val quitadas = ConcurrentHashMap<String, Long>()
    private fun k(f: File): String = try { f.canonicalPath } catch (e: Exception) { f.absolutePath }

    /** Marca de lo que se da ahora: [n] líneas, todas las que hay. */
    fun marca(f: File, n: Int): Long = (quitadas[k(f)] ?: 0L) + n

    /** Cambia cada vez que se quita algo del principio: quien recuerde lo que había en el archivo (TrozosBt) lo mira otra vez. */
    fun vez(f: File): Long = quitadas[k(f)] ?: 0L

    /** Se quitaron [n] líneas del principio por otra razón (el tope). */
    fun quitadas(f: File, n: Int) { if (n > 0) quitadas.merge(k(f), n.toLong(), Long::plus) }

    /** La app guardó hasta [marca]: se quitan del principio. [hasta] puede dejar la marca más atrás. Si no se puede escribir, se queda todo (se le dará otra vez). */
    // F-125: [salvo] = líneas que siguen (envíos a medias, que la app solo tiene en memoria): se le vuelven a dar la próxima vez
    fun guardado(f: File, marca: Long, hasta: (List<String>, Int) -> Int = { _, n -> n }, salvo: (String) -> Boolean = { false }, lineas: () -> List<String>) {
        if (!f.exists()) return
        val l = lineas(); val m = hasta(l, (marca - (quitadas[k(f)] ?: 0L)).coerceIn(0L, l.size.toLong()).toInt())
        val quedan = l.take(m).filter(salvo) + l.drop(m); val n = l.size - quedan.size
        if (n == 0) return
        if (quedan.isEmpty()) { if (!f.delete()) return }
        else try { AtRestStore.replaceSynced(f) { it.write(quedan.joinToString("\n", postfix = "\n").toByteArray(Charsets.UTF_8)) } } catch (e: Throwable) { return }
        quitadas(f, n)
    }
}
