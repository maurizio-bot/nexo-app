import com.nexo.ble.RecibeQue
import kotlin.test.Test
import kotlin.test.assertEquals

class RecibeQueTest {
    @Test fun dice_que_desperto_y_que_se_repitio_sin_contactos_ni_contenido() {
        RecibeQue.limpia(); assertEquals("", RecibeQue.texto())
        repeat(3) { RecibeQue.despierta("BT", "{\"v\":1,\"type\":\"rq\",\"from\":\"nx1secreto\",\"c\":\"hola\"}") }
        RecibeQue.despierta("Wi-Fi", "sin forma"); RecibeQue.despierta("internet", null)
        val h = 3_600_000L; RecibeQue.repetido("wss://nos.lol", 2048, 10 * h, 15 * h); RecibeQue.repetido("wss://nos.lol/", 1024, 0L, 15 * h)
        assertEquals("despertó al recibir: BT:rq 3, Wi-Fi:? <2 KB 1, internet:? 1 · repetido por relé: nos.lol 3 KB en 2, pedido desde hace 5 h", RecibeQue.texto())
        RecibeQue.limpia()
        // F-267: la mitad salía como «?» (BT:? 159 de 270): los trozos dicen su clase con «t», y lo demás, al menos por dónde entró y su tamaño
        RecibeQue.despierta("BT", "{\"t\":\"c\",\"m\":\"msg1secreto\",\"i\":0}"); RecibeQue.despierta("BT", "{\"m\":\"msg1secreto\",\"t\":\"c\",\"type\":1}")
        RecibeQue.despierta("BT", "{\"from\":\"nx1secreto\",\"d\":\"" + "A".repeat(600) + "\",\"type\":\"sx\"}"); RecibeQue.despierta("Wi-Fi", "x".repeat(3000)); RecibeQue.despierta("BT", null, "onBinary")
        assertEquals("despertó al recibir: BT:trozo c 2, BT:sx 1, Wi-Fi:? 2-8 KB 1, BT:? onBinary 1", RecibeQue.texto())
        RecibeQue.limpia()
    }
}
