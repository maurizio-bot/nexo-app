import com.nexo.ble.BlePerfil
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
        val tareas = ArrayList<Pair<Long, () -> Unit>>(); BlePerfil.programa = { ms, f -> tareas.add(ms to f) }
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
        assertTrue(BlePerfil.alto(1_000_100L)); reto = false
        assertFalse(BlePerfil.alto(1_000_100L + BlePerfil.OCIOSO_MS))
    }

    // CAMBIOS 3: app cerrada, sin cola, NET entregando con la bandeja BLE vacía → BALANCED de punta a punta (nada del NET es fuente)
    @Test fun appCerradaSinColaNetEntregandoSigueBalanced() {
        BlePerfil.registra("bandeja") { false }; BlePerfil.registra("reto") { false }; BlePerfil.registra("llamada") { false }
        var avisos = 0; BlePerfil.alCambiar { avisos++ }
        for (k in 1..5) BlePerfil.evalua(1_000_000L + k * 1_000L)
        assertEquals(0, avisos); assertEquals(BlePerfil.BALANCED, BlePerfil.modo(BlePerfil.alto(1_010_000L)))
    }
}
