import com.nexo.ble.NetBgSaved
import com.nexo.ble.SobreOculto
import java.util.concurrent.CountDownLatch
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.test.*

/**
 * F-153 (24-12, un teléfono de verdad: la app se quedaba en la pantalla de carga hasta forzar la detención): dos cerrojos en orden contrario,
 * los dos desde BleService.onStartCommand, en cada arranque sin ventana (también tras actualizar):
 *  - hilo «nexo-netbg-sinapp»: NetBgHome.startWithoutApp toma el suyo → create → loadMuted → loadAck → SobreOculto.asegura (pide el de SobreOculto);
 *  - hilo principal: BleSinApp.start → loadMuted → loadAck → asegura, que leía el archivo DENTRO del suyo, y leer (store) pedía el de NetBgHome.
 * NetBgHome necesita Android: aquí su cerrojo es [casa], tomado en los mismos dos puntos.
 */
class SobreOcultoCerrojosTest {
    private val casa = Any()
    private val guardado = NetBgSaved.ackJson(mapOf("nxaaaaaaaa" to ByteArray(32) { 1 }), emptyMap(), mapOf("nxbbbbbbbb" to SobreOculto.Miembro(ByteArray(32) { 2 }, setOf("grcccccccc"))))
    private fun store(): String = synchronized(casa) { guardado } // NetBgHome.store(ctx).read(ACK_FILE)

    // con tope: si un cruce deja el cerrojo tomado, la prueba sale en rojo en vez de colgarse
    private fun olvida() { val h = thread(isDaemon = true) { SobreOculto.olvida() }; h.join(3000); assertFalse(h.isAlive, "el cerrojo de SobreOculto se quedó tomado para siempre") }
    @BeforeTest fun limpia() = olvida()
    @AfterTest fun fin() = olvida()

    @Test fun crearLaEscuchaMientrasLlegaAlgoNoSeQuedaParado() {
        val dentro = CountDownLatch(1); val tiene = CountDownLatch(1); val fin = CountDownLatch(2)
        // el hilo principal: BleSinApp.start → loadAck → asegura { store }
        thread(isDaemon = true) { SobreOculto.asegura { dentro.countDown(); tiene.await(5, TimeUnit.SECONDS); store() }; fin.countDown() }
        assertTrue(dentro.await(5, TimeUnit.SECONDS))
        // «nexo-netbg-sinapp»: el cerrojo de NetBgHome y, dentro, create → loadAck → asegura { store }
        thread(isDaemon = true) { synchronized(casa) { tiene.countDown(); SobreOculto.asegura { store() } }; fin.countDown() }
        assertTrue(fin.await(5, TimeUnit.SECONDS), "los dos hilos se esperan el uno al otro para siempre")
        assertEquals(setOf("nxaaaaaaaa"), SobreOculto.claves.keys.toSet()); assertEquals(setOf("nxbbbbbbbb"), SobreOculto.miembros.keys)
    }

    @Test fun muchasVecesALaVezYEnLosDosOrdenes() {
        for (orden in 0..1) repeat(200) { n ->
            olvida(); val b = CyclicBarrier(2); val fin = CountDownLatch(2); val mal = java.util.concurrent.atomic.AtomicInteger()
            fun tiene() { if (!SobreOculto.claves.containsKey("nxaaaaaaaa") || !SobreOculto.miembros.containsKey("nxbbbbbbbb")) mal.incrementAndGet() }
            val servicio = { b.await(); synchronized(casa) { if (n % 3 == 1) Thread.yield(); SobreOculto.asegura { store() }; tiene() }; fin.countDown() }
            val principal = { b.await(); SobreOculto.asegura { if (n % 3 == 2) Thread.yield(); store() }; tiene(); fin.countDown() }
            (if (orden == 0) listOf(servicio, principal) else listOf(principal, servicio)).forEach { f -> thread(isDaemon = true) { f() } }
            assertTrue(fin.await(5, TimeUnit.SECONDS), "vuelta $n, orden $orden: parados para siempre"); assertEquals(0, mal.get(), "siguió sin tenerlas")
        }
    }

    @Test fun nadieSigueSinTenerlas() { // varios a la vez en un proceso nuevo: al volver de asegura, todos las tienen ya
        repeat(50) {
            SobreOculto.olvida(); val b = CyclicBarrier(4); val sin = java.util.concurrent.atomic.AtomicInteger()
            (1..4).map { thread { b.await(); SobreOculto.asegura { Thread.sleep(1); store() }; if (!SobreOculto.claves.containsKey("nxaaaaaaaa") || "nxbbbbbbbb" !in SobreOculto.miembros) sin.incrementAndGet() } }.forEach { it.join(5000) }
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
        SobreOculto.asegura { guardado }; assertTrue(SobreOculto.claves.containsKey("nxaaaaaaaa"))
    }
}
