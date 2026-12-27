import com.nexo.ble.PantallaPlan
import com.nexo.ble.PantallaPlan.Modo
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

// F-210: la pantalla a 60 Hz durante la videollamada (medida por turnos)
class PantallaPlanTest {
    private val s24 = listOf(Modo(1080, 2340, 120f), Modo(1080, 2340, 60.000004f), Modo(720, 1560, 60f), Modo(1080, 2340, 24f))
    @Test fun elExactoDeSuTamano() {
        assertEquals(60.000004f, PantallaPlan.elige(s24, s24[0], 60), "el de su lista, con sus decimales, y sin cambiar de tamaño")
        assertEquals(59.94f, PantallaPlan.elige(listOf(Modo(1, 2, 90f), Modo(1, 2, 59.94f)), Modo(1, 2, 90f), 60))
        assertNull(PantallaPlan.elige(listOf(Modo(1, 2, 120f), Modo(3, 4, 60f)), Modo(1, 2, 120f), 60), "solo en otro tamaño: no")
    }
    @Test fun siSoloVaA60NoHayQueComparar() {
        assertTrue(PantallaPlan.masRapida(s24, s24[1], 60), "en 60 ahora, pero puede más")
        assertFalse(PantallaPlan.masRapida(listOf(Modo(1, 2, 60f), Modo(3, 4, 120f)), Modo(1, 2, 60f), 60))
    }
    // El cableado Android (no corre en JVM)
    @Test fun alColgarSeSueltaSinLaPagina() {
        val d = "../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/"
        assertTrue(File(d + "PluginCalls.kt").readText().contains("if (on) act.window.addFlags(f) else { act.window.clearFlags(f); sueltaHz(act) }"))
        assertTrue(File(d + "NexoBlePlugin.kt").readText().contains("@PluginMethod fun callHz(call: PluginCall) = callHzImpl(call)"))
        assertTrue(File(d + "PluginLog.kt").readText().contains("o.put(\"hz\", hzAhora())"))
    }
}
