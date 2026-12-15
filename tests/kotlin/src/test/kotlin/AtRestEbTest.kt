import com.nexo.ble.AtRestStore
import java.io.File
import java.io.IOException
import java.nio.file.Files
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import kotlin.test.*

/**
 * S5 Eb (diseño de A 14-12 21:42; CONFIRMADO del validador 21:55 con e1–e4, APROBADO de la revisora 22:12; dueño 16:07 MX «que vaya ya»):
 * se ESCRIBE NXE2 (subclave HKDF por categoría, AAD «NXE2|nombre|kid») y migrate() pasa los NXE1 a NXE2, verificado antes de
 * reemplazar (tmp + fsync + rename + fsync del DIRECTORIO, e1) y con espacio libre comprobado. Con 0 NXE1 se pone la marca «v2»
 * (fuera de los archivos, como «cerrado»); desde ahí un NXE1 es una vuelta atrás plantada: no se lee. Un NXE1 que no abre va a
 * cuarentena tras N arranques (e2) y no bloquea la marca para siempre. Un .nxe2 con bytes quitados o movidos no abre (e3: un solo
 * GCM sobre todo el archivo, sin trozos que reordenar).
 */
class AtRestEbTest {
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val dirs = mutableListOf<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-eb").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear() }
    private fun store(d: File, k: SecretKey?, book: AtRestStore.Book = AtRestStore.MemBook().also { it.setClosed() }) = AtRestStore(d) { k }.apply {
        skip = AtRestStore.NATIVE_PLAIN; migrateOnly = { it.startsWith("nexo_") }; mustEncrypt = { true }; this.book = book
    }
    private fun magic(f: File) = String(f.readBytes(), 0, 4, Charsets.US_ASCII)

    @Test fun ebEscribeNXE2() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write("nexo_groups.json", "g")
        assertEquals("NXE2", magic(File(d, "nexo_groups.json")))
        assertEquals("g", s.read("nexo_groups.json"))
    }

    @Test fun ebMigraNXE1aNXE2YPoneLaMarcaV2() {
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, k, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        File(d, "nexo_vault_contacts.json").writeBytes(AtRestStore.encrypt(k, "c".toByteArray()))
        val trazas = mutableListOf<String>(); s.trace = { trazas.add(it) }
        assertFalse(book.v2())
        val r = s.migrate()
        assertEquals("NXE2", magic(File(d, "nexo_pins.json"))); assertEquals("NXE2", magic(File(d, "nexo_vault_contacts.json")))
        assertEquals("p", s.read("nexo_pins.json")); assertEquals("c", s.read("nexo_vault_contacts.json"))
        assertTrue(book.v2(), "0 NXE1 → marca v2"); assertTrue(r.v2)
        // e1: tras cada rename de la migración, fsync del directorio
        val i = trazas.indexOf("move:nexo_pins.json"); assertTrue(i >= 0 && trazas.drop(i + 1).firstOrNull() == "syncdir", "e1: $trazas")
        assertTrue(r.linea().contains("v2=1"), r.linea())
    }

    @Test fun ebConLaMarcaV2UnNXE1PlantadoNoSeLee() {
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed(); it.setV2() }; val s = store(d, k, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "viejo".toByteArray()))
        assertFailsWith<IOException> { s.read("nexo_pins.json") }
        // y migrate no lo «bendice» pasándolo a NXE2
        s.migrate(); assertEquals("NXE1", magic(File(d, "nexo_pins.json")))
    }

    @Test fun ebSinLaMarcaV2NXE1SeLeeAun() {
        val d = tmp(); val k = key(); val s = store(d, k)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        assertEquals("p", s.read("nexo_pins.json"))
    }

    @Test fun e2NXE1QueNoAbreVaACuarentenaYNoBloqueaLaMarca() {
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, k, book)
        val b = AtRestStore.encrypt(k, "x".toByteArray()); b[b.size - 1] = (b[b.size - 1].toInt() xor 1).toByte()
        File(d, "nexo_groups.json").writeBytes(b)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        repeat(AtRestStore.CUARENTENA_TRAS - 1) { s.migrate(); assertFalse(book.v2(), "un NXE1 pendiente impide la marca (intento ${it + 1})") }
        assertTrue(File(d, "nexo_groups.json").exists(), "antes de N arranques no se mueve")
        val r = s.migrate()
        assertFalse(File(d, "nexo_groups.json").exists(), "a cuarentena")
        assertTrue(d.listFiles()!!.any { it.name.startsWith("nexo_groups.json") && it.name.endsWith(AtRestStore.CUARENTENA) }, "renombrado, no borrado")
        assertTrue(r.cuarentena >= 1, "registrado"); assertTrue(book.v2(), "la basura no deja la bajada abierta sin fin")
        assertEquals("p", s.read("nexo_pins.json"))
        // la cuarentena no se vuelve a migrar ni cuenta
        val r2 = s.migrate(); assertEquals(0, r2.cifrados)
    }

    @Test fun e3GrandeV2ConBytesQuitadosOMovidosNoAbre() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val grande = (0 until 300_000).joinToString("") { ('a' + it % 26).toString() }
        s.write("nexo_vault_x.json", grande)
        val f = File(d, "nexo_vault_x.json"); val b = f.readBytes()
        assertEquals(grande, s.read("nexo_vault_x.json"))
        // un trozo de 64 KB quitado
        f.writeBytes(b.copyOfRange(0, 70_000) + b.copyOfRange(70_000 + 65_536, b.size))
        assertFailsWith<IOException> { s.read("nexo_vault_x.json") }
        // dos trozos cambiados de orden
        val a1 = b.copyOfRange(17, 17 + 65_536); val a2 = b.copyOfRange(17 + 65_536, 17 + 2 * 65_536)
        f.writeBytes(b.copyOfRange(0, 17) + a2 + a1 + b.copyOfRange(17 + 2 * 65_536, b.size))
        assertFailsWith<IOException> { s.read("nexo_vault_x.json") }
    }

    @Test fun migrarGrandeNXE1aNXE2PorFlujo() {
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, k, book)
        val grande = ByteArray(3_000_000) { (it % 251).toByte() }
        File(d, "nexo_big_1.bin").writeBytes(AtRestStore.encrypt(k, grande))
        s.migrate()
        val f = File(d, "nexo_big_1.bin"); assertEquals("NXE2", magic(f))
        assertContentEquals(grande, AtRestStore.decryptV2(k, "nexo_big_1.bin", f.readBytes()))
    }

    @Test fun sinEspacioSeQuedaNXE1LegibleYSeReintenta() {
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, k, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        s.libre = { 0L }
        val r = s.migrate()
        assertEquals("NXE1", magic(File(d, "nexo_pins.json"))); assertEquals("p", s.read("nexo_pins.json"))
        assertFalse(book.v2()); assertTrue(r.causas.any { it.contains("espacio") }, r.causas.toString())
        s.libre = { Long.MAX_VALUE }
        s.migrate(); assertEquals("NXE2", magic(File(d, "nexo_pins.json"))); assertTrue(book.v2())
    }

    @Test fun corteAMitadDejaAmbosLegibles() {
        // CAMBIOS 1 (revisora 22:40): proceso muerto tras escribir el nxtmp y antes del rename = un nxtmp huérfano plantado a mano junto
        // al original NXE1. El original se lee; el huérfano (> 60 s) se barre y la migración termina en el siguiente arranque.
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, k, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        val nuevo = AtRestStore.encryptV2(k, "nexo_pins.json", "p".toByteArray())
        val huerfano = File(d, "nexo_pins.json.0123abcd.nxtmp").apply { writeBytes(nuevo.copyOf(nuevo.size / 2)) }
        assertEquals("NXE1", magic(File(d, "nexo_pins.json"))); assertEquals("p", s.read("nexo_pins.json"))
        huerfano.setLastModified(System.currentTimeMillis() - 120_000L)
        val r = s.migrate()
        assertFalse(huerfano.exists(), "huérfano barrido"); assertTrue(r.huerfanos >= 1)
        assertEquals("p", s.read("nexo_pins.json")); assertEquals("NXE2", magic(File(d, "nexo_pins.json"))); assertTrue(book.v2())
    }

    @Test fun claveRotadaNoApartaNadaNiPoneLaMarca() {
        // CAMBIOS 2 (revisora 22:40): con otra clave ningún NXE1 abre: no se cuenta el intento, nada a cuarentena, sin marca v2
        val d = tmp(); val k = key(); val otra = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, otra, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        File(d, "nexo_groups.json").writeBytes(AtRestStore.encrypt(k, "g".toByteArray()))
        repeat(AtRestStore.CUARENTENA_TRAS + 2) { s.migrate() }
        assertTrue(File(d, "nexo_pins.json").exists() && File(d, "nexo_groups.json").exists(), "nada apartado")
        assertFalse(d.listFiles()!!.any { it.name.endsWith(AtRestStore.CUARENTENA) }); assertFalse(book.v2())
        // con la clave buena vuelve todo
        val s2 = store(d, k, book); s2.migrate()
        assertEquals("p", s2.read("nexo_pins.json")); assertEquals("g", s2.read("nexo_groups.json")); assertTrue(book.v2())
    }

    @Test fun writeSobreNXE1ConLaMarcaDejaNXE2QueSeLee() {
        // CAMBIOS 3 (revisora 22:40): un NXE1 plantado con la marca v2 se puede SOBRESCRIBIR (la app guarda lo suyo) y queda NXE2 legible
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed(); it.setV2() }; val s = store(d, k, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "viejo".toByteArray()))
        assertFailsWith<IOException> { s.read("nexo_pins.json") }
        s.write("nexo_pins.json", "nuevo")
        assertEquals("NXE2", magic(File(d, "nexo_pins.json"))); assertEquals("nuevo", s.read("nexo_pins.json"))
    }

    // CAMBIOS del validador 23:20 (KCV): solo un NXE1 que abre prueba la clave; un NXE2 o un claro cifrado con la clave nueva no
    @Test fun kcvA_NXE2ConClaveNuevaNoPruebaNada() {
        val d = tmp(); val k1 = key(); val k2 = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, k2, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k1, "p".toByteArray()))
        s.write("nexo_groups.json", "g")
        repeat(5) { s.migrate() }
        assertTrue(File(d, "nexo_pins.json").exists()); assertFalse(d.listFiles()!!.any { it.name.endsWith(AtRestStore.CUARENTENA) }); assertFalse(book.v2())
        assertFalse(File(d, AtRestStore.KCV).exists(), "un NXE2 no guarda kcv")
    }

    @Test fun kcvB_ClaroCifradoConClaveNuevaNoPruebaNada() {
        val d = tmp(); val k1 = key(); val k2 = key(); val book = AtRestStore.MemBook(); val s = store(d, k2, book)
        File(d, "nexo_groups.json").writeText("claro")
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k1, "p".toByteArray()))
        repeat(5) { s.migrate() }
        assertTrue(File(d, "nexo_pins.json").exists(), "el NXE1 no se aparta"); assertFalse(book.v2())
        assertFalse(File(d, AtRestStore.KCV).exists(), "un claro cifrado no guarda kcv")
    }

    @Test fun kcvC_ElCorruptoVaACuarentenaAunqueYaNoQuedeNXE1Bueno() {
        val d = tmp(); val k = key(); val book = AtRestStore.MemBook().also { it.setClosed() }; val s = store(d, k, book)
        File(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        val b = AtRestStore.encrypt(k, "x".toByteArray()); b[b.size - 1] = (b[b.size - 1].toInt() xor 1).toByte()
        File(d, "nexo_groups.json").writeBytes(b)
        s.migrate(); assertEquals("NXE2", magic(File(d, "nexo_pins.json")), "el bueno migra en la 1.ª vuelta")
        assertEquals(AtRestStore.kcv(k), File(d, AtRestStore.KCV).readText(Charsets.UTF_8).trim(), "el NXE1 que abrió guardó el kcv")
        File(d, "nexo_pins.json").delete() // r1 revisora 00:55: ya no queda NXE1 bueno; solo el kcv prueba la clave
        s.migrate(); assertTrue(File(d, "nexo_groups.json").exists())
        s.migrate(); assertFalse(File(d, "nexo_groups.json").exists(), "a cuarentena al 3.er arranque (kcv guardado)")
        assertTrue(book.v2())
    }
}
