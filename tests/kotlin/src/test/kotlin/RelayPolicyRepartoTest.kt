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
    // 07-12: quien recibe con la app cerrada (NetBg.pubsFor) escucha igual que la app (escuchaEn de reparto.js): vector común
    @Test fun escuchaEn() {
        val a = v.getJSONArray("escuchaEn")
        fun l(x: org.json.JSONArray) = (0 until x.length()).map { x.getString(it) }
        for (i in 0 until a.length()) {
            val c = a.getJSONArray(i); val hist = c.getJSONArray(2).let { h -> (0 until h.length()).map { l(h.getJSONArray(it)) } }
            assertEquals(c.getBoolean(4), RelayPolicy.escuchaEn(c.getString(0), u, l(c.getJSONArray(1)), hist, c.getString(3)), c.getString(5))
        }
    }
    @Test fun destinos() {
        val tag = "a".repeat(64) // su par: nostr.mom y nos.lol
        assertEquals(listOf("wss://nos.lol", "wss://nostr.mom"), RelayPolicy.destinosReparto(tag, u, u))
        assertEquals(listOf("wss://relay.damus.io", "wss://nos.lol"), RelayPolicy.destinosReparto(tag, u, listOf("wss://relay.damus.io", "wss://nos.lol")))
        // ninguno de su par en la lista que conozco: toda la lista (como antes, nunca se queda sin destino)
        assertEquals(listOf("wss://relay.damus.io", "wss://relay.primal.net"), RelayPolicy.destinosReparto(tag, u, listOf("wss://relay.damus.io", "wss://relay.primal.net")))
        assertEquals(u.take(2), RelayPolicy.reparto(tag, u.take(2)))
    }
    // 09-12: el mismo vector que la app (tests/sim/reparto.js R0d): par caído desde mi red → los suyos fuera de la lista común
    @Test fun destinosVector() {
        val a = v.getJSONArray("destinos")
        fun l(x: org.json.JSONArray) = (0 until x.length()).map { x.getString(it) }
        assertTrue(a.length() >= 5)
        for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(l(c.getJSONArray(2)), RelayPolicy.destinosReparto(c.getString(0), u, l(c.getJSONArray(1))), c.getString(3)) }
    }
}
