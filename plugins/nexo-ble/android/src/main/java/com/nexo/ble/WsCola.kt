package com.nexo.ble

/**
 * F-102 (26-12): lo que sale por UNA conexión con un relé mientras sube algo grande. Escribir en una red lenta o muerta se queda parado, y
 * con quien escribía se paraba la escucha entera: ni un texto nuevo salía, aunque otro relé pudiera llevarlo. Aquí lo escribe un hilo
 * propio, que solo existe mientras hay algo que escribir y algo grande sin llegar: lo pequeño va primero y los trozos de uno en uno, el siguiente cuando el relé ya tiene
 * el anterior (o varios seguidos si la red es rápida: WsCarga.cabe).
 */
internal class WsCola(private val carga: WsCarga, private val escribe: (Int, ByteArray) -> Boolean) {
    private class Grande(val de: String, val bytes: Int, val lee: () -> ByteArray?)
    private val chico = ArrayDeque<Pair<Int, ByteArray>>(); private var chicoB = 0; private val grande = ArrayDeque<Grande>()
    private var activa = false; private var fin = false
    private fun avisa() = (this as Object).notifyAll()
    private fun anda() { if (activa) avisa() else { activa = true; Thread({ corre() }, "nexo-ws-sube").apply { isDaemon = true }.start() } }

    /** Algo pequeño: null = no hay nada grande sin llegar, lo escribe quien llama (como siempre); si no, si cupo en la cola. También con el último
     *  trozo ya escrito: aún puede tener llena la salida del teléfono, y quien llama se quedaría parado. */
    @Synchronized fun chico(op: Int, b: ByteArray): Boolean? {
        if (fin) return false
        if (!activa && !carga.ocupada()) return null
        if (chico.size >= MAX_CHICO || chicoB + b.size > MAX_CHICO_B) return false
        chico.addLast(op to b); chicoB += b.size; anda(); return true
    }
    /** Un trozo: solo su turno ([lee] lo da al salir). El relé que va más lento se queda igual con todos, sin amontonar nada en memoria. */
    @Synchronized fun grande(de: String, bytes: Int, lee: () -> ByteArray?): Boolean {
        if (fin) return false
        if (grande.none { it.de == de } && !carga.enAire(de)) { grande.addLast(Grande(de, bytes, lee)); anda() }
        return true
    }
    @Synchronized fun espera(de: String) = grande.any { it.de == de }
    @Synchronized fun ocupada() = grande.isNotEmpty() || carga.ocupada()
    @Synchronized fun sigue() = avisa()
    // Lo pequeño ya escrito detrás de algo grande que el relé aún no tiene: si la conexión está muerta, se quedó dentro del teléfono
    private val idos = ArrayDeque<Pair<Int, ByteArray>>()
    @Synchronized private fun ido(c: Pair<Int, ByteArray>) { if (!carga.ocupada()) idos.clear(); idos.addLast(c); if (idos.size > MAX_IDOS) idos.removeFirst() }
    private val quedo = ArrayList<Pair<Int, ByteArray>>() // lo pequeño que se quedó sin salir al cerrarse
    /** Otra conexión la releva (o esta se cerró): aquí solo acaba lo que ya está escrito; devuelve lo pequeño que no salió o no se sabe si salió (el relé no guarda dos veces lo mismo). */
    @Synchronized fun suelta(): List<Pair<Int, ByteArray>> { val l = (if (carga.ocupada()) idos.toList() else emptyList()) + quedo + chico; idos.clear(); quedo.clear(); chico.clear(); chicoB = 0; grande.clear(); return l }
    /** Se cierra: los trozos se dejan; devuelve lo pequeño que faltaba, para que salga antes de la despedida. */
    @Synchronized fun cierra(): List<Pair<Int, ByteArray>> { val l = chico.toList(); acaba(); avisa(); return l }
    private fun acaba() { fin = true; grande.clear(); quedo.addAll(chico); chico.clear(); chicoB = 0 }

    private fun corre() {
        while (true) {
            var c: Pair<Int, ByteArray>? = null; var g: Grande? = null
            synchronized(this) {
                while (true) {
                    if (fin || (chico.isEmpty() && grande.isEmpty())) { activa = false; return }
                    c = chico.removeFirstOrNull()?.also { chicoB -= it.second.size }; if (c != null) break
                    if (carga.cabe(grande.first().bytes, System.currentTimeMillis())) { g = grande.removeFirst(); break }
                    try { (this as Object).wait(ESPERA_MS) } catch (e: InterruptedException) { }
                }
            }
            val ok = try { c?.let { ido(it); escribe(it.first, it.second) } ?: sube(g!!) } catch (e: Throwable) { false }
            if (!ok) synchronized(this) { acaba(); activa = false; return }
        }
    }
    private fun sube(g: Grande): Boolean {
        val b = g.lee() ?: return true // su mensaje ya no está en la bandeja, o el relé pidió pausa
        val latido = carga.sale(g.de, b.size, System.currentTimeMillis()); return escribe(0x1, b) && escribe(0x9, latido)
    }
    companion object { const val MAX_IDOS = 20; const val MAX_CHICO = 200; const val MAX_CHICO_B = 1_000_000; const val ESPERA_MS = 5_000L }
}
