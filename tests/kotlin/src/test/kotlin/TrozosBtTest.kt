import com.nexo.ble.BgInbox
import com.nexo.ble.TrozosBt
import org.json.JSONObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// F-37 (segunda lectura en frío): dos remitentes con el mismo id, un envío que crece más de lo que dijo y uno olvidado un día en memoria
class TrozosBtTest {
    private val ana = "nx11111111"; private val leo = "nx22222222"; private var t = 1_000_000L
    private val b = BgInbox(java.io.File.createTempFile("buzon", ".jsonl").apply { delete() })
    private val salio = mutableListOf<Pair<String, JSONObject>>(); private val enteros = mutableListOf<String>()
    private val tr = TrozosBt(b::addTrozos, b::trozosDe, { f, m, marca, s, x -> b.cabe(f, m, marca, s, x) }, { l, j -> salio.add(l to JSONObject(j)) },
        { l, i -> enteros.add(l + "|" + i.from) }, { _, f -> f() }, { _, _ -> }, { t })
    private fun llega(link: String, from: String, m: String, i: Int, n: Int, a: String = "a", d: String = "QUJD") = tr.llega(link,
        JSONObject().put("v", 1).put("t", "f").put("m", m).put("i", i).put("n", n).put("a", a).put("d", d).toString(),
        if (i == 0) BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, from, m, false, "image") else null, i == 0)

    @Test fun elMismoIdDeOtro_niTapaNiConfirmaElSuyo() {
        llega("aa", ana, "m1", 0, 1); assertEquals(listOf("aa|$ana"), enteros)
        llega("bb", leo, "m1", 1, 2); assertTrue(salio.none { it.first == "bb" && it.second.has("f") }, "lo de Ana no confirma lo de Leo")
        llega("bb", leo, "m1", 0, 2); assertEquals(1, enteros.size); llega("bb", leo, "m1", 1, 2)
        assertEquals(listOf("aa|$ana", "bb|$leo"), enteros); assertEquals(2, b.trozosDe("m1", leo).size)
        llega("aa", ana, "m2", 0, 3); llega("bb", leo, "m2", 0, 2); llega("bb", leo, "m2", 1, 2); llega("aa", ana, "m2", 1, 3); llega("aa", ana, "m2", 2, 3)
        assertEquals(listOf("bb|$leo", "aa|$ana"), enteros.drop(2), "los dos a la vez")
    }
    @Test fun creceMasDeLoQueDijo_noSeQuedaConElBuzon() {
        val g = "x".repeat(60_000)
        llega("aa", ana, "m1", 0, 200, d = "x"); for (i in 1 until 200) llega("aa", ana, "m1", i, 200, d = g)
        assertTrue(b.trozosDe("m1", ana).sumOf { it.length } < 200_000); assertTrue(enteros.isEmpty())
        assertTrue(b.cabe(leo, "m9", "a|2", 2_000_000, 2_000_000))
        // uno normal, con el primero algo más corto (lleva la cabecera larga), sí entra
        llega("aa", ana, "m3", 0, 40, d = "x".repeat(300)); for (i in 1 until 40) llega("aa", ana, "m3", i, 40, d = "x".repeat(400 + i))
        assertEquals(listOf("aa|$ana"), enteros); assertEquals(40, b.trozosDe("m3", ana).size)
    }
    @Test fun olvidadoEnMemoria_vuelveAMirarElDisco() {
        llega("aa", ana, "m1", 0, 3); llega("aa", ana, "m1", 1, 3); t += 25 * 3600_000L
        b.guardaVacio(); salio.clear()
        llega("aa", ana, "m1", 2, 3); assertEquals("0", salio.single().second.getString("r")); llega("aa", ana, "m1", 0, 3); llega("aa", ana, "m1", 2, 3)
        assertTrue(enteros.isEmpty(), "el 1 ya no está en disco"); llega("aa", ana, "m1", 1, 3)
        assertEquals(1, enteros.size); assertEquals(3, b.trozosDe("m1", ana).size)
    }
    // La app dice que guardó lo que se le dio (rxGuardado) con otra vez trozos llegando sin ella: lo que se quita ya no está en disco
    @Test fun laAppQuitaLoSuyoAMedias_noSeConfirmaLoQueYaNoEsta() {
        llega("aa", ana, "m1", 0, 3); llega("aa", ana, "m1", 1, 3); b.guardaTodo()
        val marca = b.da().second
        // congelada otra vez: retoma lo que hay en disco, y entonces llega el «ya lo guardé» de antes
        val otra = TrozosBt(b::addTrozos, b::trozosDe, { f, m, x, s, y -> b.cabe(f, m, x, s, y) }, { l, j -> salio.add(l to JSONObject(j)) },
            { l, i -> enteros.add(l + "|" + i.from) }, { _, f -> f() }, { _, _ -> }, { t }, b::vez)
        fun manda(i: Int) = otra.llega("aa", JSONObject().put("v", 1).put("t", "f").put("m", "m1").put("i", i).put("n", 3).put("a", "a").put("d", "QUJD").toString(),
            if (i == 0) BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, ana, "m1", false, "image") else null, i == 0)
        manda(0); b.guardado(marca); salio.clear()
        manda(2)
        assertTrue(enteros.isEmpty(), "0 y 1 ya no están en disco"); assertTrue(salio.none { it.second.has("f") })
        assertEquals("0", salio.last().second.getString("r"), "pide el primero")
        manda(0); manda(1); manda(2)
        assertEquals(1, enteros.size); assertEquals(3, b.trozosDe("m1", ana).size)
    }
    private fun BgInbox.guardaTodo() { assertEquals(2, trozosDe("m1", ana).size) }
    private fun BgInbox.guardaVacio() { drain() } // el buzón soltó lo que quedó a medias
    @Test fun laAppSabeQueIntentoEstaEntero() {
        llega("aa", ana, "m1", 0, 2); llega("aa", ana, "m1", 1, 2); llega("aa", ana, "m2", 0, 2); b.add("aa", """{"v":1}""")
        assertEquals(listOf(true, true, false, false), b.drain().map { it.entero })
        assertFalse(b.drain().any())
    }
}
