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
import kotlin.test.*

/**
 * S5 (prueba destructiva 3341: E-4 + P-26 + I2, diseño 15). Cifrado en reposo que NO se degrada:
 *  - E-4: read() aceptaba claro aunque el cifrado estuviera activo (mustEncrypt solo al escribir) y cualquier «NXE1» sin atarlo al
 *    nombre (AAD = MAGIC): con escritura en los archivos se plantaba claro o se cambiaba un cifrado por otro y la app lo leía.
 *  - P-26: una sola clave para todo → subclave HKDF-SHA256 por categoría (Jetpack EncryptedFile/Tink: nombre como datos asociados).
 *  - I2: escribir → fd.sync → mover (AtomicFile/DataStore); migrate() cuenta lo que queda en claro y lo dañado; temporales huérfanos fuera.
 * Formato NXE2: "NXE2" + kid(1) + iv(12) + AES-256-GCM(subclave(categoría), AAD = "NXE2|nombre|kid").
 */
class AtRestE4Test {
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val dirs = mutableListOf<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-e4").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear() }
    private fun store(d: File, k: SecretKey?) = AtRestStore(d) { k }.apply {
        skip = AtRestStore.NATIVE_PLAIN; migrateOnly = { it.startsWith("nexo_") }; mustEncrypt = { true }; writeV2 = true
    }

    // HKDF-SHA256 (RFC 5869) hecho aparte, para no comprobar el código con el propio código
    private fun hmac(k: ByteArray, d: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(d) }
    private fun hkdf(ikm: ByteArray, salt: ByteArray, info: ByteArray): ByteArray = hmac(hmac(salt, ikm), info + byteArrayOf(1))

    @Test fun e4ClaroPlantadoConCifradoActivoNoSeLee() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write("nexo_vault_contacts.json", """[{"nx":"bueno"}]""")
        File(d, "nexo_vault_contacts.json").writeText("""[{"nx":"atacante","pk":"suya"}]""")
        assertFailsWith<IOException>("claro plantado con el cifrado activo") { s.read("nexo_vault_contacts.json") }
        // Contrapruebas: lo de `skip` (lo lee el nativo) sigue en claro; primera instalación (mustEncrypt falso) lee claro como antes
        File(d, "nexo_bg_inbox.jsonl").writeText("x\n"); assertEquals("x\n", s.read("nexo_bg_inbox.jsonl"))
        val s0 = AtRestStore(d) { k }.apply { mustEncrypt = { false } }
        assertEquals("""[{"nx":"atacante","pk":"suya"}]""", s0.read("nexo_vault_contacts.json"))
    }

    @Test fun e4CifradoDeOtroArchivoNoSeAbre() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write("nexo_vault_contacts.json", "contactos")
        s.write("nexo_groups.json", "grupos")
        s.write("nexo_ratchet.json", "ratchet")
        s.write("nexo_e2e_identity.json", "identidad")
        File(d, "nexo_groups.json").copyTo(File(d, "nexo_vault_contacts.json"), overwrite = true)
        assertFailsWith<IOException>("otra categoría") { s.read("nexo_vault_contacts.json") }
        File(d, "nexo_ratchet.json").copyTo(File(d, "nexo_e2e_identity.json"), overwrite = true)
        assertFailsWith<IOException>("misma categoría, otro nombre") { s.read("nexo_e2e_identity.json") }
        assertEquals("grupos", s.read("nexo_groups.json"))
        assertEquals("ratchet", s.read("nexo_ratchet.json"))
    }

    @Test fun e4MigrarNoBendiceUnClaroPlantado() {
        // Hermano (COLA_3341 S5): migrateAll cifraba cualquier claro al arrancar → plantado con la app cerrada, quedaba «bendecido»
        val d = tmp(); val k = key(); val s = store(d, k)
        File(d, "nexo_vault_contacts.json").writeText("""[{"nx":"atacante"}]""")
        val r = s.migrate()
        assertEquals(0, r.cifrados)
        assertEquals(1, r.enClaro[AtRestStore.categoria("nexo_vault_contacts.json")])
        assertEquals("""[{"nx":"atacante"}]""", File(d, "nexo_vault_contacts.json").readText(), "ni se cifra ni se borra")
        assertFailsWith<IOException> { s.read("nexo_vault_contacts.json") }
    }

    @Test fun p26FormatoNXE2ConSubclavePorCategoria() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val name = "nexo_vault_contacts.json"
        s.write(name, "hola")
        val b = File(d, name).readBytes()
        assertEquals("NXE2", String(b, 0, 4, Charsets.US_ASCII), "formato nuevo")
        val kid = b[4].toInt() and 0xff
        assertEquals(1, kid)
        val cat = AtRestStore.categoria(name)
        assertNotEquals(cat, AtRestStore.categoria("nexo_groups.json"))
        assertNotEquals(cat, AtRestStore.categoria("nexo_ratchet.json"))
        val aad = "NXE2|$name|$kid".toByteArray(Charsets.UTF_8)
        fun open(kk: ByteArray): ByteArray = Cipher.getInstance("AES/GCM/NoPadding").run {
            init(Cipher.DECRYPT_MODE, SecretKeySpec(kk, "AES"), GCMParameterSpec(128, b, 5, 12)); updateAAD(aad); doFinal(b, 17, b.size - 17)
        }
        val sub = hkdf(k.encoded, "nexo-at-rest-v2".toByteArray(), "nexo-at-rest-v2|$cat".toByteArray())
        assertEquals("hola", String(open(sub), Charsets.UTF_8))
        assertFails("la clave de datos pelada no abre") { open(k.encoded) }
    }

    @Test fun e4Nxe1SoloHastaQueSeMigra() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val legado = AtRestStore.encrypt(k, "viejo".toByteArray())
        File(d, "nexo_vault_contacts.json").writeBytes(legado)
        assertEquals("viejo", s.read("nexo_vault_contacts.json"), "lo cifrado por builds anteriores se lee")
        val r = s.migrate()
        assertEquals(1, r.cifrados, "NXE1 pasa a NXE2")
        assertEquals("NXE2", String(File(d, "nexo_vault_contacts.json").readBytes(), 0, 4, Charsets.US_ASCII))
        assertTrue(s.book.v2Done(), "marca v2")
        assertEquals("viejo", s.read("nexo_vault_contacts.json"))
        File(d, "nexo_vault_contacts.json").writeBytes(legado)
        assertFailsWith<IOException>("NXE1 plantado tras migrar") { s.read("nexo_vault_contacts.json") }
        // Con writeV2 apagado (etapa a) se sigue escribiendo NXE1 y se lee NXE2
        val sa = AtRestStore(d) { k }.apply { writeV2 = false }
        sa.write("nexo_groups.json", "g"); assertEquals("NXE1", String(File(d, "nexo_groups.json").readBytes(), 0, 4, Charsets.US_ASCII))
        s.write("nexo_pins.json", "p"); assertEquals("p", sa.read("nexo_pins.json"))
    }

    @Test fun i2FalloAMitadDejaElOriginalYSeCuenta() {
        // Primera instalación (mustEncrypt falso): lo escrito en claro se cifra al arrancar
        val d = tmp(); val k = key(); val s = store(d, k).apply { mustEncrypt = { false } }
        val big = "x".repeat(300_000)
        File(d, "nexo_vault_contacts.json").writeText(big)
        var lecturas = 0
        s.onRead = { if (++lecturas == 3) throw IOException("E/S simulada") }
        val r = s.migrate()
        assertEquals(0, r.cifrados)
        assertEquals(1, r.enClaro[AtRestStore.categoria("nexo_vault_contacts.json")], "lo que queda en claro se cuenta, no se traga")
        assertTrue(r.causas.isNotEmpty())
        s.onRead = {}
        assertEquals(big, AtRestStore(d) { k }.apply { mustEncrypt = { false } }.read("nexo_vault_contacts.json"), "original intacto")
        val r2 = s.migrate()
        assertEquals(1, r2.cifrados); assertTrue(r2.enClaro.isEmpty())
        assertEquals(big, s.read("nexo_vault_contacts.json"))
    }

    @Test fun i2SyncAntesDeMover() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val ev = mutableListOf<String>()
        s.trace = { ev.add(it) }
        s.write("nexo_a.json", "uno")
        assertTrue(ev.indexOf("sync:nexo_a.json") in 0 until ev.indexOf("move:nexo_a.json"), "escribir → sync → mover: $ev")
        ev.clear()
        File(d, "nexo_b.json").writeText("claro")
        s.mustEncrypt = { false }
        s.migrate()
        assertTrue(ev.indexOf("sync:nexo_b.json") in 0 until ev.indexOf("move:nexo_b.json"), "migrar también: $ev")
    }

    @Test fun i2TemporalesHuerfanosFueraSalvoLosDeLaEscucha() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val viejo = System.currentTimeMillis() - 10 * 60_000L
        val huerfano = File(d, "nexo_vault_contacts.json.nxtmp").apply { writeText("""[{"claro":1}]"""); setLastModified(viejo) }
        val escucha = File(d, "nexo_netbg_cfg.json.nxtmp").apply { writeText("{}"); setLastModified(viejo) }
        val reciente = File(d, "nexo_groups.json.nxtmp").apply { writeText("[]") }
        s.migrate()
        assertFalse(huerfano.exists(), "huérfano en claro borrado")
        assertTrue(escucha.exists(), "los de la escucha sin la app (otro proceso) no se tocan")
        assertTrue(reciente.exists(), "uno recién escrito puede ser de otro proceso a mitad")
    }

    @Test fun i2DanadoSeCuentaYNoSeBorra() {
        // Lo cifrado se descifra al pasar de NXE1 a NXE2: si la etiqueta GCM no cuadra es «dañado» (no «en claro») y no se borra
        val d = tmp(); val k = key(); val s = store(d, k)
        val b = AtRestStore.encrypt(k, "contactos".toByteArray()); b[b.size - 1] = (b[b.size - 1].toInt() xor 1).toByte()
        val f = File(d, "nexo_vault_contacts.json").apply { writeBytes(b) }
        val r = s.migrate()
        assertEquals(1, r.danados); assertEquals(0, r.cifrados); assertTrue(r.enClaro.isEmpty())
        assertTrue(f.exists() && f.readBytes().contentEquals(b), "nunca se borra ni se toca")
        assertFailsWith<IOException> { s.read("nexo_vault_contacts.json") }
        assertFalse(s.book.v2Done(), "con un NXE1 sin pasar no se marca v2")
    }
}
