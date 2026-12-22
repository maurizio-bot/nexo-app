import com.nexo.ble.CanalAviso
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// F-71: los avisos de mensaje no vibraban con el timbre normal: su canal se creaba sin activar la vibración
class CanalAvisoTest {
    private val src = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/MsgNotifier.kt").readText()
    private fun id(name: String) = Regex("const val $name = \"([^\"]+)\"").find(src)!!.groupValues[1]

    @Test fun losCanalesDeMensajesYSolicitudesVibran() {
        assertTrue(src.contains("ch.enableVibration(n.vibrates)"), "el canal de avisos activa la vibración")
        assertTrue(src.contains("avisoChannel(CHANNEL_ID, OLD_CHANNEL_ID"), "mensajes")
        assertTrue(src.contains("avisoChannel(REQ_CHANNEL_ID, OLD_REQ_CHANNEL_ID"), "solicitudes")
        val n = CanalAviso.nace(null); assertEquals(4, n.importance); assertTrue(n.vibrates)
    }
    // Android no deja cambiar la vibración de un canal ya creado: hace falta uno nuevo, o a quien actualiza no le cambia nada
    @Test fun elCanalEsNuevoParaQuienActualiza() {
        assertTrue(id("CHANNEL_ID") != "nexo_messages", "mensajes: canal nuevo")
        assertTrue(id("REQ_CHANNEL_ID") != "nexo_requests", "solicitudes: canal nuevo")
    }
    @Test fun loQueElUsuarioCambioPasaAlNuevo() {
        fun nace(imp: Int, son: Boolean, vib: Boolean) = CanalAviso.nace(CanalAviso.Viejo(imp, son, vib)).let { it.importance to it.vibrates }
        assertEquals(4 to true, nace(4, true, false), "sin tocar: ahora vibra")
        assertEquals(3 to true, nace(3, true, false), "suena sin ventana: igual, y vibra")
        assertEquals(0 to false, nace(0, true, false), "apagado: sigue apagado")
        assertEquals(2 to false, nace(2, true, false), "en silencio: sigue en silencio")
        assertEquals(4 to false, nace(4, false, false), "le quitó el sonido: no se le añade vibración")
        assertEquals(4 to true, nace(4, false, true), "sin sonido y con vibración puesta por él: la conserva")
    }
    @Test fun elViejoNoSeBorraConAvisosSinVer() {
        assertTrue(!CanalAviso.borraViejo(listOf("nexo_messages", "otro"), "nexo_messages"))
        assertTrue(!CanalAviso.borraViejo(null, "nexo_messages"), "no se pudo mirar la barra")
        assertTrue(CanalAviso.borraViejo(listOf("otro", null), "nexo_messages"))
    }
}
