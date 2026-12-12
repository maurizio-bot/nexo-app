import com.nexo.ble.BigFile
import com.nexo.ble.BigNet
import java.io.DataOutputStream
import java.net.ServerSocket
import java.net.Socket
import java.nio.file.Files
import kotlin.test.*

// Auditoría (ronda 2774): recibir un archivo grande abre un socket en la red. El emisor de verdad manda una cabecera
// con el id y un token al azar; quien no lo tiene no puede mandar el archivo. Pero antes bastaba con que alguien de la
// misma red abriera una conexión con basura (o se quedara callado) para que `serve` lanzara una excepción y la espera
// del archivo del contacto muriera: el archivo legítimo ya no llegaba. Ahora cada conexión ajena se descarta y se sigue
// esperando la buena.
class BigFileAttackTest {
    @Test fun servidorSobreviveAConexionesAjenas() {
        val dir = Files.createTempDirectory("bigf").toFile()
        val src = java.io.File(dir, "src").apply { writeBytes(ByteArray(200_000) { (it % 251).toByte() }) }
        val dest = java.io.File(dir, "dest")
        val server = ServerSocket(0); val port = server.localPort
        val id = "file1"; val token = "tok-secreto-123"
        val t = Thread { try { BigNet.serve(server, id, token, dest, 10_000_000L, null, 800) } catch (e: Exception) {} }
        t.start()
        // 1) Alguien de la red manda basura (UTF válido, pero no es la cabecera): antes tumbaba la espera.
        Socket("127.0.0.1", port).use { s -> DataOutputStream(s.getOutputStream()).apply { writeUTF("no soy la cabecera"); flush() }; Thread.sleep(120) }
        // 2) Otro se conecta y no manda nada (ocupa la espera hasta que vence el tiempo de la conexión).
        val silent = Socket("127.0.0.1", port); Thread.sleep(60)
        // 3) El emisor de verdad: tiene el id y el token.
        Socket("127.0.0.1", port).use { s -> BigNet.send(s, id, token, src) }
        t.join(12000)
        try { silent.close() } catch (e: Exception) {}
        server.close()
        assertFalse(t.isAlive, "la espera del archivo murió por una conexión ajena")
        assertTrue(dest.exists(), "el archivo del contacto no llegó")
        assertTrue(dest.readBytes().contentEquals(src.readBytes()), "el archivo llegó distinto")
        dir.deleteRecursively()
    }

    // Una cabecera con el token equivocado se rechaza limpiamente (como siempre) y la espera sigue para la buena.
    @Test fun tokenEquivocadoNoRecibe() {
        val dir = Files.createTempDirectory("bigf2").toFile()
        val src = java.io.File(dir, "src").apply { writeBytes(ByteArray(50_000) { 7 }) }
        val dest = java.io.File(dir, "dest")
        val server = ServerSocket(0); val port = server.localPort
        val t = Thread { try { BigNet.serve(server, "fileX", "bueno", dest, 10_000_000L, null, 800) } catch (e: Exception) {} }
        t.start()
        try { Socket("127.0.0.1", port).use { s -> BigNet.send(s, "fileX", "malo", src) } } catch (e: Exception) {} // el emisor con token malo no recibe confirmación
        Thread.sleep(200)
        Socket("127.0.0.1", port).use { s -> BigNet.send(s, "fileX", "bueno", src) }
        t.join(12000); try { server.close() } catch (e: Exception) {}
        assertTrue(dest.exists() && dest.readBytes().contentEquals(src.readBytes()))
        dir.deleteRecursively()
    }

    // Auditoría 23-11 (T-D1): una recepción que se corta no deja el .part ocupando disco PARA SIEMPRE. G (11-12): lo que llegó se guarda
    // para reanudar (uno por archivo, mismo nombre), pero BigFile.partHave lo borra pasadas 24 h; sin un byte, no queda nada.
    @Test fun recepcionCortadaNoDejaPart() {
        val dir = Files.createTempDirectory("bigf3").toFile()
        val dest = java.io.File(dir, "dest")
        val bytes = java.io.ByteArrayOutputStream()
        DataOutputStream(bytes).apply { writeUTF(org.json.JSONObject().put("big", 1).put("id", "f").put("token", "t").put("len", 100_000L).toString()); write(ByteArray(30_000)); flush() }
        assertFailsWith<Exception> { BigNet.receive(java.io.ByteArrayInputStream(bytes.toByteArray()), java.io.ByteArrayOutputStream(), "f", "t", dest, 1_000_000L) }
        val part = java.io.File(dest.path + ".part")
        assertTrue(part.exists() && part.length() == 30_000L, "lo recibido se guarda para reanudar")
        part.setLastModified(System.currentTimeMillis() - BigFile.PART_KEEP_MS - 60_000)
        val enc = java.io.File(dir, "f.enc"); java.io.File(enc.path + ".part").also { part.copyTo(it); it.setLastModified(part.lastModified()) }
        assertEquals(0L, BigFile.partHave(dir, "f"), "pasadas 24 h no cuenta")
        assertFalse(java.io.File(enc.path + ".part").exists(), "pasadas 24 h se borra")
        assertFalse(dest.exists())
        // sin un solo byte, no queda .part
        val d2 = java.io.File(dir, "d2"); val b2 = java.io.ByteArrayOutputStream()
        DataOutputStream(b2).apply { writeUTF(org.json.JSONObject().put("big", 1).put("id", "f").put("token", "t").put("len", 100_000L).toString()); flush() }
        assertFailsWith<Exception> { BigNet.receive(java.io.ByteArrayInputStream(b2.toByteArray()), java.io.ByteArrayOutputStream(), "f", "t", d2, 1_000_000L) }
        assertFalse(java.io.File(d2.path + ".part").exists())
        dir.deleteRecursively()
    }
}
