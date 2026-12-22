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
internal fun trozosAlAbrir() { cerrada = null }
