import com.nexo.ble.RutaElegir
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Grande 14 E5a: el decisor único de caminos en la parte nativa (RutaElegir.kt) da EXACTAMENTE lo mismo que el de la app
 * (src/core/ruta/elegir.js) con los vectores compartidos tests/vectores/elegir.json (los mismos que usa tests/sim/elegirvectores.js).
 * Si se cambia una sin la otra, falla.
 */
class RutaElegirTest {
    private val v = JSONObject(File("../vectores/elegir.json").readText())
    private fun n(x: Any?): Any? = if (x == JSONObject.NULL) null else x

    @Test fun casos() {
        val a = v.getJSONArray("casos"); assertTrue(a.length() >= 40)
        for (i in 0 until a.length()) {
            val c = a.getJSONObject(i); val want = c.getJSONObject("esperado")
            val got = RutaElegir.elegir(c.optJSONObject("h"), c.optString("tipo", "").ifEmpty { null })
            assertTrue(want.similar(got), c.getString("nombre") + "\nesperado " + want + "\nobtenido " + got)
        }
    }
    @Test fun costoDeRed() {
        val a = v.getJSONArray("costoDeRed")
        for (i in 0 until a.length()) { val c = a.getJSONArray(i); val st = c.optJSONObject(0)
            assertTrue(c.getJSONObject(1).similar(RutaElegir.costoDeRed(st)), c.toString()) }
    }
    @Test fun wdPlan() {
        val a = v.getJSONArray("wdPlan")
        for (i in 0 until a.length()) { val c = a.getJSONArray(i)
            assertTrue(c.getJSONObject(3).similar(RutaElegir.wdPlan(c.getDouble(0), c.getDouble(1), c.getDouble(2)).toJson()), c.toString()) }
    }
    @Test fun wdContraBt() {
        val a = v.getJSONArray("wdContraBt")
        for (i in 0 until a.length()) { val c = a.getJSONArray(i)
            assertTrue(c.getJSONObject(1).similar(RutaElegir.wdContraBt(c.getJSONObject(0)).toJson()), c.toString()) }
    }
    @Test fun errorDecide() {
        val a = v.getJSONArray("errorDecide")
        for (i in 0 until a.length()) { val c = a.getJSONArray(i)
            val d = if (c.isNull(1)) null else c.getDouble(1); val now = if (c.isNull(2)) null else c.getDouble(2)
            assertEquals(n(c.get(3)), RutaElegir.errorDecide(c.optJSONObject(0), d, now), c.toString()) }
    }
    @Test fun tiempoCamino() {
        val a = v.getJSONArray("tiempoCamino")
        for (i in 0 until a.length()) { val c = a.getJSONArray(i)
            val got = RutaElegir.tiempoCamino(c.getString(0), c.getDouble(1), c.getJSONObject(2))
            val w = c.get(3)
            if (w == "Infinity") assertEquals(Double.POSITIVE_INFINITY, got, c.toString()) else assertEquals((w as Number).toDouble(), got, 1e-9, c.toString())
        }
    }
}
