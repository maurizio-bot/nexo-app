import com.nexo.ble.CallFrontPlan
import com.nexo.ble.CallFrontPlan.Modo
import com.nexo.ble.CallFrontState
import com.nexo.ble.CallFrontState.Cambio
import com.nexo.ble.CallMiss
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// F-132: la llamada entrante a toda la pantalla, y sobre el bloqueo solo la llamada
class CallFrontTest {
    private fun src(n: String) = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/$n").readText()
    private fun modo(v: Boolean, b: Boolean, e: Boolean, s: Boolean) = CallFrontPlan.alSonar(v, b, e, s)

    @Test fun comoSaleEnCadaSitio() {
        assertEquals(Modo.NADA, modo(true, false, true, true), "dentro de Nexbeat la pone la app")
        for (s in listOf(true, false)) {
            assertEquals(Modo.SOBRE_BLOQUEO, modo(false, true, false, s), "bloqueado y apagado")
            assertEquals(Modo.SOBRE_BLOQUEO, modo(false, true, true, s), "bloqueado y encendido")
            assertEquals(Modo.SOBRE_BLOQUEO, modo(false, false, false, s), "apagado sin bloqueo")
        }
        assertEquals(Modo.ABRE, modo(false, false, true, true), "otra app o el inicio, con permiso")
        assertEquals(Modo.AVISO, modo(false, false, true, false), "sin permiso, el aviso de siempre")
    }
    @Test fun laPantallaNoSeEnciendeAntesDeQueElSistemaAbraLaLlamada() {
        assertFalse(CallFrontPlan.enciendeYa(Modo.SOBRE_BLOQUEO, completa = true, sobreOtras = false))
        assertTrue(CallFrontPlan.enciendeYa(Modo.SOBRE_BLOQUEO, completa = false, sobreOtras = false), "nadie más la enciende")
        assertTrue(CallFrontPlan.reintenta(Modo.SOBRE_BLOQUEO, visible = false, sobreOtras = true))
        assertFalse(CallFrontPlan.reintenta(Modo.SOBRE_BLOQUEO, visible = true, sobreOtras = true))
    }
    @Test fun sobreElBloqueoNuncaSeVeUnChat() {
        val s = CallFrontState()
        s.suena(true); assertTrue(s.tapada, "tapada hasta que la página ponga la llamada")
        assertEquals(Cambio.NADA, s.vista(false, true), "la página aún no la tenía: no se suelta el bloqueo"); assertTrue(s.tapada && s.armada)
        assertEquals(Cambio.NADA, s.vista(true, true)); assertFalse(s.tapada)
        assertEquals(Cambio.SUELTA, s.vista(false, true), "minimizada con el teléfono bloqueado: vuelve el bloqueo"); assertTrue(s.tapada); assertFalse(s.armada)
        s.desbloqueado(); assertFalse(s.tapada)
        s.suena(true); s.vista(true, true); s.fin(true); assertTrue(s.tapada, "al terminar tampoco asoma lo de detrás")
        s.desbloqueado(); s.suena(false); assertFalse(s.tapada, "sin bloqueo no hay nada que tapar"); s.fin(false); assertFalse(s.tapada)
        s.vista(true, false); s.ventanaNueva(); s.suena(true); assertTrue(s.tapada, "la ventana se rehízo: lo que dijo la de antes no vale")
    }
    @Test fun minimizadaDesbloqueadoYBloqueadoDespuesNoSeVeLaApp() {
        val s = CallFrontState(); s.suena(false); s.vista(true, false)
        assertEquals(Cambio.SUELTA, s.vista(false, false), "minimizada: ya no se puede ver sobre el bloqueo"); assertFalse(s.armada); assertFalse(s.tapada)
        assertEquals(Cambio.ARMA, s.vista(true, false), "de vuelta en la llamada, sí"); assertTrue(s.armada)
        s.fin(false); assertEquals(Cambio.NADA, s.vista(true, false), "una llamada que no abrió la app no la pone sobre el bloqueo"); assertFalse(s.armada)
    }
    @Test fun unaVezPorLlamadaYSinAvisosTambien() {
        assertTrue(src("PluginAlerts.kt").contains("intent.removeExtra(MsgNotifier.EXTRA_CALL_FROM)"), "volver a la app no la vuelve a armar")
        assertTrue(src("MsgNotifier.kt").contains("!avisos && !CallFront.sobreOtras(ctx)"), "sin avisos pero con permiso sobre otras, se abre igual")
    }
    @Test fun mientrasOtraSuenaNoSeSuelta() {
        val m = CallMiss(); assertFalse(m.alguna(0)); m.ring("a", "A", false, "o1", 0); m.ring("b", "B", false, "o2", 0)
        m.attended("a"); assertTrue(m.alguna(1000)); assertFalse(m.alguna(CallMiss.RING_MS), "pasado el timbre ya no cuenta")
    }
    @Test fun laVentanaSePreparaAntesDelAvisoYTelecomNoLoRepone() {
        val n = src("MsgNotifier.kt").substringAfter("fun incomingCall(").substringBefore("\n    }\n")
        assertTrue(n.indexOf("CallFront.alSonar(") in 0 until n.indexOf("postCallNotification("), "primero la ventana, luego el aviso")
        assertTrue(src("NexoConnection.kt").contains("postCallFromTelecom("), "el sistema no repone el aviso ya puesto")
        assertFalse(src("MsgNotifier.kt").substringAfter("fun postCallNotification(").substringBefore("fun cancelCallFor(").contains("wakeScreen("), "poner el aviso no enciende la pantalla")
    }
}
