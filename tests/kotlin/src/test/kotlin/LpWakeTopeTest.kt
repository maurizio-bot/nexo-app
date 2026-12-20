import com.nexo.ble.LpWakeTope
import kotlin.test.*

/** F1 E2b (#48): el wakelock de la pregunta `lp` tiene tope por hora móvil. */
class LpWakeTopeTest {
    @Test fun topePorHora() {
        val t = LpWakeTope()
        repeat(LpWakeTope.MAX_POR_HORA) { assertTrue(t.tomar(1000L + it * 1000L)) }
        assertFalse(t.tomar(60_000L), "la toma 31 en la misma hora no se da")
        assertTrue(t.tomar(1000L + LpWakeTope.HORA_MS), "pasada la hora de la primera, vuelve a haber hueco")
        assertFalse(t.tomar(1500L + LpWakeTope.HORA_MS))
    }
}
