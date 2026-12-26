import com.nexo.ble.MedidaBuscar
import kotlin.test.*

/** F-165: lo que la medida dice de un número. El número entra y no sale: solo si hay uno y si trae país. */
class MedidaBuscarTest {
    @Test fun conPaisSoloSiEmpiezaPorMas() {
        assertEquals("elegido" to true, MedidaBuscar.numero("+52 55 1234 5678")); assertEquals("elegido" to true, MedidaBuscar.numero(" +525512345678 "))
        assertEquals("elegido" to false, MedidaBuscar.numero("55 1234 5678")); assertEquals("elegido" to false, MedidaBuscar.numero("0055 1234"))
    }
    @Test fun sinNumeroNoHayElegido() { for (n in listOf(null, "", "  ", "+", "desconocido")) assertEquals("cerrada" to false, MedidaBuscar.numero(n), "$n") }
    @Test fun elMotivoNuncaLlevaCifrasLargas() { // el texto de un error ajeno podría traer el número
        assertEquals("16", MedidaBuscar.motivo("", 16)); assertEquals("ApiException 8", MedidaBuscar.motivo("ApiException", 8))
        assertFalse(MedidaBuscar.motivo("falla +525512345678", 1).contains("5512")); assertTrue(MedidaBuscar.motivo("x".repeat(300), 1).length <= 60)
    }
}
