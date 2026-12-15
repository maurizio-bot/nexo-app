import com.nexo.ble.AtRestStore
import java.io.File
import java.io.IOException
import java.nio.file.Files
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.concurrent.thread
import kotlin.test.*

/**
 * S5 etapa a (prueba destructiva 3341: E-4 + P-26 + P-27 + I2, diseño 15; APROBACIONES 13-12 16:24, 16:36, 16:40, 16:45).
 *  - E-4: read() aceptaba claro aunque el cifrado estuviera activo y cualquier cifrado sin atarlo al nombre (AAD = MAGIC).
 *    Ahora: con la marca «cerrado» (fuera de archivos y preferencias: alias del AndroidKeyStore; se pone solo cuando migrate() deja
 *    0 claros) un claro que no está en `skip` NO se lee. Sin la marca se lee como hoy y se cuenta (subida desde una build sin cifrado).
 *  - P-26: lector NXE2 = "NXE2" + kid(1) + iv(12) + AES-256-GCM(subclave HKDF-SHA256 por categoría, AAD = "NXE2|nombre|kid")
 *    (Jetpack EncryptedFile/Tink: el nombre del archivo como datos asociados). Esta etapa LEE NXE2 y sigue escribiendo NXE1
 *    (dueño 16:36, «Opción 2»): escribir NXE2 y migrar es la etapa b, en otra tanda.
 *  - P-27: sin clave nada se pierde en silencio: o se niega (cifrado obligatorio → la app lo guarda en memoria y reintenta) o se
 *    guarda en claro con aviso; las dos cosas avisan.
 *  - I2: escribir → fd.sync → mover; temporal único por escritura (dos procesos no se pisan el .nxtmp); migrate() cuenta lo que
 *    queda en claro; huérfanos fuera.
 */
class AtRestE4Test {
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val dirs = mutableListOf<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-e4").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear() }
    private fun store(d: File, k: SecretKey?, cerrado: Boolean = true) = AtRestStore(d) { k }.apply {
        skip = AtRestStore.NATIVE_PLAIN; migrateOnly = { it.startsWith("nexo_") }; mustEncrypt = { true }
        book = AtRestStore.MemBook().also { if (cerrado) it.setClosed() }
    }
    private fun cat(n: String) = AtRestStore.categoria(n)

    // HKDF-SHA256 (RFC 5869) hecho aparte, para no comprobar el código con el propio código
    private fun hmac(k: ByteArray, d: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(d) }
    private fun hkdf(ikm: ByteArray, salt: ByteArray, info: ByteArray): ByteArray = hmac(hmac(salt, ikm), info + byteArrayOf(1))
    private fun nxe2(k: SecretKey, name: String, plain: String, kid: Int = 1): ByteArray {
        val iv = ByteArray(12).also { java.security.SecureRandom().nextBytes(it) }
        val sub = hkdf(k.encoded, "nexo-at-rest-v2".toByteArray(), "nexo-at-rest-v2|${cat(name)}".toByteArray())
        val ct = Cipher.getInstance("AES/GCM/NoPadding").run {
            init(Cipher.ENCRYPT_MODE, SecretKeySpec(sub, "AES"), GCMParameterSpec(128, iv)); updateAAD("NXE2|$name|$kid".toByteArray()); doFinal(plain.toByteArray())
        }
        return "NXE2".toByteArray() + byteArrayOf(kid.toByte()) + iv + ct
    }

    @Test fun e4ConLaMarcaUnClaroPlantadoNoSeLee() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write("nexo_vault_contacts.json", """[{"nx":"bueno"}]""")
        File(d, "nexo_vault_contacts.json").writeText("""[{"nx":"atacante","pk":"suya"}]""")
        assertFailsWith<IOException>("claro plantado con la marca") { s.read("nexo_vault_contacts.json") }
        // Condición 6: la lectura cerrada excluye `skip` (lo lee y escribe el nativo en claro)
        File(d, "nexo_bg_inbox.jsonl").writeText("x\n"); assertEquals("x\n", s.read("nexo_bg_inbox.jsonl"))
    }

    @Test fun e4Cond5bLaMarcaNoDependeDeLasPreferencias() {
        // Quien escribe los archivos borra «dek» de las preferencias (mustEncrypt = everEnabled pasa a falso) y planta un claro
        val d = tmp(); val k = key(); val s = store(d, k).apply { mustEncrypt = { false } }
        File(d, "nexo_vault_contacts.json").writeText("""[{"nx":"atacante"}]""")
        assertFailsWith<IOException>("marca puesta, sin dek en prefs") { s.read("nexo_vault_contacts.json") }
    }

    @Test fun e4Cond5aSubidaConClarosYUnFalloNoPierdeNadaNiPoneLaMarca() {
        // Subida desde una build sin cifrado: la clave se crea al arrancar y hay 3 claros; migrate() falla en uno
        val d = tmp(); val k = key(); val s = store(d, k, cerrado = false)
        val big = "y".repeat(300_000)
        File(d, "nexo_vault_contacts.json").writeText("contactos")
        File(d, "nexo_groups.json").writeText("grupos")
        File(d, "nexo_ratchet.json").writeText(big)
        var lecturas = 0
        s.onRead = { if (it == 65536L && ++lecturas == 2) throw IOException("E/S simulada") }
        val r = s.migrate()
        assertEquals(2, r.cifrados); assertEquals(1, r.enClaro[cat("nexo_ratchet.json")])
        assertFalse(s.book.closed(), "con un claro sin cifrar no se pone la marca")
        s.onRead = {}
        assertEquals("contactos", s.read("nexo_vault_contacts.json")); assertEquals("grupos", s.read("nexo_groups.json"))
        assertEquals(big, s.read("nexo_ratchet.json"), "el que falló se sigue leyendo")
        val r2 = s.migrate()
        assertEquals(1, r2.cifrados); assertTrue(r2.enClaro.isEmpty())
        assertTrue(s.book.closed(), "0 claros → marca")
        assertEquals(big, s.read("nexo_ratchet.json"))
    }

    @Test fun e4ConLaMarcaMigrarNoBendiceUnClaroPlantado() {
        // Hermano (COLA_3341 S5): migrateAll cifraba cualquier claro al arrancar → plantado con la app cerrada, quedaba «bendecido»
        val d = tmp(); val k = key(); val s = store(d, k)
        File(d, "nexo_vault_contacts.json").writeText("""[{"nx":"atacante"}]""")
        val r = s.migrate()
        assertEquals(0, r.cifrados)
        assertEquals(1, r.enClaro[cat("nexo_vault_contacts.json")])
        assertEquals("""[{"nx":"atacante"}]""", File(d, "nexo_vault_contacts.json").readText(), "ni se cifra ni se borra")
        assertFailsWith<IOException> { s.read("nexo_vault_contacts.json") }
    }

    @Test fun p26LeeNXE2ConSubclavePorCategoria() {
        val d = tmp(); val k = key(); val s = store(d, k)
        assertNotEquals(cat("nexo_vault_contacts.json"), cat("nexo_groups.json"))
        assertNotEquals(cat("nexo_vault_contacts.json"), cat("nexo_ratchet.json"))
        File(d, "nexo_vault_contacts.json").writeBytes(nxe2(k, "nexo_vault_contacts.json", "hola"))
        assertEquals("hola", s.read("nexo_vault_contacts.json"))
        // Con la clave de datos pelada (sin HKDF) no abre
        val iv = ByteArray(12); val raw = Cipher.getInstance("AES/GCM/NoPadding").run {
            init(Cipher.ENCRYPT_MODE, k, GCMParameterSpec(128, iv)); updateAAD("NXE2|nexo_pins.json|1".toByteArray()); doFinal("x".toByteArray()) }
        File(d, "nexo_pins.json").writeBytes("NXE2".toByteArray() + byteArrayOf(1) + iv + raw)
        assertFailsWith<IOException> { s.read("nexo_pins.json") }
    }

    @Test fun e4NXE2DeOtroArchivoNoSeAbre() {
        val d = tmp(); val k = key(); val s = store(d, k)
        File(d, "nexo_vault_contacts.json").writeBytes(nxe2(k, "nexo_groups.json", "grupos"))
        assertFailsWith<IOException>("otra categoría") { s.read("nexo_vault_contacts.json") }
        File(d, "nexo_e2e_identity.json").writeBytes(nxe2(k, "nexo_ratchet.json", "ratchet"))
        assertFailsWith<IOException>("misma categoría, otro nombre") { s.read("nexo_e2e_identity.json") }
    }

    @Test fun cond6KidDesconocidoSeRechaza() {
        val d = tmp(); val k = key(); val s = store(d, k)
        File(d, "nexo_vault_contacts.json").writeBytes(nxe2(k, "nexo_vault_contacts.json", "hola", kid = 2))
        assertFailsWith<IOException> { s.read("nexo_vault_contacts.json") }
    }

    @Test fun etapaAEscribeNXE1YLeeAmbos() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write("nexo_groups.json", "g")
        // S5 Eb (dueño 14-12 16:07 MX «que vaya ya»): ahora se escribe NXE2 (la etapa a ya lo leía)
        assertEquals("NXE2", String(File(d, "nexo_groups.json").readBytes(), 0, 4, Charsets.US_ASCII), "etapa b escribe NXE2")
        assertEquals("g", s.read("nexo_groups.json"))
        File(d, "nexo_pins.json").writeBytes(nxe2(k, "nexo_pins.json", "p"))
        assertEquals("p", s.read("nexo_pins.json"), "lo que escriba la etapa b se lee")
        // Sobrescribir un NXE2 deja NXE2 que se lee
        s.write("nexo_pins.json", "p2"); assertEquals("p2", s.read("nexo_pins.json"))
    }

    @Test fun i2DanadoSeAvisaYNoSeBorra() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val dan = mutableListOf<String>(); s.onDamaged = { dan.add(it) }
        val b = nxe2(k, "nexo_vault_contacts.json", "contactos"); b[b.size - 1] = (b[b.size - 1].toInt() xor 1).toByte()
        val f = File(d, "nexo_vault_contacts.json").apply { writeBytes(b) }
        assertFailsWith<IOException> { s.read("nexo_vault_contacts.json") }
        assertEquals(listOf("nexo_vault_contacts.json"), dan, "dañado ≠ en claro: se avisa")
        assertTrue(f.exists() && f.readBytes().contentEquals(b), "nunca se borra ni se toca")
    }

    @Test fun p27SinClaveNadaSePierdeEnSilencio() {
        val d = tmp()
        // Cifrado obligatorio y sin clave: se niega (la app lo guarda en memoria y reintenta) y avisa
        val neg = mutableListOf<String>(); val claro = mutableListOf<String>()
        val s1 = store(d, null).apply { onRefused = { neg.add(it) }; onPlain = { claro.add(it) } }
        assertFailsWith<IOException> { s1.write("nexo_vault_msgs.json", "m1") }
        assertEquals(listOf("nexo_vault_msgs.json"), neg)
        // Nunca tuvo clave (Keystore roto desde el principio): se guarda en claro para no perderlo, y avisa
        val s2 = store(d, null, cerrado = false).apply { mustEncrypt = { false }; onPlain = { claro.add(it) } }
        s2.write("nexo_vault_msgs.json", "m2")
        assertEquals("m2", s2.read("nexo_vault_msgs.json"))
        assertEquals(listOf("nexo_vault_msgs.json"), claro, "guardado en claro, con aviso")
    }

    @Test fun i2DosProcesosElUltimoGanaEntero() {
        // NetBgHome/BleSinApp abren su AtRestStore en otro proceso (otro cerrojo): antes los dos usaban el mismo «.nxtmp»
        val d = tmp(); val k = key()
        val a = store(d, k); val b = store(d, k)
        val ta = "A".repeat(400_000); val tb = "B".repeat(400_000)
        val errores = java.util.concurrent.atomic.AtomicInteger()
        val hilos = listOf(thread { repeat(30) { try { a.write("nexo_vault_msgs.json", ta) } catch (e: Exception) { errores.incrementAndGet() } } },
                           thread { repeat(30) { try { b.write("nexo_vault_msgs.json", tb) } catch (e: Exception) { errores.incrementAndGet() } } })
        hilos.forEach { it.join() }
        assertEquals(0, errores.get(), "ninguna escritura falla")
        val fin = a.read("nexo_vault_msgs.json")
        assertTrue(fin == ta || fin == tb, "entero, de uno de los dos")
        assertTrue(d.listFiles()!!.none { it.name.endsWith(".nxtmp") }, "sin temporales")
    }

    @Test fun i2SyncAntesDeMover() {
        val d = tmp(); val k = key(); val s = store(d, k, cerrado = false)
        val ev = mutableListOf<String>()
        s.trace = { ev.add(it) }
        s.write("nexo_a.json", "uno")
        assertTrue(ev.indexOf("sync:nexo_a.json") in 0 until ev.indexOf("move:nexo_a.json"), "escribir → sync → mover: $ev")
        ev.clear()
        File(d, "nexo_b.json").writeText("claro")
        s.migrate()
        assertTrue(ev.indexOf("sync:nexo_b.json") in 0 until ev.indexOf("move:nexo_b.json"), "migrar también: $ev")
    }

    @Test fun i2TemporalesHuerfanosFueraSalvoLosDeLaEscucha() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val viejo = System.currentTimeMillis() - 10 * 60_000L
        val huerfano = File(d, "nexo_vault_contacts.json.nxtmp").apply { writeText("""[{"claro":1}]"""); setLastModified(viejo) }
        val huerfano2 = File(d, "nexo_groups.json.3f9a01c2.nxtmp").apply { writeText("[]"); setLastModified(viejo) }
        val escucha = File(d, "nexo_netbg_cfg.json.nxtmp").apply { writeText("{}"); setLastModified(viejo) }
        val reciente = File(d, "nexo_pins.json.77aa00bb.nxtmp").apply { writeText("[]") }
        val r = s.migrate()
        assertFalse(huerfano.exists(), "huérfano en claro borrado")
        assertFalse(huerfano2.exists(), "huérfano con nombre único borrado")
        assertTrue(escucha.exists(), "los de la escucha sin la app (otro proceso) no se tocan")
        assertTrue(reciente.exists(), "uno recién escrito puede ser de otro proceso a mitad")
        assertEquals(2, r.huerfanos)
        assertEquals("nexo_groups.json", AtRestStore.tmpBase("nexo_groups.json.3f9a01c2.nxtmp"))
        assertEquals("nexo_netbg_blob_x.json", AtRestStore.tmpBase("nexo_netbg_blob_x.json.nxtmp"))
    }
}
