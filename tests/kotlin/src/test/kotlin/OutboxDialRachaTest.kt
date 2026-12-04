import com.nexo.ble.OutboxDial
import kotlin.test.*

// M4c (03-12): con la app dormida, el servicio espacia los reintentos a un Bluetooth malo (rachas 60 s / 3 min / 5 min; señal ≤ −92 → 60 s)
class OutboxDialRachaTest {
    private val A = "nxaaaaaaaa"; private val M = "AA:BB:CC:DD:EE:01"
    private var t = 1_000_000L
    private fun pickAt(d: OutboxDial) = d.pick(setOf(A), mapOf(A to (M to t)), 0) { false }.isNotEmpty()

    @Test fun sinRacha_cada30s() {
        val d = OutboxDial { t }
        assertTrue(pickAt(d)); t += 29_999; assertFalse(pickAt(d)); t += 1; assertTrue(pickAt(d))
    }

    @Test fun fallosSeguidos_espacian_yHablar_lo_borra() {
        val d = OutboxDial { t }
        assertTrue(pickAt(d)); d.bad(M)                                   // no llegó a abrirse
        t += 30_000; assertFalse(pickAt(d), "1 fallo: 60 s")
        t += 30_000; assertTrue(pickAt(d)); d.bad(M)
        t += 179_999; assertFalse(pickAt(d), "2 fallos: 3 min"); t += 1; assertTrue(pickAt(d)); d.bad(M)
        t += 299_999; assertFalse(pickAt(d), "3 fallos: 5 min"); t += 1; assertTrue(pickAt(d)); d.bad(M)
        assertEquals(300_000L, d.retryMs(M), "tope 5 min")
        d.good(M); assertEquals(OutboxDial.RETRY_MAC_MS, d.retryMs(M), "llegó algo por el enlace: ritmo normal")
    }

    @Test fun rachaVieja_noCuenta() {
        val d = OutboxDial { t }
        d.bad(M); d.bad(M); assertEquals(180_000L, d.retryMs(M))
        t += OutboxDial.STRIKE_RESET_MS + 1; assertEquals(OutboxDial.RETRY_MAC_MS, d.retryMs(M))
        d.bad(M); assertEquals(1, d.strikes(M), "empieza de cero")
    }

    @Test fun senalMala_almenos60s() {
        val d = OutboxDial { t }
        d.heard(M, -95); assertEquals(60_000L, d.retryMs(M))
        d.heard(M, -70); assertEquals(OutboxDial.RETRY_MAC_MS, d.retryMs(M))
        d.heard(M, -92); d.bad(M); d.bad(M); assertEquals(180_000L, d.retryMs(M), "manda la más larga")
    }
}
