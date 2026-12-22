package com.nexo.ble

import java.io.File

// F-37: con la app cerrada y el proceso vivo (closedReceive), lo que llega por Bluetooth en trozos se guarda y se confirma (TrozosBt)
@Volatile private var cerrada: TrozosBt? = null

private fun NexoBlePlugin.trozosCerrada(): TrozosBt = cerrada ?: synchronized(NexoBlePlugin::class.java) {
    cerrada ?: run {
        val buzon = BgInbox(File((appCtx ?: activity.applicationContext).filesDir, BgInbox.FILE))
        TrozosBt(
            guarda = { dev, l -> buzon.addTrozos(dev, l) },
            guardados = { m -> buzon.trozosDe(m) },
            manda = { dev, json -> sendChunkedOrSingle(normalizeMac(dev), dev, json) },
            entero = { dev, info -> sendDeliveredAck(dev, info) },
            luego = { ms, f -> mainHandler.postDelayed({ if (closedMode) try { f() } catch (e: Throwable) { } }, ms) },
            log = { nivel, msg -> NexoBlePlugin.nativeLogShared?.add(nivel, "BT_CERRADA", msg) }
        ).also { cerrada = it }
    }
}
/** true = era un trozo y quedó atendido (guardado o contestado); false = sigue como antes (solo aviso, o nada). */
internal fun NexoBlePlugin.trozoCerrada(dev: String, json: String, info: BgInbox.Info, sello: Boolean): Boolean =
    TrozosBt.parece(json) && trozosCerrada().llega(dev, json, info.takeIf { it.kind == BgInbox.Kind.NOTIFY_ONLY }, sello)
/** La app se abre y recoge el buzón: lo que siga llegando ya es suyo. */
internal fun trozosAlAbrir() { cerrada = null; dormida = null }

// F-37 parte 2 (Bluetooth) y F-68 (Wi-Fi): la app en segundo plano y congelada. Si la web contesta, lo recibe ella (TrozosDormida)
@Volatile private var dormida: TrozosDormida? = null

private fun NexoBlePlugin.trozosDormida(): TrozosDormida = dormida ?: synchronized(NexoBlePlugin::class.java) {
    dormida ?: run {
        val buzon = BgInbox(File((appCtx ?: activity.applicationContext).filesDir, BgInbox.FILE))
        val luego: (Long, () -> Unit) -> Unit = { ms, f -> mainHandler.postDelayed({ try { f() } catch (e: Throwable) { } }, ms) }
        val trozos = TrozosBt(
            guarda = { link, l -> buzon.addTrozos(link, l).also { if (it) frozenKept = true } }, // se entrega al volver (frozenDeliver) o al abrirse
            guardados = { m -> buzon.trozosDe(m) },
            manda = { link, json -> porLan(link)?.let { lanManda(it, json) } ?: sendChunkedOrSingle(normalizeMac(link), link, json) },
            entero = { link, info -> porLan(link)?.let { sendDeliveredAckLan(it, info) } ?: sendDeliveredAck(link, info) },
            luego = luego,
            log = { nivel, msg -> remLog(nivel, "BG", msg) }
        )
        TrozosDormida(
            pregunta = { viva -> mainHandler.post { try { bridge?.webView?.evaluateJavascript("1") { viva() } } catch (e: Throwable) { } } },
            luego = luego,
            // de vuelta a la vista (o ya cerrada) no se guarda nada más: lo que esperaba la app ya le llega a ella
            atiende = { t -> if (appInBackground && !closedMode) trozos.llega(t.link, t.json, t.info.takeIf { it.kind == BgInbox.Kind.NOTIFY_ONLY }, t.sello) },
            log = { msg -> remLog("INFO", "BG", msg) },
            now = { android.os.SystemClock.elapsedRealtime() }
        ).also { dormida = it }
    }
}
private fun porLan(link: String): String? = if (link.startsWith("lan:")) link.substring(4) else null
internal fun NexoBlePlugin.trozoDormida(link: String, json: String, info: BgInbox.Info, sello: Boolean) {
    // por Wi-Fi, solo lo que manda el mismo contacto de esa conexión (como la confirmación, sendDeliveredAckLan)
    val suyo = porLan(link)?.let { it.equals(info.from, true) } ?: true
    trozosDormida().llega(TrozosDormida.Trozo(link, json, info, sello && suyo))
}
/** La app vuelve a la vista y recoge el buzón: lo apuntado de lo que había en disco ya no vale. */
internal fun trozosAlVolver() { dormida = null }
