import com.nexo.ble.GwCuenta
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/** F-178: GwCuenta.kt da lo mismo que la regla de la app (src/net/gw_cuenta.js, tests/sim/gwcuentavec.js) con tests/vectores/gw_cuenta.json. */
class GwCuentaTest {
    private val v = JSONObject(File("../vectores/gw_cuenta.json").readText())

    @Test fun constantes() {
        assertEquals(v.getLong("REGALO"), GwCuenta.REGALO); assertEquals(v.getLong("FAVOR_MAX"), GwCuenta.FAVOR_MAX)
        assertEquals(v.getLong("DATOS_MES"), GwCuenta.DATOS_MES); assertEquals(v.getLong("BOLSA_DIA"), GwCuenta.BOLSA_DIA); assertEquals(v.getInt("ABIERTOS"), GwCuenta.ABIERTOS)
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos")
        assertTrue(casos.length() >= 14)
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val pasos = c.getJSONArray("pasos")
            var r = GwCuenta("")
            for (j in 0 until pasos.length()) {
                val p = pasos.getJSONArray(j); val n = c.getString("n") + " · paso $j $p"
                when (p.getString(0)) {
                    "guarda" -> r = GwCuenta(r.texto())
                    "mes" -> r.mes(p.getInt(1), p.getBoolean(2))
                    "cierra" -> r.cierra(p.getString(1))
                    "quedan" -> { val l = p.getJSONArray(1); r.quedan((0 until l.length()).map { l.getString(it) }) }
                    "presta" -> r.presta(p.getLong(1))
                    "tiene" -> assertEquals(p.getLong(1), r.tiene(), n)
                    "prestado" -> assertEquals(p.getLong(1), r.prestado(), n)
                    "usado" -> assertEquals(p.getLong(1), r.usado(), n)
                    "abre" -> assertEquals(p.getBoolean(3), r.abre(p.getString(1), p.getLong(2)), n)
                    "usa" -> assertEquals(p.getLong(3), r.usa(p.getString(1), p.getLong(2)), n)
                    "datos" -> assertEquals(p.getBoolean(2), r.datos(p.getLong(1)), n)
                    "bolsa" -> assertEquals(p.getBoolean(3), r.bolsa(p.getInt(1), p.getLong(2)), n)
                    "aviso" -> assertEquals(p.getBoolean(1), r.aviso(), n)
                    else -> fail("paso desconocido: $n")
                }
            }
        }
    }

    @Test fun guardadoRoto() {
        for (t in listOf("{", "null", "[]", "{\"g\":\"x\",\"f\":-3,\"a\":[1,[\"x\"],[2,3]]}", null)) assertEquals(GwCuenta.REGALO, GwCuenta(t).tiene(), "$t")
    }
}
