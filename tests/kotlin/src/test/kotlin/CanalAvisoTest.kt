import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// F-71: los avisos de mensaje no vibraban con el timbre normal: su canal se creaba sin activar la vibración
class CanalAvisoTest {
    private val src = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/MsgNotifier.kt").readText()
    private fun id(name: String) = Regex("const val $name = \"([^\"]+)\"").find(src)!!.groupValues[1]

    @Test fun losCanalesDeMensajesYSolicitudesVibran() {
        val crea = Regex("enableVibration\\(").findAll(src).map { src.substring(maxOf(0, it.range.first - 900), it.range.first) }.toList()
        assertTrue(crea.any { !it.contains("CALL_CHANNEL_ID, NativeLang") }, "el canal de mensajes activa la vibración")
    }
    // Android no deja cambiar la vibración de un canal ya creado: hace falta uno nuevo, o a quien actualiza no le cambia nada
    @Test fun elCanalEsNuevoParaQuienActualiza() {
        assertTrue(id("CHANNEL_ID") != "nexo_messages", "mensajes: canal nuevo")
        assertTrue(id("REQ_CHANNEL_ID") != "nexo_requests", "solicitudes: canal nuevo")
    }
}
