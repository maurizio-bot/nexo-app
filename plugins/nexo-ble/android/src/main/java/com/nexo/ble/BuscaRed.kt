package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-165/F-166, pieza 6: los relés de las búsquedas de UNA clase. PORQUÉ conexiones propias, y otra por clase: por la del buzón (o por una común) el relé
 * vería juntos el NEXO ID, el correo y el número. Aún no lo usa nadie. Sin Android ni reloj: BuscaRedTest. [hilo]: el único de BuscaRecibe; aquí se llega
 * por el de cada conexión. false = no cabe: volverá a llegar.
 */
class BuscaRed(private val urls: () -> List<String>, private val abre: (String, (String) -> Unit, () -> Unit) -> Sock?, private val ms: () -> Long, private val el: () -> Long,
               private val hilo: (() -> Unit) -> Boolean, private val alLlegar: (String, String) -> Unit) {
    interface Sock { fun send(t: String): Boolean; fun close() }
    /** [que]: lo que se le dice a [alLlegar] (el día de la etiqueta). [sk]: para identificarse en los relés que lo piden. */
    class Oye(val que: String, val pub: String, val sk: ByteArray)
    /** [hechas]: las etiquetas de las que ya mandó todo lo guardado, y hasta cuándo. */
    private class R(val url: String) { var s: Sock? = null; var vez = 0; var abierto = 0L; var fallos = 0; var luego = 0L; var reto = ""; val auth = HashSet<String>(); val firmadas = HashSet<String>(); val hechas = HashMap<String, Long>(); var pedidas = emptyList<String>(); var pedidoAt = 0L; val antes = ArrayList<String>() }
    private class Sale(val faltan: HashSet<R>) { var si = false }
    private val candado = Object()
    private val rs = LinkedHashMap<String, R>(); private var oye = emptyList<Oye>(); private var desde: Long? = null
    private val vistos = LinkedHashSet<String>(); private val salen = HashMap<String, Sale>()

    /** Lo que se escucha desde ahora; vacía = nada, y se cierra todo. */
    fun escucha(l: List<Oye>) {
        val cambia = synchronized(candado) { val a = oye.map { it.pub }.toSet(); oye = l; a != l.map { it.pub }.toSet() }
        if (l.isEmpty()) return cierra()
        if (cambia) abiertos().forEach { r -> identifica(r, r.reto); pide(r) }
        mantiene()
    }
    /** Abre lo que falte y toque. Quien llama lo repite: aquí no hay reloj. */
    fun mantiene() {
        val van = synchronized(candado) { if (oye.isEmpty()) return; val q = urls().take(RELES)
            rs.values.filter { it.url !in q }.forEach { r -> rs.remove(r.url); r.vez++; r.s?.close(); r.s = null }; sinNadie()
            q.map { u -> rs.getOrPut(u) { R(u) } }.filter { it.s == null && el() >= it.luego }.map { r -> r.luego = el() + ABRE_MS; r.antes.clear(); Pair(r, ++r.vez) } }
        for ((r, vez) in van) {
            val s = try { abre(r.url, { t -> if (synchronized(candado) { r.vez == vez && (r.s != null || r.antes.size >= 20 || !r.antes.add(t)) }) try { texto(r, t) } catch (_: Exception) {} }, { cerro(r, vez) }) } catch (_: Exception) { null }
            if (s == null) { cerro(r, vez); continue }
            // Se apunta antes de pedir: lo que conteste ya encuentra la conexión
            if (synchronized(candado) { (r.vez == vez && oye.isNotEmpty()).also { if (it) { r.s = s; r.abierto = el(); r.reto = ""; r.auth.clear(); r.firmadas.clear(); if (desde == null) desde = el() } } }) {
                pide(r); synchronized(candado) { r.antes.toList().also { r.antes.clear() } }.forEach { try { texto(r, it) } catch (_: Exception) {} }
            } else s.close()
        }
    }
    /** Desde cuándo hay alguno abierto (elapsedRealtime); null = ninguno. */
    fun conectado(): Long? = synchronized(candado) { desde }
    fun cierra() { val l = synchronized(candado) { rs.values.mapNotNull { r -> r.vez++; r.s }.also { rs.clear(); desde = null; vistos.clear(); candado.notifyAll() } }; l.forEach { it.close() } }

    /** Manda a [buzon] con una llave de usar y tirar, y espera a que alguno diga que sí. Nunca en el hilo principal. */
    fun publica(buzon: ByteArray, contenido: String, sk: ByteArray): BuscaRecibe.Salida {
        val l = abiertos(); if (l.isEmpty()) return BuscaRecibe.Salida.NO
        val s = ms() / 1000; val e = NetBg.event(sk, KIND, listOf(listOf("p", Secp256k1.hex(buzon)), listOf("expiration", "${s + VIVE_S}")), contenido, s)
        val id = e.getString("id"); val t = JSONArray(listOf("EVENT", e)).toString(); val x = Sale(HashSet(l)); synchronized(candado) { salen[id] = x }
        try {
            val salio = l.map { r -> (try { r.s?.send(t) == true } catch (_: Exception) { false }).also { if (!it) synchronized(candado) { x.faltan.remove(r) } } }.any { it }
            if (!salio) return BuscaRecibe.Salida.NO
            val fin = System.nanoTime() + ESPERA_MS * 1_000_000
            synchronized(candado) { while (!x.si && x.faltan.isNotEmpty()) { val q = (fin - System.nanoTime()) / 1_000_000; if (q <= 0) break; candado.wait(q) }; return if (x.si) BuscaRecibe.Salida.SI else BuscaRecibe.Salida.SIN_OK }
        } finally { synchronized(candado) { salen.remove(id) } }
    }

    private fun abiertos() = synchronized(candado) { rs.values.filter { it.s != null } }
    private fun sinNadie() { if (rs.values.none { it.s != null }) desde = null }
    private fun cerro(r: R, vez: Int) { synchronized(candado) {
        if (r.vez != vez) return
        r.fallos = NetBgBackoff.failsAfterClose(r.fallos, if (r.s == null) 0L else el() - r.abierto); r.vez++; r.s = null; r.luego = el() + NetBgBackoff.retryDelayMs(r.fallos)
        salen.values.forEach { it.faltan.remove(r) }; candado.notifyAll(); sinNadie()
    } }
    /** De las etiquetas que ya se bajaron enteras de ese relé, lo de después (con un margen); de las demás, los 8 días. */
    private fun pide(r: R) {
        val (s, t) = synchronized(candado) {
            val l = oye.map { it.pub }; r.hechas.keys.retainAll(l.toSet()); r.pedidas = l; r.pedidoAt = ms(); val j = JSONArray(listOf("REQ", SUB))
            l.groupBy { r.hechas[it] }.forEach { (at, p) -> j.put(JSONObject().put("kinds", JSONArray(listOf(KIND))).put("#p", JSONArray(p)).put("since", if (at == null) (ms() - 9 * DIA_MS) / 1000 else at / 1000 - ATRAS_S)) }
            Pair(r.s, j.toString()) }
        s?.send(t)
    }
    /** Con cada etiqueta una vez por reto; nunca con el NEXO ID. */
    private fun identifica(r: R, reto: String) {
        if (reto.isEmpty()) return
        val l = synchronized(candado) { if (reto != r.reto) { r.reto = reto; r.auth.clear(); r.firmadas.clear() }; oye.filter { r.firmadas.add(it.pub) } }
        val evs = l.map { NetBg.event(it.sk, 22242, listOf(listOf("relay", r.url), listOf("challenge", reto)), "", ms() / 1000) }
        val s = synchronized(candado) { evs.forEach { r.auth.add(it.getString("id")) }; r.s }; evs.forEach { s?.send(JSONArray(listOf("AUTH", it)).toString()) }
    }
    private fun texto(r: R, t: String) {
        if (SafeJson.reject(t)) return
        val m = JSONArray(t)
        when (m.optString(0)) {
            "AUTH" -> identifica(r, m.optString(1))
            "OK" -> { val id = m.optString(1); val si = m.optBoolean(2)
                if (synchronized(candado) { salen[id]?.let { if (si) it.si = true; it.faltan.remove(r); candado.notifyAll() }; r.auth.remove(id) && r.auth.isEmpty() }) pide(r) }
            "EOSE" -> if (m.optString(1) == SUB) synchronized(candado) { r.pedidas.forEach { r.hechas[it] = r.pedidoAt } }
            "EVENT" -> if (m.optString(1) == SUB) llega(m.getJSONObject(2))
        }
    }
    private fun llega(e: JSONObject) {
        if (e.optInt("kind") != KIND) return
        val id = e.getString("id"); val c = e.getString("content"); val g = e.getJSONArray("tags"); val p = (0 until g.length()).map { g.getJSONArray(it) }.filter { it.optString(0) == "p" }.map { it.optString(1) }
        val o = synchronized(candado) { oye.firstOrNull { it.pub in p }?.takeIf { vistos.add(id) }.also { while (vistos.size > VISTOS) vistos.remove(vistos.first()) } } ?: return
        if (!hilo { alLlegar(o.que, c) }) synchronized(candado) { vistos.remove(id); rs.values.forEach { it.hechas.remove(o.pub) } } // no cupo: que se vuelva a pedir entera
    }

    companion object {
        const val SUB = "nxb"; const val KIND = 1059; const val ESPERA_MS = 4000L
        private const val RELES = 4; private const val ABRE_MS = 20_000L; private const val VISTOS = 2000
        private const val DIA_MS = 86_400_000L; private const val ATRAS_S = 3600L; private const val VIVE_S = 16 * 86_400L
    }
}
