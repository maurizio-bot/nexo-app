package com.nexo.ble

/**
 * F-100 (23-12): el repaso de internet de la alarma de vigilancia (~15 min), para que un mensaje no dependa SOLO del toque que despierta
 * al teléfono. Con el teléfono dormido, la red puede olvidar una conexión sin avisar: para la escucha sigue abierta y no llega nada. Aquí
 * se pregunta (latido) a los relés callados hace rato y las conexiones que no contestan se rehacen: al abrir se pide lo que falte.
 */
object NetBgVida {
    const val CALLADO_MS = 10 * 60_000L
    const val ESPERA_MS = 4_000L

    /** ¿Hay algo que mirar? (un relé callado hace rato, o ninguno abierto habiendo red) */
    fun toca(bg: NetBg, callado: Long = CALLADO_MS): Boolean =
        bg.running && bg.hayRed() && (bg.openUrls().isEmpty() || bg.callados(callado, System.currentTimeMillis()).isNotEmpty())

    /** En su hilo (espera la respuesta). Devuelve si rehízo alguna conexión; alRehacer = que el teléfono siga despierto mientras abre. */
    fun repasa(bg: NetBg, callado: Long = CALLADO_MS, espera: Long = ESPERA_MS, alRehacer: (() -> Unit)? = null): Boolean {
        val t = System.currentTimeMillis()
        val l = bg.callados(callado, t).map { (r, ws) -> Triple(r, ws, ws.vida) }
        // el latido, en hilos aparte: escribir en una conexión muerta puede quedarse esperando
        l.forEach { (_, ws, _) -> Thread({ ws.ping() }, "nexo-latido").apply { isDaemon = true }.start() }
        while (l.any { (_, ws, v) -> ws.open && ws.vida == v } && System.currentTimeMillis() - t < espera) Thread.sleep(100)
        // F-102: la que aún está subiendo algo grande calla porque el latido hace cola detrás: se le espera aparte, con su tope
        val (suben, muertos) = l.filter { (_, ws, v) -> ws.open && ws.vida == v }.partition { it.second.saliendo(reloj()) }.let { (s, m) -> Pair(s.filter { x -> esperadas.add(x.second) }, m.map { Pair(it.first, it.second) }) } // una espera por conexión, por muchos repasos que haya
        if (suben.isNotEmpty()) Thread({ try { esperaSubida(bg, suben, alRehacer) } catch (e: Throwable) { } finally { suben.forEach { esperadas.remove(it.second) } } }, "nexo-subida").apply { isDaemon = true }.start()
        if (muertos.isEmpty() && bg.openUrls().isNotEmpty()) return false
        try { alRehacer?.invoke() } catch (e: Throwable) { }
        bg.rehace(muertos)
        return muertos.isNotEmpty()
    }

    private val esperadas = java.util.concurrent.ConcurrentHashMap.newKeySet<WsClient>()
    internal var reloj: () -> Long = { System.currentTimeMillis() }
    /** Hasta que contesten; la que agota su plazo sin decir nada está muerta de verdad. */
    private fun esperaSubida(bg: NetBg, l: List<Triple<NetBgRele, WsClient, Long>>, alRehacer: (() -> Unit)?) {
        var quedan = l
        while (quedan.isNotEmpty() && bg.running) {
            val (siguen, vencen) = quedan.filter { (_, ws, v) -> ws.open && ws.vida == v }.partition { it.second.saliendo(reloj()) }
            if (vencen.isNotEmpty()) { try { alRehacer?.invoke() } catch (e: Throwable) { }; bg.rehace(vencen.map { Pair(it.first, it.second) }) }
            quedan = siguen; if (quedan.isNotEmpty()) Thread.sleep(1_000)
        }
    }

    /** Cuánto callado tras un corte de ms: lo que ya venía de camino puede llegar con el corte empezado, y por ese último paquete una conexión
     *  muerta pasaba por viva. Se pregunta a una que no lo esté y contesta: no se pierde nada. */
    fun trasCorteCallado(ms: Long): Long = ms - minOf(COLA_MS, ms / 2)
    const val COLA_MS = 2_000L
    /** F-146: la red estuvo ms sin poder usarse, y Android no siempre cierra lo abierto: a lo que calló desde entonces se le pregunta, y lo que no conteste se rehace. */
    fun trasCorte(bg: NetBg, ms: Long) {
        if (ms <= 0 || !bg.running) return
        val callado = trasCorteCallado(ms)
        Thread({ try { if (bg.callados(callado, System.currentTimeMillis()).isNotEmpty()) repasa(bg, callado, 2_000L) } catch (e: Throwable) { } }, "nexo-trascorte").apply { isDaemon = true }.start()
    }
}
