import com.nexo.ble.AnuncioPuesto
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** F-248: el anuncio de Android es en diferido. La radio de mentira guarda lo que de verdad queda en el aire, como el teléfono. */
class AnuncioPuestoTest {
    private class Cb(val codigo: String)
    private class Radio {
        val aire = LinkedHashSet<Cb>()
        val porAvisar = ArrayList<Cb>()
        val a: AnuncioPuesto<Cb> = AnuncioPuesto { aire.remove(it) }
        // Lo que hace BleService en startAdvertisingInternal y en su aviso
        fun pon(codigo: String): Cb { a.quita(); a.codigo = codigo; val c = Cb(codigo); a.pide(c); aire.add(c); porAvisar.add(c); return c }
        fun avisa() { val l = porAvisar.toList(); porAvisar.clear(); l.forEach { a.listo(it) } }
        fun enElAire() = aire.map { it.codigo }
    }

    // Al abrir la app: startAdvertising y setAdvertisingData llegan seguidos, antes de que Android conteste al primero
    @Test fun dosSeguidosDejanUnoSolo() {
        val r = Radio(); r.pon("Rviejo"); r.pon("Rnuevo"); r.avisa()
        assertEquals(listOf("Rnuevo"), r.enElAire())
        r.a.quita(); r.pon("Rotro"); r.avisa()
        assertEquals(listOf("Rotro"), r.enElAire(), "el de antes no se queda con su código para siempre")
    }

    // La pausa de la cámara o el apagado llegan antes del aviso: no queda ninguno en el aire
    @Test fun quitarloAntesDelAviso() {
        val r = Radio(); r.pon("Ra"); r.a.quita(); r.avisa()
        assertEquals(emptyList(), r.enElAire()); assertFalse(r.a.activo)
    }

    // El aviso (bueno o malo) de uno que ya se quitó no cambia lo que se sabe del que hay
    @Test fun elAvisoDelQuitadoNoCuenta() {
        val r = Radio(); val v = r.pon("Ra"); val n = r.pon("Rb")
        r.a.listo(v); assertFalse(r.a.activo)
        r.a.listo(n); r.a.fallo(v); assertTrue(r.a.activo)
        assertTrue(r.a.viejo("Rc")); assertFalse(r.a.viejo("Rb"))
    }

    // Android lo rechazó (p. ej. sin sitio): la alarma de vigilancia lo vuelve a intentar al cambiar el código
    @Test fun siFalloSeReintenta() {
        val r = Radio(); val c = r.pon("Ra"); r.aire.remove(c); r.a.fallo(c)
        assertFalse(r.a.activo); assertTrue(r.a.viejo("Rb"))
    }
}
