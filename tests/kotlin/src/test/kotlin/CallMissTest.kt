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
    private val d = "nxdddddddd"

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
        val m = CallMiss(); m.ring(a, "Ana", false, "cs1", 0); m.ring(c, "Carla", false, "cs2", 5_000)
        assertEquals(a, m.ring(d, "Dani", false, "cs4", 9_000)?.from, "la tercera ocupa el de Ana, la que lleva más tiempo: perdida")
        assertNull(m.missed(a), "la de Ana ya no suena"); assertEquals(1, m.slot(c)); assertEquals(0, m.slot(d))
    }
    @Test fun botonesDeCadaContacto() {
        assertEquals(CallMiss.botones(a), CallMiss.botones("NXAAAAAAAA")); assertTrue(CallMiss.botones(a) > 0)
        assertTrue(kotlin.math.abs(CallMiss.botones(a) - CallMiss.botones(c)) >= 4, "sin pisarse")
    }
    // F-29: dos a la vez, cada una en su aviso; lo que pasa con una no toca a la otra
    @Test fun dosALaVez() {
        val m = CallMiss(); m.ring(a, "Ana", false, "cs1", 0)
        assertNull(m.ring(c, "Carla", true, "cs2", 5_000), "la de Ana sigue sonando, no queda perdida")
        assertEquals(0, m.slot(a)); assertEquals(1, m.slot("NXCCCCCCCC"))
        assertNull(m.ring(c, "Carla", true, "cs3", 9_000), "la misma persona insiste: su mismo aviso"); assertEquals(1, m.slot(c)); assertEquals("cs3", m.offerOf(c))
        m.attended(c)
        assertEquals(-1, m.slot(c)); assertEquals("cs1", m.offerOf(a), "contestada la de Carla, la de Ana sigue")
        assertNull(m.missed(c, "Carla", true, "cs3", hidden = true)); assertEquals("Ana", m.missed(a)?.name)
        m.ring(a, "Ana", false, "cs5", 60_000); m.ring(c, "Carla", false, "cs6", 60_000)
        assertEquals("cs5", m.expired(a, "Ana", false, "cs5", 45_010)?.offer); assertEquals(1, m.slot(c))
        assertNull(m.ring(d, "Dani", false, "cs7", 61_000), "en el libre"); assertEquals(0, m.slot(d))
        m.attended(); assertEquals(-1, m.slot(c)); assertEquals(-1, m.slot(d))
        m.ring(a, "Ana", false, "cs8", 0); m.ring(c, "Carla", false, "cs9", 0)
        assertNull(m.ring(d, "Dani", false, "cs10", 46_000), "las viejas ya no sonaban: nada que dar por perdido aquí")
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
