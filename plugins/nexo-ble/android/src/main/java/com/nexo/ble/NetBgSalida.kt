package com.nexo.ble

import org.json.JSONObject

/**
 * F-212, lo que sale por las conexiones del teléfono con la app detrás, para que ella no reabra las suyas:
 *  - Las ✓✓ que él ya dio: [acuses] le dice a la app (netBgDrain) cuáles, y ella no las repite. Solo cuenta una firmada con la clave de la pareja (sin
 *    firma, el otro puede no darla por buena) y que un relé aceptó. Se da solo de lo que quedó guardado (acuse.toca en NetBg), como siempre.
 *  - Un sobre de la app ([publica]): lo cierra y lo firma ella; aquí ni se abre ni se cambia. Contesta true solo si un relé lo aceptó; si no, ella
 *    reabre y lo manda.
 */
internal class NetBgSalida(private val luego: (Long, () -> Unit) -> Unit = ::enUnRato) {
    private val pendientes = object : LinkedHashMap<String, Pair<String, String>>() { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Pair<String, String>>?) = size > MAX }
    private val dadas = LinkedHashSet<Pair<String, String>>()
    private val esperan = HashMap<String, (Boolean) -> Unit>()

    /** Va a salir la ✓✓ de [msgId] para [nx] en el sobre [evId] (antes de mandarlo: puede contestar enseguida). */
    @Synchronized fun acuse(evId: String, nx: String, msgId: String) { pendientes[evId] = Pair(nx, msgId) }
    /** Un relé aceptó ese sobre. */
    fun llego(evId: String) {
        val f = synchronized(this) { pendientes.remove(evId)?.let { dadas.add(it); while (dadas.size > MAX) dadas.remove(dadas.first()) }; esperan.remove(evId) }
        f?.invoke(true)
    }
    /** nx → ids de las que ya salieron; se dicen una vez. */
    @Synchronized fun acuses(): Map<String, List<String>> = dadas.groupBy({ it.first }, { it.second }).also { dadas.clear() }

    /** [manda]: a los relés que tocan; ¿salió por alguno? [fin], una vez. */
    fun publica(ev: JSONObject, manda: (JSONObject) -> Boolean, fin: (Boolean) -> Unit) {
        val id = ev.optString("id"); if (id.length != 64 || ev.optInt("kind") != NetBg.KIND) return fin(false)
        synchronized(this) { esperan.put(id, fin) }?.invoke(false)
        if (!(try { manda(ev) } catch (e: Throwable) { false })) { no(id, fin); return }
        try { luego(ESPERA_MS) { no(id, fin) } } catch (e: Throwable) { no(id, fin) }
    }
    private fun no(id: String, fin: (Boolean) -> Unit) { if (synchronized(this) { (esperan[id] === fin).also { if (it) esperan.remove(id) } }) fin(false) }

    companion object {
        const val MAX = 500
        const val ESPERA_MS = 8_000L // menos que los 10 s que espera la app (net_oida.js)
        private val reloj by lazy { java.util.Timer("nexo-salida", true) }
        private fun enUnRato(ms: Long, f: () -> Unit) = reloj.schedule(object : java.util.TimerTask() { override fun run() { f() } }, ms)
    }
}
