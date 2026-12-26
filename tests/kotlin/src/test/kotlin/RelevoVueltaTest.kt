import com.nexo.ble.RelevoVuelta
import kotlin.test.*

/** F-197: al volver, el nativo no suelta hasta que la app tiene un relé vivo, sin repetir avisos y sin perder uno. Reloj de la prueba. */
class RelevoVueltaTest {
    private var ahora = 0L; private val cola = ArrayList<Pair<Long, () -> Unit>>()
    private var paros = 0; private var aApp = 0; private var avisos = 0
    private val r = RelevoVuelta({ ms, f -> cola.add(ahora + ms to f) }, { paros++ }, { aApp++ })
    private fun pasa(ms: Long) { ahora += ms; val ya = cola.filter { it.first <= ahora }; cola.removeAll(ya); ya.forEach { it.second() } }

    @Test fun nadaParaHastaQueLaAppTieneRele() { r.pide(); pasa(14_000); assertEquals(0, paros); assertTrue(r.suelta()); assertEquals(1, paros); assertFalse(r.suelta()); pasa(60_000); assertEquals(1, paros) }
    @Test fun sinAvisoDeLaAppParaAlTopeYLaAppRecoge() { r.pide(); pasa(15_000); assertEquals(1, paros); assertEquals(1, aApp); assertFalse(r.activo) }
    @Test fun ocultarDeNuevoNoPara() { r.pide(); r.olvida(); pasa(60_000); assertEquals(0, paros) }
    @Test fun elTopeDeAntesNoCortaElRelevoNuevo() { r.pide(); pasa(10_000); r.olvida(); r.pide(); pasa(5_000); assertEquals(0, paros); assertTrue(r.activo); pasa(10_000); assertEquals(1, paros) }
    @Test fun loRecogidoPorLaAppNoAvisaDosVeces() { r.pide(); assertTrue(r.oyo { avisos++ }); assertEquals(1, aApp); r.recogio(); pasa(3_000); assertEquals(0, avisos) }
    @Test fun siLaAppNoLoRecogeAvisaElTelefono() { r.pide(); assertTrue(r.oyo { avisos++ }); pasa(3_000); assertEquals(1, avisos) }
    @Test fun sinRelevoAvisaQuienLlama() { assertFalse(r.oyo { avisos++ }); r.pide(); r.suelta(); assertFalse(r.oyo { avisos++ }); assertEquals(0, aApp) }
}
