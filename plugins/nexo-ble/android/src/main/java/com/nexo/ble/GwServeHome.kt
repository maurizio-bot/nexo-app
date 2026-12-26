package com.nexo.ble

// 3321: el puente a internet sin la app (GwServe) con lo del teléfono: los relés de la escucha nativa (NetBgHome) y conexiones propias
// a ese relé (WsClient; con «Usar Tor siempre», por Tor, y si Tor aún no está, «no conecta»: nunca directo).
internal fun gwServeFor(ctx: android.content.Context, me: () -> String, link: OutboxBle.Link, relayOk: () -> Boolean): GwServe = GwServe(
    me = me,
    urls = { NetBgHome.peek()?.openUrls() ?: emptyList() },
    wifi = { NetBgHome.peek()?.onWifi() == true },
    link = link,
    relayOk = relayOk,
    wake = { tok -> NetBgHome.peek()?.wakeToken(tok) == true },
    helped = { nx -> NetBgHome.peek()?.gwHelp?.contains(nx) == true },
    sockOf = { url, onText, onClose ->
        val via = try { TorRoute.route() } catch (e: TorRoute.WaitTor) { null }
        if (via == null && TorRoute.always) null else {
            val ws = WsClient(url, onText, { _ -> onClose() }, proxy = via, red = if (via == null) NetDatos.salida() else null, causa = "prestado")
            ws.connect()
            GwCola(object : GwServe.Sock {
                override fun send(text: String) = ws.send(text)
                override fun close() = ws.close()
            })
        }
    },
    known = { NetBgHome.peek()?.allRelays() ?: emptyList() }, // 29-11 (contrato G.3): mi lista de relés (abiertos o no)
    cuenta = object : GwServe.Cuenta { // F-150
        private fun <T> con(si: T, f: (GwRecipCaja) -> T): T = try { f(GwRecipHome.caja(ctx)) } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "cuenta de lo que presto: ${e.javaClass.simpleName}"); si }
        override fun falla() { con(Unit) { if (GwCulpaHome.cuenta(ctx, it)) it.falla() } }
        override fun presto(de: String) = con(Unit) { it.presto(de) }
        override fun sube(de: String, bytes: Int) = con(0) { it.sube(de, bytes) }
        override fun comprobado(de: String) = con(false) { it.comprobado(de) }
        override fun pide(de: String, archivo: Boolean) = con(null) { GwPruebaHome.pide(it, me(), de, archivo) }
        override fun comprueba(de: String, d: String, ya: () -> Unit) { if (GwPruebaHome.espero(de, d)) GwPruebaHome.aparte { if (GwPruebaHome.comprueba(ctx, me(), de, d)) ya() } }
        override fun presta(bytes: Long) = con(Unit) { it.presta(bytes) }
        override fun datos(bytes: Long) = con(false) { it.datos(bytes) }
        override fun bolsa(bytes: Long) = con(false) { it.bolsa(bytes) }
        override fun datosQuedan() = con(0L) { it.datosQuedan() }
        override fun bolsaHoy() = con(GwCuenta.BOLSA_DIA) { it.bolsaHoy() }
    },
    vecinos = object : GwServe.Vecinos {
        override fun dice(a: String, abre: Boolean) = GwCulpaHome.dice(ctx, me(), a, abre)
        override fun oye(de: String, enlace: String, d: String) = GwCulpaHome.oye(me(), de, enlace, d)
    },
    roaming = { GwCulpaHome.roaming(ctx) },
    escucha = { NetBgHome.peek()?.desde ?: 0L },
    topes = GwRecipHome.topes(ctx),
    marcas = object : GwServe.Marcas { // F-192
        override fun ofrece(enlace: String, e: String) = GwMarcaHome.ofrece(ctx, enlace, e)
        override fun recibe(enlace: String, d: String) { GwMarcaHome.recibe(ctx, enlace, d) }
        override fun de(enlace: String) = GwMarcaHome.de(ctx, enlace)
        override fun olvida(enlace: String) = GwMarcaHome.olvida(enlace)
    },
).also { NetBgHome.gwListen(it) } // 06-12 (hallazgo 3): al volver internet, lo que esperaba sale ya

// F-124: el Bluetooth de ese enlace cayó (por los dos papeles): sus sesiones, lo que esperaba y su nombre de paso se olvidan. En el hilo principal:
// quien avisa es el hilo del Bluetooth, y soltar una sesión puede escribir.
internal fun NexoBlePlugin.gwEnlaceCaido(mac: String) {
    mainHandler.post {
        if (serverConnectedDevices[mac] == null && clientConnectionStates[mac] != android.bluetooth.BluetoothProfile.STATE_CONNECTED) try { outBleRef?.closed(mac) /* y lo que demostró ese enlace: el siguiente con esa dirección puede ser otro */ } catch (e: Throwable) { }
    }
}
