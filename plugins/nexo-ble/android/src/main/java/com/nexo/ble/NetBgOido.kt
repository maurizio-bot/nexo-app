package com.nexo.ble

import org.json.JSONObject

/**
 * F-215: HASTA DÓNDE OYÓ EL TELÉFONO CADA RELÉ, para que la app no vuelva a bajar lo mismo al abrirse (ni el teléfono al ocultarse ella).
 *
 * HECHO: el teléfono solo le contaba a la app lo que le FALTABA (gaps); su marca de cada relé (seenBy) se quedaba en antes de ocultarse, y
 * pedía otra vez a CADA relé todo lo que él ya le había guardado. Volver a pedir tapaba además lo que el teléfono no le guardaba. Así que la
 * marca se le da solo si lo oído hasta ahí llega a la app de verdad; ante cualquier duda, no se da y se vuelve a pedir, como antes:
 *  - [vale]: la escucha empezó desde las marcas de la app (una configuración posterior a la última parada, y completa).
 *  - [tope]: algo no quedó guardado en disco, no se abrió o se descartó: ninguna marca pasa de su fecha.
 *  - [finGrupos]: las etiquetas de grupo las calcula la app por días; pasado el último, el teléfono no las oye.
 *  - NetBgRele.hasta: lo de cada relé (sin su fin de lo guardado, identificándose, callado o con etiquetas nuevas, no se da por oído).
 * Vive en memoria: si el proceso muere, la app pide desde su marca, como siempre.
 */
internal class NetBgOido {
    @Volatile private var fresca = false; @Volatile private var vale = false; private var completa = true
    @Volatile var margen = NetBgRele.MARGEN_MS; private set
    @Volatile private var tope = Long.MAX_VALUE; private var finGrupos = Long.MAX_VALUE
    private val perdidos = HashSet<String>()
    private val dado = HashMap<String, Long>()      // lo más alto que ya se le dijo a la app de cada relé
    private val parado = HashMap<String, Long>()    // lo oído al parar, aún sin recoger
    private var bajadas = HashMap<String, Long>()

    // Los saludos (h:1) los contesta el teléfono y no iban a la app, pero traen dónde lee, su ficha, su clave o su toque: se le guardan
    private val saludos = ArrayDeque<Pair<Long, String>>(); private var saludosN = 0L
    @Synchronized fun saludo(ev: JSONObject) {
        val s = ev.toString(); saludos.addLast(Pair(ev.optLong("created_at") * 1000, s)); saludosN += s.length
        while (saludos.size > SALUDOS || saludosN > SALUDOS_CHARS) saludos.removeFirst().let { (t, x) -> saludosN -= x.length; if (System.currentTimeMillis() - t < SALUDO_VIVE_MS) pierde(t, NetForApp.idDe(x)) }
    }
    @Synchronized fun daSaludos(): List<String> = saludos.map { it.second }.also { saludos.clear(); saludosN = 0 }

    /** Un sobre de esa fecha (ms; 0 = no se sabe) puede no llegarle a la app: que se lo pida ella a los relés. */
    @Synchronized fun pierde(ts: Long, id: String = "") { tope = minOf(tope, maxOf(0L, ts)); if (id.isNotEmpty() && perdidos.size < 3000) perdidos.add(id) }
    fun pierde(ev: String) = try { JSONObject(ev).let { pierde(it.optLong("created_at") * 1000, it.optString("id")) } } catch (e: Exception) { pierde(0L) }

    /** Llega una configuración de la app. true = de ella salen las marcas de todos los relés; false = la escucha ya va por delante. */
    @Synchronized fun config(running: Boolean, margenMs: Long, entera: Boolean, conGrupos: Boolean, at: Long): Boolean {
        margen = if (margenMs > 0) margenMs.coerceIn(NetBgRele.MARGEN_MS, MARGEN_MAX_MS) else NetBgRele.MARGEN_MS
        if (running && vale) { if (!entera) { completa = false; vale = false }; return false }
        fresca = true; completa = entera; vale = running && entera; tope = Long.MAX_VALUE; dado.clear()
        finGrupos = if (conGrupos) (maxOf(0L, at) / DIA_MS + 1) * DIA_MS else Long.MAX_VALUE
        return true
    }
    /** Lo que no quedó guardado, para volver a admitirlo si un relé lo da otra vez. */
    @Synchronized fun tomaPerdidos(): Set<String> = HashSet(perdidos).also { perdidos.clear() }
    @Synchronized fun otraCuenta() { fresca = false; vale = false; saludos.clear(); saludosN = 0; dado.clear(); parado.clear(); bajadas.clear() }
    @Synchronized fun arranca() { vale = fresca && completa }
    /** Con el cerrojo de la escucha, antes de soltar los relés. */
    @Synchronized fun para(rs: Collection<NetBgRele>, since: Long) { marcas(rs, since).forEach { (u, t) -> parado[u] = maxOf(parado[u] ?: 0L, t) }; vale = false; fresca = false }

    private fun marcas(rs: Collection<NetBgRele>, since: Long): Map<String, Long> {
        val out = HashMap<String, Long>(); if (!vale) return out
        val now = System.currentTimeMillis(); val max = minOf(tope, finGrupos, now)
        for (r in rs) {
            val h = r.hasta(since, now); if (h <= 0) continue
            val v = minOf(h, max); val d = dado[r.url]
            // Bajó de lo ya dicho (se identificó tarde, algo no se guardó): que la app se lo pida desde ahí. Si es menos del margen, ya lo pide
            if (d != null && v < d - margen) { bajadas[r.url] = minOf(bajadas[r.url] ?: Long.MAX_VALUE, maxOf(v, r.base)); parado.remove(r.url) }
            else if (v > 0) out[r.url] = v
        }
        return out
    }
    /** Para la app: hasta dónde se oyó cada relé (url → ms) y a cuáles tiene que pedirles desde antes. ANTES de darle lo guardado: lo que entre
     *  entretanto va en lo guardado y no en la marca. */
    @Synchronized fun entrega(rs: Collection<NetBgRele>, since: Long): Pair<Map<String, Long>, Map<String, Long>> {
        val m = marcas(rs, since); val out = HashMap(parado); m.forEach { (u, t) -> out[u] = maxOf(out[u] ?: 0L, t) }
        parado.clear(); val b = bajadas; bajadas = HashMap(); b.keys.forEach { out.remove(it); dado.remove(it) }
        out.forEach { (u, t) -> dado[u] = maxOf(dado[u] ?: 0L, t) }
        return Pair(out, b)
    }

    companion object {
        const val DIA_MS = 86_400_000L
        const val MARGEN_MAX_MS = 600_000L
        const val SALUDOS = 400
        const val SALUDO_VIVE_MS = 600_000L // TTL_HELLO de la app: pasado eso el relé ya no lo tiene, no hay nada que volver a pedir
        const val SALUDOS_CHARS = 1_500_000L

        /** Todo lo que se le da a la app al volver, en su orden (netBgDrain). null sin escucha viva. */
        fun paraApp(n: NetBg): Entrega {
            val acuses = n.salida.acuses(); val (oido, bajan) = n.oidoForApp()
            val t = n.daForApp(); val faltan = HashMap<String, Long>()
            // Del que lleva marca nueva no hace falta decir que le falta algo: la marca se queda en donde dejó de oírlo
            n.drainGapsForApp().forEach { (u, at) -> if (u !in oido) faltan[u] = at }
            bajan.forEach { (u, at) -> faltan[u] = minOf(faltan[u] ?: Long.MAX_VALUE, at) }
            return Entrega(NetForApp.Tanda(n.oido.daSaludos() + t.evs, t.red, t.trozos), oido, faltan, acuses)
        }
    }
    class Entrega(val tanda: NetForApp.Tanda, val oido: Map<String, Long>, val gaps: Map<String, Long>, val acuses: Map<String, List<String>> = emptyMap())
}
