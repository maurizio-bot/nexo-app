import com.nexo.ble.AccountMove
import com.nexo.ble.AtRestStore
import com.nexo.ble.BgInbox
import com.nexo.ble.BigFile
import com.nexo.ble.BigNet
import com.nexo.ble.NetChunkSpool
import com.nexo.ble.NetForApp
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.nio.file.Files
import java.security.MessageDigest
import kotlin.random.Random
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Grande 15 E2 (docs/diseños_grandes/15_i2_hermanos.md §3–§6; APROBADO revisora 7e693ae cond. 7–8 + CONFIRMADO validador 96514a1
 * cond. 7): ROJA de lo que E1 dejó para E2. Mismo gancho `AtRestStore.ioHook` («write:/sync:/move:/syncdir:» + nombre).
 *  (iv)   BigNet.receive (`.part` reanudable): sync del `.part` ANTES de mover; mover que falla NO escribe encima del destino (hoy
 *         `copyTo(dest, true)`); un corte sincroniza lo recibido; sync por tramos; al reanudar cuenta solo lo SINCRONIZADO
 *         (`<part>.ok`), no el largo que dejó un corte de luz (puede traer basura sin escribir)
 *  (v)    AccountMove.import de un archivo grande: escribir → sync → mover; si falla, el destino viejo queda entero y sin temporal
 *  (c7v)  cond. 7 del validador: `NetForApp.add` y `BgInbox.add` hacen fsync ANTES de devolver true (con ese true sale la ✓✓);
 *         si el sync falla, devuelven false
 *  (c8)   cond. 8 de la revisora: los trozos dañados que se descartan al arrancar se cuentan en el diagnóstico (`REPOSO … danados=N`)
 */
class AtRestHermanosE2Test {
    private val dirs = ArrayList<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-g15e2").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { AtRestStore.ioHook = null; dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear() }

    private val token = "0123456789abcdef0123456789abcdef"
    private fun cabecera(len: Long, datos: ByteArray, hasta: Int = datos.size): ByteArray {
        val b = ByteArrayOutputStream()
        DataOutputStream(b).apply { writeUTF(org.json.JSONObject().put("big", 1).put("id", "msg1").put("token", token).put("len", len).toString()); write(datos, 0, hasta); flush() }
        return b.toByteArray()
    }
    private fun recibir(dest: File, datos: ByteArray, hasta: Int = datos.size) =
        BigNet.receive(ByteArrayInputStream(cabecera(datos.size.toLong(), datos, hasta)), ByteArrayOutputStream(), "msg1", token, dest, BigFile.MAX_BYTES * 2)

    @Test fun iv_partSeSincronizaAntesDeMover() {
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        val dest = BigFile.encFile(tmp(), "msg1"); val datos = Random(1).nextBytes(100_000)
        assertTrue(recibir(dest, datos))
        val s = log.lastIndexOf("sync:msg1.enc.part"); val m = log.indexOf("move:msg1.enc"); val sd = log.lastIndexOf("syncdir:${dest.parentFile.name}")
        assertTrue(s >= 0 && m > s && sd > m, "orden sync(.part) → mover → sync de la carpeta: $log")
        assertTrue(dest.readBytes().contentEquals(datos))
        assertFalse(File(dest.path + ".part").exists() || File(dest.path + ".part.ok").exists(), "sin restos tras llegar entero")
    }

    @Test fun iv_b_moverQueFallaNoEscribeEncima() {
        val dest = BigFile.encFile(tmp(), "msg1"); dest.writeText("VIEJO")
        AtRestStore.ioHook = { if (it == "move:msg1.enc") throw java.io.IOException("simulado") }
        val datos = Random(2).nextBytes(50_000)
        assertFailsWith<Exception> { recibir(dest, datos) }
        assertEquals("VIEJO", dest.readText(), "nunca se escribe encima del destino (antes copyTo)")
        assertEquals(datos.size.toLong(), BigFile.partHave(dest.parentFile, "msg1"), "lo recibido queda para reanudar")
    }

    @Test fun iv_c_corteSincronizaLoRecibido() {
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        val dest = BigFile.encFile(tmp(), "msg1"); val datos = Random(3).nextBytes(300_000)
        assertFailsWith<Exception> { recibir(dest, datos, 123_456) }
        assertTrue(log.contains("sync:msg1.enc.part"), "lo que llegó antes del corte se sincroniza: $log")
        assertEquals(123_456L, BigFile.partHave(dest.parentFile, "msg1"))
    }

    @Test fun iv_d_sincronizaPorTramos() {
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        val dest = BigFile.encFile(tmp(), "msg1"); val datos = Random(4).nextBytes(9 * 1024 * 1024 + 5)
        assertTrue(recibir(dest, datos))
        assertTrue(log.count { it == "sync:msg1.enc.part" } >= 3, "sync cada tramo (no solo al final): ${log.count { it == "sync:msg1.enc.part" }}")
    }

    @Test fun iv_e_reanudaSoloDesdeLoSincronizado() {
        val dir = tmp(); val part = File(BigFile.encFile(dir, "msg1").path + ".part")
        part.writeBytes(ByteArray(1000)); File(part.path + ".ok").writeText("600")
        assertEquals(600L, BigFile.partHave(dir, "msg1"), "tras un corte de luz el largo puede traer basura: solo cuenta lo sincronizado")
        File(part.path + ".ok").delete()
        assertEquals(1000L, BigFile.partHave(dir, "msg1"), "un .part de una build anterior (sin .ok) sigue contando entero")
    }

    @Test fun iv_f_okViejoNoCuentaBytesNuevos() {
        // cond. 9 de la revisora: intento viejo con .ok=600; uno nuevo desde 0 se corta antes de poder sincronizar nada
        val dir = tmp(); val dest = BigFile.encFile(dir, "msg1"); val part = File(dest.path + ".part")
        part.writeBytes(ByteArray(1000)); File(part.path + ".ok").writeText("600")
        AtRestStore.ioHook = { if (it == "sync:msg1.enc.part") throw java.io.IOException("simulado") }
        assertFailsWith<Exception> { recibir(dest, Random(6).nextBytes(300), 200) }
        assertEquals(0L, BigFile.partHave(dir, "msg1"), "nada de lo nuevo está sincronizado: no cuenta")
    }

    @Test fun v_accountMoveImportGrandeSincronizaYNoEscribeEncima() {
        val origen = tmp(); val bigA = File(origen, "big").apply { mkdirs() }
        val datos = Random(5).nextBytes(200_000); File(bigA, "x1.enc").writeBytes(datos)
        val paquete = ByteArrayOutputStream()
        AccountMove.export(File(origen, "vacio").apply { mkdirs() }, emptySet(), { null }, bigA, paquete)
        val bigB = File(tmp(), "big").apply { mkdirs() }
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        AccountMove.import(ByteArrayInputStream(paquete.toByteArray()), emptySet(), { _, _ -> }, bigB)
        val w = log.indexOf("write:x1.enc"); val s = log.indexOf("sync:x1.enc"); val m = log.indexOf("move:x1.enc")
        assertTrue(w >= 0 && s > w && m > s, "escribir → sync → mover: $log")
        assertTrue(File(bigB, "x1.enc").readBytes().contentEquals(datos))
        // mover que falla: el viejo entero y sin temporales
        File(bigB, "x1.enc").writeText("VIEJO")
        AtRestStore.ioHook = { if (it == "move:x1.enc") throw java.io.IOException("simulado") }
        assertFailsWith<Exception> { AccountMove.import(ByteArrayInputStream(paquete.toByteArray()), emptySet(), { _, _ -> }, bigB) }
        assertEquals("VIEJO", File(bigB, "x1.enc").readText())
        assertEquals(listOf("x1.enc"), bigB.listFiles()!!.map { it.name }, "sin temporales")
    }

    private fun ev(i: Int) = "{\"id\":\"e$i\"}"

    @Test fun c7v_netForAppAddSincronizaAntesDeTrue() {
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        val q = NetForApp(File(tmp(), NetForApp.FILE))
        assertTrue(q.add(ev(1)))
        assertTrue(log.contains("sync:${NetForApp.FILE}"), "fsync antes de la ✓✓: $log")
        AtRestStore.ioHook = { if (it == "sync:${NetForApp.FILE}") throw java.io.IOException("simulado") }
        assertFalse(q.add(ev(2)), "sin sync no se da por guardado (no sale la ✓✓)")
    }

    @Test fun c7v_bgInboxAddSincronizaAntesDeTrue() {
        val log = java.util.Collections.synchronizedList(ArrayList<String>())
        AtRestStore.ioHook = { log.add(it) }
        val box = BgInbox(File(tmp(), "bginbox.jsonl"))
        assertTrue(box.add("AA:BB", "{\"type\":\"ack\",\"msgId\":\"m1\"}"))
        assertTrue(log.contains("sync:bginbox.jsonl"), "fsync antes de devolver true: $log")
        AtRestStore.ioHook = { if (it == "sync:bginbox.jsonl") throw java.io.IOException("simulado") }
        assertFalse(box.add("AA:BB", "{\"type\":\"ack\",\"msgId\":\"m2\"}"))
    }

    @Test fun c8_trozosDanadosSeCuentanEnElDiagnostico() {
        fun danados() = Regex("danados=(\\d+)").find(AtRestStore.syncLinea())?.groupValues?.get(1)?.toInt() ?: -1
        val antes = danados()
        assertTrue(antes >= 0, "falta «danados=» en REPOSO: ${AtRestStore.syncLinea()}")
        val d = tmp(); val nx = "nxaaaa1111"; val m = "msg123abc"
        val key = MessageDigest.getInstance("SHA-256").digest("$nx|$m".toByteArray()).joinToString("") { "%02x".format(it) }.substring(0, 24)
        val td = File(d, key).apply { mkdirs() }
        File(td, "1").writeText(""); File(td, "2").writeText("")
        val fr = "{\"v\":1,\"t\":\"f\",\"m\":\"$m\",\"i\":0,\"n\":4,\"d\":\"QUJD\"}"
        NetChunkSpool(d).add(nx, NetChunkSpool.frameOf(fr)!!, "{\"id\":\"e0\"}")
        assertEquals(antes + 2, danados(), "los 2 trozos dañados descartados se cuentan")
    }
}
