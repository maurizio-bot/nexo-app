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
 */
internal class NetBgDescansa {
    private class Quieta(val ws: WsClient, val at: Long, val via: Proxy?, val red: NetDatos.Salida?)
    @Volatile private var quieta: Quieta? = null

    /** La conexión deja de pedir y espera. */
    fun guarda(ws: WsClient, sub: String) {
        val via = try { TorRoute.route() } catch (e: TorRoute.WaitTor) { ws.close(); return }
        tira(); val q = Quieta(ws, ahora(), via, if (via == null) NetDatos.salida() else null)
        quieta = q; todas.add(this); ws.send("[\"CLOSE\",\"$sub\"]")
        Thread({ cuida(q) }, "nexo-netbg-descansa").apply { isDaemon = true; start() }
    }
    private fun cuida(q: Quieta) {
        var n = 0
        while (quieta === q) {
            try { Thread.sleep(PASO_MS) } catch (e: InterruptedException) { }
            if (quieta !== q) return
            if (!q.ws.open || ahora() - q.at !in 0..DURA_MS || !mismoCamino(q)) { tira(q); return }
            if (++n % PASOS_LATIDO == 0) q.ws.ping()
        }
    }
    private fun mismoCamino(q: Quieta) = try { val v = TorRoute.route(); v == q.via && (v != null || NetDatos.salida() === q.red) } catch (e: TorRoute.WaitTor) { false }

    /** La que descansaba, si aún sirve: viva hace poco y por el mismo camino. Si no, la cierra y da null. */
    fun toma(): WsClient? {
        val q = synchronized(this) { quieta.also { quieta = null } } ?: return null; todas.remove(this); val t = ahora()
        // recién soltada, aún puede llegar su respuesta al CLOSE, que parecería la de la petición nueva
        if (q.ws.open && t - q.at in RECIEN_MS..DURA_MS && t - q.ws.vida in 0..CALLA_MS && mismoCamino(q)) return q.ws
        q.ws.close(); return null
    }
    fun tira() = tira(quieta)
    private fun tira(q: Quieta?) { if (q != null && synchronized(this) { (quieta === q).also { if (it) quieta = null } }) { todas.remove(this); q.ws.close() } }

    /** Lo que llega por ella mientras descansa: true = no es para la escucha (lo oye la app por la suya). */
    fun oye(ws: WsClient?, texto: String): Boolean {
        val q = quieta ?: return false; if (ws !== q.ws) return false
        if (texto.startsWith("[\"AUTH\"")) tira(q) // otro reto: lo firmado ya no vale
        else if (texto.startsWith("[\"EOSE\",\"")) q.ws.send("[\"CLOSE\"," + texto.substringAfter(',').substringBefore(']') + "]") // una petición aparte que seguía en marcha (NetBgAtraso)
        return true
    }

    companion object {
        const val MINIMO = 4; const val RECIEN_MS = 2_000L; const val CALLA_MS = 45_000L; const val CONTESTA_MS = 4_000L
        private const val PASO_MS = 5_000L; private const val PASOS_LATIDO = 5
        @Volatile internal var DURA_MS = 10 * 60_000L // las pruebas
        private val todas = CopyOnWriteArraySet<NetBgDescansa>()
        private fun ahora() = System.currentTimeMillis()
        /** Cambió la red o se puso o quitó «Usar Tor siempre»: ninguna espera por el camino de antes. */
        fun sueltaTodas() = todas.forEach { it.tira() }
        /** Despertó y debe contestar: si no llega nada en [CONTESTA_MS], estaba muerta. */
        fun vigila(ws: WsClient, desde: Long, muerta: () -> Unit) {
            Thread({ try { Thread.sleep(CONTESTA_MS) } catch (e: InterruptedException) { }; if (ws.open && ws.vida < desde) { muerta(); ws.corta() } }, "nexo-netbg-despierta").apply { isDaemon = true; start() }
        }
    }
}
