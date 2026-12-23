import com.nexo.ble.Multitud
import kotlin.random.Random
import kotlin.test.*

// F-40: el modo multitud de la radio. El «aire» de estas pruebas es el cálculo de la cola (22-12): cuanta más gente anunciando, menos anuncios
// llegan; al quitar el largo alcance o espaciar, llegan más. Se alimenta lo mismo que en el teléfono: código anunciado y hora.
class MultitudTest {
    private val T0 = 900_000L * 1000 + 60_000L // 1 min después de un cambio de código
    private val az = Random(7)
    private var t = T0
    private fun cod(i: Int, epoca: Long = t / 900_000L) = "c$i.$epoca"

    /** Un aire con `n` teléfonos: cada segundo de búsqueda se oye a cada uno con probabilidad `p`. */
    private fun busca(m: Multitud, n: Int, seg: Int, p: Double = 0.7, desde: Int = 0) {
        repeat(seg) { for (i in 0 until n) if (az.nextDouble() < p) m.oido(cod(desde + i), t + i % 1000); t += 1000 }
    }

    @Test fun conPocaGenteNoCambiaNada() {
        val m = Multitud(); var avisos = 0; m.alCambiar = { _, _ -> avisos++ }
        busca(m, 100, 200)
        assertEquals(0, m.nivel); assertEquals(0, avisos); assertTrue(m.gente in 90..115, "gente=${m.gente}")
    }

    @Test fun losTresNivelesConSusUmbrales() {
        for ((n, niv) in listOf(200 to 1, 450 to 2, 1000 to 3)) {
            t = T0; val m = Multitud(); busca(m, n, 40)
            assertEquals(niv, m.nivel, "con $n (contó ${m.gente})")
        }
    }

    // Con choques se ve a pocos: 1000 teléfonos y solo se oye al 1 % por segundo (unos 130 en una ventana)
    @Test fun conElAireLlenoCuentaMasDeLosQueVe() {
        val m = Multitud(); busca(m, 1000, 40, 0.01)
        assertTrue(m.nivel >= 2, "nivel=${m.nivel} contó ${m.gente}")
    }

    @Test fun elCambioDeCodigoNoInflaLaCuenta() {
        val m = Multitud(); t = 900_000L * 1001 - 100_000L; var max = 0; m.alCambiar = { a, _ -> max = maxOf(max, a) }
        repeat(200) { busca(m, 100, 1); assertTrue(m.gente <= 125, "a ${t % 900_000} ms contó ${m.gente}") }
        assertEquals(0, max)
    }

    @Test fun bajaTras5MinDeCalmaYNoOscilaEnElBorde() {
        val m = Multitud(); var cambios = 0; m.alCambiar = { _, _ -> cambios++ }
        busca(m, 200, 40); assertEquals(1, m.nivel)
        repeat(30) { busca(m, if (it % 2 == 0) 125 else 165, 30) } // 15 min alrededor del umbral
        assertEquals(1, m.nivel); assertEquals(1, cambios, "sin oscilar")
        busca(m, 20, 200); assertEquals(1, m.nivel, "aún no pasaron 5 min")
        busca(m, 20, 200); assertEquals(0, m.nivel); assertEquals(2, cambios)
    }

    // Se va de la multitud y no oye a nadie más (o deja de buscar): vuelve solo a lo normal, sin que nadie llame
    @Test fun siDejaDeOirVuelveSoloANormal() {
        val m = Multitud(); val cola = ArrayList<Pair<Long, Runnable>>(); m.programa = { ms, r -> cola.add(ms to r) }
        busca(m, 800, 40); assertEquals(3, m.nivel); assertTrue(cola.isNotEmpty(), "queda programado")
        m.evalua(t + Multitud.BAJA_MS - 60_000); assertEquals(3, m.nivel)
        m.evalua(t + Multitud.BAJA_MS); assertEquals(0, m.nivel)
    }

    // App oculta: búsquedas de 4 s cada 30 s
    @Test fun conBusquedasCortasTambienCuenta() {
        val m = Multitud(); repeat(8) { busca(m, 400, 4); t += 26_000 }
        assertEquals(2, m.nivel, "contó ${m.gente}")
    }

    @Test fun enModoConciertoSubeAntesPeroSoloSiHayGente() {
        val m = Multitud(); m.concierto = true
        busca(m, 40, 120); assertEquals(0, m.nivel, "en casa no baja la señal")
        busca(m, 130, 20); assertEquals(1, m.nivel, "sube antes, contó ${m.gente}")
        t = T0; val normal = Multitud(); busca(normal, 130, 60); assertEquals(0, normal.nivel)
    }

    @Test fun laMemoriaTieneTope() {
        val m = Multitud(); for (i in 0 until 50_000) m.oido("x$i", t + i / 10)
        assertTrue(m.gente <= Multitud.TOPE * 4)
    }

    @Test fun comoSeAnunciaEnCadaNivel() {
        assertEquals(true to 0, Multitud.anuncio(0, false, false))
        assertEquals(false to 0, Multitud.anuncio(1, false, false))
        assertEquals(false to 500, Multitud.anuncio(2, false, false))
        assertEquals(false to 1000, Multitud.anuncio(3, false, false))
        for (n in 0..3) { assertEquals(true to 0, Multitud.anuncio(n, true, false), "me buscan"); assertEquals(true to 0, Multitud.anuncio(n, false, true), "«Agregar» abierto") }
    }
}
