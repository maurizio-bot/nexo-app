import com.nexo.ble.EstRegla
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * P3 (COORDINACION_CAMINOS §5): EstRegla.kt da lo mismo que `reglaP3` de la app (tests/sim/reglap3vec.js) con los vectores comunes
 * tests/vectores/regla_p3.json. Y lo que la app le pasa del otro se olvida a los 5 min («no sé»: no cambia nada).
 */
class EstReglaTest {
    private fun est(o: JSONObject?): EstRegla.Est? = o?.let { EstRegla.Est(it.optInt("l", 0), it.optInt("L", 0), it.optInt("b", 0), it.optString("i", "") == "p") }

    @Test fun vectores() {
        val v = JSONObject(File("../vectores/regla_p3.json").readText()).getJSONArray("casos")
        assertTrue(v.length() >= 13)
        for (i in 0 until v.length()) {
            val c = v.getJSONObject(i)
            val r = EstRegla.regla(est(c.optJSONObject("mio")), est(c.optJSONObject("suyo")), c.getBoolean("netOk"), c.getBoolean("enlace"))
            assertEquals(c.getBoolean("pedirBt"), r.pedirBt, c.getString("n") + " (pedirBt)")
            assertEquals(c.getBoolean("wd"), r.wd, c.getString("n") + " (wd)")
        }
    }

    @Test fun seOlvidaALosCincoMinutos() {
        val p = EstRegla.Peers()
        p.put("NXAAAA1111", EstRegla.Est(6), 1_000L)
        assertEquals(6, p.get("nxaaaa1111", 1_000L + 60_000L)?.usados)
        assertNull(p.get("nxaaaa1111", 1_000L + EstRegla.TTL_MS + 1))
        assertNull(p.get("nxotro", 1_000L))
    }
}
