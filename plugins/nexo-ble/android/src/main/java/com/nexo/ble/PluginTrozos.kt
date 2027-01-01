package com.nexo.ble

import java.io.File

// F-37: con la app cerrada y el proceso vivo (closedReceive), lo que llega por Bluetooth en trozos se guarda y se confirma (TrozosBt)
private val cerrada = PorDueno<TrozosBt>()
private val hilo = HiloTrozos()

private fun NexoBlePlugin.trozosCerrada(): TrozosBt = cerrada.de(this) {
    val buzon = BgInbox(File((appCtx ?: activity.applicationContext).filesDir, BgInbox.FILE))
    TrozosBt(
        guarda = { dev, from, l -> buzon.addTrozos(dev, from, l) },
        guardados = buzon::trozosDe,
        cabe = { from, m, marca, suyo, total -> buzon.cabe(from, m, marca, suyo, total) },
        manda = { dev, json -> porLan(dev)?.let { lanManda(it, json) } ?: sendChunkedOrSingle(normalizeMac(dev), dev, json) },
        integro = { m, from, marca, n -> buzon.integro(m, from, marca, n, nexoAdvertisingId ?: "") { f -> NexoBlePlugin.ackKeys[from]?.let { k -> NexoBlePlugin.ackTag(k, f) } } },
        entero = { dev, info -> sendDeliveredAck(dev, info); (appCtx ?: context)?.let { AvisoLector.largo(it, info, true) } }, // D-8b
        luego = hilo::luego,
        log = { nivel, msg -> NexoBlePlugin.nativeLogShared?.add(nivel, "BT_CERRADA", msg) },
        vez = buzon::vez
    )
}
/** true = era un trozo y quedó atendido (guardado o contestado); false = sigue como antes (solo aviso, o nada). */
internal fun NexoBlePlugin.trozoCerrada(dev: String, json: String, info: BgInbox.Info, sello: Boolean): Boolean =
    TrozosBt.parece(json) && trozosCerrada().also { if (!closedMode) it.cierra() /* la app se abrió entretanto: ya recogió el buzón */ }.llega(dev, json, info.takeIf { it.kind == BgInbox.Kind.NOTIFY_ONLY }, sello)
/** La app se abre y va a recoger el buzón: lo que siga llegando ya es suyo, y nada se guarda después de recogerlo. */
internal fun trozosAlAbrir() { cerrada.suelta()?.cierra(); trozosAlVolver() }

// F-37 parte 2 (Bluetooth) y F-68 (Wi-Fi): la app en segundo plano y congelada. Si la web contesta, lo recibe ella (TrozosDormida)
private class Dormida(val trozos: TrozosBt, val enteros: EnterosDormida, val decide: TrozosDormida)
private val dormida = PorDueno<Dormida>()

private fun NexoBlePlugin.laDormida(): Dormida = dormida.de(this) {
    val buzon = BgInbox(File((appCtx ?: activity.applicationContext).filesDir, BgInbox.FILE))
    val trozos = TrozosBt(
        guarda = { link, from, l -> buzon.addTrozos(link, from, l).also { if (it) frozenKept = true } }, // se entrega al volver (frozenDeliver) o al abrirse
        guardados = buzon::trozosDe,
        cabe = { from, m, marca, suyo, total -> buzon.cabe(from, m, marca, suyo, total) },
        manda = { link, json -> porLan(link)?.let { lanManda(it, json) } ?: sendChunkedOrSingle(normalizeMac(link), link, json) },
        integro = { m, from, marca, n -> buzon.integro(m, from, marca, n, nexoAdvertisingId ?: "") { f -> NexoBlePlugin.ackKeys[from]?.let { k -> NexoBlePlugin.ackTag(k, f) } } },
        entero = { link, info -> porLan(link)?.let { sendDeliveredAckLan(it, info) } ?: sendDeliveredAck(link, info); (appCtx ?: context)?.let { AvisoLector.largo(it, info, true) } },
        luego = hilo::luego,
        log = { nivel, msg -> remLog(nivel, "BG", msg) },
        vez = buzon::vez
    )
    // F-173: un mensaje entero, guardado en el buzón antes de su ✓✓ (frozenKeep); por Wi-Fi, solo a quien lo mandó (sendDeliveredAckLan)
    val enteros = EnterosDormida(guarda = { t -> frozenKeep(t.link, t.json, t.info) }, confirma = { t -> ConfirmaDormida.nota(t.info.from, ConfirmaDormida.Que.VISTO); sendDeliveredAck(t.link, t.info) })
    Dormida(trozos, enteros, TrozosDormida(
        pregunta = { viva -> mainHandler.post { try { bridge?.webView?.evaluateJavascript("1") { hilo.luego(0) { viva() } } } catch (e: Throwable) { } } },
        luego = hilo::luego,
        // de vuelta a la vista (o ya cerrada) no se guarda nada más: lo que esperaba la app ya le llega a ella
        atiende = { t -> if (!appInBackground || closedMode || retired) { if (t.entero) ConfirmaDormida.nota(t.info.from, ConfirmaDormida.Que.VOLVIO) } else if (t.entero) enteros.llega(t) else trozos.llega(t.link, t.json, t.info.takeIf { it.kind == BgInbox.Kind.NOTIFY_ONLY }, t.sello) },
        log = { msg -> remLog("INFO", "BG", msg) },
        now = { android.os.SystemClock.elapsedRealtime() },
        deLaApp = { t -> if (t.entero) ConfirmaDormida.deja(t.info.from, t.info.msgId, android.os.SystemClock.elapsedRealtime()) },
        vuelve = { t -> ConfirmaDormida.copia(t.info.from, t.info.msgId, android.os.SystemClock.elapsedRealtime()) },
        confirmado = { t -> ConfirmaDormida.salioDe(t.info.msgId) }
    ))
}
internal fun porLan(link: String): String? = if (link.startsWith("lan:")) link.substring(4) else null
internal fun NexoBlePlugin.trozoDormida(link: String, json: String, info: BgInbox.Info, sello: Boolean) {
    // por Wi-Fi, solo lo que manda el mismo contacto de esa conexión (como la confirmación, sendDeliveredAckLan)
    val suyo = info.paso != null || porLan(link)?.let { it.equals(info.from, true) } ?: true // F-251: por un puente, con su sello, sea quien sea el del enlace
    laDormida().decide.llega(TrozosDormida.Trozo(link, json, info, sello && suyo))
}
/** F-173: un mensaje entero con la app en segundo plano. Si está congelada, guardado y con ✓✓ ya, y también a cada copia. [repaso]: a los 4 s. */
internal fun NexoBlePlugin.enteroDormida(link: String, json: String, info: BgInbox.Info, repaso: Boolean = false) {
    if (!appInBackground || closedMode || retired) return // retirada: lo que guardara ya no lo recogería la app nueva
    val d = laDormida(); val t = TrozosDormida.Trozo(link, json, info, true, entero = true, repaso = repaso)
    if (!repaso || !d.enteros.tiene(t)) d.decide.llega(t)
}
/** F-213: ¿ese mensaje ya está en el buzón, y su ✓✓ escrita (nada en la cola de ese enlace)? */
internal fun NexoBlePlugin.enteroHecho(link: String, json: String, info: BgInbox.Info): Boolean =
    laDormida().enteros.tiene(TrozosDormida.Trozo(link, json, info, true, entero = true)) && (porLan(link) != null || writeQueues[normalizeMac(link)].isNullOrEmpty())
/** La app vuelve a la vista y recoge el buzón: lo apuntado de lo que había en disco ya no vale. */
internal fun trozosAlVolver() { dormida.suelta()?.trozos?.cierra() }
