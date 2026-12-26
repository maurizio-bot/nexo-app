package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-215: un contacto con el RELOJ ATRASADO (como la app: net_atraso.js; pruebas NetBgRelevoTest r9-r12). El relé aplica el «desde» de la petición también
 * a lo que entrega en vivo, así que lo que escribe quien lleva la hora atrás no llegaba. Cada petición lleva un filtro sin ese límite ([vivo]); al oírle
 * en vivo algo atrasado se pide a los relés SOLO lo suyo desde lo último que se le oyó en vivo, en SU reloj; y de quien ya se sabe que va atrasado,
 * cada petición lleva además lo suyo con ese atraso de más ([suyo]). Lo que se sabe de cada uno se lo pasan la app y el teléfono.
 */
class NetBgAtraso {
    /** at = lo último oído en vivo (su reloj); lag = cuánto va atrasado (0 = en hora); vez = cuándo fue de verdad. */
    class De(val at: Long, val lag: Long, val vez: Long)
    private class Visto(val lag: Long, val t: Long, var corte: Int)
    private class Pide(val nx: String, val at: Long, val lag: Long, val vez: Long)
    private val de = HashMap<String, De>(); private val visto = HashMap<String, Visto>(); private val espera = HashMap<String, Pide>(); private var corte = 0; private var n = 0

    @Synchronized fun deLaApp(m: Map<String, De>) = m.forEach { (nx, x) -> if (x.vez > (de[nx]?.vez ?: 0L)) de[nx] = x }
    @Synchronized fun paraApp(): Map<String, De> = HashMap(de)
    @Synchronized fun otraCuenta() { de.clear(); visto.clear(); espera.clear() }
    /** lag < 0: no se sabe, se queda lo que hubiera. */
    private fun sube(nx: String, at: Long, lag: Long, vez: Long) {
        val x = de[nx]; val l = if (lag >= 0) lag else x?.lag ?: 0L
        de[nx] = if (x != null && at <= x.at && lag <= 0) De(x.at, l, x.vez) else De(at, l, vez) // más atrás que antes y atrasado: cambió su hora
    }

    /** Un sobre de [nx] que se abrió bien, de hora [ts], por la petición de siempre de [r]. Devuelve la petición de lo suyo a mandar a los relés
     *  (etiquetas → texto), o null. */
    @Synchronized internal fun oye(r: NetBgRele, nx: String, ts: Long, now: Long, kind: Int): ((List<String>) -> String)? {
        val lag = now - ts; if (ts <= 0 || !r.enVivo()) return null
        if (lag !in ATRASO_MS until NetBgOido.DIA_MS) { sube(nx, minOf(ts, now), 0L, now); return null }
        // Lo que esperó en una conexión mientras el teléfono dormía parece atrasado y no lo es: hace falta verlo dos veces, con más de 1 min entre ellas
        val v = visto[nx]?.takeIf { Math.abs(it.lag - lag) <= PARECE_MS } ?: Visto(lag, now, visto[nx]?.corte ?: -1).also { visto[nx] = it }
        val sabe = if (now - v.t >= PARECE_MS) lag else -1L
        if (v.corte == corte) { sube(nx, ts, sabe, now); return null } // ya se pidió lo suyo desde la última petición a un relé
        v.corte = corte
        // Si cambió la hora de su teléfono entretanto: cuándo se le oyó de verdad (vez), en su reloj de ahora
        val desde = maxOf(de[nx]?.let { minOf(it.at, it.vez - lag - 30_000L) } ?: ((r.desdeMin.takeIf { it > 0 } ?: now) - lag), now - NetBg.TTL_MSG_MS)
        return { pubs -> synchronized(this) { val id = SUB + (++n); espera[id] = Pide(nx, ts, sabe, now); JSONArray(listOf("REQ", id, filtro(kind, pubs, desde, TOPE))).toString() } }
    }
    /** El relé acabó de contestarla: hasta ahí ya está todo lo suyo. */
    @Synchronized fun acaba(sub: String) { espera.remove(sub)?.let { sube(it.nx, it.at, it.lag, it.vez) } }

    /** Los filtros de más de una petición que se va a mandar: [hoy] = las etiquetas de hoy que lleva; [quien] = de quién es cada una. */
    internal fun filtros(r: NetBgRele, kind: Int, hoy: List<String>, desde: Long, now: Long, quien: (String) -> String?): List<JSONObject> {
        val de0 = hoy.associateWith(quien) // antes del cerrojo: quien toma el de la escucha
        synchronized(this) {
        corte++; r.desdeMin = if (r.desdeMin > 0) minOf(r.desdeMin, desde) else desde
        if (hoy.isEmpty()) return emptyList()
        val lentos = hoy.filter { p -> (de[de0[p]]?.lag ?: 0L) > 0 }; val lag = lentos.maxOfOrNull { de[de0[it]]?.lag ?: 0L } ?: 0L
        r.soloVivo = hoy.toSet() - lentos.toSet()
        // limit 1: de lo guardado, solo lo más nuevo ([sobra])
        return listOfNotNull(filtro(kind, hoy, now - NetBgOido.DIA_MS, 1), if (lentos.isEmpty()) null else filtro(kind, lentos, maxOf(desde - lag - PARECE_MS, now - NetBg.TTL_MSG_MS), TOPE))
        }
    }

    /** Ese sobre guardado que trae el filtro de lo vivo, si es de antes de lo que se le pide al relé: ya se oyó, y avisaría otra vez. */
    internal fun sobra(r: NetBgRele, ev: JSONObject): Boolean {
        if (r.enVivo() || ev.optLong("created_at") * 1000 >= r.desdeMin - 1000) return false
        val t = ev.optJSONArray("tags") ?: return false
        return (0 until t.length()).any { i -> t.optJSONArray(i)?.let { it.optString(0) == "p" && it.optString(1) in r.soloVivo } == true }
    }

    companion object {
        const val SUB = "at"
        const val ATRASO_MS = 115_000L
        const val PARECE_MS = 60_000L
        const val TOPE = 200
        private fun filtro(kind: Int, pubs: List<String>, desde: Long, tope: Int) = JSONObject().put("kinds", JSONArray(listOf(kind))).put("#p", JSONArray(pubs)).put("since", desde / 1000).put("limit", tope)
        fun json(m: Map<String, De>) = JSONObject().also { o -> m.toSortedMap().forEach { (nx, x) -> o.put(nx, JSONArray(listOf(x.at, x.lag, x.vez))) } }
        fun lee(o: JSONObject?): Map<String, De> {
            val m = HashMap<String, De>()
            try { o?.keys()?.forEach { nx -> val a = o.optJSONArray(nx) ?: return@forEach; if (nx.length < 40 && a.optLong(0) > 0) m[nx.lowercase()] = De(minOf(a.optLong(0), System.currentTimeMillis()), a.optLong(1).coerceIn(0L, NetBgOido.DIA_MS), a.optLong(2).takeIf { it in 1..System.currentTimeMillis() } ?: System.currentTimeMillis()) } } catch (e: Exception) { }
            return m
        }
    }
}
