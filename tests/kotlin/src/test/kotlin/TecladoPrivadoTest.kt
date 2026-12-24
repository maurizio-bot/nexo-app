import com.nexo.ble.TecladoPrivado
import kotlin.test.*

// D-3 (dueño 22-12): con «Teclado privado» puesto, el campo le pide al teclado que no aprenda (IME_FLAG_NO_PERSONALIZED_LEARNING); apagado, no
// cambia nada; y lo que ya llevaba el campo (enviar, siguiente, sin pantalla entera…) se conserva.
class TecladoPrivadoTest {
    private val noAprende = 0x1000000 // android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
    private val campo = 0x2000000 or 0x4 // IME_FLAG_NO_FULLSCREEN + IME_ACTION_SEND
    @AfterTest fun apaga() { TecladoPrivado.on = false }
    @Test fun apagadoNoCambiaNada() { assertEquals(campo, TecladoPrivado.opciones(campo)) }
    @Test fun encendidoPideNoAprender() {
        TecladoPrivado.on = true
        assertEquals(campo or noAprende, TecladoPrivado.opciones(campo))
        assertEquals(campo or noAprende, TecladoPrivado.opciones(campo or noAprende))
    }
}
