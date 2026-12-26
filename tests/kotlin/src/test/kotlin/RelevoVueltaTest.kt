import com.nexo.ble.RelevoVuelta
import com.nexo.ble.CallMiss
import com.nexo.ble.NetBg
import java.io.File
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
    // Lectura en frío, 1: la oferta espera 2,5 s a la app; si en ese rato el otro cuelga, ya no suena
    @Test fun laLlamadaColgadaEnLaEsperaNoSuena() {
        val m = CallMiss(); r.pide(); r.oyo { if (!m.yaColgada("NXa", "o1")) avisos++ }; m.colgo("nxa", "o1"); pasa(3_000); assertEquals(0, avisos)
        r.oyo { if (!m.yaColgada("nxa", "o2")) avisos++ }; pasa(3_000); assertEquals(1, avisos, "otra llamada suya sí suena")
    }
    // 6: contestada durante el relevo y salir: en llamada recibe la app, el teléfono no escucha a la vez; sin llamada, sigue
    @Test fun ocultarseEnLlamadaParaLaEscucha() {
        r.pide(); r.seOculta(false); pasa(60_000); assertEquals(0, paros)
        r.pide(); r.seOculta(true); assertEquals(1, paros); assertEquals(1, aApp, "y la app recoge lo último"); assertFalse(r.activo); pasa(60_000); assertEquals(1, paros)
        r.seOculta(true); assertEquals(1, paros, "sin relevo no hay nada que parar")
    }
    // 3: mientras los dos escuchan, los huecos se quedan en el teléfono; al parar pasan a la app una vez
    @Test fun losHuecosPasanAlAcabarElRelevo() {
        val u = "ws://127.0.0.1:1"; val bg = NetBg({ _, _, _, _, _, _ -> }); bg.configure("nxbbbbbbbb", listOf(u), System.currentTimeMillis() - 600_000, emptyList()); bg.start()
        try {
            val t = System.nanoTime(); while (bg.drainGapsForApp().isEmpty()) { assertTrue(System.nanoTime() - t < 20_000_000_000L, "sin hueco"); Thread.sleep(20) }
            bg.relevo = true; assertEquals(emptyMap(), bg.drainGapsForApp())
        } finally { bg.stop() }
        assertEquals(setOf(u), bg.drainGapsForApp().keys); assertEquals(emptyMap(), bg.drainGapsForApp())
    }
    // El cableado de Android (no corre en JVM)
    @Test fun cableado() {
        val d = "../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/"; fun de(f: String, ini: String) = File(d + f).readText().substringAfter(ini, "").substringBefore("\n    }")
        assertTrue(de("MsgNotifier.kt", "fun cancelCallFor(").contains("ringing.colgo(from, offerId)"), "colgar se apunta")
        val i = de("MsgNotifier.kt", "fun incomingCall("); assertTrue(i.indexOf("ringing.yaColgada(from, offerId)") in 0 until i.indexOf("ringing.ring("), "y se mira antes de sonar")
        assertTrue(de("NetBgHome.kt", "fun requestNotify(").contains("relevoOyo"), "5: una solicitud oída en el relevo")
        assertTrue(de("NexoBlePlugin.kt", "fun goBackground(").contains("relevoSeOculta()"), "6")
    }
}
