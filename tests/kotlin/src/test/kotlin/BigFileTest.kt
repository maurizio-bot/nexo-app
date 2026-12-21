import com.nexo.ble.BigFile
import com.nexo.ble.BigNet
import com.nexo.ble.BigReader
import com.nexo.ble.BigWriter
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

// Archivos grandes: cifrado a disco por trozos, paso por socket y descifrado (BigFile.kt)
class BigFileTest {
    private val keyHex = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
    private fun tmp(name: String) = File.createTempFile("big_$name", ".bin").also { it.deleteOnExit() }

    private fun write(file: File, data: ByteArray, slice: Int = 512 * 1024, id: String = "msg1") {
        val w = BigWriter(file, BigFile.key(keyHex), id)
        var i = 0
        while (i < data.size) { val e = minOf(i + slice, data.size); w.append(data.copyOfRange(i, e), e == data.size); i = e }
    }

    @Test fun cifraYDescifraIgual() {
        val data = Random(1).nextBytes(3 * 1024 * 1024 + 123)
        val f = tmp("a"); write(f, data)
        assertTrue(f.length() > data.size, "lleva iv y etiqueta por trozo")
        val out = ByteArrayOutputStream()
        assertEquals(data.size.toLong(), BigReader.decrypt(f, BigFile.key(keyHex), "msg1", out))
        assertContentEquals(data, out.toByteArray())
    }

    @Test fun otraClaveOOtroIdNoAbre() {
        val f = tmp("b"); write(f, Random(2).nextBytes(100000))
        assertFailsWith<Exception> { BigReader.decrypt(f, BigFile.key("f" + keyHex.substring(1)), "msg1", ByteArrayOutputStream()) }
        assertFailsWith<Exception> { BigReader.decrypt(f, BigFile.key(keyHex), "otro", ByteArrayOutputStream()) }
    }

    @Test fun cortadoOTocadoSeNota() {
        val data = Random(3).nextBytes(2 * 1024 * 1024)
        val f = tmp("c"); write(f, data)
        // Cortado al final de un registro (falta el último)
        val cut = tmp("c2"); f.copyTo(cut, true)
        RandomAccessFile(cut, "rw").use { it.setLength(4 + 1 + 12 + 512 * 1024 + 16L) }
        val e1 = assertFailsWith<Exception> { BigReader.decrypt(cut, BigFile.key(keyHex), "msg1", ByteArrayOutputStream()) }
        assertTrue(e1.message!!.contains("incompleto"))
        // Un byte cambiado
        val bad = tmp("c3"); f.copyTo(bad, true)
        RandomAccessFile(bad, "rw").use { it.seek(5000); val b = it.read(); it.seek(5000); it.write(b xor 1) }
        assertFailsWith<Exception> { BigReader.decrypt(bad, BigFile.key(keyHex), "msg1", ByteArrayOutputStream()) }
    }

    @Test fun porSocketDeDiscoADisco() {
        val data = Random(4).nextBytes(5 * 1024 * 1024 + 7)
        val src = tmp("s"); write(src, data)
        val dest = tmp("d"); dest.delete()
        val token = BigFile.token()
        val server = ServerSocket(0, 5, InetAddress.getLoopbackAddress())
        var lastIn = 0L
        val t = Thread { BigNet.serve(server, "msg1", token, dest, BigFile.MAX_BYTES * 2, progress = { b, _ -> lastIn = b }) }
        t.start()
        // Alguien en la misma red se conecta antes con un token falso: se le ignora y se sigue esperando
        Socket(InetAddress.getLoopbackAddress(), server.localPort).use { s ->
            val o = java.io.DataOutputStream(s.getOutputStream()); o.writeUTF("""{"big":1,"id":"msg1","token":"malo","len":10}"""); o.flush()
            assertEquals(-1, s.getInputStream().read())
        }
        var lastOut = 0L
        Socket(InetAddress.getLoopbackAddress(), server.localPort).use { s -> BigNet.send(s, "msg1", token, src, progress = { b, _ -> lastOut = b }) }
        t.join(10000)
        server.close()
        assertEquals(src.length(), lastOut)
        assertEquals(src.length(), lastIn)
        assertContentEquals(src.readBytes(), dest.readBytes())
        val out = ByteArrayOutputStream()
        BigReader.decrypt(dest, BigFile.key(keyHex), "msg1", out)
        assertContentEquals(data, out.toByteArray())
    }

    // Ronda 2758: por flujos (como el canal L2CAP del Bluetooth, BluetoothSocket): igual que por socket
    @Test fun porFlujosComoL2cap() {
        val data = Random(5).nextBytes(1024 * 1024 + 5)
        val src = tmp("l"); write(src, data)
        val dest = tmp("ld"); dest.delete()
        val token = BigFile.token()
        val aToB = java.io.PipedInputStream(1 shl 16); val aOut = java.io.PipedOutputStream(aToB)
        val bToA = java.io.PipedInputStream(1 shl 16); val bOut = java.io.PipedOutputStream(bToA)
        var ok = false
        val t = Thread { ok = BigNet.receive(aToB, bOut, "msg1", token, dest, BigFile.MAX_BYTES * 2) }
        t.start()
        BigNet.send(bToA, aOut, "msg1", token, src)
        t.join(10000)
        assertTrue(ok)
        val out = ByteArrayOutputStream()
        BigReader.decrypt(dest, BigFile.key(keyHex), "msg1", out)
        assertContentEquals(data, out.toByteArray())
        // Otro token: no se escribe nada
        val d2 = tmp("ld2"); d2.delete()
        val i2 = java.io.PipedInputStream(1 shl 16); val o2 = java.io.PipedOutputStream(i2)
        java.io.DataOutputStream(o2).apply { writeUTF("""{"big":1,"id":"msg1","token":"malo","len":10}"""); flush() }
        assertEquals(false, BigNet.receive(i2, ByteArrayOutputStream(), "msg1", token, d2, 100))
        assertTrue(!d2.exists())
    }

    // G (11-12, CI #3303): se corta a mitad, el receptor guarda lo que llegó y quien envía sigue desde ahí («from»): llega idéntico
    @Test fun reanudaDesdeLoRecibido() {
        val data = Random(9).nextBytes(2 * 1024 * 1024 + 77)
        val src = tmp("r"); write(src, data)
        val dir = java.nio.file.Files.createTempDirectory("bigr").toFile()
        val dest = BigFile.encFile(dir, "msg1")
        val token = BigFile.token()
        // 1.er intento: solo llega la cabecera y 700 000 bytes (se corta el canal)
        val corte = 700_000
        val cab = ByteArrayOutputStream()
        java.io.DataOutputStream(cab).apply { writeUTF(org.json.JSONObject().put("big", 1).put("id", "msg1").put("token", token).put("len", src.length()).toString()); write(src.readBytes(), 0, corte); flush() }
        assertFailsWith<Exception> { BigNet.receive(java.io.ByteArrayInputStream(cab.toByteArray()), ByteArrayOutputStream(), "msg1", token, dest, BigFile.MAX_BYTES * 2) }
        assertEquals(corte.toLong(), BigFile.partHave(dir, "msg1"))
        // «from» mayor que lo guardado: no es la buena (no se escribe ni se confirma)
        val malo = ByteArrayOutputStream()
        java.io.DataOutputStream(malo).apply { writeUTF(org.json.JSONObject().put("big", 1).put("id", "msg1").put("token", token).put("len", src.length()).put("from", corte + 1).toString()); flush() }
        assertEquals(false, BigNet.receive(java.io.ByteArrayInputStream(malo.toByteArray()), ByteArrayOutputStream(), "msg1", token, dest, BigFile.MAX_BYTES * 2))
        assertEquals(corte.toLong(), BigFile.partHave(dir, "msg1"))
        // 2.º intento: desde lo recibido, solo el resto viaja
        val aToB = java.io.PipedInputStream(1 shl 16); val aOut = java.io.PipedOutputStream(aToB)
        val bToA = java.io.PipedInputStream(1 shl 16); val bOut = java.io.PipedOutputStream(bToA)
        var ok = false; var primero = -1L
        val t = Thread { ok = BigNet.receive(aToB, bOut, "msg1", token, dest, BigFile.MAX_BYTES * 2, { b, _ -> if (primero < 0) primero = b }) }
        t.start()
        BigNet.send(bToA, aOut, "msg1", token, src, null, corte.toLong())
        t.join(10000)
        assertTrue(ok)
        assertTrue(primero > corte, "empezó desde lo recibido")
        val out = ByteArrayOutputStream()
        BigReader.decrypt(dest, BigFile.key(keyHex), "msg1", out)
        assertContentEquals(data, out.toByteArray())
        assertEquals(0L, BigFile.partHave(dir, "msg1"))
        dir.deleteRecursively()
    }

    @Test fun limitesYNombres() {
        assertFailsWith<IllegalArgumentException> { BigFile.key("abc") }
        assertEquals("msg_12-ab", BigFile.safeId("msg_12-ab/../x".substring(0, 9)))
        assertEquals("msg1x", BigFile.safeId("msg1/../x".replace("/..", "").replace("/", "")))
        assertEquals(32, BigFile.token().length)
    }

    // R4 (auditoría 03-11): una transferencia grande ABANDONADA se cierra con abort() → libera el descriptor y borra el
    // .enc a medias (no deja basura). El plugin ahora llama abort() sobre TODOS los bigWriters en handleOnDestroy; antes
    // quedaban colgados (fuga de descriptor + parcial por cada id abandonado). Aquí se fija el mecanismo que usa ese arreglo.
    @Test fun abortCierraDescriptorYBorraParcial() {
        val f = tmp("abort")
        val w = BigWriter(f, BigFile.key(keyHex), "msg1")
        w.append(Random(9).nextBytes(64 * 1024), false)   // trozo PARCIAL (no last) → a medias, descriptor abierto
        assertTrue(f.exists() && f.length() > 0, "el parcial está en disco mientras el descriptor sigue abierto")
        assertTrue(!w.closed, "aún no está cerrado")
        w.abort()                                          // abandonar: cerrar el FD + borrar el parcial
        assertTrue(w.closed, "abort marca cerrado")
        assertTrue(!f.exists(), "abort borra el .enc a medias (no deja basura)")
        assertFailsWith<Exception> { w.append(Random(10).nextBytes(16), true) }  // tras abort no se puede seguir escribiendo
    }

    // ---- S10 / P-29: nombre por emisor+id y hash de TODO el .enc (rojas hasta implementar encFile(dir, from, id) y el parámetro sha) ----
    private fun sha256(b: ByteArray) = java.security.MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }
    private fun flujo(id: String, token: String, len: Int, cuerpo: ByteArray, from: Int = 0): java.io.ByteArrayInputStream {
        val bo = ByteArrayOutputStream()
        java.io.DataOutputStream(bo).apply {
            val h = org.json.JSONObject().put("big", 1).put("id", id).put("token", token).put("len", len)
            if (from > 0) h.put("from", from)
            writeUTF(h.toString()); write(cuerpo); flush()
        }
        return java.io.ByteArrayInputStream(bo.toByteArray())
    }
    private fun recibe(inp: java.io.InputStream, out: ByteArrayOutputStream, token: String, dest: File, sha: String?): Boolean? =
        try { BigNet.receive(inp, out, "msg1", token, dest, BigFile.MAX_BYTES * 2, null, null, sha) } catch (e: Exception) { null }

    @Test fun s10NombreDependeDeEmisorEId() {
        val dir = java.nio.file.Files.createTempDirectory("bign").toFile()
        val a = BigFile.encFile(dir, "alice", "m1"); val b = BigFile.encFile(dir, "bob", "m1")
        assertTrue(a.name != b.name, "mismo id, otro emisor = otro archivo")
        assertEquals(a, BigFile.encFile(dir, "alice", "m1"))
        assertEquals(sha256("alice|m1".toByteArray()) + ".enc", a.name)
        assertTrue(!a.name.contains("m1") && !a.name.contains("alice"))
        val raro = BigFile.encFile(dir, "../x", "../x")
        assertEquals(dir.canonicalFile, raro.canonicalFile.parentFile)
        dir.deleteRecursively()
    }

    @Test fun s10ShaCorrectoConfirma() {
        val dir = java.nio.file.Files.createTempDirectory("bigs").toFile()
        val data = Random(1).nextBytes(300_000); val token = BigFile.token(); val dest = File(dir, "a.enc")
        val out = ByteArrayOutputStream()
        assertEquals(true, recibe(flujo("msg1", token, data.size, data), out, token, dest, sha256(data)))
        assertContentEquals(data, dest.readBytes())
        assertContentEquals(byteArrayOf(1), out.toByteArray())
        dir.deleteRecursively()
    }

    @Test fun s10ShaDistintoNoConfirmaYBorra() {
        val dir = java.nio.file.Files.createTempDirectory("bigs").toFile()
        val data = Random(2).nextBytes(300_000); val otro = Random(3).nextBytes(300_000)
        val token = BigFile.token(); val dest = File(dir, "a.enc"); val part = File(dest.path + ".part")
        val out = ByteArrayOutputStream()
        val r = recibe(flujo("msg1", token, otro.size, otro), out, token, dest, sha256(data))
        assertTrue(r != true, "false o excepción")
        assertEquals(0, out.size(), "sin ack")
        assertTrue(!dest.exists()); assertTrue(!part.exists()); assertTrue(!BigFile.okFile(part).exists())
        dir.deleteRecursively()
    }

    @Test fun s10ReanudaConShaDelArchivoCompleto() {
        val dir = java.nio.file.Files.createTempDirectory("bigs").toFile()
        val data = Random(4).nextBytes(500_000); val token = BigFile.token(); val dest = File(dir, "a.enc")
        val corte = 200_000
        assertEquals(null, recibe(flujo("msg1", token, data.size, data.copyOfRange(0, corte)), ByteArrayOutputStream(), token, dest, sha256(data)))
        val part = File(dest.path + ".part")
        assertEquals(corte.toLong(), part.length())
        val out = ByteArrayOutputStream()
        assertEquals(true, recibe(flujo("msg1", token, data.size, data.copyOfRange(corte, data.size), corte), out, token, dest, sha256(data)))
        assertContentEquals(data, dest.readBytes())
        assertEquals(1, out.size())
        dir.deleteRecursively()
    }

    @Test fun s10ReanudaConPartCorruptoNoConfirma() {
        val dir = java.nio.file.Files.createTempDirectory("bigs").toFile()
        val data = Random(5).nextBytes(500_000); val token = BigFile.token(); val dest = File(dir, "a.enc")
        val corte = 200_000
        recibe(flujo("msg1", token, data.size, data.copyOfRange(0, corte)), ByteArrayOutputStream(), token, dest, sha256(data))
        val part = File(dest.path + ".part")
        assertEquals(corte.toLong(), part.length())
        RandomAccessFile(part, "rw").use { it.seek(1000); it.write(byteArrayOf((data[1000] + 1).toByte())) }
        val out = ByteArrayOutputStream()
        val r = recibe(flujo("msg1", token, data.size, data.copyOfRange(corte, data.size), corte), out, token, dest, sha256(data))
        assertTrue(r != true)
        assertEquals(0, out.size())
        assertTrue(!dest.exists()); assertTrue(!part.exists()); assertTrue(!BigFile.okFile(part).exists())
        dir.deleteRecursively()
    }

    @Test fun s10ShaNullComoHoy() {
        val dir = java.nio.file.Files.createTempDirectory("bigs").toFile()
        val data = Random(6).nextBytes(100_000); val token = BigFile.token(); val dest = File(dir, "a.enc")
        val out = ByteArrayOutputStream()
        assertEquals(true, recibe(flujo("msg1", token, data.size, data), out, token, dest, null))
        assertContentEquals(data, dest.readBytes()); assertEquals(1, out.size())
        dir.deleteRecursively()
    }

    // S10 (c3): los .part de nombre viejo (safeId) no se reanudan; el barrido los borra solo pasadas 24 h, nunca al instante
    @Test fun s10BarridoDePartViejos() {
        val dir = kotlin.io.path.createTempDirectory("s10b").toFile()
        val viejo = File(dir, "msg1.enc.part").apply { writeBytes(ByteArray(10)) }
        val viejoOk = File(dir, "msg1.enc.part.ok").apply { writeText("10") }
        val reciente = File(dir, "msg2.enc.part").apply { writeBytes(ByteArray(10)) }
        val enc = File(dir, "msg3.enc").apply { writeBytes(ByteArray(10)) }
        val ahora = System.currentTimeMillis()
        viejo.setLastModified(ahora - BigFile.PART_KEEP_MS - 60_000); viejoOk.setLastModified(ahora - BigFile.PART_KEEP_MS - 60_000)
        assertEquals(2, BigFile.barrer(dir, ahora))
        assertFalse(viejo.exists()); assertFalse(viejoOk.exists())
        assertTrue(reciente.exists(), "uno en curso no se corta"); assertTrue(enc.exists(), "un archivo terminado no se toca")
        dir.deleteRecursively()
    }

    // CAMBIOS m2: también .part.run, .part.hpend y el .enc de tubería a medias (con su marca .pipe) que dejó un emisor que murió
    @Test fun m2_barridoDeRestosDeTuberia() {
        val dir = kotlin.io.path.createTempDirectory("m2b").toFile(); val ahora = System.currentTimeMillis(); val viejo = ahora - BigFile.PART_KEEP_MS - 60_000
        val restos = listOf("a.enc.part.run", "a.enc.part.hpend", "e.enc", "e.enc.pipe").map { File(dir, it).apply { writeBytes(ByteArray(4)); setLastModified(viejo) } }
        val enCurso = listOf("f.enc", "f.enc.pipe").map { File(dir, it).apply { writeBytes(ByteArray(4)) } }
        val terminado = File(dir, "g.enc").apply { writeBytes(ByteArray(4)); setLastModified(viejo) }
        assertEquals(4, BigFile.barrer(dir, ahora))
        restos.forEach { assertFalse(it.exists(), it.name) }
        enCurso.forEach { assertTrue(it.exists(), "en curso: " + it.name) }; assertTrue(terminado.exists(), "un .enc sin marca no se toca")
        dir.deleteRecursively()
    }

    // S10 CAMBIOS (revisora 05:08, punto 2): la app murió entre instalar() y anotar 'got': el .enc por id ya está. Con el SHA esperado
    // coincidente = «ya lo tengo» (no se rechaza para siempre); distinto = rechazo sin borrar (v1); sin SHA = como antes (rechazo)
    @Test fun encYaInstaladoSeRepara() {
        val dir = java.nio.file.Files.createTempDirectory("big_exist").toFile(); dir.deleteOnExit()
        val enc = BigFile.encFile(dir, "m1")
        assertEquals(BigFile.EXISTE_NO, BigFile.revisarExistente(dir, "m1", null), "no existe: se recibe")
        enc.writeBytes(Random(7).nextBytes(100000))
        val sha = BigFile.sha256Archivo(enc)
        assertEquals(BigFile.EXISTE_OK, BigFile.revisarExistente(dir, "m1", sha.uppercase()), "SHA igual: ya lo tengo")
        assertTrue(enc.exists(), "el bueno no se borra")
        assertEquals(BigFile.EXISTE_SIN_SHA, BigFile.revisarExistente(dir, "m1", null), "sin SHA no se puede comprobar")
        assertTrue(enc.exists())
        // S10 v1 (validador 06:50): el .enc por id puede ser MÍO (sale) o de otro: X que conoce el id y lo ofrece con otro SHA no lo borra
        val antes = enc.readBytes()
        assertEquals(BigFile.EXISTE_DISTINTO, BigFile.revisarExistente(dir, "m1", "0".repeat(64)), "SHA distinto: se rechaza, sin borrar")
        assertTrue(enc.exists() && enc.readBytes().contentEquals(antes), "mi archivo sigue intacto")
    }
}
