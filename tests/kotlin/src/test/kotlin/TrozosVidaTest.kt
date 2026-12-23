import com.nexo.ble.BgInbox
import com.nexo.ble.HiloTrozos
import com.nexo.ble.PorDueno
import com.nexo.ble.TrozosBt
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotSame
import kotlin.test.assertSame
import kotlin.test.assertTrue

// F-37 (lectura en frío): de quién es el que atiende los trozos, en qué hilo escribe y que al recoger el buzón ya no guarde nada más
class TrozosVidaTest {
    @Test fun cadaInstanciaDelPlugin_elSuyo() {
        val p = PorDueno<Any>(); val a = Any(); val b = Any()
        val deA = p.de(a) { Any() }; assertSame(deA, p.de(a) { Any() })
        val deB = p.de(b) { Any() }; assertNotSame(deA, deB, "el de la instancia vieja no atiende a la nueva")
        assertSame(deB, p.suelta()); assertNotSame(deB, p.de(b) { Any() })
    }
    @Test fun enSuHilo_enOrden_yUnFalloNoLoPara() {
        val h = HiloTrozos(); val yo = Thread.currentThread(); val orden = mutableListOf<String>(); val fin = CountDownLatch(1)
        var hilo: Thread? = null
        h.luego(60) { orden.add("b"); hilo = Thread.currentThread(); fin.countDown() }
        h.luego(0) { orden.add("a"); throw IllegalStateException("x") }
        assertTrue(fin.await(10, TimeUnit.SECONDS)); assertEquals(listOf("a", "b"), orden); assertNotSame(yo, hilo)
    }
    @Test fun alRecogerElBuzon_loQueQuedabaEnMemoria_niSeGuardaNiSeConfirma() {
        val guardado = mutableListOf<String>(); val salio = mutableListOf<String>(); val plazos = mutableListOf<() -> Unit>()
        val tr = TrozosBt({ _, _, l -> guardado.addAll(l) }, { _, _ -> emptyList() }, { _, _, _, _, _ -> true }, { _, j -> salio.add(j) }, { _, _, _, _ -> true }, { _, _ -> salio.add("fin") }, { _, f -> plazos.add(f) }, { _, _ -> }, { 1_000L })
        val o = { i: Int -> JSONObject().put("v", 1).put("t", "f").put("m", "m1").put("i", i).put("n", 3).put("d", "QUJD").toString() }
        assertTrue(tr.llega("aa", o(0), BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, "nx12345678", "m1", false, "image"), true))
        assertEquals(1, plazos.size); tr.cierra(); plazos.forEach { it() }
        assertFalse(tr.llega("aa", o(1), null, false))
        assertEquals(0, guardado.size); assertEquals(0, salio.size)
    }
}
