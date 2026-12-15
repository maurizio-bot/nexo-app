import com.nexo.ble.NetBgBackoff
import com.nexo.ble.OutboxRitmo
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// F6 r1 (dueño 15-12 13:03, gravedad alta): lo pendiente sale solo con la app cerrada, poco a poco, en cuanto hay camino.
// Antes: un solo pase sacaba TODA la bandeja de golpe (ráfaga que satura relés) y solo despertaba la alarma inexacta (~9 min).
class OutboxRitmoTest {
    private data class P(val id: String, val nx: String)

    @Test fun cincuentaAcumuladosSalenPocoAPocoSinDuplicados() {
        val due = (0 until 50).map { P("m$it", "c${it % 3}") }
        val pase = OutboxRitmo.elegir(due) { it.nx }
        assertTrue(pase.size <= OutboxRitmo.TOPE_PASE, "por pase: ${pase.size}")
        assertEquals(pase.size, pase.map { it.id }.toSet().size)
        // reparto justo: cada contacto con pendientes sale en el primer pase y, dentro de cada uno, en orden de llegada (FIFO)
        assertEquals(setOf("c0", "c1", "c2"), pase.map { it.nx }.toSet())
        assertEquals("m0", pase.first { it.nx == "c0" }.id)
        // vaciar la bandeja entera: cada id una sola vez
        val quedan = due.toMutableList(); val salieron = ArrayList<String>()
        while (quedan.isNotEmpty()) { val p = OutboxRitmo.elegir(quedan) { it.nx }; assertTrue(p.isNotEmpty()); salieron += p.map { it.id }; quedan.removeAll(p) }
        assertEquals(50, salieron.size); assertEquals(50, salieron.toSet().size)
    }

    @Test fun disparosConAntirreboteYNadaConBandejaVacia() {
        val a = OutboxRitmo.Antirrebote()
        assertFalse(a.deja(1_000L, vacia = true), "bandeja vacía: no despierta")
        assertTrue(a.deja(1_000L, vacia = false))
        // red validada + BT encendido + par visto en el mismo segundo: un solo repaso
        assertFalse(a.deja(1_500L, vacia = false)); assertFalse(a.deja(5_999L, vacia = false))
        assertTrue(a.deja(1_000L + OutboxRitmo.KICK_MIN_MS, vacia = false))
    }

    @Test fun reintentoDeReleConJitterSinRafaga() {
        val base = NetBgBackoff.retryDelayMs(3)
        val w = listOf(0.0, 0.3, 0.7, 0.999).map { NetBgBackoff.conJitter(base, it) }
        w.forEach { assertTrue(it in base / 2..base, "espera $it fuera de [${base / 2}, $base]") }
        assertEquals(w.size, w.toSet().size, "dos teléfonos con el mismo fallo no reintentan a la vez")
    }
}
