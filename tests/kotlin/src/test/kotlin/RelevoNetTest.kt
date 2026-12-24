import com.nexo.ble.RelevoNet
import com.nexo.ble.SobreOculto
import com.nexo.ble.NetBgSaved
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.test.*

/**
 * F-155 (24-12, segunda parte del pulpo): el hilo principal no espera el cerrojo de NetBgHome ni lee el disco al abrir la app
 * (NexoBlePlugin.load → appTookOver) ni en el servicio (BleService.onStartCommand y onDestroy → stopWithoutApp; BleSinApp.start → loadMuted).
 * NetBgHome necesita Android: aquí su cerrojo es [casa], y la prueba lo tiene tomado hasta que ella misma lo suelta.
 */
class RelevoNetTest {
    private val casa = Any(); @Volatile private var app = false; @Volatile private var servicio = false
    private val hechos = java.util.concurrent.LinkedBlockingQueue<String>()
    private val r = RelevoNet(casa) { app }

    /** Con el cerrojo tomado por otro hilo: [principal] tiene que volver antes de que se suelte; [antes] pasa justo antes de soltarlo. */
    private fun conElCerrojoTomado(principal: () -> Unit, antes: () -> Unit = {}) {
        val tomado = CountDownLatch(1); val suelta = CountDownLatch(1)
        val otro = thread(isDaemon = true) { synchronized(casa) { tomado.countDown(); suelta.await(); antes() } }
        assertTrue(tomado.await(5, TimeUnit.SECONDS))
        val volvio = CountDownLatch(1); thread(isDaemon = true) { principal(); volvio.countDown() }
        val a = volvio.await(5, TimeUnit.SECONDS)
        suelta.countDown(); otro.join(5000)
        assertTrue(a, "el hilo principal se quedó esperando el cerrojo de NetBgHome")
    }
    private fun nadaMas() { synchronized(casa) { }; assertNull(hechos.poll(300, TimeUnit.MILLISECONDS)) }

    @Test fun abrirLaAppNoEsperaElCerrojo_yTomaElRelevo() {
        r.sinApp = true; app = true
        conElCerrojoTomado({ r.tomaLaApp { hechos.add("app") } })
        assertEquals("app", hechos.poll(5, TimeUnit.SECONDS)); assertFalse(r.sinApp)
    }

    @Test fun abrirLaAppMientrasElServicioArrancaLaEscucha_tambienTomaElRelevo() {
        app = true
        conElCerrojoTomado({ r.tomaLaApp { hechos.add("app") } }, antes = { r.sinApp = true }) // startWithoutApp acaba después de load()
        assertEquals("app", hechos.poll(5, TimeUnit.SECONDS)); assertFalse(r.sinApp)
    }

    @Test fun siLlegaTardeYLaAppYaNoEsta_noQuitaLaMarcaAUnaEscuchaNueva() {
        app = true
        conElCerrojoTomado({ r.tomaLaApp { hechos.add("app") } }, antes = { app = false; r.sinApp = true })
        nadaMas(); assertTrue(r.sinApp)
    }

    @Test fun pararElServicioNoEsperaElCerrojo_yPara() {
        r.sinApp = true
        conElCerrojoTomado({ r.para({ !servicio }) { hechos.add("para") } })
        assertEquals("para", hechos.poll(5, TimeUnit.SECONDS)); assertFalse(r.sinApp)
    }

    @Test fun siElServicioYaVolvio_oLaAppEstaAqui_noSePara() {
        r.sinApp = true
        conElCerrojoTomado({ r.para({ !servicio }) { hechos.add("para") } }, antes = { servicio = true })
        nadaMas(); assertTrue(r.sinApp)
        servicio = false; app = true
        conElCerrojoTomado({ r.para({ !servicio }) { hechos.add("para") } })
        nadaMas(); assertTrue(r.sinApp)
    }

    // Lo que corre en el hilo principal no lee lo guardado (NetBgHome y BleSinApp no corren en JVM: se mira el código)
    @Test fun elArranqueDelServicioLeeLoGuardadoFueraDelHiloPrincipal() {
        val d = "../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/"
        val start = File(d + "BleSinApp.kt").readText().substringAfter("fun start(why: String): Boolean {").substringBefore("\n    }\n")
        assertFalse("loadMuted" in start || "loadAck" in start, "BleSinApp.start corre en el hilo principal")
        val hilo = File(d + "BleService.kt").readText().substringAfter("private fun startSinApp(").substringBefore("handler.post {")
        assertTrue("NetBgHome.loadMuted(app)" in hilo, "se lee en nexo-bt-sinapp, antes de empezar a recibir")
    }

    // Hallazgo de la lectura en frío de F-154: la app da las claves sin saber aún sus grupos y lo guardado no se había podido leer
    private val guardado = NetBgSaved.ackJson(mapOf("nxaaaaaaaa" to ByteArray(32) { 1 }), emptyMap(), mapOf("nxbbbbbbbb" to SobreOculto.Miembro(ByteArray(32) { 2 }, setOf("grcccccccc"))))
    @BeforeTest fun limpia() = SobreOculto.olvida()
    @AfterTest fun fin() = SobreOculto.olvida()

    @Test fun lasClavesDeLaAppSinSusGrupos_noTapanLosMiembrosGuardados() {
        assertFails { SobreOculto.asegura { throw java.io.IOException("Keystore") } }
        SobreOculto.pon(mapOf("nxdddddddd" to ByteArray(32) { 3 }), null)
        SobreOculto.asegura { guardado }
        assertEquals(setOf("nxbbbbbbbb"), SobreOculto.miembros.keys, "los miembros guardados")
        assertEquals(setOf("nxdddddddd"), SobreOculto.claves.keys.toSet(), "las claves que dio la app mandan")
    }

    @Test fun siLaAppDijoQueNoTieneContactos_noVuelvenLosGuardados() {
        SobreOculto.pon(emptyMap(), null); SobreOculto.asegura { guardado }
        assertTrue(SobreOculto.claves.isEmpty()); assertEquals(setOf("nxbbbbbbbb"), SobreOculto.miembros.keys)
    }
}
