package com.nexo.ble

import org.json.JSONObject
import java.io.File
import java.util.BitSet

/**
 * F-37: los trozos guardados en el buzón (BgInbox), por remitente, envío e intento. Se usa con el cerrojo del archivo tomado.
 * Una línea que sobra se cambia por [HUECO], no se quita: la cuenta de líneas es la marca de lo ya entregado a la app (F-73).
 */
internal object BuzonTrozos {
    const val HUECO = "{}"
    const val CADUCA_MS = 24 * 3600_000L // un envío a medias sin nada nuevo en un día: el otro lo empezará de cero

    class Intento(val from: String, val m: String, val marca: String, val n: Int) {
        val lineas = ArrayList<Int>(); val hay = BitSet(); var bytes = 0L; var ts = 0L
        val completo get() = hay.cardinality() == n
    }
    fun linea(deviceId: String, from: String, trozo: String, ts: Long): String =
        JSONObject().put("d", deviceId).put("f", from).put("c", trozo).put("ts", ts).toString()

    fun intentos(lineas: List<String>): List<Intento> {
        val out = LinkedHashMap<String, Intento>()
        lineas.forEachIndexed { i, l ->
            if (l.length < 20 || !l.contains("\"f\":")) return@forEachIndexed
            try {
                val o = JSONObject(l); if (!o.has("f")) return@forEachIndexed
                val c = JSONObject(o.getString("c")); val n = c.getInt("n"); val m = c.getString("m"); val from = o.getString("f")
                val marca = c.optString("a") + "|" + n
                val g = out.getOrPut("$from|$m|$marca") { Intento(from, m, marca, n) }
                g.lineas.add(i); g.hay.set(c.getInt("i")); g.bytes += l.length + 1; g.ts = maxOf(g.ts, o.optLong("ts"))
            } catch (e: Exception) { }
        }
        return out.values.toList()
    }

    /** De cada envío la app recibe UN intento (no mezcla dos): el último entero; si ninguno lo está, el último que avanzó. Devuelve
     *  las líneas de los demás y las de los envíos enteros. */
    fun mira(lineas: List<String>): Pair<Set<Int>, Set<Int>> { val todos = intentos(lineas); return Pair(todos.groupBy { it.from + "|" + it.m }.values.filter { it.size > 1 }.flatMap { l ->
        val vale = l.filter { it.completo }.maxByOrNull { it.lineas.last() } ?: l.maxByOrNull { it.lineas.last() }
        l.filter { it !== vale }.flatMap { it.lineas }
    }.toSet(), todos.filter { it.completo }.flatMap { it.lineas }.toSet()) }

    /** La app guardó las [n] primeras líneas: ¿hasta dónde se pueden quitar? Un envío que se le dio a medias y después se completó aquí (con
     *  su ✓✓) no se parte: ella solo lo tiene en memoria. Se queda entero, y lo de detrás, para la próxima vez. */
    fun sinPartir(lineas: List<String>, n: Int): Int = if (n <= 0 || n >= lineas.size) n else
        intentos(lineas).filter { it.completo && it.lineas.first() < n && it.lineas.last() >= n }.minOfOrNull { it.lineas.first() } ?: n

    /**
     * ¿Cabe un envío nuevo? [suyo]/[total] = lo que le falta por guardar a ese remitente / a todos, con este incluido. Si no cabe se
     * vacía lo que ya no sirve: lo que quedó a medias hace más de un día y los intentos a medias anteriores de este mismo envío (no el de [marca], que es el que pregunta).
     */
    fun cabe(file: File, lineas: List<String>, from: String, m: String, marca: String, suyo: Long, total: Long, ahora: Long): Boolean {
        if (suyo > TrozosBt.MAX_REMITENTE || total > TrozosBt.MAX_EN_BUZON) return false
        val l = intentos(lineas)
        fun entra(fuera: List<Intento>): Boolean {
            val libre = fuera.sumOf { it.bytes }
            return file.length() - libre + total <= TrozosBt.MAX_EN_BUZON && l.filter { it.from == from && it !in fuera }.sumOf { it.bytes } + suyo <= TrozosBt.MAX_REMITENTE
        }
        if (entra(emptyList())) return true
        val fuera = l.filter { !it.completo && (ahora - it.ts > CADUCA_MS || (it.from == from && it.m == m)) && !(it.from == from && it.m == m && it.marca == marca) }
        if (fuera.isEmpty() || !entra(fuera)) return false
        return quita(file, lineas, fuera.flatMap { it.lineas }.toSet())
    }
    fun quita(file: File, lineas: List<String>, fuera: Set<Int>): Boolean = try {
        AtRestStore.replaceSynced(file) { o -> lineas.forEachIndexed { i, x -> o.write(((if (i in fuera) HUECO else x) + "\n").toByteArray(Charsets.UTF_8)) } }
        true
    } catch (e: Throwable) { false }
}
