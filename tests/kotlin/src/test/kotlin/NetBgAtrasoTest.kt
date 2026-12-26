import com.nexo.ble.NetBgAtraso
import com.nexo.ble.NetBgAtraso.De
import com.nexo.ble.NetBgRele
import org.json.JSONArray
import org.json.JSONObject
import kotlin.test.*

/** F-215: quién tiene el reloj atrasado y desde cuándo se pide lo suyo (NetBgAtraso). Con hora de mentira. */
class NetBgAtrasoTest {
    private val nx = "nxaaaaaaaa"; private val min = 60_000L; private val t0 = System.currentTimeMillis() / 1000 * 1000
    private fun vivo(a: NetBgAtraso, now: Long): NetBgRele = NetBgRele("wss://a.example").also { pide(a, it, now) }
    private fun pide(a: NetBgAtraso, r: NetBgRele, now: Long, desde: Long = now - 2 * min) = a.filtros(r, 1059, listOf("p1", "p2"), desde, now) { if (it == "p1") nx else "nxbbbbbbbb" }
    private fun req(s: String): Pair<String, JSONObject> = JSONArray(s).let { Pair(it.getString(1), it.getJSONObject(2)) }

    @Test fun enVivoSinLimiteYSoloUnoGuardado() {
        val f = pide(NetBgAtraso(), NetBgRele("wss://a.example"), t0).single()
        assertEquals(1, f.getInt("limit")); assertEquals(2, f.getJSONArray("#p").length()); assertEquals((t0 - 24 * 60 * min) / 1000, f.getLong("since"))
    }
    @Test fun sePideLoSuyoDesdeLoUltimoOidoYUnaVezPorCorte() {
        val a = NetBgAtraso(); val r = vivo(a, t0)
        assertNull(a.oye(r, nx, t0 - 1000, t0, 1059), "en hora")
        pide(a, r, t0 + 60 * min); val n = t0 + 60 * min
        val q = assertNotNull(a.oye(r, nx, n - 10 * min, n, 1059), "atrasado: se pide")
        val (id, f) = req(q(listOf("p1"))); assertEquals((t0 - 10 * min - 30_000) / 1000, f.getLong("since"), "cuándo se le oyó, en su reloj de ahora")
        assertNull(a.oye(r, nx, n - 10 * min + 5000, n + 5000, 1059), "ya se pidió")
        a.acaba(id); assertEquals(n - 10 * min + 5000, a.paraApp().getValue(nx).at)
        assertEquals(0L, a.paraApp().getValue(nx).lag, "visto una sola vez seguida: pudo ser el teléfono dormido")
    }
    @Test fun sabidoTrasVerloDosVecesYSeOlvidaAlPonerseEnHora() {
        val a = NetBgAtraso(); val r = vivo(a, t0)
        a.oye(r, nx, t0 - 10 * min, t0, 1059); a.oye(r, nx, t0 - 8 * min, t0 + 2 * min, 1059)
        assertEquals(10 * min, a.paraApp().getValue(nx).lag)
        val f = pide(a, r, t0 + 3 * min); assertEquals(2, f.size); assertEquals("p1", f[1].getJSONArray("#p").getString(0)); assertEquals(1, f[1].getJSONArray("#p").length())
        assertEquals((t0 + min - 10 * min - min) / 1000, f[1].getLong("since"))
        a.oye(r, nx, t0 + 4 * min, t0 + 4 * min, 1059); assertEquals(1, pide(a, r, t0 + 5 * min).size, "ya va en hora")
    }
    @Test fun loGuardadoNoCuentaComoAtrasado() {
        val a = NetBgAtraso(); val r = NetBgRele("wss://a.example"); r.debe(t0 - 60 * min); assertNull(a.oye(r, nx, t0 - 10 * min, t0, 1059)); assertTrue(a.paraApp().isEmpty())
    }
    @Test fun loQueSePasaALaApp() {
        val m = mapOf(nx to De(t0 - 10 * min, 10 * min, t0)); val x = NetBgAtraso.lee(NetBgAtraso.json(m)).getValue(nx)
        assertEquals(listOf(t0 - 10 * min, 10 * min, t0), listOf(x.at, x.lag, x.vez))
        val a = NetBgAtraso(); a.deLaApp(m); a.deLaApp(mapOf(nx to De(t0, 0L, t0 - min))); assertEquals(10 * min, a.paraApp().getValue(nx).lag, "manda lo más reciente")
        assertTrue(NetBgAtraso.lee(JSONObject("{\"$nx\":\"x\",\"b\":[0]}")).isEmpty())
    }
}
