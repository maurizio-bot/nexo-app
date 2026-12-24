import com.nexo.ble.NetBgSaved
import com.nexo.ble.SobreOculto
import java.util.concurrent.CountDownLatch
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.test.*

/**
 * F-153 (24-12, la app se quedaba en la pantalla de carga): dos cerrojos en orden contrario. NetBgHome.get toma el suyo y, al crear la escucha,
 * llama a SobreOculto.asegura; y SobreOculto.asegura, desde lo que llega por Bluetooth, leía el archivo DENTRO del suyo, y para leer
 * (NetBgHome.store) hace falta el de NetBgHome. Los dos se esperaban para siempre, y con ellos el hilo principal (NetBgHome.appTookOver).
 * NetBgHome necesita Android: aquí su cerrojo es [casa], tomado en los mismos dos puntos.
 */
class SobreOcultoCerrojosTest {
    private val casa = Any()
    private val guardado = NetBgSaved.ackJson(mapOf("nxaaaaaaaa" to ByteArray(32) { 1 }), emptyMap(), mapOf("nxbbbbbbbb" to SobreOculto.Miembro(ByteArray(32) { 2 }, setOf("grcccccccc"))))
    private fun store(): String = synchronized(casa) { guardado } // NetBgHome.store(ctx).read(ACK_FILE)

    @BeforeTest fun limpia() = SobreOculto.olvida()
    @AfterTest fun fin() = SobreOculto.olvida()

    @Test fun crearLaEscuchaMientrasLlegaAlgoNoSeQuedaParado() {
        val dentro = CountDownLatch(1); val tiene = CountDownLatch(1); val fin = CountDownLatch(2)
        // lo que llega por Bluetooth: loadAck → asegura { store }
        thread(isDaemon = true) { SobreOculto.asegura { dentro.countDown(); tiene.await(5, TimeUnit.SECONDS); store() }; fin.countDown() }
        assertTrue(dentro.await(5, TimeUnit.SECONDS))
        // NetBgHome.get: su cerrojo y, dentro, create → loadMuted → loadAck → asegura { store }
        thread(isDaemon = true) { synchronized(casa) { tiene.countDown(); SobreOculto.asegura { store() } }; fin.countDown() }
        assertTrue(fin.await(5, TimeUnit.SECONDS), "los dos hilos se esperan el uno al otro para siempre")
        assertEquals(setOf("nxaaaaaaaa"), SobreOculto.claves.keys.toSet()); assertEquals(setOf("nxbbbbbbbb"), SobreOculto.miembros.keys)
    }

    @Test fun nadieSigueSinTenerlas() { // varios a la vez en un proceso nuevo: al volver de asegura, todos las tienen ya
        repeat(50) {
            SobreOculto.olvida(); val b = CyclicBarrier(4); val sin = java.util.concurrent.atomic.AtomicInteger()
            (1..4).map { thread { b.await(); SobreOculto.asegura { Thread.sleep(1); store() }; if ("nxaaaaaaaa" !in SobreOculto.claves || "nxbbbbbbbb" !in SobreOculto.miembros) sin.incrementAndGet() } }.forEach { it.join(5000) }
            assertEquals(0, sin.get())
        }
    }

    @Test fun loQueDaLaAppMientrasSeLeeManda() {
        SobreOculto.asegura { SobreOculto.pon(mapOf("nxdddddddd" to ByteArray(32) { 3 }), emptyMap()); guardado }
        assertEquals(setOf("nxdddddddd"), SobreOculto.claves.keys.toSet()); assertTrue(SobreOculto.miembros.isEmpty())
    }

    @Test fun lasDeUnaCuentaBorradaMientrasSeLeianNoVuelven() {
        SobreOculto.asegura { SobreOculto.olvida(); guardado }
        assertTrue(SobreOculto.claves.isEmpty()); assertTrue(SobreOculto.miembros.isEmpty())
        SobreOculto.asegura { null }; SobreOculto.asegura { guardado }; assertTrue(SobreOculto.claves.isEmpty(), "leído una vez: sin nada guardado")
    }

    @Test fun siNoSePuedeLeerSeVuelveAIntentar() {
        assertFails { SobreOculto.asegura { throw java.io.IOException("Keystore") } }
        SobreOculto.asegura { guardado }; assertTrue("nxaaaaaaaa" in SobreOculto.claves)
    }
}
