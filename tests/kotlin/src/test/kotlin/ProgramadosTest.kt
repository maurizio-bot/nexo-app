import com.nexo.ble.Programados
import org.json.JSONArray
import org.json.JSONObject
import kotlin.test.*

/** D-5: cuándo despertar y a quién avisar de un mensaje programado que la app no mandó a su hora. */
class ProgramadosTest {
    private val T = 1_800_000_000_000L; private val G = Programados.GRACIA_MS
    private fun app(vararg p: Triple<String, String, Long>) = Programados.leer(JSONArray(p.map { JSONObject().put("id", it.first).put("chat", it.second).put("name", "Ana").put("at", it.third) }))

    @Test fun `P1 solo entra lo que tiene forma`() {
        val l = app(Triple("msg1a", "NXAAAAAAAA", T), Triple("msg1a", "nxbbbbbbbb", T), Triple("msg2", "otro", T), Triple("no vale", "nxaaaaaaaa", T), Triple("msg3", "gr12345678", 0L), Triple("msg4", "gr12345678", T + 1))
        assertEquals(listOf("msg1a" to "nxaaaaaaaa", "msg4" to "gr12345678"), l.map { it.id to it.chat })
        assertTrue(Programados.leer(null).isEmpty()); assertTrue(Programados.de("{roto").isEmpty()); assertTrue(Programados.de(null).isEmpty())
    }
    @Test fun `P2 despierta con el primero, pasado el rato de la app`() {
        assertNull(Programados.despertar(emptyList()))
        assertEquals(T + G, Programados.despertar(app(Triple("b", "nxaaaaaaaa", T + 5000), Triple("a", "nxaaaaaaaa", T))))
    }
    @Test fun `P3 avisa una vez de cada uno y sigue con el siguiente`() {
        val l = app(Triple("a", "nxaaaaaaaa", T), Triple("b", "nxbbbbbbbb", T + 60_000))
        assertTrue(Programados.vencidos(l, T + G - 1).isEmpty(), "aún es de la app")
        assertEquals(listOf("a"), Programados.vencidos(l, T + G).map { it.id })
        val n = Programados.avisa(l, setOf("a"))
        assertTrue(Programados.vencidos(n, T + G).isEmpty()); assertEquals(T + 60_000 + G, Programados.despertar(n))
        assertEquals(n, Programados.de(Programados.json(n)), "guardado y leído, igual")
    }
    @Test fun `P4 la app lo vuelve a dar - no se repite el aviso, salvo que cambie la hora`() {
        val antes = Programados.avisa(app(Triple("a", "nxaaaaaaaa", T)), setOf("a"))
        assertTrue(Programados.une(antes, app(Triple("a", "nxaaaaaaaa", T))).single().avisado)
        assertFalse(Programados.une(antes, app(Triple("a", "nxaaaaaaaa", T + 1))).single().avisado)
        assertTrue(Programados.une(antes, emptyList()).isEmpty(), "mandado o borrado: fuera")
    }
}
