import com.nexo.ble.BlePerfil
import com.nexo.ble.LinkConf
import com.nexo.ble.ReinicioEscaneo
import kotlin.test.*

// F7 batería (diseño APR 15-12 14:58): escaneo/anuncio en BALANCED en reposo y LOW_LATENCY solo con algo que entregar, con histéresis de 30 s.
class BlePerfilTest {
    @BeforeTest fun limpio() { BlePerfil.reinicia() }

    @Test fun appCerradaSinColaVaEnBalanced() {
        BlePerfil.registra("bandeja") { false }; BlePerfil.registra("llamada") { false }
        assertEquals(BlePerfil.BALANCED, BlePerfil.modo(BlePerfil.alto(1_000_000L)))
    }

    @Test fun conColaSubeYAlVaciarseBajaTras30s() {
        var cola = true; BlePerfil.registra("bandeja") { cola }
        BlePerfil.evalua(1_000_000L)
        assertEquals(BlePerfil.LOW_LATENCY, BlePerfil.modo(BlePerfil.alto(1_000_000L)))
        cola = false
        assertEquals(BlePerfil.LOW_LATENCY, BlePerfil.modo(BlePerfil.alto(1_000_000L + BlePerfil.OCIOSO_MS - 1)), "histéresis: sin parpadeo")
        assertEquals(BlePerfil.BALANCED, BlePerfil.modo(BlePerfil.alto(1_000_000L + BlePerfil.OCIOSO_MS)))
    }

    // BT off→on: con la bandeja pendiente al volver el Bluetooth el modo es alto; sin nada, balanced (el estado es la actividad, no el adaptador)
    @Test fun btApagadoYEncendidoConYSinCola() {
        var cola = true; BlePerfil.registra("bandeja") { cola }
        assertEquals(BlePerfil.LOW_LATENCY, BlePerfil.modo(BlePerfil.alto(5_000_000L)))
        BlePerfil.reinicia(); BlePerfil.registra("bandeja") { cola } // proceso/servicio nuevo tras apagar y encender
        assertEquals(BlePerfil.LOW_LATENCY, BlePerfil.modo(BlePerfil.alto(9_000_000L)), "con cola, al volver sube")
        cola = false; BlePerfil.reinicia(); BlePerfil.registra("bandeja") { cola }
        assertEquals(BlePerfil.BALANCED, BlePerfil.modo(BlePerfil.alto(9_000_000L)), "sin cola, reposo")
    }

    // un relé NET entregando no es una fuente: no fuerza el modo alto (el radio BLE no se usa)
    @Test fun netEntregandoNoForzaAlto() {
        BlePerfil.registra("bandeja") { false }
        assertFalse(BlePerfil.alto(2_000_000L))
    }

    @Test fun marcaPorTransferenciaOParNuevoSubeYUnaFuenteQueFallaVaAlto() {
        BlePerfil.registra("x") { false }; BlePerfil.marca(3_000_000L)
        assertTrue(BlePerfil.alto(3_000_000L + 1_000L)); assertFalse(BlePerfil.alto(3_000_000L + BlePerfil.OCIOSO_MS))
        BlePerfil.registra("rota") { throw IllegalStateException("x") }
        assertTrue(BlePerfil.alto(9_000_000L), "ante la duda, alto: nunca se pierde un mensaje por ahorrar")
    }

    // CAMBIOS 1: al aparecer actividad (mensaje en cola) el modo SUBE YA: se avisa a escaneo y anuncio para que reinicien; al quedar ocioso, BAJA solo
    @Test fun elFlancoReiniciaEscaneoYAnuncioYBajaSoloAlQuedarOcioso() {
        var cola = false; BlePerfil.registra("bandeja") { cola }
        var avisos = 0; BlePerfil.alCambiar { avisos++ }
        val tareas = ArrayList<Pair<Long, () -> Unit>>(); BlePerfil.programa = { ms, r -> tareas.add(ms to { r.run() }) }
        BlePerfil.evalua(1_000_000L); assertEquals(0, avisos, "en reposo no hay cambio")
        cola = true; BlePerfil.evalua(2_000_000L)
        assertEquals(1, avisos, "bajo→alto reinicia escaneo/anuncio una vez"); assertTrue(tareas.isNotEmpty(), "se programa mirar de nuevo")
        BlePerfil.evalua(2_000_100L); assertEquals(1, avisos, "sin parpadeo mientras sigue alto")
        cola = false; BlePerfil.evalua(2_000_100L + BlePerfil.OCIOSO_MS)
        assertEquals(2, avisos, "alto→bajo tras OCIOSO_MS reinicia con el modo bajo")
    }

    // CAMBIOS 2: kx/ack (reto) pendiente es fuente de actividad
    @Test fun retoPendienteEsActividad() {
        var reto = false; BlePerfil.registra("reto") { reto }
        assertFalse(BlePerfil.alto(1_000_000L)); reto = true
        assertTrue(BlePerfil.alto(1_000_100L)); BlePerfil.evalua(1_000_100L); reto = false
        assertFalse(BlePerfil.alto(1_000_100L + BlePerfil.OCIOSO_MS))
    }

    // CAMBIOS 3: app cerrada, sin cola, NET entregando con la bandeja BLE vacía → BALANCED de punta a punta (nada del NET es fuente)
    @Test fun appCerradaSinColaNetEntregandoSigueBalanced() {
        BlePerfil.registra("bandeja") { false }; BlePerfil.registra("reto") { false }; BlePerfil.registra("llamada") { false }
        var avisos = 0; BlePerfil.alCambiar { avisos++ }
        for (k in 1..5) BlePerfil.evalua(1_000_000L + k * 1_000L)
        assertEquals(0, avisos); assertEquals(BlePerfil.BALANCED, BlePerfil.modo(BlePerfil.alto(1_010_000L)))
    }

    // c4: alto() es lectura PURA: leerlo (PluginScan/BleService) no apunta actividad ni alarga la histéresis
    @Test fun altoEsLecturaPura() {
        var cola = true; BlePerfil.registra("bandeja") { cola }
        assertTrue(BlePerfil.alto(1_000_000L)); cola = false
        assertFalse(BlePerfil.alto(1_000_000L + 1_000L), "solo leyó: no hubo evalua, no hay histéresis fantasma")
    }

    // c3: UN solo aviso en cola aunque evalua() se llame mil veces estando alto
    @Test fun unSoloAvisoEnCola() {
        BlePerfil.registra("bandeja") { true }
        val cola = ArrayList<Runnable>()
        BlePerfil.programa = { _, r -> cola.add(r) }; BlePerfil.cancela = { r -> cola.remove(r) }
        for (k in 1..1000) BlePerfil.evalua(1_000_000L + k)
        assertEquals(1, cola.size)
    }

    // c1 (b1 validador): 10 flancos en 30 s → ≤ 4 arranques; nunca se para el escaneo; el modo final es el vigente al arrancar
    @Test fun diezFlancosEn30sNoPasanDelCupo() {
        var t = 1_000_000L; val arranques = ArrayList<Long>(); val pendientes = ArrayList<Pair<Long, Runnable>>()
        lateinit var r: ReinicioEscaneo
        r = ReinicioEscaneo({ now -> arranques.count { now - it < 30_000L } }, { arranques.add(t); assertTrue(arranques.count { t - it < 30_000L } <= LinkConf.SCAN_PER_30S, "ventana móvil ≤ 4 en cada arranque") },
            { ms, run -> pendientes.removeAll { true }; pendientes.add((t + ms) to run) }, { run -> pendientes.removeAll { it.second === run } }, 2_000L)
        for (k in 1..10) { t += 3_000L; r.flanco(t); pendientes.filter { it.first <= t }.also { pendientes.removeAll(it) }.forEach { it.second.run() } }
        assertTrue(arranques.count { t - it < 30_000L } <= LinkConf.SCAN_PER_30S, "≤ 4 en la ventana: ${arranques.size}")
        assertTrue(r.aplazados > 0, "los que no caben se aplazan")
        assertTrue(pendientes.size <= 1, "un solo reintento en cola")
    }

    // n2: con transferencia en curso no se reinicia (se aplaza); al acabar, arranca
    @Test fun conTransferenciaNoReiniciaYAlAcabarSi() {
        var xfer = true; var n = 0; val pend = ArrayList<Runnable>()
        val r = ReinicioEscaneo({ 0 }, { n++ }, { _, run -> pend.add(run) }, { run -> pend.remove(run) }, 2_000L, { xfer })
        r.flanco(1_000_000L); assertEquals(0, n); assertEquals(1, pend.size)
        xfer = false; pend.first().run(); assertEquals(1, n)
    }
}
