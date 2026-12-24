package com.nexo.ble

import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/**
 * F-157: la conexión al relé de una sesión del puente (GwServe) escribe en su propio hilo, en orden. PORQUÉ: GwServe manda con su cerrojo y el de
 * OutboxBle puestos, a veces en el hilo principal: con la red muerta, escribir se para minutos. Con [MAX] letras en cola, send dice que no (como
 * cuando la conexión falla: el que pide no ve su OK y lo repite). Sin Android: CerrojosTest.
 */
class GwCola(private val s: GwServe.Sock) : GwServe.Sock {
    companion object { const val MAX = 4_000_000L; const val CIERRA_MS = 10_000L }
    private val hilo = ThreadPoolExecutor(1, 1, 30, TimeUnit.SECONDS, LinkedBlockingQueue()) { r -> Thread(r, "nexo-gw-sale").apply { isDaemon = true } }.apply { allowCoreThreadTimeOut(true) }
    private val cola = AtomicLong()
    @Volatile private var abierta = true // aún se admite
    @Volatile private var rota = false

    override fun send(text: String): Boolean {
        val n = text.length.toLong()
        if (!abierta || rota || (cola.get() > 0 && cola.get() + n > MAX)) return false
        cola.addAndGet(n)
        return try { hilo.execute { try { if (!rota && !s.send(text)) rota = true } catch (e: Throwable) { rota = true } finally { cola.addAndGet(-n) } }; true } catch (e: Throwable) { cola.addAndGet(-n); false }
    }

    /** No espera: lo que ya estaba en cola sale antes, y entonces se cierra; si en [CIERRA_MS] no pudo (red muerta), se cierra igual. */
    override fun close() {
        if (!abierta) return
        abierta = false
        try { hilo.execute { s.close() } } catch (e: Throwable) { }
        hilo.shutdown()
        Thread({ try { if (!hilo.awaitTermination(CIERRA_MS, TimeUnit.MILLISECONDS)) { rota = true; s.close() } } catch (e: Throwable) { } }, "nexo-gw-cierra").apply { isDaemon = true }.start()
    }
}
