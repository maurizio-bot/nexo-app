package com.nexo.ble

/**
 * F-92 C33 (dueño 23-12: juntar lo repetido del diagnóstico): la cuenta del Bluetooth de un DÍA (reconexiones, cortes nuestros, enlace
 * repetido, de conectado a listo y escaneos). Antes la llevaban dos: la app por día y el nativo desde que arrancó el proceso; ahora solo
 * el nativo, que cuenta también con la app cerrada. Lo de este proceso está en LinkFsm y ScanHub (empiezan de cero al cambiar el día);
 * lo que contaron los procesos anteriores del MISMO día se guarda como texto y se suma aquí. PURA (LinkDiaTest). Solo números.
 */
class LinkDia(val dia: Long, val since: Long, val readyMs: List<Long>, val reconn: Map<String, IntArray>, val cuts: Map<String, Int>,
              val dupMs: Map<String, Long>, val esc: Int, val escMax: Int) {

    /** Esto (de antes) + lo de ahora. De otro día no se suma nada. */
    fun mas(o: LinkDia): LinkDia {
        if (o.dia != dia || dia < 0) return o
        val rc = HashMap(o.reconn); for ((k, v) in reconn) { val b = rc[k]; rc[k] = if (b == null) v else intArrayOf(v[0] + b[0], maxOf(v[1], b[1])) }
        val c = HashMap(o.cuts); for ((k, v) in cuts) c[k] = (c[k] ?: 0) + v
        val d = HashMap(o.dupMs); for ((k, v) in dupMs) d[k] = (d[k] ?: 0L) + v
        val s = if (since <= 0) o.since else if (o.since <= 0) since else minOf(since, o.since)
        return LinkDia(dia, s, (readyMs + o.readyMs).takeLast(READY_N), rc, c, d, esc + o.esc, maxOf(escMax, o.escMax))
    }

    fun texto(): String = listOf(dia.toString(), since.toString(), readyMs.joinToString(","),
        reconn.toSortedMap().entries.joinToString(",") { "${limpia(it.key)}:${it.value[0]}:${it.value[1]}" },
        cuts.toSortedMap().entries.joinToString(",") { "${limpia(it.key)}:${it.value}" },
        dupMs.toSortedMap().entries.joinToString(",") { "${limpia(it.key)}:${it.value}" }, esc.toString(), escMax.toString()).joinToString("|")

    companion object {
        const val READY_N = 50
        val VACIO = LinkDia(-1L, 0L, emptyList(), emptyMap(), emptyMap(), emptyMap(), 0, 0)
        private fun limpia(s: String) = s.replace(Regex("[|:,]"), " ")

        /** Número del día en la hora del teléfono (cambia a su medianoche). */
        fun dia(wall: Long, tz: java.util.TimeZone = java.util.TimeZone.getDefault()): Long = Math.floorDiv(wall + tz.getOffset(wall), 86_400_000L)

        /** Lo guardado; un texto roto = nada guardado (solo es una medida). */
        fun lee(t: String?): LinkDia = try {
            val p = (t ?: "").split('|'); require(p.size == 8)
            fun filas(s: String, n: Int) = if (s.isEmpty()) emptyList() else s.split(',').map { x -> x.split(':').also { require(it.size == n) } }
            LinkDia(p[0].toLong(), p[1].toLong(), if (p[2].isEmpty()) emptyList() else p[2].split(',').map { it.toLong() },
                filas(p[3], 3).associate { it[0] to intArrayOf(it[1].toInt(), it[2].toInt()) }, filas(p[4], 2).associate { it[0] to it[1].toInt() },
                filas(p[5], 2).associate { it[0] to it[1].toLong() }, p[6].toInt(), p[7].toInt())
        } catch (e: Exception) { VACIO }
    }
}
