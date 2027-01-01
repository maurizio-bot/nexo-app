package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * Dueño 30-12 (F-226, F-266, F-270): el gasto de red apuntado por el TELÉFONO, hora a hora, sin depender de que la app corra. Cada hora guarda el total de
 * Android y lo de cada causa medidos A LA VEZ; lo que no cuadra se dice («sin nombre»). También por qué se repitió lo bajado y a qué hora salió cada
 * mensaje de la bandeja. Solo números: ni con quién ni qué. Puro (LibroRedTest); los datos se los da LibroRedHome.
 */
class LibroRed {
    private class H { val tot = LongArray(2); val causas = LinkedHashMap<String, LongArray>(); var v = 0L; var n = 0L } // [bytes, paquetes]
    private val horas = LinkedHashMap<String, H>(); private val repes = LinkedHashMap<String, LongArray>(); private val salidas = LinkedHashMap<String, Long>()
    private val enlaces = HashMap<String, LongArray>(); private val notas = HashMap<String, String>()
    private val entro = HashMap<String, Long>(); private var uid: LongArray? = null; private var foto: Map<String, LongArray> = emptyMap(); private var lat = LongArray(2); private val web = HashMap<String, LongArray>()

    /** Lo que contó la parte web desde la última vez (uso_red.js): causa → [paquetes, bytes]. Entra en la próxima vuelta. */
    @Synchronized fun web(m: Map<String, LongArray>) { for ((c, x) in m) if (x.size > 1 && x[0] >= 0 && x[1] >= 0 && (web.size < MAX || c in web)) web.getOrPut(c.take(16)) { LongArray(2) }.let { it[0] += x[1]; it[1] += x[0] } }

    /** Una vuelta. [ahora]: [bytes, paquetes] de la app según Android desde que se encendió el teléfono; [f]: CuentaRed.foto(); [v], [n]: vueltas del latido y teléfonos vistos. */
    @Synchronized fun apunta(hora: String, ahora: LongArray, f: Map<String, LongArray>, v: Long, n: Long) {
        val h = horas.getOrPut(hora) { H() }; val u = uid
        if (u != null && ahora[0] >= u[0] && ahora[1] >= u[1]) { h.tot[0] += ahora[0] - u[0]; h.tot[1] += ahora[1] - u[1] }
        uid = ahora.copyOf()
        for ((c, x) in f) { if (x.size < 4) continue; val a = foto[c]; suma(h, c, x[1] + x[3] - (a?.let { it[1] + it[3] } ?: 0L), x[0] + x[2] - (a?.let { it[0] + it[2] } ?: 0L)) }
        foto = f; for ((c, x) in web) suma(h, c, x[0], x[1]); web.clear()
        h.v += maxOf(0L, v - lat[0]); h.n += maxOf(0L, n - lat[1]); lat = longArrayOf(v, n)
        while (horas.size > HORAS) horas.remove(horas.keys.first())
    }
    private fun suma(h: H, c: String, b: Long, p: Long) { if (b > 0 || p > 0) h.causas.getOrPut(c) { LongArray(2) }.let { it[0] += maxOf(0L, b); it[1] += maxOf(0L, p) } }

    /** Un relé mandó algo que ya se tenía: quién lo tenía, si fue nada más abrir la conexión y de cuándo es. */
    @Synchronized fun repite(app: Boolean, abiertoMs: Long, edadMs: Long, bytes: Int) {
        val k = (if (app) "lo tenía la app" else "lo tenía el teléfono") + (if (abiertoMs in 0..60_000L) ", al abrir" else ", después") +
            (if (edadMs < 600_000L) ", de hace < 10 min" else if (edadMs < 86_400_000L) ", de hoy" else ", de hace > 1 día")
        repes.getOrPut(k) { LongArray(2) }.let { it[0]++; it[1] += bytes.toLong() }
    }

    /** La bandeja se queda un mensaje a cargo ([sale] = false) o un relé dijo que lo guardó. Solo las 6 últimas letras de su número. */
    @Synchronized fun bandeja(id: String, sale: Boolean, t: Long) {
        if (!sale) { if (entro.size > 200) entro.clear(); entro.putIfAbsent(id, t); return }
        val e = entro.remove(id) ?: return; salidas[id.takeLast(6) + " " + e] = t - e; while (salidas.size > SALIDAS) salidas.remove(salidas.keys.first())
    }

    /** F-278: la bandeja lo escribió por un enlace directo (Bluetooth o Wi-Fi local), aún sin su ✓✓. */
    @Synchronized fun enlace(id: String, t: Long) { if (enlaces.size > 200) enlaces.clear(); val x = enlaces.getOrPut(id) { longArrayOf(t, 0L) }; x[1]++ }
    private fun porEnlace(id: String, e: Long) = enlaces[id]?.let { ", escrito por enlace directo a los ${(it[0] - e) / 1000} s (${it[1]} ${if (it[1] == 1L) "vez" else "veces"})" } ?: ""
    /** Se quitó de la bandeja sin guardarlo un relé: llegó su ✓✓ ([acuse]), lo entregó la app, o se borró. */
    @Synchronized fun quita(id: String, t: Long, acuse: Boolean = false) {
        val e = entro.remove(id); val k = if (e != null) id.takeLast(6) + " " + e else salidas.keys.lastOrNull { it.startsWith(id.takeLast(6) + " ") } ?: return
        if (acuse) notas[k] = (if (e == null) ", " else "") + "✓✓ a los ${(t - k.substringAfter(' ').toLong()) / 1000} s" + porEnlace(id, k.substringAfter(' ').toLong()); enlaces.remove(id); notas.keys.retainAll(salidas.keys + k)
        if (e == null) return
        salidas[k] = -(t - e) - 1; while (salidas.size > SALIDAS) salidas.remove(salidas.keys.first())
    }

    /** Lo escrito para el diagnóstico. [reloj]: una hora en letra; [t]: ahora. */
    @Synchronized fun texto(t: Long, reloj: (Long) -> String): String {
        val a = horas.entries.filter { it.value.tot[0] > 0 }.map { (k, h) ->
            val con = h.causas.entries.filter { it.key.substringAfterLast("_") !in PARTES }; val sb = h.tot[0] - con.sumOf { it.value[0] }; val sp = h.tot[1] - con.sumOf { it.value[1] }
            "  $k: ${kb(h.tot[0])} en ${h.tot[1]} paq. · " + con.sortedByDescending { it.value[0] }.take(7).joinToString(", ") { "${it.key} ${kb(it.value[0])}/${it.value[1]}" } +
                (if (sb < 0) " · ${kb(-sb)} apuntados tarde, son de antes" else " · sin nombre ${kb(sb)}/$sp" + (if (sp > 0) " (${sb / sp} B cada uno)" else "")) +
                h.causas.entries.filter { it.key == "rele_rep" || it.key == "rele_cop" || it.key == "rele_app_rep" }.joinToString("") { " · ${it.key} ${kb(it.value[0])}" } +
                (if (h.v > 0) " · " + h.n * 10 / h.v / 10.0 + " en el Wi-Fi local" else "")
        }
        val b = repes.entries.sortedByDescending { it.value[1] }.map { "${it.key}: ${it.value[0]} (${kb(it.value[1])})" }
        val c = salidas.entries.map { (k, ms) -> val p = k.split(" "); "…${p[0]} entró ${reloj(p[1].toLong())}, " + (if (ms < 0) notas[k] ?: "lo entregó la app o se quitó a los ${-(ms + 1) / 1000} s" else "salió a los ${ms / 1000} s" + (notas[k] ?: "")) } + entro.entries.sortedBy { it.value }.take(10).map { "…${it.key.takeLast(6)} entró ${reloj(it.value)}, sin salir hace ${(t - it.value) / 1000} s" + porEnlace(it.key, it.value) }
        return listOf("Libro de red por horas (lo cuenta el teléfono; bytes/paquetes):" to a, "Repetido desde que arrancó el proceso (por horas: rele_rep más rele_cop):" to b.map { "  $it" }, "Bandeja del teléfono (sus últimas salidas):" to c.map { "  $it" })
            .filter { it.second.isNotEmpty() }.joinToString("\n") { it.first + "\n" + it.second.joinToString("\n") }
    }

    @Synchronized fun json(): String { val o = JSONObject(); horas.forEach { (k, h) -> o.put(k, JSONObject().put("t", JSONArray(h.tot.toList())).put("v", h.v).put("n", h.n).put("c", JSONObject().also { c -> h.causas.forEach { (q, x) -> c.put(q, JSONArray(x.toList())) } })) }
        return JSONObject().put("h", o).put("o", JSONArray(horas.keys.toList())).also { j -> uid?.let { j.put("u", JSONArray(it.toList())) } }.toString() }
    /** Lo de antes de que Android matara el proceso. Lo que pasó desde la última vuelta queda en la hora siguiente, sin nombre. */
    @Synchronized fun carga(s: String) {
        try {
            val j = JSONObject(s); val o = j.optJSONObject("h") ?: return; val ks = j.optJSONArray("o") ?: return
            for (i in 0 until ks.length()) { val k = ks.getString(i); val x = o.getJSONObject(k); val h = H(); val t = x.getJSONArray("t"); h.tot[0] = t.getLong(0); h.tot[1] = t.getLong(1); h.v = x.optLong("v"); h.n = x.optLong("n")
                x.getJSONObject("c").let { c -> c.keys().forEach { q -> val y = c.getJSONArray(q as String); h.causas[q] = longArrayOf(y.getLong(0), y.getLong(1)) } }; horas[k] = h }
            j.optJSONArray("u")?.let { uid = longArrayOf(it.getLong(0), it.getLong(1)) }
        } catch (e: Exception) { }
    }
    private fun kb(b: Long) = if (b >= 1_048_576L || b <= -1_048_576L) "${b * 10 / 1_048_576L / 10.0} MB" else "${b / 1024} KB"
    companion object { private const val HORAS = 30; private const val SALIDAS = 30; private const val MAX = 20; private val PARTES = setOf("id", "rep", "cop", "buz"); /* van dentro de su causa */ val shared = LibroRed() }
}
