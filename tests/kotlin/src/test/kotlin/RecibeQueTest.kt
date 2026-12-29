import com.nexo.ble.RecibeQue
import kotlin.test.Test
import kotlin.test.assertEquals

class RecibeQueTest {
    @Test fun dice_que_desperto_y_que_se_repitio_sin_contactos_ni_contenido() {
        RecibeQue.limpia(); assertEquals("", RecibeQue.texto())
        repeat(3) { RecibeQue.despierta("BT", "{\"v\":1,\"type\":\"rq\",\"from\":\"nx1secreto\",\"c\":\"hola\"}") }
        RecibeQue.despierta("Wi-Fi", "sin forma"); RecibeQue.despierta("internet", null)
        val h = 3_600_000L; RecibeQue.repetido("wss://nos.lol", 2048, 10 * h, 15 * h); RecibeQue.repetido("wss://nos.lol/", 1024, 0L, 15 * h)
        assertEquals("despertó al recibir: BT:rq 3, Wi-Fi:? 1, internet:? 1 · repetido por relé: nos.lol 3 KB en 2, pedido desde hace 5 h", RecibeQue.texto())
        RecibeQue.limpia()
    }
}
