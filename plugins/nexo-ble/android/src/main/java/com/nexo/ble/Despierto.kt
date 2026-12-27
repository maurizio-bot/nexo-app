package com.nexo.ble

/**
 * F-213 (dueño 26-12): un candado de CPU que se suelta al acabar el trabajo, no al vencer su plazo. Cuenta por TRABAJO: con dos a la vez se
 * suelta al acabar el último; el que no diga [Trabajo.listo] lo tiene hasta su tope, como antes. Sin Android: DespiertoTest y RxDespiertoTest.
 * [toma]: queda tomado ms desde ahora (nueva = otra toma; si no, solo cambia lo que falta). [suelta]: ya no hace falta.
 */
class Despierto(private val reloj: () -> Long, private val toma: (ms: Long, nueva: Boolean) -> Unit, private val suelta: () -> Unit) {
    /** [firme] (una llamada que suena): mientras viva no se acorta nada. */
    inner class Trabajo internal constructor(internal val vence: Long, internal val firme: Boolean) { fun listo() = acaba(this) }
    private val vivos = HashSet<Trabajo>(); private var fin = 0L

    @Synchronized fun abre(ms: Long, firme: Boolean = false): Trabajo {
        val now = reloj(); vivos.removeAll { it.vence <= now }
        val t = Trabajo(now + ms, firme); fin = maxOf(fin, t.vence)
        toma(fin - now, true); vivos.add(t); return t
    }
    @Synchronized private fun acaba(t: Trabajo) {
        if (!vivos.remove(t)) return
        val now = reloj(); vivos.removeAll { it.vence <= now }
        if (fin <= now || vivos.any { it.firme }) return
        val hasta = vivos.maxOfOrNull { it.vence }
        if (hasta == null) { fin = now; suelta() } else if (hasta < fin) { fin = hasta; toma(hasta - now, false) }
    }
}

/**
 * F-213: lo que falta de algo recibido para poder dormir: guardado, avisado y con su ✓✓ en el relé (o en el Wi-Fi). [corre] lo procesa; lo que
 * acaba después (en otro hilo, o cuando conteste el relé) se apunta desde dentro con [otra] o [espera]. Si algo no se pudo hacer ([falla]) o no
 * contesta, no se da por acabado nunca y el candado llega a su tope.
 */
object RxTurno {
    private class Uno { var faltan = 1; var roto = false; var corto = false; val fines = ArrayList<() -> Unit>() }
    private val actual = ThreadLocal<Uno?>()
    private const val MAX = 200
    private val esperan = object : LinkedHashMap<String, Uno>() { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Uno>?) = size > MAX }

    fun <T> corre(f: () -> T): T {
        val antes = actual.get(); val u = Uno(); actual.set(u); var bien = false
        try { return f().also { bien = true } } finally { actual.set(antes); if (!bien) rompe(u); resta(u) }
    }
    /** Al acabarlo todo. Fuera de un turno no hay quien lo diga: nunca. */
    fun alFin(f: () -> Unit) { val u = actual.get() ?: return; synchronized(u) { u.fines.add(f) } }
    /** Una cosa más que esperar; se llama a lo que devuelve cuando esté hecha. */
    fun otra(): () -> Unit {
        val u = actual.get() ?: return {}
        synchronized(u) { u.faltan++ }; val ya = java.util.concurrent.atomic.AtomicBoolean()
        return { if (ya.compareAndSet(false, true)) resta(u) }
    }
    fun falla() { actual.get()?.let(::rompe) }
    /** F-210: llega algo por Bluetooth o Wi-Fi local con la app viva: [atiende] lo mira (true = se sabrá cuándo acaba) y [entrega] se lo da a la app. */
    fun recibe(link: String, json: String, rutas: RxRutas, atiende: () -> Boolean, entrega: () -> Unit) {
        val sabido = rutas.sabido(link, json)
        corre { val a = atiende(); if (sabido) actual.get()?.corto = true else if (!a) falla(); entrega() }
    }
    internal fun esCorto() = actual.get()?.corto == true
    /** Sale el sobre evId (la ✓✓): falta que un relé diga que lo tiene. Antes de mandarlo, que puede contestar enseguida. */
    fun espera(evId: String) { val u = actual.get() ?: return; synchronized(u) { u.faltan++ }; synchronized(esperan) { esperan[evId] = u } }
    fun llego(evId: String) { synchronized(esperan) { esperan.remove(evId) }?.let(::resta) }

    private fun rompe(u: Uno) = synchronized(u) { u.roto = true }
    private fun resta(u: Uno) { val l = synchronized(u) { if (--u.faltan > 0 || u.roto) return; u.fines.toList() }; l.forEach { it() } }
}

/** F-213: el candado de RECIBIR. [trasAviso]: corre algo cuando ya salieron los avisos en marcha (AvisoLector.tras). [quieto] = NetBg.quieto: con
 *  algo por mandar, hasta el tope: lo pendiente aprovechaba ese rato despierto. */
class RxDespierto(private val d: Despierto, private val ms: Long, private val quieto: () -> Boolean, private val trasAviso: (() -> Unit) -> Unit) {
    /** F-210: ¿hay algo pendiente que la app pueda dar ahora (a un vecino, o de paso para otros)? Lo intenta mientras el teléfono está despierto. */
    var dePaso: () -> Boolean = { true }
    /** Llega algo. Una llamada tiene el teléfono despierto todo el plazo, como siempre. */
    fun llega(llamada: Boolean = false) {
        val corto = !llamada && RxTurno.esCorto() // F-210: con algo por mandar o de paso, el plazo entero
        if (corto) { d.abre(if (quieto() && !dePaso()) RxRutas.CORTO_MS else ms); return }
        val t = d.abre(ms, llamada); if (!llamada) RxTurno.alFin { trasAviso { if (quieto()) t.listo() } }
    }
}

/** F-213: el candado de la BANDEJA por Bluetooth: un enlace abierto para escribir lo pendiente de alguien, hasta que no le quede nada. */
class BandejaDespierto(private val d: Despierto) {
    private val enlaces = HashMap<String, Despierto.Trabajo>()
    fun abre(ms: Long): Despierto.Trabajo = d.abre(ms)
    /** [pendiente]: hay algo suyo que escribir. Sin nada (se le busca por otra cosa) no se sabe cuándo acaba: hasta el tope. */
    fun enlace(nx: String, ms: Long, pendiente: Boolean) { val t = d.abre(ms); synchronized(enlaces) { enlaces.remove(nx).also { if (pendiente) enlaces[nx] = t } }?.listo() }
    /** Cambió la bandeja: a quien ya no le queda nada (llegó su ✓✓), listo. */
    fun revisa(queda: (String) -> Boolean) { synchronized(enlaces) { enlaces.keys.toList() }.forEach { if (!queda(it)) cerrado(it) } }
    fun cerrado(nx: String) { synchronized(enlaces) { enlaces.remove(nx) }?.listo() }
}

/**
 * F-210 (batería con la pantalla apagada): cada vecino con enlace repite su anuncio de rutas («rt») cada 30 s, y cada uno tenía el teléfono
 * despierto 15 s aunque dijera lo mismo que el anterior: con un solo vecino despierto, la mitad del tiempo.
 */
class RxRutas(private val reloj: () -> Long) {
    private class Uno(val firma: String, val at: Long, val n: Int)
    private val m = object : LinkedHashMap<String, Uno>(16, 0.75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Uno>?) = size > 100 }
    /** ¿Es el mismo anuncio que ya llegó por [link] al menos dos veces seguidas, la última hace menos de [VALE_MS]? La app le renueva la hora
     *  (ble_relay._handleRouteAd) y, si hay algo pendiente con ese vecino, lo manda (_kickPeer: para eso, [RxDespierto.dePaso]). Dos y no una: el primero pudo llegar antes de que la app diera el enlace por listo. */
    @Synchronized fun sabido(link: String, json: String): Boolean {
        val firma = firma(json) ?: return false
        val now = reloj(); val a = m[link]; val sigue = a != null && a.firma == firma && now - a.at < VALE_MS
        m[link] = Uno(firma, now, if (sigue) minOf(a!!.n + 1, 3) else 1)
        return m[link]!!.n > 2
    }
    companion object {
        const val CORTO_MS = 2_000L  // para que la app lo apunte
        const val VALE_MS = 90_000L // sin oírlo ROUTE_TTL_MS (95 s) la app borra sus rutas: al volver a ponerlas manda lo que esperaba
        /** Todo lo que dice, menos la hora; null = no es un anuncio de rutas, o pide que le repitan las mías (n). */
        fun firma(json: String): String? {
            if (json.length > 20_000 || !json.contains("\"type\":\"rt\"")) return null
            return try {
                val o = org.json.JSONObject(json); if (o.optString("type") != "rt" || o.optInt("n") != 0) return null
                val r = o.optJSONObject("r")
                val claves = o.keys().asSequence().filter { it != "ts" && it != "r" }.toList().sorted().joinToString { it + "=" + o.opt(it) }
                claves + "|" + if (r == null) "" + o.opt("r") else r.keys().asSequence().toList().sorted().joinToString { it + ":" + r.opt(it) }
            } catch (e: Throwable) { null }
        }
    }
}

/** F-210: ¿hay algo en la cola de lo guardado de paso (nexo_relay_queue.json)? Solo se lee si cambió. Si no se sabe, es que sí. */
class ColaDePaso(private val f: java.io.File, private val lee: () -> String?) {
    private var visto = ""; private var hay = true
    @Synchronized fun hay(): Boolean = try {
        if (!f.exists()) false else {
            val v = "${f.lastModified()}:${f.length()}"
            if (v != visto) { hay = true; hay = org.json.JSONObject(lee()!!).getJSONArray("queue").length() > 0; visto = v }
            hay
        }
    } catch (e: Throwable) { true }
}
