package com.nexo.ble

/**
 * F-157: lo que llega antes de haber leído lo guardado espera, y se lee en otro hilo (el principal no espera al disco ni al Keystore). Leído ya,
 * se hace en el acto. Si no se puede leer, lo que espera sigue ahí y se vuelve a intentar con lo siguiente. Sin Android: CerrojosTest.
 */
class PrimeroLee(private val listo: () -> Boolean, private val max: Int = 50, private val lee: () -> Unit) {
    private val espera = LinkedHashMap<String, () -> Unit>()
    private var leyendo = false

    /** [clave]: lo mismo otra vez ocupa el sitio de lo anterior. */
    fun cuando(clave: String, f: () -> Unit) {
        val ya = synchronized(this) {
            if (listo() && !leyendo && espera.isEmpty()) true else {
                espera.remove(clave); espera[clave] = f
                while (espera.size > max) espera.remove(espera.keys.first())
                if (!leyendo) { leyendo = true; Thread({ vacia() }, "nexo-primero-lee").start() }
                false
            }
        }
        if (ya) f()
    }

    private fun vacia() {
        try { lee() } catch (e: Throwable) { }
        while (true) {
            val f = synchronized(this) {
                val k = if (listo()) espera.keys.firstOrNull() else null
                if (k == null) { leyendo = false; return }
                espera.remove(k)!!
            }
            try { f() } catch (e: Throwable) { }
        }
    }
}
