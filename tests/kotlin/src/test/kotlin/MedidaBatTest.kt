import com.nexo.ble.MedidaBat
import kotlin.test.*

// F-32 (batería en segundo plano): cuánto tiempo tiene Nexbeat tomado cada candado, la Wi-Fi y el escaneo. Reloj de mentira.
class MedidaBatTest {
    private fun ms(m: MedidaBat, k: String, t: Long) = m.foto(t)[k]?.get(0) ?: 0L
    private fun n(m: MedidaBat, k: String, t: Long) = m.foto(t)[k]?.get(1) ?: 0L

    @Test fun conPlazoSeSueltaSolo() {
        val m = MedidaBat()
        m.candado("recibir", 15_000, 1_000)
        assertEquals(4_000, ms(m, "recibir", 5_000))
        assertEquals(15_000, ms(m, "recibir", 99_000)) // el plazo de Android ya lo soltó
        assertEquals(1, n(m, "recibir", 99_000))
    }
    @Test fun renovarAlargaYNoSumaDoble() {
        val m = MedidaBat()
        m.candado("recibir", 15_000, 0); m.candado("recibir", 15_000, 10_000)
        assertEquals(25_000, ms(m, "recibir", 60_000)); assertEquals(2, n(m, "recibir", 60_000))
        m.candado("lp", 10_000, 100_000); m.candado("lp", 2_000, 101_000) // Android: el plazo nuevo reemplaza al anterior (sin contar referencias)
        assertEquals(3_000, ms(m, "lp", 200_000))
    }
    @Test fun soltarAntesDelPlazo() {
        val m = MedidaBat()
        m.candado("lp", 20_000, 0); m.suelta("lp", 100); m.suelta("lp", 5_000)
        assertEquals(100, ms(m, "lp", 60_000))
    }
    @Test fun dosCandadosALaVezCuentanUnaVezEnElTotal() {
        val m = MedidaBat()
        m.candado("recibir", 15_000, 0); m.candado("lp", 10_000, 10_000)
        assertEquals(20_000, ms(m, "candados", 60_000)); assertEquals(2, n(m, "candados", 60_000))
    }
    @Test fun sinPlazoHastaSoltarYNoEsCandado() {
        val m = MedidaBat()
        m.marca("wifi", true, 0); m.marca("wifi", true, 5_000); m.marca("wifi", false, 60_000); m.marca("wifi", false, 70_000)
        assertEquals(60_000, ms(m, "wifi", 99_000)); assertEquals(1, n(m, "wifi", 99_000)); assertEquals(0, ms(m, "candados", 99_000))
        m.marca("esc_normal", true, 100_000)
        assertEquals(50_000, ms(m, "esc_normal", 150_000)) // sigue en marcha: se ve lo que lleva
    }
}
