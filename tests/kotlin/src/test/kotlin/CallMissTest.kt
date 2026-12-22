import com.nexo.ble.CallMiss
import com.nexo.ble.NativeText
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

// F-67 (22-12): una llamada que nadie atiende deja «Llamada perdida»; contestada o rechazada, nunca; una vez por oferta.
class CallMissTest {
    private val a = "nxaaaaaaaa"
    private val c = "nxcccccccc"

    @Test fun cuelgaElQueLlama() {
        val m = CallMiss(); m.ring(a, "Ana", true, "cs1", 0)
        val p = assertNotNull(m.missed("NXAAAAAAAA"))
        assertEquals("Ana", p.name); assertTrue(p.video)
        assertNull(m.missed(a), "ya no suena nada")
        assertNull(m.missed(a, "Ana", true, "cs1", hidden = true), "la app, al despertar, no la repite")
    }
    @Test fun contestadaORechazadaNunca() {
        val m = CallMiss(); m.ring(a, "Ana", false, "cs1", 0); m.attended()
        assertNull(m.missed(a))
        assertNull(m.missed(a, "Ana", false, "cs1", hidden = true), "la app se entera tarde de que colgó: ya se rechazó")
        assertNull(m.expired(a, "Ana", false, "cs1", 45_000), "ni por el tiempo")
    }
    @Test fun seAcabaElTimbre() {
        val m = CallMiss(); m.ring(a, "Ana", false, "cs1", 0)
        assertNull(m.expired(a, "Ana", false, "cs1", 9_000), "quitado con el dedo a los 9 s: sigue llamando, aún no es perdida")
        assertNotNull(m.expired(a, "Ana", false, "cs1", 45_010))
        assertNull(m.missed(a), "cuelga después: no se repite")
        assertNotNull(CallMiss().expired(a, "Ana", false, "cs1", 45_010), "el proceso murió mientras sonaba: vale lo que trae el aviso")
    }
    @Test fun otraLlamadaOcupaElAviso() {
        val m = CallMiss(); m.ring(a, "Ana", false, "cs1", 0)
        assertEquals(a, m.ring(c, "Carla", false, "cs2", 5_000)?.from, "la de Ana queda perdida")
        assertNull(m.ring(c, "Carla", false, "cs3", 9_000), "la misma persona insiste: aún está llamando")
        assertNull(m.missed(a), "la que suena es de Carla")
    }
    @Test fun soloLaAppOcultaAvisaSinTimbre() {
        assertNull(CallMiss().missed(a, "Ana", false, "cs1", hidden = false), "app a la vista: ya se vio")
        assertNotNull(CallMiss().missed(a, "Ana", false, "cs1", hidden = true))
        assertNull(CallMiss().missed("", "", false, "", hidden = true))
    }
    // El cableado Android (no corre en JVM): el fin del timbre llega por el deleteIntent al receptor declarado, y sin sonido
    @Test fun cableado() {
        val k = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/MsgNotifier.kt").readText()
        assertEquals(2, Regex("setDeleteIntent\\(missPi\\)").findAll(k).count(), "los dos avisos de llamada (CallStyle y normal)")
        assertTrue(k.substringAfter("fun postMissed").substringBefore("\n    }").contains("setSilent(true)"))
        assertTrue(File("../../android/app/src/main/AndroidManifest.xml").readText().contains("com.nexo.ble.CallMissReceiver\" android:exported=\"false\""))
        assertEquals("Llamada perdida", NativeText.t("es", "call_missed"))
        assertEquals("Videollamada perdida", NativeText.t("es", "vcall_missed"))
    }
}
