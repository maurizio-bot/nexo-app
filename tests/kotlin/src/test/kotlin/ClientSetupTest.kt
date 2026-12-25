import com.nexo.ble.ClientSetup
import com.nexo.ble.LinkConf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** F-133: Android hace UNA operación a la vez por enlace; si la suscripción cae mientras termina otra, la rechaza y hay que repetirla. */
class ClientSetupTest {
    /** Un enlace de Android de mentira: ocupado hasta `busyUntil`; la suscripción aceptada se contesta 50 ms después con `answers`. */
    private class Enlace(val busyUntil: Long, val answers: MutableList<Boolean> = mutableListOf(true), val sinAvisos: Boolean = false) {
        var now = 0L; var vivo = true; var suscritoAt = -1L; var asks = 0; var opened = ArrayList<Long>(); var opBusy = 0L
        private val tasks = ArrayList<Pair<Long, () -> Unit>>()
        fun later(ms: Long, f: () -> Unit) { tasks.add((now + ms) to f) }
        val setup: ClientSetup = ClientSetup(
            ask = { asks++
                if (sinAvisos) null else if (now < busyUntil || now < opBusy) false
                else { opBusy = now + 50; later(50) { val ok = if (answers.size > 1) answers.removeAt(0) else answers[0]; if (ok) suscritoAt = now; contesta(ok) }; true } },
            later = { ms, f -> later(ms, f) }, alive = { vivo }, open = { opened.add(now) })
        private fun contesta(ok: Boolean) { setup.answered(ok) }
        fun corre(hasta: Long) { while (true) { val t = tasks.filter { it.first <= hasta }.minByOrNull { it.first } ?: break; tasks.remove(t); now = t.first; t.second() }; now = hasta }
    }

    @Test fun libreALaPrimera() {
        val e = Enlace(0); e.setup.start(); e.corre(LinkConf.T_SETUP_MS)
        assertEquals(50, e.suscritoAt); assertEquals(1, e.asks); assertEquals(1, e.opened.size)
    }

    @Test fun ocupadoSeRepiteYQuedaListoAntesDelCorte() {
        // el tamaño de paquete aún no contestó a los 2 s: Android rechaza la suscripción y contesta 1 s después
        val e = Enlace(1000); e.setup.start(); e.setup.start(); e.corre(LinkConf.T_SETUP_MS - 2000)
        assertTrue(e.suscritoAt in 1000..1300, "suscrito a los ${e.suscritoAt} ms (−1 = nunca: el enlace se corta a los 6 s)")
        assertEquals(1, e.opened.size)
        assertTrue(e.opened[0] >= 1000, "se abrió la escritura antes de la suscripción: le quita el sitio")
    }

    @Test fun rechazadaPorElOtroSeRepite() {
        val e = Enlace(0, mutableListOf(false, true)); e.setup.start(); e.corre(LinkConf.T_SETUP_MS - 2000)
        assertTrue(e.suscritoAt in 0..500, "suscrito a los ${e.suscritoAt} ms"); assertEquals(1, e.opened.size)
    }

    @Test fun noMartillaNiSigueConOtroEnlace() {
        val siempreNo = Enlace(0, mutableListOf(false)); siempreNo.setup.start(); siempreNo.corre(60_000)
        assertTrue(siempreNo.asks <= 3, "${siempreNo.asks} peticiones a quien siempre dice que no")
        val ocupado = Enlace(Long.MAX_VALUE); ocupado.setup.start(); ocupado.corre(60_000)
        assertTrue(ocupado.asks <= 60, "${ocupado.asks} peticiones"); assertEquals(1, ocupado.opened.size, "lo que esperaba sale aunque no haya avisos")
        val caido = Enlace(1000); caido.setup.start(); caido.vivo = false; val n = caido.asks; caido.corre(5000)
        assertEquals(n, caido.asks); assertEquals(-1, caido.suscritoAt)
    }

    @Test fun sinAvisosSeAbreIgual() {
        val e = Enlace(0, sinAvisos = true); e.setup.start(); e.corre(5000)
        assertEquals(1, e.asks); assertEquals(1, e.opened.size)
    }
}
