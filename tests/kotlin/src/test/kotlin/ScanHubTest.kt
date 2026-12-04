import com.nexo.ble.LinkConf
import com.nexo.ble.ScanHub
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * M1c paso A: el cupo de escaneos de TODO el proceso. 4 arranques automáticos por 30 s, el 5.º solo del usuario, nunca un 6.º; tras
 * un «demasiado seguido» (6) de Android nadie arranca en 31 s; «sin soporte» (4) hasta que se enciende el Bluetooth. Lo negado se
 * cuenta para el diagnóstico.
 */
class ScanHubTest {
    @Test fun cupoDeTodoElProceso() {
        val h = ScanHub(); val t = 1_000_000L
        assertTrue(h.tryStart("app:auto", false, t))
        assertTrue(h.tryStart("oculto", false, t + 1_000))
        assertTrue(h.tryStart("sinapp", false, t + 2_000))
        assertTrue(h.tryStart("rapida", false, t + 3_000))
        assertFalse(h.tryStart("app:auto", false, t + 4_000), "el 5.º automático no cabe")
        assertTrue(h.waitMs(false, t + 4_000) > 0)
        assertEquals(0L, h.waitMs(true, t + 4_000), "al usuario aún le cabe el 5.º")
        assertTrue(h.tryStart("app:usuario", true, t + 5_000), "el 5.º es del usuario")
        assertFalse(h.tryStart("app:usuario", true, t + 6_000), "nunca un 6.º")
        val win = LinkConf.SCAN_WINDOW_MS + LinkConf.SCAN_WINDOW_SLACK_MS
        assertTrue(h.tryStart("app:auto", false, t + 1_000 + win + 2_000), "pasada la ventana vuelve a caber")
        val s = h.stats(t + 1_000 + win + 2_000)
        assertEquals(2, s["negados"]); assertEquals(5, s["max30"])
        @Suppress("UNCHECKED_CAST") assertEquals(2, (s["porQuien"] as Map<String, Int>)["app:auto"])
    }

    @Test fun fallosDeAndroid() {
        val h = ScanHub(); val t = 5_000_000L
        h.failed(6, t)
        assertFalse(h.tryStart("app:usuario", true, t + 10_000), "tras 6 ni el usuario arranca")
        assertTrue(h.tryStart("app:auto", false, t + LinkConf.SCAN_FAIL_QUOTA_MS + 1))
        h.failed(4, t + 100_000)
        assertFalse(h.tryStart("app:auto", false, t + 400_000)); assertEquals(-1L, h.waitMs(false, t + 400_000))
        h.btOn(t + 500_000)
        assertTrue(h.tryStart("app:auto", false, t + 500_001), "al encender el Bluetooth se vuelve a intentar")
    }
}
