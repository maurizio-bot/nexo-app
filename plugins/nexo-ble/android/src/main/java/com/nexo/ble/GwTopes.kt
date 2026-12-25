package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-184: UNA cuenta de lo que se prestó en archivos esta hora y hoy (por persona, por enlace y en total), para la app (gw_link.js, _blobSpend) y para
 * los dos puentes nativos (el del plugin y el de BleSinApp). PORQUÉ: cada uno llevaba la suya en memoria: al cerrar o abrir la app empezaba otra desde
 * cero, y lo que la hoja «Internet prestado» promete al día (por persona y en total) se podía prestar dos veces o más.
 * Nada se queda en memoria: cada operación lee y guarda, bajo un candado de todo el proceso (como GwRecipCaja). Los topes los pone quien llama.
 */
class GwTopes(private val lee: () -> String, private val guarda: (String) -> Unit) {
    /** Empezó la hora, bytes de esa hora, bytes de hoy. */
    class Uso(val h0: Long, val h: Long, val d: Long)

    private class Hoja(texto: String, t: Long) {
        val dia = Math.floorDiv(t, DIA_MS); var total = 0L; val q = LinkedHashMap<String, Uso>()
        init {
            val j = try { JSONObject(texto) } catch (_: Exception) { JSONObject() }
            val mismo = j.optLong("dia", -1L) == dia
            if (mismo) total = maxOf(0L, j.optLong("t"))
            j.optJSONArray("q")?.let { l ->
                for (i in 0 until l.length()) {
                    val x = l.optJSONArray(i) ?: continue; val h0 = x.optLong(1); val viva = t - h0 in 0 until HORA_MS
                    val u = Uso(if (viva) h0 else t, if (viva) maxOf(0L, x.optLong(2)) else 0L, if (mismo) maxOf(0L, x.optLong(3)) else 0L)
                    if (u.h > 0 || u.d > 0) q[x.optString(0)] = u // lo que ya no cuenta no se guarda
                }
            }
        }
        fun texto(): String { val l = JSONArray(); q.forEach { (k, u) -> l.put(JSONArray().put(k).put(u.h0).put(u.h).put(u.d)) }; return JSONObject().put("dia", dia).put("t", total).put("q", l).toString() }
    }

    fun uso(k: String, t: Long): Uso = synchronized(CANDADO) { Hoja(lee(), t).q[k] ?: Uso(t, 0L, 0L) }
    fun total(t: Long): Long = synchronized(CANDADO) { Hoja(lee(), t).total }

    /** ¿Caben n bytes más para todos esos (persona y enlace) y en el total del día? Sin gastarlos. */
    fun cabe(ks: Collection<String>, n: Long, porHora: Long, porDia: Long, t: Long): Boolean = synchronized(CANDADO) {
        val x = Hoja(lee(), t)
        ks.none { k -> x.q[k]?.let { it.h + n > porHora || it.d + n > porDia } ?: (n > porHora || n > porDia) } && x.total + n <= TOTAL * porDia
    }

    /** Lo gasta (n = 0: nada) y dice cómo quedan esos, en su orden, y el total de hoy. */
    fun gasta(ks: List<String>, n: Long, t: Long): Pair<List<Uso>, Long> = synchronized(CANDADO) {
        val x = Hoja(lee(), t)
        if (n > 0) {
            ks.toSet().forEach { k -> val u = x.q.remove(k) ?: Uso(t, 0L, 0L); x.q[k] = Uso(u.h0, u.h + n, u.d + n) } // al final: el último en usarse
            x.total += n
            while (x.q.size > GENTE_MAX) x.q.remove(x.q.keys.first())
            guarda(x.texto())
        }
        Pair(ks.map { x.q[it] ?: Uso(t, 0L, 0L) }, x.total)
    }
    fun dia(t: Long): Long = Math.floorDiv(t, DIA_MS)

    companion object {
        private val CANDADO = Any()
        private const val HORA_MS = 3_600_000L
        private const val DIA_MS = 86_400_000L
        const val TOTAL = 4L // entre todos, cuatro veces lo de una persona (SRV_TOTAL_BLOB_PER_DAY y SRV_TOTAL_WIFI_PER_DAY de la app)
        const val GENTE_MAX = 400
        /** Sin guardar: para las pruebas en JVM. */
        fun suelta(): GwTopes { var s = ""; return GwTopes({ s }, { s = it }) }
        /** El enlace, con el mismo nombre que en la app (_linkKey): quién demostró ser; si nadie, su dirección. */
        fun enlace(dueno: String?, mac: String) = "link|" + (dueno ?: if (mac.startsWith("lan:")) mac.substring(4).lowercase() else ("mac:" + mac.lowercase().replace(":", "").replace("-", "")))
    }
}
