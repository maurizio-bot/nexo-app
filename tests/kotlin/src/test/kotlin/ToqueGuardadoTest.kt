import com.nexo.ble.FcmWakePolicy
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// F-161: el servicio manda el toque del momento con su número n y, minutos después, uno guardado que dice en g cuál fue el último toque
class ToqueGuardadoTest {
    @Test fun elGuardadoNoDespiertaDosVeces() {
        assertTrue(FcmWakePolicy.yaAtendido("1000", 1000L), "ya despertó con ese toque")
        assertTrue(FcmWakePolicy.yaAtendido("1000", 2000L), "ya despertó con uno posterior")
    }
    @Test fun anteLaDudaDespierta() {
        assertFalse(FcmWakePolicy.yaAtendido("1001", 1000L), "hubo un toque después: despierta")
        assertFalse(FcmWakePolicy.yaAtendido("1000", 0L), "nunca despertó bien")
        assertFalse(FcmWakePolicy.yaAtendido(null, 9000L), "toque del momento, o servicio de antes")
        assertFalse(FcmWakePolicy.yaAtendido("", 9000L)); assertFalse(FcmWakePolicy.yaAtendido("x", 9000L)); assertFalse(FcmWakePolicy.yaAtendido("0", 9000L)); assertFalse(FcmWakePolicy.yaAtendido("-5", 9000L))
    }
    // Con la app a la vista escucha ella, no el nativo: también cuenta, si 15 s después dice que oyó a un relé tras ese toque
    @Test fun loQueOyoLaAppCuenta() {
        assertEquals(1000L, FcmWakePolicy.oidoPorLaApp(1000L, 1000L, 0L), "lo atendió ella: el guardado no despierta")
        assertEquals(1000L, FcmWakePolicy.oidoPorLaApp(1000L, 1500L, 900L), "llegó otro después: solo cuenta hasta el suyo")
        assertEquals(2000L, FcmWakePolicy.oidoPorLaApp(1000L, 2000L, 2000L), "no retrocede")
        assertEquals(500L, FcmWakePolicy.oidoPorLaApp(3000L, 1000L, 500L), "un toque que no llegó aquí no vale")
        assertEquals(0L, FcmWakePolicy.oidoPorLaApp(0L, 1000L, 0L)); assertEquals(0L, FcmWakePolicy.oidoPorLaApp(-5L, 1000L, 0L))
    }
    // La línea del registro dice cuánto tardó Google y no es más larga que la de antes («Despierta recibido (data=1, prio=1/1)», y otra de 55)
    @Test fun lineaCorta() {
        assertEquals("Despierta recibido (tardó 0 s, prio=1/1)", FcmWakePolicy.linea(10_000L, 10_400L, false, 1, 1))
        assertEquals("Despierta recibido (tardó 180 s, guardado, prio=2/1)", FcmWakePolicy.linea(10_000L, 190_000L, true, 2, 1))
        assertEquals("Despierta recibido (prio=1/1)", FcmWakePolicy.linea(0L, 190_000L, false, 1, 1), "sin hora de envío")
    }
}
