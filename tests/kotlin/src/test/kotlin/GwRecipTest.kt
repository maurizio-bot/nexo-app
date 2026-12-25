import com.nexo.ble.GwRecip
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * F-150: GwRecip.kt da lo mismo que la regla de la app (src/net/gw_recip.js, tests/sim/gwrecipvec.js) con los vectores comunes
 * tests/vectores/gw_recip.json.
 */
class GwRecipTest {
    private val v = JSONObject(File("../vectores/gw_recip.json").readText())

    @Test fun constantes() {
        assertEquals(v.getInt("FALLAS"), GwRecip.FALLAS)
        assertEquals(v.getInt("VENTANA_DIAS"), GwRecip.VENTANA_DIAS)
        assertEquals(v.getInt("SEMANAS_MAX"), GwRecip.SEMANAS_MAX)
        assertEquals(v.getInt("BYTES_DIA"), GwRecip.BYTES_DIA)
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos")
        assertTrue(casos.length() >= 22)
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val pasos = c.getJSONArray("pasos")
            var r = GwRecip("")
            for (j in 0 until pasos.length()) {
                val p = pasos.getJSONArray(j); val n = c.getString("n") + " · paso $j $p"
                when (p.getString(0)) {
                    "guarda" -> r = GwRecip(r.texto())
                    "bt" -> r.bt(p.getBoolean(1), p.getBoolean(2), p.getBoolean(3))
                    "presto" -> r.presto(p.getInt(1))
                    "falla" -> assertEquals(p.getBoolean(3), r.falla(p.getInt(1), p.getInt(2)), n)
                    "pidio" -> assertEquals(p.getBoolean(2), r.pidio(p.getInt(1)), n)
                    "abre" -> assertEquals(p.getBoolean(2), r.abre(p.getInt(1)), n)
                    "recortado" -> assertEquals(p.getBoolean(2), r.recortado(p.getInt(1)), n)
                    "queda" -> assertEquals(p.getInt(2), r.queda(p.getInt(1)), n)
                    "gasta" -> assertEquals(p.getInt(4), r.gasta(p.getInt(1), p.getString(2), p.getInt(3)), n)
                    "semanas" -> assertEquals(p.getInt(1), r.semanas(), n)
                    else -> fail("operación desconocida en los vectores: $n")
                }
            }
        }
    }

    @Test fun loGuardadoRotoEmpiezaDeCero() {
        for (t in listOf("", "{", "null", "[]", "{\"f\":\"x\",\"h\":{},\"s\":-3}")) {
            val r = GwRecip(t)
            assertFalse(r.recortado(100), t); assertEquals(0, r.semanas(), t)
        }
    }
}
