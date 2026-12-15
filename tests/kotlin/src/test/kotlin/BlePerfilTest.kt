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
}
