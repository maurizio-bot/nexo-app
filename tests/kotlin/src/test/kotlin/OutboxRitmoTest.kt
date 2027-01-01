import com.nexo.ble.NetBgBackoff
import com.nexo.ble.OutboxRitmo
import com.nexo.ble.RelayPolicy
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

    // F6 r1 (CAMBIOS 1): un disparo NO pisa la espera con jitter de un relé; solo deja en 0 la que ya venció
    @Test fun kickNoPisaElJitter() {
        assertEquals(9_000L, OutboxRitmo.retryTrasKick(9_000L, 1_000L))
        assertEquals(0L, OutboxRitmo.retryTrasKick(900L, 1_000L)); assertEquals(0L, OutboxRitmo.retryTrasKick(1_000L, 1_000L))
        // 20 disparos cada 5 s con la red moviéndose: la espera futura sigue intacta hasta vencer
        var r = 60_000L; for (k in 1..10) r = OutboxRitmo.retryTrasKick(r, k * 5_000L); assertEquals(60_000L, r)
    }

    // CAMBIOS 2 y 6 (app muerta / sin red): BT ON en modo avión no dispara; red desconocida o buena, sí
    @Test fun sinRedNoDisparaYConRedSi() {
        assertFalse(OutboxRitmo.hayRed("none")); assertTrue(OutboxRitmo.hayRed("wifi")); assertTrue(OutboxRitmo.hayRed("cell")); assertTrue(OutboxRitmo.hayRed(""))
    }

    // CAMBIOS 3: el disparo caído dentro de la ventana no se pierde: queda pendiente y sale al cerrarse
    @Test fun disparoDentroDeLaVentanaNoSePierde() {
        val a = OutboxRitmo.Antirrebote()
        assertTrue(a.deja(0L, vacia = false))          // BT encendido
        assertFalse(a.deja(1_000L, vacia = false))      // red validada 1 s después: cae en la ventana
        assertFalse(a.vencido(2_000L, vacia = false), "aún dentro de la ventana")
        assertTrue(a.vencido(OutboxRitmo.KICK_MIN_MS, vacia = false), "al cerrar la ventana sale")
        assertFalse(a.vencido(OutboxRitmo.KICK_MIN_MS + 1, vacia = false), "una sola vez")
        // pendiente pero la bandeja se vació antes: no despierta
        val b = OutboxRitmo.Antirrebote(); b.deja(0L, false); b.deja(10L, false)
        assertFalse(b.vencido(OutboxRitmo.KICK_MIN_MS, vacia = true))
    }

    // CAMBIOS 4: 5 contactos, 4 con el publish fallando: el 5.º sale en el pase; los fallidos esperan y no acaparan
    @Test fun cincoContactosCuatroFallandoNoHayHambre() {
        val f = OutboxRitmo.Fallos(); val due = (0 until 5).map { P("m$it", "c$it") }
        val p1 = OutboxRitmo.elegir(f.libres(due, 0L) { it.id }) { it.nx }
        assertEquals(4, p1.size)
        p1.forEach { f.marcar(it.id, 0L, 0.5) }          // los 4 elegidos fallan (relé cerrado o con límite)
        val p2 = OutboxRitmo.elegir(f.libres(due, 100L) { it.id }) { it.nx }
        assertEquals(listOf("m4"), p2.map { it.id }, "el quinto ya no queda sin turno")
        f.bien("m4")
        // todos en espera: igual se prueba el que antes vence, nunca queda mudo
        due.forEach { f.marcar(it.id, 200L, 0.5) }
        assertEquals(1, f.libres(due, 300L) { it.id }.size)
        // la espera vence y crece: tras 6 fallos tope de ~5·64 s
        assertTrue(f.libres(due, 10_000_000L) { it.id }.size == 5)
    }

    // F-280 (S23 29-12: «repaso ya» cada 5 s con 1 pendiente que no podía salir): con todos en espera se prueba uno, pero no en cada vuelta de 5 s. Con un
    // camino nuevo (un relé que abre, internet que vuelve), en el acto
    @Test fun loQueNoPuedeSalirNoSePruebaEnCadaVuelta() {
        val f = OutboxRitmo.Fallos(); val due = listOf(P("m1", "c0")); var n = 0
        for (t in 0L until 600_000L step 5_000L) if (f.libres(due, t) { it.id }.isNotEmpty()) { n++; f.marcar("m1", t, 0.5) }
        assertTrue(n in 5..25, "pruebas en 10 min: $n de 120 vueltas"); assertEquals(0, f.libres(due, 595_001L) { it.id }.size); f.ya(); assertEquals(1, f.libres(due, 595_002L) { it.id }.size)
    }
    // F-280: Android avisa de la red cada pocos segundos (cambia la señal del Wi-Fi). «Volvió internet» es solo la primera vez, otra red o tras perderlo
    @Test fun laSenalQueCambiaNoEsInternetQueVuelve() {
        val v = OutboxRitmo.Vuelve(); assertTrue(v.valida("7", true)); repeat(100) { assertFalse(v.valida("7", true)) }
        assertFalse(v.valida("7", false)); assertTrue(v.valida("7", true)); assertTrue(v.valida("8", true)); v.fuera(); assertTrue(v.valida("8", true))
    }

    // CAMBIOS 5: relé con límite agotado no recibe más (cabePrio) y el ítem espera; no salta en ráfaga a otro relé
    @Test fun releConLimiteNoRecibeMas() {
        assertTrue(RelayPolicy.cabePrio(0, 10, "alta")); assertFalse(RelayPolicy.cabePrio(10, 10, "alta"))
        val f = OutboxRitmo.Fallos(); f.marcar("m1", 0L, 0.0)
        assertTrue(f.libres(listOf(P("m1", "c0"), P("m2", "c1")), 1L) { it.id }.map { it.id } == listOf("m2"))
    }

    // CAMBIOS 6: la espera de cada relé usa jitter (equal jitter de NetBgBackoff.conJitter) y nunca baja de la mitad
    @Test fun esperaDeFalloUsaJitter() {
        val f = OutboxRitmo.Fallos(); val d = listOf(P("a", "x"))
        f.marcar("a", 0L, 0.0); assertTrue(f.libres(d, 5_000L) { it.id }.size == 1) // única: igual se prueba (nunca mudo)
        assertTrue(NetBgBackoff.conJitter(10_000L, 0.0) == 5_000L)
    }
}
