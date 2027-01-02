package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-165/F-166, pieza 6: los relés de las búsquedas de UNA clase. PORQUÉ conexiones propias, y otra por clase: por la del buzón (o por una común) el relé
 * vería juntos el NEXO ID, el correo y el número. Aún no lo usa nadie. Sin Android ni reloj: BuscaRedTest. [hilo]: el único de BuscaRecibe; aquí se llega
 * por el de cada conexión. false = no cabe: volverá a llegar.
 */
class BuscaRed(private val urls: () -> List<String>, private val abre: (String, (String) -> Unit, () -> Unit) -> Sock?, private val ms: () -> Long, private val el: () -> Long,
               private val hilo: (() -> Unit) -> Boolean, private val alLlegar: (String, String) -> Boolean, private val alAbrir: () -> Unit = {}, private val alCerrar: () -> Unit = {}, private val cuantas: Int = RELES) {
    /** Al crearla no toca la red: eso es [Sock.conecta]. */
    interface Sock { fun send(t: String): Boolean
        /** Y avisa cuando de verdad salió: con cola, el true solo dice que cabe. */
        fun manda(t: String, salio: () -> Unit): Boolean = send(t).also { if (it) salio() }
        fun close(); fun ping() {}
        /** Conecta y lo dice, una vez. Excepción = no se pudo. */
        fun conecta(lista: (Boolean) -> Unit) = lista(true)
        /** Milisegundos desde lo último que dijo el relé. */
        fun callado(): Long = 0L
        /** ¿Sigue valiendo por donde sale? No, si después se encendió «Usar Tor siempre». */
        fun vale(): Boolean = true }
    /** Conectar, y lo que sale por esa conexión, por su propio hilo y en orden: en una red muerta, o con un relé que contesta gota a gota, se queda parado, y pararía a las demás. Si uno no sale, o no caben más, se corta. */
    class Aparte(private val s: Sock) : Sock {
        @Volatile private var fin = false
        private val h = java.util.concurrent.ThreadPoolExecutor(1, 1, 0L, java.util.concurrent.TimeUnit.MILLISECONDS, java.util.concurrent.ArrayBlockingQueue(COLA), { Thread(it, "nexo-busca-sale").apply { isDaemon = true } }, java.util.concurrent.ThreadPoolExecutor.AbortPolicy())
        private fun haz(f: () -> Boolean): Boolean = !fin && try { h.execute { if (!fin && !(try { f() } catch (_: Exception) { false })) close() }; true } catch (_: java.util.concurrent.RejectedExecutionException) { close(); false }
        override fun conecta(lista: (Boolean) -> Unit) { if (!haz { var va = false; try { s.conecta { va = it } } catch (_: Exception) {}; lista(va); va }) lista(false) }
        override fun send(t: String) = haz { s.send(t) }
        override fun manda(t: String, salio: () -> Unit) = haz { s.manda(t, salio) }
        override fun ping() { haz { s.ping(); true } }
        override fun close() { fin = true; h.shutdown(); s.close() }
        override fun callado() = s.callado()
        override fun vale() = !fin && s.vale()
    }
    /** [que]: lo que se le dice a [alLlegar] (el día de la etiqueta). [sk]: para identificarse en los relés que lo piden. */
    class Oye(val que: String, val pub: String, val sk: ByteArray)
    /** [hechas]: las etiquetas de las que ya mandó todo lo guardado, y hasta cuándo. */
    private class R(val url: String) { var s: Sock? = null
        /** Conectando, y desde cuándo: aún no cuenta como abierta. */
        var va: Sock? = null; var vaAt = 0L
        var vez = 0; var abierto = 0L; var fallos = 0; var luego = 0L; var reto = ""; val auth = HashSet<String>(); val firmadas = HashSet<String>(); val hechas = HashMap<String, Long>(); var pedidas = emptyList<String>(); var pedidoAt = 0L; val antes = ArrayList<String>()
        /** [debe]: etiquetas de las que algo no cupo: enteras otra vez, en [otra]. [previas]: lo hecho antes de esta conexión. */
        val debe = HashSet<String>(); var otra = 0L; var cierres = 0; var previas = emptyMap<String, Long>(); val tanda = HashSet<String>(); var ping = 0L }
    private class Sale(val faltan: HashSet<R>) { val si = HashSet<String>(); var callo = false; var salio = false }
    private val candado = Object()
    private val rs = LinkedHashMap<String, R>(); private var oye = emptyList<Oye>(); private var desde: Long? = null; private var parada = false
    private val vistos = LinkedHashSet<String>(); private val salen = HashMap<String, Sale>()

    /** Lo que se escucha desde ahora; vacía = nada, y se cierra todo. */
    fun escucha(l: List<Oye>) {
        val cambia = synchronized(candado) { if (parada) return; val a = oye.map { it.pub }.toSet(); oye = l; val b = l.map { it.pub }.toSet(); val nuevas = b - a; if (nuevas.isNotEmpty()) vistos.removeAll { it.substringBefore(' ') in nuevas }; a != b } // lo de un buzón que se dejó y vuelve, otra vez entero
        if (l.isEmpty()) return suelta()
        if (cambia) abiertos().forEach { r -> identifica(r, r.reto); pide(r) }
        mantiene()
    }
    /** Abre lo que falte y toque. Quien llama lo repite: aquí no hay reloj. */
    fun mantiene() {
        cuida()
        // Dueño 2-01 (S24 y Vivo, mismo Wi-Fi): de los cuatro primeros de la lista solo abría uno, y se insistía en los otros tres teniendo más abajo dos que sí.
        // El que no abre, o lleva más de 5 s abriendo, deja su sitio al siguiente; sigue probando a su hora
        val sobran = ArrayList<Sock>()
        val van = synchronized(candado) { if (parada || oye.isEmpty()) return; val q = urls(); val suelta = { r: R -> r.vez++; (r.s ?: r.va)?.let { sobran.add(it) }; r.s = null; r.va = null }
            rs.values.filter { it.url !in q }.forEach { r -> rs.remove(r.url); suelta(r) }; val l = q.map { u -> rs.getOrPut(u) { R(u) } }
            l.filter { it.s != null }.drop(cuantas).forEach { suelta(it); it.luego = el() }; if (l.count { it.s != null } == cuantas) l.filter { it.va != null }.forEach { suelta(it); it.luego = el() }; sinNadie()
            val faltan = cuantas - l.count { it.s != null || (it.va != null && el() - it.vaAt < LENTO_MS) }
            l.filter { it.s == null && it.va == null && el() >= it.luego }.sortedBy { it.fallos }.take(maxOf(0, faltan)).map { r -> r.luego = el() + ABRE_MS; r.antes.clear(); Pair(r, ++r.vez) } }
        sobran.forEach { it.close() }
        for ((r, vez) in van) {
            val s = try { abre(r.url, { t -> if (synchronized(candado) { r.vez == vez && (r.s != null || r.antes.size >= 20 || !r.antes.add(t)) }) try { texto(r, t) } catch (_: Exception) {} }, { cerro(r, vez) }) } catch (_: Exception) { cerro(r, vez); null }
            if (s == null) continue // sin camino (aún no hay Tor) no es un fallo suyo
            if (synchronized(candado) { (r.vez == vez && oye.isNotEmpty()).also { if (it) { r.va = s; r.vaAt = el() } } }) s.conecta { si -> if (si) abierta(r, vez, s) else { cerro(r, vez); s.close() } } else s.close()
        }
    }
    private fun abierta(r: R, vez: Int, s: Sock) {
            // Se apunta antes de pedir: lo que conteste ya encuentra la conexión
            if (synchronized(candado) { (r.vez == vez && oye.isNotEmpty()).also { if (it) { r.s = s; r.va = null; r.abierto = el(); r.ping = el(); r.cierres = 0; r.otra = 0L; r.debe.clear(); r.tanda.clear(); r.previas = HashMap(r.hechas); r.reto = ""; r.auth.clear(); r.firmadas.clear(); if (desde == null) desde = el() } } }) {
                pide(r); synchronized(candado) { r.antes.toList().also { r.antes.clear() } }.forEach { try { texto(r, it) } catch (_: Exception) {} }
                alAbrir()
            } else s.close()
    }
    /** Desde cuándo hay alguno abierto (elapsedRealtime); null = ninguno. */
    fun cuantos(): Int = abiertos().size
    /** Cuánto falta para el siguiente intento de abrir o de volver a pedir; null = nada pendiente. */
    fun falta(): Long? = synchronized(candado) { val llena = rs.values.count { it.s != null || (it.va != null && el() - it.vaAt < LENTO_MS) } >= cuantas; rs.values.mapNotNull { r -> if (r.s != null) r.otra.takeIf { it != 0L } else if (r.va != null) (r.vaAt + LENTO_MS).takeIf { it > el() } else if (llena) null else r.luego }.minOrNull()?.let { it - el() } }
    /** Volvió internet (dueño 2-01): lo contado sin él no vale: se olvidan los fallos y las esperas, y se abre y se pide ya. [corta]: era otra red, y lo abierto por ella está muerto. */
    fun deCero(corta: Boolean) { val l = synchronized(candado) { debe0 = 0L; debe1 = 0L; rs.values.mapNotNull { r -> r.fallos = 0; if (r.otra != 0L) r.otra = el()
        val s = if (corta) r.s ?: r.va else null; if (corta) { r.vez++; r.s = null; r.va = null }; if (r.s == null && r.va == null) r.luego = el(); s }.also { sinNadie(); candado.notifyAll() } }; l.forEach { it.close() } }
    fun conectado(): Long? = synchronized(candado) { desde }
    /** Para siempre: la cuenta se borró o la clase se apagó. */
    fun cierra() { synchronized(candado) { parada = true; oye = emptyList() }; suelta() }
    /** Corta lo que ya no vale, late, y vuelve a pedir lo que quedó a deber. */
    private fun cuida() {
        val (fuera, bien) = abiertosTodos().partition { r -> r.s?.let { !it.vale() || it.callado() > MUDO_MS } ?: false }
        fuera.forEach { r -> val (s, vez) = synchronized(candado) { Pair(r.s, r.vez) }; cerro(r, vez); s?.close() }
        // Plazo entero para conectar: los de WsClient son por lectura, y gota a gota no se acaban nunca
        synchronized(candado) { rs.values.filter { r -> r.va?.let { !it.vale() || el() - r.vaAt >= CONECTA_MS } ?: false }.map { Pair(it, it.vez) } }.forEach { (r, vez) -> cerro(r, vez) }
        for (r in bien) {
            val (late, repide) = synchronized(candado) { val l = el() - r.ping >= LATE_MS; if (l) r.ping = el(); val o = r.otra != 0L && el() >= r.otra; if (o) r.otra = 0L; Pair(l, o) }
            if (late) r.s?.ping(); if (repide) pide(r)
        }
    }
    private fun suelta() { val l = synchronized(candado) { rs.values.mapNotNull { r -> r.vez++; r.s ?: r.va }.also { rs.clear(); desde = null; vistos.clear(); candado.notifyAll() } }; l.forEach { it.close() } }

    /** Manda a [buzon] con una llave de usar y tirar, y espera a que alguno diga que sí. Nunca en el hilo principal. */
    fun publica(buzon: ByteArray, contenido: String, sk: ByteArray): BuscaRecibe.Salida {
        val x = manda(abiertos(), buzon, contenido, sk, ms() / 1000 + VIVE_S, true) ?: return BuscaRecibe.Salida.NO
        return synchronized(candado) { if (x.si.isNotEmpty()) BuscaRecibe.Salida.SI else if (x.salio && (x.callo || x.faltan.isNotEmpty())) BuscaRecibe.Salida.SIN_OK else BuscaRecibe.Salida.NO }
    }
    /** A todos los abiertos menos los de [ya], y cuáles dijeron que sí. [hasta]: en segundos, cuándo caduca allí. null = no salió por ninguno. */
    fun publicaEn(buzon: ByteArray, contenido: String, sk: ByteArray, ya: Set<String>, hasta: Long): Set<String>? {
        val l = abiertos(); if (l.isEmpty()) return null
        val van = l.filter { it.url !in ya }; if (van.isEmpty()) return emptySet()
        return manda(van, buzon, contenido, sk, hasta, false)?.let { x -> synchronized(candado) { if (x.salio) x.si.toSet() else null } }
    }
    /** null = no salió. [uno]: basta con que uno diga que sí. */
    private fun manda(l: List<R>, buzon: ByteArray, contenido: String, sk: ByteArray, hasta: Long, uno: Boolean): Sale? {
        if (l.isEmpty()) return null
        val e = NetBg.event(sk, KIND, listOf(listOf("p", Secp256k1.hex(buzon)), listOf("expiration", "$hasta")), contenido, ms() / 1000)
        val id = e.getString("id"); val t = JSONArray(listOf("EVENT", e)).toString(); val x = Sale(HashSet(l)); synchronized(candado) { salen[id] = x }
        try {
            val salio = l.map { r -> (try { r.s?.manda(t) { synchronized(candado) { x.salio = true } } == true } catch (_: Exception) { false }).also { if (!it) synchronized(candado) { x.faltan.remove(r) } } }.any { it }
            if (!salio) return null
            val fin = System.nanoTime() + ESPERA_MS * 1_000_000
            synchronized(candado) { while (!(uno && x.si.isNotEmpty()) && x.faltan.isNotEmpty()) { val q = (fin - System.nanoTime()) / 1_000_000; if (q <= 0) break; candado.wait(q) } }
            return x
        } finally { synchronized(candado) { salen.remove(id) } }
    }

    private fun abiertosTodos() = synchronized(candado) { rs.values.filter { it.s != null } }
    private fun abiertos() = abiertosTodos().filter { it.s?.vale() == true }
    private fun sinNadie() { if (rs.values.none { it.s != null }) desde = null }
    private fun cerro(r: R, vez: Int) { var s: Sock? = null; synchronized(candado) {
        if (r.vez != vez) return; s = r.s ?: r.va; r.va = null // también el que cortó el relé: tiene su hilo
        r.fallos = NetBgBackoff.failsAfterClose(r.fallos, if (r.s == null) 0L else el() - r.abierto); r.vez++; r.s = null; r.luego = el() + minOf(MAX_ESPERA_MS, NetBgBackoff.retryDelayMs(r.fallos - 1))
        salen.values.forEach { if (it.faltan.remove(r)) it.callo = true }; candado.notifyAll(); sinNadie()
    }; s?.close(); alCerrar() }
    /** De las etiquetas que ya se bajaron enteras de ese relé, lo de después (con un margen); de las demás, 5 días: más atrás ya no guarda nada. */
    private fun pide(r: R) {
        val (s, t) = synchronized(candado) {
            val l = oye.map { it.pub }; r.hechas.keys.retainAll(l.toSet()); r.hechas.keys.removeAll(r.debe); r.debe.clear(); r.pedidas = l; r.pedidoAt = ms(); val j = JSONArray(listOf("REQ", SUB))
            l.groupBy { r.hechas[it] }.forEach { (at, p) -> j.put(JSONObject().put("kinds", JSONArray(listOf(KIND))).put("#p", JSONArray(p)).put("since", if (at == null) (ms() - 5 * DIA_MS) / 1000 else at / 1000 - ATRAS_S)) }
            Pair(r.s, j.toString()) }
        s?.send(t)
    }
    /** Con cada etiqueta una vez por reto; nunca con el NEXO ID. */
    private fun identifica(r: R, reto: String) {
        if (reto.isEmpty()) return
        val l = synchronized(candado) { if (reto != r.reto) { r.reto = reto; r.auth.clear(); r.firmadas.clear() }; oye.filter { r.firmadas.add(it.pub) } }
        val evs = l.map { NetBg.event(it.sk, 22242, listOf(listOf("relay", r.url), listOf("challenge", reto)), "", ms() / 1000) }
        val s = synchronized(candado) { evs.forEach { r.auth.add(it.getString("id")); r.tanda.add(it.getString("pubkey")) }; r.s }; evs.forEach { s?.send(JSONArray(listOf("AUTH", it)).toString()) }
    }
    private fun texto(r: R, t: String) {
        if (SafeJson.reject(t)) return
        val m = JSONArray(t)
        when (m.optString(0)) {
            "AUTH" -> identifica(r, m.optString(1))
            "OK" -> { val id = m.optString(1); val si = m.optBoolean(2)
                if (synchronized(candado) { salen[id]?.let { if (si) it.si.add(r.url); it.faltan.remove(r); candado.notifyAll() }; (r.auth.remove(id) && r.auth.isEmpty()).also { if (it) { r.tanda.forEach { p -> val h = r.previas[p]; if (h == null) r.hechas.remove(p) else r.hechas[p] = h }; r.tanda.clear() } } }) pide(r) } // lo que dijo antes de identificarme no vale
            "EOSE" -> if (m.optString(1) == SUB) synchronized(candado) { r.cierres = 0; r.pedidas.forEach { if (it !in r.debe) r.hechas[it] = r.pedidoAt } }
            "CLOSED" -> if (m.optString(1) == SUB) synchronized(candado) { r.cierres++; if (r.auth.isEmpty() && r.otra == 0L) r.otra = el() + minOf(MAX_ESPERA_MS, NetBgBackoff.retryDelayMs(r.cierres)) }
            "EVENT" -> if (m.optString(1) == SUB) llega(m.getJSONObject(2))
        }
    }
    private fun llega(e: JSONObject) {
        if (e.optInt("kind") != KIND) return
        val c = e.getString("content"); if (c.length > LARGO) return; val g = e.getJSONArray("tags"); val p = (0 until g.length()).map { g.getJSONArray(it) }.filter { it.optString(0) == "p" }.map { it.optString(1) }
        val o = synchronized(candado) { oye.firstOrNull { it.pub in p }?.takeIf { vistos.add(clave(it, c)) }.also { while (vistos.size > VISTOS) vistos.remove(vistos.first()) } } ?: return
        if (!hilo { val va = try { alLlegar(o.que, c) } catch (_: Exception) { false }; if (!va) debe(o, c) }) debe(o, c)
    }
    /** Por lo que lleva dentro: el id lo dice el relé, y con el de la buena en otra la taparía. */
    private fun clave(o: Oye, c: String) = o.pub + " " + Secp256k1.hex(Secp256k1.sha256(c.toByteArray()))
    /** Ahora no se pudo: esa etiqueta se vuelve a pedir entera, pero no enseguida (son 33 KB cada una): ver [otra]. */
    private var debe0 = 0L; private var debe1 = 0L
    private fun debe(o: Oye, c: String) = synchronized(candado) { if (debe1 == 0L || el() - debe1 > 1_200_000L) debe0 = el(); debe1 = el(); vistos.remove(clave(o, c)); rs.values.forEach { r -> r.hechas.remove(o.pub); r.debe.add(o.pub); if (r.otra == 0L) r.otra = el() + otra(el() - debe0) } }

    companion object {
        /** Cuánto esperar tras un fallo, según lo que se lleva fallando: 5 segundos; pasados 5 minutos, cada vez más, hasta 15 minutos (dueño 2-01). */
        fun otra(lleva: Long): Long = if (lleva < 300_000L) 5_000L else (lleva / 5).coerceIn(60_000L, 900_000L)
        const val SUB = "nxb"; const val KIND = 1059; const val ESPERA_MS = 4000L
        private const val LARGO = 60_000; private const val COLA = 32; private const val LATE_MS = 60_000L; private const val MUDO_MS = 180_000L; private const val MAX_ESPERA_MS = 300_000L
        const val RELES = 4; /** Quien busca: a todos los que pueda, mientras dura la búsqueda; el otro quizá solo abre unos pocos, y no los mismos. */ const val RELES_BUSCA = 8; private const val LENTO_MS = 5_000L; private const val ABRE_MS = 20_000L; private const val CONECTA_MS = 45_000L; private const val VISTOS = 2000
        private const val DIA_MS = 86_400_000L; private const val ATRAS_S = 3600L; private const val VIVE_S = 3 * 86_400L // regla del dueño: en el relé, 3 días
    }
}
