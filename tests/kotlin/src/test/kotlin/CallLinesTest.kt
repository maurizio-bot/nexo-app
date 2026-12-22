import com.nexo.ble.CallLines
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

// F-29 (22-12): dos llamadas registradas en el sistema a la vez; cerrar una no cierra ni deja colgada a la otra.
class CallLinesTest {
    @Test fun unaPorContacto() {
        val fin = ArrayList<String>(); val l = CallLines<String> { fin.add(it) }
        l.put("NXA", "a1"); l.put("nxb", "b1")
        assertEquals("a1", l.get("nxa")); assertEquals(listOf("a1", "b1"), l.all())
        l.end("nxb"); assertEquals(listOf("b1"), fin); assertEquals("a1", l.get("nxa"), "la primera sigue registrada")
        l.put("nxa", "a2"); assertEquals(listOf("b1", "a1"), fin, "la vieja del mismo contacto se cierra, no se pierde")
        l.forget("nxa", "a1"); assertEquals("a2", l.get("nxa"), "olvidar una vieja no suelta la nueva")
        l.put("nxb", "b2"); l.end(); assertEquals(listOf("b1", "a1", "a2", "b2"), fin); assertTrue(l.all().isEmpty())
        l.end("nxa"); l.end(); assertEquals(4, fin.size)
    }
    @Test fun alCerrarseSeOlvidaSola() { // NexoConnection.closeCall llama a forget: sin bucle ni bloqueo
        lateinit var l: CallLines<String>; var n = 0
        l = CallLines { n++; l.forget("nxa", it) }
        l.put("nxa", "a1"); l.end("nxa"); assertEquals(1, n); assertNull(l.get("nxa"))
    }
    // El cableado Android (no corre en JVM)
    @Test fun cableado() {
        val d = "../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/"
        val s = File(d + "NexoConnectionService.kt").readText(); val m = File(d + "MsgNotifier.kt").readText()
        assertTrue(s.contains("lines.put(from, conn)") && s.contains("lines.put(to, conn)"))
        assertTrue(m.contains("nm.notify(from.lowercase(), CALL_NOTIF_ID, n)") && m.contains("cancel(from.lowercase(), CALL_NOTIF_ID)"), "el aviso se quita por su contacto, aunque el proceso sea otro")
        assertTrue(s.contains("if (!MsgNotifier.get(ctx).suena(from))"), "terminada antes de registrarse: no queda abierta en el sistema")
        assertEquals(2, Regex("cancelCall\\(from\\)").findAll(File(d + "NexoConnection.kt").readText()).count())
    }
}
