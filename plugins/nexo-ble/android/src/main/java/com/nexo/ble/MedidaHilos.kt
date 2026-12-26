package com.nexo.ble

/**
 * F-211: hilos con nombre propio para un grupo (sin él, todos salen juntos como «pool-thread»). Lo demás, como los de Executors: ni demonio ni prioridad
 * heredados de quien lo crea. Hasta 15 letras: el sistema corta el nombre ahí.
 */
internal fun hilosDe(nombre: String) = java.util.concurrent.ThreadFactory { r -> Thread(r, nombre).apply { isDaemon = false; priority = Thread.NORM_PRIORITY } }

/**
 * F-191 (b): qué hilos de Nexbeat gastan el procesador. Lee las líneas de /proc/self/task/N/stat y suma por nombre, sin los números («pool-3-thread-1» y
 * «pool-4-thread-2» son lo mismo). Un hilo que acaba no resta lo que gastó; lo que gastó entre su última lectura y su final no se ve. La parte web
 * va en otro proceso y Android no deja leerla. Puro, para probarlo en la JVM (MedidaGastoTest).
 */
class MedidaHilos(private val yo: Int) {
    private val vistos = HashMap<Int, LongArray>() // hilo → [cuándo nació, ms ya sumados]
    private val suma = LinkedHashMap<String, Long>()

    /** Nombre → ms de procesador hasta ahora. `msTic`: lo que dura un tic del reloj del sistema (10 ms). */
    @Synchronized fun foto(lineas: List<String>, msTic: Long): Map<String, Long> {
        val vivos = HashSet<Int>()
        for (l in lineas) {
            val a = l.indexOf('('); val b = l.lastIndexOf(')') // el nombre puede llevar paréntesis y espacios
            if (a < 1 || b < a) continue
            val tid = l.substring(0, a).trim().toIntOrNull() ?: continue
            val f = l.substring(b + 1).trim().split(' ')       // f[0] = estado, el campo 3 de proc(5)
            val u = f.getOrNull(11)?.toLongOrNull(); val s = f.getOrNull(12)?.toLongOrNull(); val nace = f.getOrNull(19)?.toLongOrNull()
            if (u == null || s == null || nace == null) continue
            vivos.add(tid)
            val ms = (u + s) * msTic; val v = vistos[tid]
            val antes = if (v != null && v[0] == nace) v[1] else 0L
            vistos[tid] = longArrayOf(nace, ms)
            val nom = if (tid == yo) "principal" else nombre(l.substring(a + 1, b))
            suma[nom] = (suma[nom] ?: 0L) + maxOf(0L, ms - antes)
        }
        vistos.keys.retainAll(vivos)
        return LinkedHashMap(suma)
    }
    private fun nombre(n: String) = n.replace(Regex("[0-9]+"), "").replace(Regex("([-_ #:.])[-_ #:.]+"), "$1").trim('-', '_', ' ', '#', ':', '.').ifEmpty { "sin nombre" }
}
