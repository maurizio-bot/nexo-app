import com.nexo.ble.RelayPolicy
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/** SEG-3 (07-12): el reparto de etiquetas del nativo da lo mismo que el de la app (vector común tests/vectores/reparto.json). */
class RelayPolicyRepartoTest {
    private val v = JSONObject(File("../vectores/reparto.json").readText())
    private val u = v.getJSONArray("u").let { a -> (0 until a.length()).map { a.getString(it) } }

    @Test fun huella() { assertEquals(v.getString("huella"), RelayPolicy.huellaUniverso(u)) }
    @Test fun reparto() {
        val a = v.getJSONArray("reparto")
        for (i in 0 until a.length()) {
            val c = a.getJSONArray(i); val exp = c.getJSONArray(1).let { x -> (0 until x.length()).map { x.getString(it) } }
            assertEquals(exp, RelayPolicy.reparto(c.getString(0), u), c.getString(0))
        }
    }
    @Test fun destinos() {
        val tag = "a".repeat(64) // su par: nostr.mom y nos.lol
        assertEquals(listOf("wss://nos.lol", "wss://nostr.mom"), RelayPolicy.destinosReparto(tag, u, u))
        assertEquals(listOf("wss://nos.lol"), RelayPolicy.destinosReparto(tag, u, listOf("wss://relay.damus.io", "wss://nos.lol")))
        // ninguno de su par en la lista que conozco: toda la lista (como antes, nunca se queda sin destino)
        assertEquals(listOf("wss://relay.damus.io", "wss://relay.primal.net"), RelayPolicy.destinosReparto(tag, u, listOf("wss://relay.damus.io", "wss://relay.primal.net")))
        assertEquals(u.take(2), RelayPolicy.reparto(tag, u.take(2)))
    }
}
