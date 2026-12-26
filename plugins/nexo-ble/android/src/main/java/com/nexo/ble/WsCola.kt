package com.nexo.ble

/**
 * F-102 (26-12): lo que sale por UNA conexión con un relé mientras sube algo grande. Escribir en una red lenta o muerta se queda parado, y
 * con quien escribía se paraba la escucha entera: ni un texto nuevo salía, aunque otro relé pudiera llevarlo. Aquí lo escribe un hilo
 * propio, que solo existe mientras hay algo grande: lo pequeño va primero y los trozos de uno en uno, el siguiente cuando el relé ya tiene
 * el anterior (o varios seguidos si la red es rápida: WsCarga.cabe).
 */
internal class WsCola(private val carga: WsCarga, private val escribe: (Int, ByteArray) -> Boolean) {
    private class Grande(val b: ByteArray, val latido: ByteArray, val n: Int)
    private val chico = ArrayDeque<Pair<Int, ByteArray>>(); private val grande = ArrayDeque<Grande>()
    private var activa = false; private var fin = false
    private fun avisa() = (this as Object).notifyAll()

    /** Algo pequeño: null = no hay nada grande, lo escribe quien llama (como siempre); si no, si cupo en la cola. */
    @Synchronized fun chico(op: Int, b: ByteArray): Boolean? { if (!activa) return null; if (fin || chico.size >= MAX_CHICO) return false; chico.addLast(op to b); avisa(); return true }
    /** Un trozo. false = este relé lleva varios sin recoger: que lo lleven los otros (en memoria no se amontona nada). */
    @Synchronized fun grande(b: ByteArray, de: String): Boolean {
        if (fin || grande.size >= MAX_GRANDE) return false
        val (n, latido) = carga.sale(de, b.size, System.currentTimeMillis()); grande.addLast(Grande(b, latido, n))
        if (activa) avisa() else { activa = true; Thread({ corre() }, "nexo-ws-sube").apply { isDaemon = true }.start() }
        return true
    }
    @Synchronized fun sigue() = avisa()
    /** Se cierra: los trozos se dejan; devuelve lo pequeño que faltaba, para que salga antes de la despedida. */
    @Synchronized fun cierra(): List<Pair<Int, ByteArray>> { fin = true; grande.clear(); val l = chico.toList(); chico.clear(); avisa(); return l }

    private fun corre() {
        while (true) {
            var c: Pair<Int, ByteArray>? = null; var g: Grande? = null
            synchronized(this) {
                while (true) {
                    if (fin || (chico.isEmpty() && grande.isEmpty())) { activa = false; return }
                    c = chico.removeFirstOrNull(); if (c != null) break
                    val t = System.currentTimeMillis()
                    if (carga.cabe(grande.first().b.size, t)) { g = grande.removeFirst(); carga.escrito(g!!.n); break }
                    try { (this as Object).wait(ESPERA_MS) } catch (e: InterruptedException) { }
                }
            }
            val ok = try { c?.let { escribe(it.first, it.second) } ?: (escribe(0x1, g!!.b) && escribe(0x9, g!!.latido)) } catch (e: Throwable) { false }
            if (!ok) synchronized(this) { fin = true; chico.clear(); grande.clear(); activa = false; return }
        }
    }
    companion object { const val MAX_GRANDE = 3; const val MAX_CHICO = 200; const val ESPERA_MS = 5_000L }
}
