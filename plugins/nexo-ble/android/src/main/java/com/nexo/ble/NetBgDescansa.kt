package com.nexo.ble

import java.net.Proxy
import java.util.concurrent.CopyOnWriteArraySet

/**
 * F-240: LA CONEXIÓN QUE DESCANSA mientras la app está a la vista. offchain.pub quiere una identificación por etiqueta y por conexión, y la escucha
 * cerraba la suya cada vez que la app volvía: 39 visitas en un día eran 1.507 firmas mandadas otra vez. Ahora esa conexión, ya identificada, se
 * queda abierta SIN nada pedido (la app oye por las suyas) y al ocultarse la app se le vuelve a pedir sin firmar nada.
 *  - Solo los relés que piden muchas ([MINIMO]) y la conexión que quedó limpia; [DURA_MS] como mucho.
 *  - Ante la duda se cierra y se abre otra, como siempre: cambió la red, Tor o la cuenta, sobra una etiqueta de las firmadas (SEG-3), el relé mandó
 *    otro reto o calló. Y si al volver a pedirle no contesta en [CONTESTA_MS], se corta para que se abra otra ya.
 * LA APP LA USA ([presta]): al volver, en vez de abrir otra y firmarlo todo, manda y pide por esta (net_tor.js TelWs). Lo de sus peticiones y las
 * respuestas a lo suyo van a ella; lo demás, a la escucha, como siempre. Mientras la use, no caduca. Si se corta, se le dice y abre la suya.
 */
internal class NetBgDescansa {
    private class Quieta(val ws: WsClient, @Volatile var at: Long, val solo: Boolean, val via: Proxy?, val red: NetDatos.Salida?) { @Volatile var callada = false } // callada: ya salió lo de dejar de pedir
    @Volatile private var quieta: Quieta? = null
    /** La conexión en manos de la app. [dice]: una trama para ella; null = se cerró. [firma] y [contesta]: lo que se identifica por aquí, para la escucha. */
    inner class Prestada(val ws: WsClient, val dice: (String?) -> Unit, private val reto: String, private val firma: (String, String) -> Unit, private val contesta: (String, Boolean, String) -> Unit, private val muere: () -> Unit) {
        @Volatile private var visto = ahora() // la app dice cada minuto que sigue ahí: si su página se recargó o murió, no se queda en sus manos para siempre
        val caduca get() = ahora() - visto !in 0..OLVIDA_MS
        private val subs = java.util.concurrent.ConcurrentHashMap.newKeySet<String>(); private val ids = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
        fun manda(t: String): Boolean {
            if (app !== this) return false
            visto = ahora(); if (t.isEmpty()) return ws.open
            val que = CABEZA.find(t.take(200))?.groupValues; val id = { ID.find(t)?.groupValues?.get(1) ?: "" }
            when (que?.get(1)) {
                "REQ" -> { if (que[2].isEmpty() || que[2] == NetBg.SUB) return false; subs.add(que[2]) }
                "CLOSE" -> subs.remove(que[2])
                "AUTH", "EVENT" -> { if (ids.size > 2000) ids.clear(); val e = id(); ids.add(e); if (que[1] == "AUTH") firma(PUB.find(t)?.groupValues?.get(1) ?: "", e) }
                else -> return false
            }
            return ws.send(t)
        }
        /** ¿Es para la app? Un aviso del relé (NOTICE) es para los dos. */
        fun oye(t: String): Boolean {
            val que = CABEZA.find(t.take(200))?.groupValues ?: return false
            val suyo = when (que[1]) { "EVENT", "EOSE", "CLOSED" -> que[2] in subs; "OK" -> ids.remove(que[2]); else -> { if (que[1] == "NOTICE") dice(t); false } }
            // el mismo reto otra vez: que lo sepa, nada cambia. Otro: lo firmado ya no vale, y es una conexión nueva para ella
            if (que[1] == "AUTH") { if (que[2] == reto) { dice(t); return quieta?.ws === ws }; cayo(ws); return false }
            if (!suyo) return false
            if (caduca) { suelta(); return true }
            if (que[1] == "OK") RESP.find(t)?.let { contesta(que[2], it.groupValues[1] == "true", it.groupValues[2]) }
            dice(t); return true
        }
        /** La app ya no la usa. [deja]: sigue siendo del teléfono, como estaba; si no, no vale (muerta, otra red, le sobra una etiqueta): se corta. */
        fun acaba(deja: Boolean) {
            if (!synchronized(this@NetBgDescansa) { (app === this).also { if (it) app = null } }) return
            if (!deja) { muere(); ws.corta(); return }
            val q = quieta?.takeIf { it.ws === ws }; if (q?.solo == true) { tira(q); return }; q?.at = ahora(); cierraSuyas()
        }
        /** Lo que pidió la app ya no se quiere. En su hilo: con la red parada, mandar espera. */
        fun cierraSuyas() { val l = subs.toList(); subs.clear(); if (l.isNotEmpty()) Thread({ l.forEach { ws.send("[\"CLOSE\",\"$it\"]") } }, "nexo-netbg-deja").apply { isDaemon = true; start() } }
        fun suelta() { acaba(true); dice(null) }
    }
    @Volatile private var app: Prestada? = null
    fun usada(w: WsClient) = app?.ws === w; val ws get() = quieta?.ws
    fun presta(p: Prestada) { val antes = synchronized(this) { app.also { app = p } }; antes?.cierraSuyas(); antes?.dice?.invoke(null); if (!p.ws.open) cayo(p.ws) }
    /** Se cerró [ws]: si la usaba la app, que lo sepa. */
    fun cayo(ws: WsClient?) { val p = synchronized(this) { app?.takeIf { it.ws === ws }?.also { app = null } }; p?.dice?.invoke(null) }

    /** La conexión deja de pedir y espera. [solo]: solo porque la usa la app (el teléfono no la querrá): se cierra al dejarla ella. */
    fun guarda(ws: WsClient, sub: String, solo: Boolean = false) {
        val via = try { TorRoute.route() } catch (e: TorRoute.WaitTor) { ws.close(); return }
        tira(); val q = Quieta(ws, ahora(), solo, via, if (via == null) NetDatos.salida() else null)
        quieta = q; todas.add(this)
        // en su hilo: parar la escucha lo hace el hilo principal, y con la conexión parada mandar espera a la red. Sin salir, no se vuelve a pedir por ella (toma)
        Thread({ ws.send("[\"CLOSE\",\"$sub\"]"); q.callada = true }, "nexo-netbg-calla").apply { isDaemon = true; start() }
        Thread({ cuida(q) }, "nexo-netbg-descansa").apply { isDaemon = true; start() }
    }
    private fun cuida(q: Quieta) {
        var n = 0
        while (quieta === q) {
            try { Thread.sleep(PASO_MS) } catch (e: InterruptedException) { }
            if (quieta !== q) return
            if (!q.ws.open || (!usada(q.ws) && ahora() - q.at !in 0..DURA_MS) || !mismoCamino(q)) { tira(q); return }
            app?.let { if (it.ws === q.ws && it.caduca) it.suelta() }
            if (++n % PASOS_LATIDO == 0) q.ws.ping()
        }
    }
    /** ¿Contesta ahora mismo? Para no darle a la app una que murió callada. Y si descansaba, ¿por el mismo camino? */
    fun viva(w: WsClient): Boolean {
        quieta?.let { if (it.ws === w && !mismoCamino(it)) return false }; if (ahora() - w.vida in 0..FRESCA_MS) return w.open
        val t = ahora(); w.ping(); while (w.open && w.vida < t && ahora() - t in 0..PRUEBA_MS) Thread.sleep(10)
        return w.open && w.vida >= t
    }
    private fun mismoCamino(q: Quieta) = try { val v = TorRoute.route(); v == q.via && (v != null || NetDatos.salida() === q.red) } catch (e: TorRoute.WaitTor) { false }

    /** La que descansaba, si aún sirve: viva hace poco y por el mismo camino. Si no, la cierra y da null. */
    fun toma(): WsClient? {
        val q = synchronized(this) { quieta.also { quieta = null } } ?: return null; todas.remove(this); val t = ahora()
        // recién soltada, aún puede llegar su respuesta al CLOSE, que parecería la de la petición nueva
        if (q.ws.open && q.callada && t - q.at in RECIEN_MS..(if (usada(q.ws)) Long.MAX_VALUE else DURA_MS) && !q.solo && t - q.ws.vida in 0..CALLA_MS && mismoCamino(q)) return q.ws
        q.ws.close(); return null
    }
    fun tira() = tira(quieta)
    private fun tira(q: Quieta?) { if (q != null && synchronized(this) { (quieta === q).also { if (it) quieta = null } }) { todas.remove(this); q.ws.close() } }

    /** Lo que llega por ella mientras descansa: true = no es para la escucha (lo oye la app por la suya). */
    fun oye(ws: WsClient?, texto: String): Boolean {
        app?.let { if (it.ws === ws && it.oye(texto)) return true }
        val q = quieta ?: return false; if (ws !== q.ws) return false
        if (texto.startsWith("[\"AUTH\"")) tira(q) // otro reto: lo firmado ya no vale
        else if (texto.startsWith("[\"EOSE\",\"")) q.ws.send("[\"CLOSE\"," + texto.substringAfter(',').substringBefore(']') + "]") // una petición aparte que seguía en marcha (NetBgAtraso)
        return true
    }

    companion object {
        const val MINIMO = 4; const val RECIEN_MS = 2_000L; const val CALLA_MS = 45_000L; const val CONTESTA_MS = 4_000L; private const val FRESCA_MS = 5_000L; private const val PRUEBA_MS = 700L
        @Volatile internal var OLVIDA_MS = 5 * 60_000L // las pruebas
        private val CABEZA = Regex("^\\[\\s*\"([A-Z]+)\"\\s*,\\s*(?:\"([^\"]*)\")?"); private val ID = Regex("\"id\":\"([0-9a-f]{64})\""); private val PUB = Regex("\"pubkey\":\"([0-9a-f]{64})\"")
        private val RESP = Regex("^\\[\\s*\"OK\"\\s*,\\s*\"[^\"]*\"\\s*,\\s*(true|false)\\s*(?:,\\s*\"(.*)\")?")
        private const val PASO_MS = 5_000L; private const val PASOS_LATIDO = 5
        @Volatile internal var DURA_MS = 10 * 60_000L // las pruebas
        private val todas = CopyOnWriteArraySet<NetBgDescansa>()
        private fun ahora() = System.currentTimeMillis()
        /** Lo que manda la app, en el hilo de esa conexión. Si se cierra justo al mandar, ese hilo ya no admite nada: es un «no salió», no un fallo de la app. */
        fun enSuHilo(hilo: java.util.concurrent.ExecutorService, manda: () -> Boolean, dice: (Boolean) -> Unit) {
            try { hilo.execute { dice(manda()) } } catch (e: java.util.concurrent.RejectedExecutionException) { dice(false) }
        }
        /** Cambió la red o se puso o quitó «Usar Tor siempre»: ninguna espera por el camino de antes. */
        fun sueltaTodas() = todas.forEach { it.tira() }
        /** Despertó y debe contestar: si no llega nada en [CONTESTA_MS], estaba muerta. */
        fun vigila(ws: WsClient, desde: Long, muerta: () -> Unit) {
            Thread({ try { Thread.sleep(CONTESTA_MS) } catch (e: InterruptedException) { }; if (ws.open && ws.vida < desde) { muerta(); ws.corta() } }, "nexo-netbg-despierta").apply { isDaemon = true; start() }
        }
    }
}

/** Las que tiene la app en la mano (PluginTor: torConnect, torSend, torDrop), cada una con su hilo: con una parada, las demás siguen mandando y soltarla no espera. */
internal class NetBgPrestadas(private val hilos: java.util.concurrent.ThreadFactory) {
    private val m = java.util.concurrent.ConcurrentHashMap<String, Pair<NetBgDescansa.Prestada, java.util.concurrent.ExecutorService>>()
    fun pon(id: String, p: NetBgDescansa.Prestada) { m[id] = p to java.util.concurrent.Executors.newSingleThreadExecutor(hilos); if (!p.ws.open) quita(id) }
    fun quita(id: String) { m.remove(id)?.second?.shutdown() }
    /** false = no es una de estas. */
    fun manda(id: String, t: String, dice: (Boolean) -> Unit): Boolean { val p = m[id] ?: return false; NetBgDescansa.enSuHilo(p.second, { p.first.manda(t) }, dice); return true }
    fun suelta(id: String, deja: Boolean) { m.remove(id)?.let { it.first.acaba(deja); it.second.shutdown() } }
    fun sueltaTodas() = m.keys.toList().forEach { suelta(it, true) }
}
