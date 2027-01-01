import com.nexo.ble.AtRestStore
import com.nexo.ble.BgInbox
import com.nexo.ble.ExitReasons
import com.nexo.ble.NetForApp
import java.io.File
import java.nio.file.Files
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import kotlin.test.*

// Diag. nx126df3f4 (09-12, Honor 3248, «perdido_recuperado»): al abrir la app, atRest().migrateAll() CIFRABA nexo_netbg_forapp.jsonl (lo
// recibido por internet con la app cerrada, con su ✓✓ ya dada); NetForApp.drain() lo leía como texto, no hallaba líneas «{» y BORRABA el
// archivo: el mensaje se perdía (solo lo rescataba la sincronía). Igual nexo_bg_inbox.jsonl (BgInbox) y nexo_last_crash.txt (ExitReasons).
// Ahora: esos archivos no se cifran (AtRestStore.NATIVE_PLAIN, la misma lista que usa el plugin) y uno que ya quedó cifrado por una build
// anterior se descifra (ensurePlain) en vez de borrarse; sin clave a mano se aparta (.nxe), nunca se pierde.
class AtRestPlainTest {
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val dirs = mutableListOf<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-plain").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear(); AtRestStore.plainReader = null }
    private fun ev(i: Int) = "{\"id\":\"e$i\",\"content\":\"hola\"}"
    // como lo arma el plugin (NexoBlePlugin.atRest())
    private fun store(d: File, k: SecretKey) = AtRestStore(d) { k }.apply { skip = AtRestStore.NATIVE_PLAIN; migrateOnly = { it.startsWith("nexo_") } }

    @Test fun laListaCubreLosArchivosNativos() {
        for (f in listOf(NetForApp.FILE, BgInbox.FILE, ExitReasons.FILE, "nexo_native_log.txt", "nexo_medida_red.json", "nexo_diag_cuenta.json", "nexo_diag_libro.json")) assertTrue(f in AtRestStore.NATIVE_PLAIN, f)
    }

    @Test fun recibidoConLaAppCerradaSobreviveALaMigracion() {
        val d = tmp(); val k = key(); val s = store(d, k)
        assertTrue(NetForApp(File(d, NetForApp.FILE)).add(ev(1)))
        assertTrue(BgInbox(File(d, BgInbox.FILE)).add("dev1", ev(2)))
        File(d, "nexo_vault_contacts.json").writeText("[]")
        s.migrateAll()
        assertTrue(AtRestStore.isEncrypted(File(d, "nexo_vault_contacts.json").readBytes()), "lo demás sí se cifra")
        assertEquals(listOf(ev(1)), NetForApp.drainFile(d), "el evento sigue ahí al abrir la app")
        assertEquals(listOf(ev(2)), BgInbox(File(d, BgInbox.FILE)).drain().map { it.json })
    }

    @Test fun yaCifradoPorUnaBuildAnteriorSeDescifraNoSeBorra() {
        val d = tmp(); val k = key()
        val f = File(d, NetForApp.FILE)
        f.writeBytes(AtRestStore.encrypt(k, (ev(1) + "\n" + ev(2) + "\n").toByteArray()))   // así lo dejó la 3248
        AtRestStore.plainReader = { b -> AtRestStore.decrypt(k, b) }
        assertEquals(listOf(ev(1), ev(2)), NetForApp.drainFile(d))
    }

    @Test fun sinClaveSeAparteYLlegaDespues() {
        val d = tmp(); val k = key()
        val f = File(d, NetForApp.FILE)
        f.writeBytes(AtRestStore.encrypt(k, (ev(1) + "\n").toByteArray()))
        val q = NetForApp(f)
        assertTrue(q.add(ev(2)), "lo nuevo se guarda aunque lo viejo siga cifrado")
        assertEquals(listOf(ev(2)), q.drain(), "lo nuevo se entrega")
        assertTrue(File(d, NetForApp.FILE + ".nxe").exists(), "lo viejo cifrado queda apartado, no borrado")
        AtRestStore.plainReader = { b -> AtRestStore.decrypt(k, b) }
        assertEquals(listOf(ev(1)), q.drain(), "con la clave, llega lo viejo")
        assertFalse(File(d, NetForApp.FILE + ".nxe").exists())
    }

    @Test fun bgInboxCifradoTambien() {
        val d = tmp(); val k = key()
        val f = File(d, BgInbox.FILE)
        BgInbox(f).add("dev1", ev(3))
        f.writeBytes(AtRestStore.encrypt(k, f.readBytes()))
        AtRestStore.plainReader = { b -> AtRestStore.decrypt(k, b) }
        assertEquals(listOf(ev(3)), BgInbox(f).drain().map { it.json })
    }
}
