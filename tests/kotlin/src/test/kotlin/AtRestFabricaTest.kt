import com.nexo.ble.AtRestStore
import java.io.File
import java.io.IOException
import java.nio.file.Files
import javax.crypto.KeyGenerator
import kotlin.test.*

/**
 * S5 Ea, CAMBIOS del validador (APROBACIONES 24d8fb7): la marca «cerrado» solo se ponía en el AtRestStore del plugin; NetBgHome,
 * BleSinApp y ConciertoNative creaban el suyo con MemBook (closed() = false) y seguían leyendo un claro plantado en segundo plano.
 * Causa raíz: cada sitio armaba su almacén a mano. Ahora UNA fábrica (AtRestStore.forApp; en Android AtRestKey.store) pone clave,
 * marca, skip y mustEncrypt igual en todos los procesos, y el constructor suelto no se usa fuera de ella.
 */
class AtRestFabricaTest {
    @Test fun fuenteNadieArmaSuAlmacenAMano() {
        val src = File("../../plugins/nexo-ble/android/src/main").canonicalFile
        assertTrue(src.isDirectory, "no está $src")
        val fuera = src.walkTopDown().filter { it.isFile && it.name.endsWith(".kt") && it.name != "AtRestStore.kt" }
            .flatMap { f -> f.readLines().withIndex().filter { (_, l) -> Regex("""(?<![\w.])AtRestStore\(""").containsMatchIn(l) }.map { "${f.name}:${it.index + 1}" } }
            .toList()
        assertEquals(emptyList(), fuera, "AtRestStore( fuera de la fábrica")
    }

    @Test fun elAlmacenDeLaEscuchaRespetaLaMarca() {
        // El de NetBgHome/BleSinApp/Concierto: clave con create=false, mustEncrypt = everEnabled (falso si borraron «dek»)
        val d = Files.createTempDirectory("nexo-fab").toFile()
        try {
            val k = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
            val marca = AtRestStore.MemBook().apply { setClosed() }
            val st = AtRestStore.forApp(d, marca, { false }) { k }
            File(d, "nexo_netbg_ack.json").writeText("""{"nx":"atacante"}""")
            assertFailsWith<IOException> { st.read("nexo_netbg_ack.json") }
            assertTrue("nexo_native_log.txt" in st.skip && "nexo_bg_inbox.jsonl" in st.skip, "skip igual en todos")
            assertTrue(st.migrateOnly("nexo_x.json") && !st.migrateOnly("profileinstaller.dat"))
        } finally { d.deleteRecursively() }
    }
}
