import com.nexo.ble.BgInbox
import com.nexo.ble.TrozosBt
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// F-37 (lectura en frío, 6 y 7): el sitio del buzón se mira antes de empezar, por remitente, y lo que quedó a medias no lo ocupa para siempre
class BuzonTrozosTest {
    private val ana = "nx11111111"; private val leo = "nx22222222"
    private val f = File.createTempFile("buzon", ".jsonl").apply { delete() }; private val b = BgInbox(f)
    private fun tr(m: String, i: Int, n: Int, a: String = "a", d: String = "QUJD") = JSONObject().put("v", 1).put("t", "f").put("m", m).put("i", i).put("n", n).put("a", a).put("d", d).toString()
    private val gordo = "x".repeat(60_000)
    private fun llena(from: String, m: String, trozos: Int, n: Int) = assertTrue(b.addTrozos("aa", from, List(trozos) { tr(m, it, n, d = gordo) }))
    private fun sale() = b.drain().map { JSONObject(it.json) }.map { it.getString("m") + it.optString("a") + it.getInt("i") }

    @Test fun cadaRemitente_suParte_yElBuzonEntero() {
        llena(ana, "m1", 80, 81) // 4,8 M
        assertFalse(b.cabe(ana, "m2", "nuevo", 2_000_000, 2_000_000), "Ana ya ocupa lo suyo"); assertTrue(b.cabe(leo, "m3", "nuevo", 2_000_000, 2_000_000), "a Leo no le quita el sitio")
        assertFalse(b.cabe(leo, "m3", "nuevo", 2_000_000, 4_000_000), "cuenta lo que falta por llegar de los que ya empezaron")
        assertFalse(b.cabe(leo, "m3", "nuevo", TrozosBt.MAX_REMITENTE + 1, TrozosBt.MAX_REMITENTE + 1))
    }
    @Test fun loQueQuedoAMedias_caduca_yElIntentoAnteriorDejaSitio_sinMoverLaCuenta() {
        llena(ana, "viejo", 80, 81); assertTrue(b.add("aa", """{"m":"texto","i":0}""")); val n = b.size()
        assertTrue(b.cabe(ana, "viejo", "nuevo", 5_000_000, 5_000_000), "el mismo envío, otro intento: lo de antes ya no sirve")
        assertEquals(n, b.size(), "las líneas se cuentan igual: es la marca de lo entregado"); assertTrue(f.length() < 10_000)
        assertEquals(listOf("texto0"), sale())
        llena(ana, "m1", 80, 81); assertFalse(b.cabe(ana, "m2", "nuevo", 3_000_000, 3_000_000))
        assertTrue(b.cabe(ana, "m2", "nuevo", 3_000_000, 3_000_000, System.currentTimeMillis() + 25 * 3600_000L), "un día sin nada nuevo")
    }
    @Test fun loEntero_noCaduca() {
        llena(ana, "m1", 80, 80); assertFalse(b.cabe(ana, "m1", "nuevo", 3_000_000, 3_000_000, System.currentTimeMillis() + 99 * 3600_000L)); assertEquals(80, b.drain().size)
    }
    @Test fun elMismoIdDeOtro_noTapaElSuyo() {
        b.addTrozos("aa", ana, listOf(tr("m1", 0, 2, "v"), tr("m1", 1, 2, "v"))); b.addTrozos("bb", leo, listOf(tr("m1", 0, 1, "z")))
        assertEquals(1, b.trozosDe("m1", leo).size); assertEquals(listOf("m1v0", "m1v1", "m1z0"), sale())
        b.addTrozos("aa", ana, listOf(tr("m1", 0, 3, "v"))); b.addTrozos("aa", ana, listOf(tr("m1", 0, 3, "w"), tr("m1", 1, 3, "w")))
        assertEquals(listOf("m1w0", "m1w1"), sale(), "ninguno entero: el último")
    }
}
