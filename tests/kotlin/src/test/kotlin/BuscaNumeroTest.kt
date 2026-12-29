import com.nexo.ble.BuscaNumero
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BuscaNumeroTest {
    @Test fun loQueDaLaHoja() {
        assertEquals("+525512345678", BuscaNumero.crudo("+52 55 1234 5678"))
        assertEquals("5512345678", BuscaNumero.crudo(" (55) 1234-5678 "))
        assertEquals("+525512345678", BuscaNumero.crudo("\uFF0B52\u0665\u0665 1234 5678"))
    }
    @Test fun loQueNoEsUnNumero() { for (x in listOf(null, "", "   ", "+", "12", "hola", "1".repeat(21), "1".repeat(61))) assertNull(BuscaNumero.crudo(x)) }
}
