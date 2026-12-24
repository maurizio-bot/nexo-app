import com.nexo.ble.BgInbox
import com.nexo.ble.EvidCaja
import com.nexo.ble.MutedChats
import org.json.JSONObject
import java.io.File
import java.nio.file.Files
import kotlin.test.*

// F-91: lo que se guarda de un bloqueado con «Guardar como evidencia» cuando la app no está
class EvidCajaTest {
    private val me = "NX99999999"; private val b = "nxbbbbbbbb"; private val c = "nxcccccccc"
    private val dir: File = Files.createTempDirectory("nexo-evid").toFile()
    private val caja = EvidCaja.de(dir)
    private val sign = { nx: String, f: String -> if (nx == b || nx == c) "$nx:$f" else null }
    private fun sello(from: String, id: String) = "$from:msg|$id|$from|${me.lowercase()}"
    private fun chat(id: String, from: String = b, sl: String = sello(from, id), mas: (JSONObject) -> Unit = {}) =
        JSONObject().put("v", 1).put("type", "chat").put("from", from).put("msgId", id).put("payload", JSONObject().put("text", "E2:abc")).put("sl", sl).also(mas).toString()
    private fun trozo(id: String, i: Int, a: String = "x", n: Int = 3) = JSONObject().put("v", 2).put("t", "c").put("m", id).put("i", i).put("n", n).put("a", a).put("d", "E2:p$i")
        .also { if (i == 0) it.put("fr", b).put("sl", sello(b, id)) }.toString()
    private fun llega(j: String, dev: String = "AA", cj: EvidCaja = caja) = cj.llega(dev, j, me, { 0L }, sign)
    @BeforeTest fun pon() { MutedChats.set(emptyMap(), setOf(b, c)); MutedChats.setEvid(setOf(b)) }
    @AfterTest fun limpia() { MutedChats.clear(); dir.deleteRecursively() }

    @Test fun soloDeUnBloqueadoConEvidenciaYConSuSello() {
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chat("msg1"), me).kind, "sigue sin entrar ni avisar")
        assertTrue(llega(chat("msg1"))); assertFalse(llega(chat("msg1")), "un reintento no se repite")
        assertFalse(llega(chat("msg2", c)), "bloqueado sin evidencia")
        assertFalse(llega(chat("msg3", sl = "otro")), "otro que dice ser él")
        assertFalse(llega(chat("msg4") { it.remove("sl") }), "sin sello")
        assertFalse(llega(chat("msg5") { it.put("g", "gr12345678") }), "de un grupo"); assertFalse(llega(chat("msg6") { it.put("q", 1) }), "acción oculta")
        assertFalse(llega(chat("msg7") { it.put("dn", "nx88888888") }), "para otro teléfono"); assertFalse(llega(chat("msg8") { it.put("to", "nx88888888") }), "de paso para otro")
        MutedChats.set(emptyMap(), setOf(c)); assertFalse(llega(chat("msg9")), "ya desbloqueado")
        assertEquals(listOf(chat("msg1")), caja.da().first.map { it.json })
    }
    @Test fun trozosDelMismoEnlaceEIntento() {
        assertFalse(llega(trozo("msgt", 1)), "sin su primero no se sabe de quién es")
        assertTrue(llega(trozo("msgt", 0))); assertTrue(llega(trozo("msgt", 1))); assertFalse(llega(trozo("msgt", 1)))
        assertFalse(llega(trozo("msgt", 2), "BB"), "otro enlace"); assertFalse(llega(trozo("msgt", 2, "y")), "otro intento")
        assertTrue(llega(trozo("msgt", 2))); assertFalse(llega(trozo("msgu", 0, n = 500)), "demasiado largo")
        assertEquals(3, caja.da().second)
    }
    @Test fun topePropioYSeQuitaSoloLoGuardado() {
        val chica = EvidCaja(File(dir, "chica.jsonl"), 3000)
        assertTrue(llega(chat("msg1"), cj = chica)); var n = 1; while (llega(chat("msg${n + 1}"), cj = chica)) n++
        assertTrue(n in 1..6, "tope por persona: $n"); File(dir, "chica.jsonl").appendText("cortad\n"); MutedChats.setEvid(setOf(b, c)); assertTrue(llega(chat("msgz", c), cj = chica), "otro bloqueado aún cabe, y una línea cortada no estorba"); assertTrue(llega(chat("msga"))); assertTrue(llega(chat("msgb")))
        val marca = caja.da().second; assertTrue(llega(chat("msgc"))); caja.guardado(marca)
        assertEquals(listOf(chat("msgc")), caja.da().first.map { it.json }); caja.guardado(1); assertEquals(0, caja.da().second)
    }
    @Test fun laListaSeGuardaConLaDeBloqueados() {
        val j = MutedChats.json(emptyMap(), setOf(b)); MutedChats.clear(); assertFalse(MutedChats.conEvid(b))
        MutedChats.ensureLoaded({ j }); assertTrue(MutedChats.conEvid(b)); assertFalse(MutedChats.conEvid(c))
    }
}
