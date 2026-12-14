import com.nexo.ble.AtRestStore
import com.nexo.ble.ExitReasons
import com.nexo.ble.NativeLog
import java.io.File
import java.io.IOException
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Grande 15 E3 (docs/diseños_grandes/15_i2_hermanos.md §3 y §6): los dos hermanos de I2 que quedaban (riesgo bajo, pero el mismo
 * error: escribir ENCIMA). ROJA antes del código: `ExitReasons.guardarCrash` no existía (CrashLog: temporal sin sync y, si mover
 * fallaba, `f.writeText` encima) y `NativeLog.trim` hacía `writeText` encima (un corte a mitad = registro vacío).
 *  (e3a) informe de fallos: escribir → sync → mover (gancho ioHook), con lo anterior conservado y sin temporales
 *  (e3b) si el sync falla: false y el informe anterior queda ENTERO (nunca plan B encima)
 *  (e3c) NativeLog al recortar: escribir → sync → mover; queda dentro del tope con las líneas más recientes
 *  (e3d) si mover falla al recortar: el registro queda entero (no vacío ni borrado) y sin temporales; la línea siguiente recorta
 *  (e3e) CAMBIOS 287656a: guardar un fallo o recortar el registro NO se mide (medir=false): en el hilo principal no sube
 *        `principal=` ni llama a onSync (remLog → NativeLog.add con el cerrojo / notifyListeners antes de prev = app congelada)
 */
class AtRestHermanosE3Test {
    private val dirs = ArrayList<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-g15e3").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { AtRestStore.ioHook = null; AtRestStore.hiloPrincipal = null; AtRestStore.onSync = {}; dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear() }
    private fun orden(log: List<String>, n: String) = listOf("write:$n", "sync:$n", "move:$n").map { log.indexOf(it) }

    @Test fun e3a_crashSeSincronizaYMueve() {
        val d = tmp(); val f = File(d, ExitReasons.FILE)
        assertTrue(ExitReasons.guardarCrash(f, "FALLO-1"))
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        assertTrue(ExitReasons.guardarCrash(f, "FALLO-2"))
        val o = orden(log, f.name)
        assertTrue(o.all { it >= 0 } && o[0] < o[1] && o[1] < o[2], "escribir → sync → mover: $log")
        val txt = f.readText()
        assertTrue(txt.startsWith("FALLO-2") && txt.contains("FALLO-1"))
        assertEquals(listOf(f.name), d.list()!!.toList(), "sin temporales")
    }

    @Test fun e3b_crashQueFallaNoPisa() {
        val d = tmp(); val f = File(d, ExitReasons.FILE)
        assertTrue(ExitReasons.guardarCrash(f, "FALLO-1"))
        val antes = f.readText()
        AtRestStore.ioHook = { if (it.startsWith("sync:")) throw IOException("disco") }
        assertFalse(ExitReasons.guardarCrash(f, "FALLO-2"))
        assertEquals(antes, f.readText())
        assertEquals(listOf(f.name), d.list()!!.toList(), "sin temporales")
    }

    @Test fun e3c_nativeLogRecortaConSync() {
        val d = tmp(); val f = File(d, "nexo_native.log"); val nl = NativeLog(f, 2000)
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        for (i in 0 until 60) nl.add("I", "T", "linea $i " + "x".repeat(40), 0L)
        val o = orden(log, f.name)
        assertTrue(o.all { it >= 0 } && o[0] < o[1] && o[1] < o[2], "recortar: escribir → sync → mover: $log")
        assertTrue(f.length() <= 2000 && f.readText().contains("linea 59 "))
        assertEquals(listOf(f.name), d.list()!!.toList(), "sin temporales")
    }

    @Test fun e3d_nativeLogQueNoPuedeMoverQuedaEntero() {
        val d = tmp(); val f = File(d, "nexo_native.log"); val nl = NativeLog(f, 2000)
        for (i in 0 until 30) nl.add("I", "T", "linea $i " + "x".repeat(40), 0L)
        AtRestStore.ioHook = { if (it.startsWith("move:")) throw IOException("mover") }
        for (i in 30 until 60) nl.add("I", "T", "linea $i " + "x".repeat(40), 0L)
        val t = f.readText()
        assertTrue(t.contains("linea 59 ") && t.contains("linea 30 "), "el registro queda entero")
        assertEquals(listOf(f.name), d.list()!!.toList(), "sin temporales")
        AtRestStore.ioHook = null
        nl.add("I", "T", "otra " + "x".repeat(40), 0L)
        assertTrue(f.length() <= 2000 && f.readText().contains("otra "))
    }

    @Test fun e3e_crashYRecorteNoSeMidenNiAvisan() {
        val d = tmp(); val f = File(d, ExitReasons.FILE); val nl = NativeLog(File(d, "nexo_native.log"), 2000)
        val avisos = ArrayList<String>()
        AtRestStore.hiloPrincipal = Thread.currentThread(); AtRestStore.onSync = { avisos.add(it) }
        val antes = Regex("principal=(\\d+)").find(AtRestStore.syncLinea())!!.groupValues[1]
        assertTrue(ExitReasons.guardarCrash(f, "FALLO-1"))
        for (i in 0 until 60) nl.add("I", "T", "linea $i " + "x".repeat(40), 0L)
        assertTrue(File(d, "nexo_native.log").length() <= 2000, "sí recortó")
        assertEquals(antes, Regex("principal=(\\d+)").find(AtRestStore.syncLinea())!!.groupValues[1], "principal= sin contaminar")
        assertEquals(emptyList<String>(), avisos, "sin onSync (remLog) desde el crash ni desde el recorte")
    }
}
