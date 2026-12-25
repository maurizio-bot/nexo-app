import com.nexo.ble.AtRestStore
import com.nexo.ble.BgInbox
import com.nexo.ble.MutedChats
import com.nexo.ble.NetBgSaved
import org.json.JSONArray
import java.io.File
import java.nio.file.Files
import javax.crypto.KeyGenerator
import kotlin.test.*

/**
 * Bloqueo (dueño 24-11, como WhatsApp): con la app cerrada o congelada, lo que manda un contacto BLOQUEADO fuera de un grupo se ignora
 * (BgInbox.classify → IGNORE: ni buzón, ni aviso, ni llamada, ni ✓✓). Lo de un grupo sigue. Se guarda cifrado con los silenciados.
 */
class BlockedContactsTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val G = "gr12345678"
    private val now = 1_700_000_000_000L
    private val dirs = mutableListOf<File>()
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear(); MutedChats.clear() }
    private fun chatFrom(nx: String, extra: String = "") = """{"v":1,"type":"chat","from":"${nx.uppercase()}","to":"","ts":1,"seq":3,"msgId":"msg_1","payload":{"text":"E2:abc"},"ss":1,"nt":1$extra}"""

    @Test fun bloqueadoNoEntraNiSuena() {
        MutedChats.set(emptyMap(), MutedChats.blockedFromApp(JSONArray(listOf("NXAAAAAAAA", "nx123", "<b>"))))
        assertEquals(setOf(A), MutedChats.blocked(), "solo NEXO ID válidos, en minúsculas")
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A)).kind, "mensaje: ni buzón ni ✓✓")
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A, ",\"cl\":1")).kind, "llamada: no suena")
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify("""{"type":"nexo_call","op":"offer","from":"$A","id":"cs0123456789ab"}""").kind, "oferta cruda: no suena")
        assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(B)).kind, "otro contacto: como siempre")
        assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(A, ",\"g\":\"$G\"")).kind, "en un grupo se le sigue viendo")
        assertEquals(BgInbox.Kind.NOTIFY_ONLY, BgInbox.classify("""{"type":"nexo_gcall","op":"invite","from":"$A","gid":"abcdef123"}""").kind, "llamada de grupo: sigue")
        assertEquals(BgInbox.Kind.RECEIPT, BgInbox.classify("""{"type":"ack","msgId":"m1","from":"$A"}""").kind, "el ✓✓ de lo mío se guarda")
        MutedChats.set(emptyMap(), emptySet())
        assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(A)).kind, "desbloqueado: entra otra vez")
    }

    // SEG-R 10: de un bloqueado o eliminado, solo lo de un grupo mío en el que esté
    @Test fun soloLosGruposEnComun() {
        val gc = """{"type":"nexo_gcall","op":"invite","from":"$A","gid":"abcdef123"}"""; val otro = "gr87654321"
        for (eliminado in listOf(false, true)) {
            if (eliminado) { MutedChats.set(emptyMap(), emptySet()); MutedChats.setRemoved(setOf(A), setOf(A)) } else MutedChats.set(emptyMap(), setOf(A))
            MutedChats.setComun(MutedChats.comunFromApp(JSONArray("""[{"id":"NXAAAAAAAA","g":["$G","<b>"]},{"id":"mal","g":[]}]""")))
            assertEquals(mapOf(A to setOf(G)), MutedChats.comun())
            assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(A, ",\"g\":\"$G\"")).kind, "nuestro grupo: sigue")
            assertEquals(BgInbox.Kind.NOTIFY_ONLY, BgInbox.classify(gc).kind, "llamada de grupo suelta: compartimos alguno")
            assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A, ",\"g\":\"$otro\"")).kind, "otro grupo")
            assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A, ",\"g\":\"$otro\",\"cl\":1")).kind, "ni como llamada")
            assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A, ",\"nexo_gcall\":1")).kind, "sin grupo")
            assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify("""{"v":1,"t":"c","m":"msg1","i":0,"n":2,"fr":"$A","g":"$otro","d":"E2:x"}""").kind, "por trozos")
            assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(B, ",\"g\":\"$otro\"")).kind, "otro contacto: como siempre")
            MutedChats.setComun(mapOf(A to emptySet<String>()))
            assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(gc).kind, "sin ningún grupo en común, tampoco la llamada")
        }
    }

    // F-90: lo de un eliminado tampoco entra; lo de un grupo, solo si comparte alguno. Un desconocido sigue llegando (a Solicitudes)
    @Test fun eliminadoNoEntraNiSuena() {
        MutedChats.set(emptyMap(), emptySet()); MutedChats.setRemoved(setOf(A), emptySet())
        val gc = """{"type":"nexo_gcall","op":"invite","from":"$A","gid":"abcdef123"}"""
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A)).kind, "mensaje")
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A, ",\"cl\":1")).kind, "llamada")
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A, ",\"g\":\"$G\"")).kind, "dice un grupo, pero no comparte ninguno")
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(gc).kind, "llamada de un grupo que no comparte")
        assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(B)).kind, "un desconocido: como siempre")
        MutedChats.setRemoved(setOf(A), setOf(A))
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(chatFrom(A)).kind, "miembro: lo de 1 a 1 sigue sin entrar")
        assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(A, ",\"g\":\"$G\"")).kind, "miembro: lo del grupo sí")
        assertEquals(BgInbox.Kind.NOTIFY_ONLY, BgInbox.classify(gc).kind, "miembro: la llamada del grupo sí")
        MutedChats.setRemoved(emptySet(), emptySet())
        assertEquals(BgInbox.Kind.MESSAGE, BgInbox.classify(chatFrom(A)).kind, "agregado otra vez: entra")
    }

    // F-90: desbloqueado, lo que escribió mientras lo estuvo sigue sin entrar; lo de antes, lo de después y lo de un grupo, sí
    @Test fun loDeMientrasNoEntraDespues() {
        val t = System.currentTimeMillis(); fun m(at: Long, extra: String = "") = BgInbox.classify(chatFrom(A, extra).replace("msg_1", "msg${at}abc")).kind
        MutedChats.set(emptyMap(), emptySet())
        MutedChats.setPast(MutedChats.pastFromApp(JSONArray("""[{"id":"NXAAAAAAAA","p":[${t - 900_000},${t - 600_000},${t - 300_000},$t]},{"id":"nxbbbbbbbb","p":[5]}]""")))
        assertEquals(BgInbox.Kind.IGNORE, m(t - 700_000), "primer periodo"); assertEquals(BgInbox.Kind.IGNORE, m(t - 100_000), "segundo")
        assertEquals(BgInbox.Kind.MESSAGE, m(t - 400_000), "entre los dos"); assertEquals(BgInbox.Kind.MESSAGE, m(t - 950_000), "antes"); assertEquals(BgInbox.Kind.MESSAGE, m(t), "después")
        assertEquals(BgInbox.Kind.MESSAGE, m(t - 100_000, ",\"g\":\"$G\""), "de un grupo")
        assertFalse(MutedChats.deEntonces(B, "msg${t - 100_000}abc")); assertFalse(MutedChats.deEntonces(A, "gm${t - 100_000}_bbbbbbbb", t - 100_000)); assertTrue(MutedChats.deEntonces(A, "cs0123456789ab", t - 100_000))
        assertFalse(MutedChats.deEntonces(A, "msg${t - 100_000}abc", 0L, t + 15 * 86_400_000L), "a los 14 días se olvida")
    }

    @Test fun guardadoCifradoConLosSilenciados() {
        val d = Files.createTempDirectory("nexo-blk").toFile().also { dirs.add(it) }
        val k = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
        val st = AtRestStore(d) { k }; val w = NetBgSaved.Writer()
        val m = mapOf(G to 0L)
        MutedChats.setRemoved(setOf(A, B), setOf(B))
        MutedChats.setPast(mapOf(B to longArrayOf(now - 60_000, now))); MutedChats.setComun(mapOf(A to setOf(G), B to emptySet<String>()))
        assertTrue(MutedChats.save(st, w, m, setOf(A)))
        val raw = String(File(d, MutedChats.FILE).readBytes(), Charsets.ISO_8859_1)
        assertFalse(raw.contains(A), "el bloqueado no está en claro")
        MutedChats.clear()
        MutedChats.ensureLoaded({ AtRestStore(d) { k }.read(MutedChats.FILE) }, now)
        assertEquals(m, MutedChats.all()); assertEquals(setOf(A), MutedChats.blocked())
        assertTrue(MutedChats.isBlocked("NXAAAAAAAA"))
        assertEquals(setOf(A, B), MutedChats.removed()); assertEquals(setOf(B), MutedChats.removedGrp())
        assertEquals(mapOf(A to setOf(G), B to emptySet<String>()), MutedChats.comun(), "en qué grupos está cada uno")
        assertTrue(MutedChats.deEntonces(B, "msg${now - 30_000}abc", 0L, now), "los periodos también se guardan")
        // un archivo viejo (sin «blocked»): nadie bloqueado
        assertTrue(MutedChats.blockedFrom("""{"v":1,"chats":[]}""").isEmpty())
        assertTrue(MutedChats.blockedFrom("no es json").isEmpty())
    }
}
