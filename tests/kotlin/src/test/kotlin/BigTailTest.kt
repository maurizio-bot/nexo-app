import com.nexo.ble.BigFile
import com.nexo.ble.BigFin
import com.nexo.ble.BigHs
import com.nexo.ble.BigNet
import com.nexo.ble.BigPipe
import com.nexo.ble.BigReader
import com.nexo.ble.BigRecCheck
import com.nexo.ble.BigTail
import com.nexo.ble.BigWriter
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// F13a-2 (diseño v2 726c372, APR 06:20 + CONF 06:25): enviar el archivo grande MIENTRAS se cifra (BigTail, BigPipe, BigNet con tubería)
class BigTailTest {
    private val R = BigFile.REC_PLAIN.toInt()
    private val RUN = "ab".repeat(16)
    private fun tmp() = File.createTempFile("btail", ".enc").also { it.delete(); it.deleteOnExit() }

    /** Cifra `data` en tubería en otro hilo (pausa opcional entre registros); devuelve el escritor. */
    private fun cifrar(f: File, key: ByteArray, id: String, data: ByteArray, tail: BigTail, pausaMs: Long = 0L, fallarEn: Int = -1): Thread {
        val w = BigWriter(f, key, id, tail)
        return thread {
            try {
                var off = 0; var n = 0
                do {
                    if (n == fallarEn) { w.abort(); return@thread }
                    val end = minOf(data.size, off + R); val last = end >= data.size
                    w.append(data.copyOfRange(off, end), last); off = end; n++
                    if (pausaMs > 0) Thread.sleep(pausaMs)
                } while (off < data.size)
            } catch (e: Exception) { }
        }
    }

    @Test fun k5_largoPrevistoIgualAlReal() {
        val key = BigFile.key("11".repeat(32))
        for (size in listOf(0, 1, R - 1, R, R + 1, 3 * R)) {
            val f = tmp(); val tail = BigTail(BigFile.encLen(size.toLong()))
            cifrar(f, key, "k5", Random.nextBytes(size), tail).join()
            assertTrue(tail.done, "terminado $size"); assertEquals(BigFile.encLen(size.toLong()), f.length(), "largo $size")
            assertEquals(BigFile.recs(size.toLong()), (if (size == 0) 1 else (size + R - 1) / R).toLong())
        }
    }

    @Test fun k1_k6_k7_nuncaMasDeLoEscritoNiRegistroAMedias() {
        val t = BigTail(BigFile.encLen(3L * R))
        assertFailsWith<IllegalArgumentException> { t.publish(10) }                         // K7: registro a medias
        t.publish(BigFile.REC_ENC)
        assertEquals(BigFile.REC_ENC, t.available(0, 50))                                   // K1: solo hasta lo escrito
        assertFailsWith<Exception> { t.available(BigFile.REC_ENC, 50) }                     // nada más: espera y vence con causa
        assertFailsWith<IllegalArgumentException> { t.publish(BigFile.REC_ENC) }            // no retrocede ni repite
        assertFailsWith<IllegalArgumentException> { t.publish(t.len + BigFile.REC_ENC) }    // no se pasa del largo sellado
        // K6: el escritor publica tras vaciar CADA registro: lo publicado ya está en el archivo
        val f = tmp(); val tail = BigTail(BigFile.encLen(2L * R + 5))
        val w = BigWriter(f, BigFile.key("22".repeat(32)), "k6", tail)
        w.append(ByteArray(R), false)
        assertEquals(BigFile.REC_ENC, tail.written); assertTrue(f.length() >= tail.written)
        assertFailsWith<IllegalArgumentException> { w.append(ByteArray(10), false) }        // trozo de tubería ≠ 512 KB
    }

    @Test fun k2_lectorAlcanzaAlEscritorEsperaYSigue() {
        val f = tmp(); val data = Random.nextBytes(4 * R + 7); val tail = BigTail(BigFile.encLen(data.size.toLong()))
        val wr = cifrar(f, BigFile.key("33".repeat(32)), "k2", data, tail, pausaMs = 60)
        var off = 0L; var esperas = 0
        while (true) { val a = tail.available(off, 5_000); if (a == 0L) break; if (off == tail.written - a) esperas++; off += a }
        wr.join(); assertEquals(tail.len, off); assertTrue(esperas >= 2)
    }

    @Test fun k3_escritorFallaOCallaLectorTerminaConCausa() {
        val f = tmp(); val tail = BigTail(BigFile.encLen(3L * R))
        cifrar(f, BigFile.key("44".repeat(32)), "k3", ByteArray(3 * R), tail, fallarEn = 1).join()
        val e = assertFailsWith<Exception> { tail.available(BigFile.REC_ENC, 5_000) }
        assertTrue(e.message!!.contains("cancelado"))
        val callado = BigTail(BigFile.encLen(3L * R))
        val t0 = System.nanoTime()
        val e2 = assertFailsWith<Exception> { callado.available(0, 200) }
        assertTrue(e2.message!!.contains("callado") && System.nanoTime() - t0 < 3_000_000_000L)
    }

    /** Envía por socket mientras se cifra; el receptor verifica registro a registro. */
    private class Paso(val dest: File, val recibido: Boolean, val conH: Boolean?, val tail: BigTail)
    private fun pasar(data: ByteArray, key: ByteArray, id: String, h: () -> String?, recvDir: File, pausaMs: Long = 0L): Paso {
        val src = tmp(); val tail = BigTail(BigFile.encLen(data.size.toLong()))
        val pipe = BigPipe(key, tail.len, BigFile.recs(data.size.toLong()), RUN, h)
        val dest = File(recvDir, "$id.enc"); val token = "tk"
        val server = ServerSocket(0, 5, InetAddress.getLoopbackAddress())
        var recibido = false
        val rx = thread { server.use { s -> s.accept().use { c -> recibido = BigNet.receive(c, id, token, dest, BigFile.MAX_BYTES * 2, pipe = pipe) } } }
        val wr = cifrar(src, key, id, data, tail, pausaMs)
        val conH = try { Socket(InetAddress.getLoopbackAddress(), server.localPort).use { BigNet.send(it, id, token, src, tail = tail) } } catch (e: Exception) { null }
        wr.join(); rx.join()
        return Paso(dest, recibido, conH, tail)
    }

    @Test fun k4_tuberiaPorSocketIgualQueEnSerieYAbre() {
        val dir = createTempDir(); val key = BigFile.key("55".repeat(32)); val data = Random.nextBytes(3 * R + 99)
        var sha: String? = null
        val r = pasar(data, key, "p1", { sha }, dir, pausaMs = 30); val dest = r.dest; val tail = r.tail
        // sin h al terminar: no se entrega (.hpend), confirma con 2
        assertTrue(r.recibido); assertEquals(false, r.conH); assertFalse(dest.exists()); val part = File(dest.path + ".part"); assertTrue(BigPipe.esperaH(part))
        sha = BigFile.sha256Archivo(part)
        assertTrue(BigPipe.ponerH(part, dest, sha!!)); assertTrue(dest.exists()); assertFalse(part.exists())
        assertEquals(tail.len, dest.length())
        val out = ByteArrayOutputStream(); BigReader.decrypt(dest, key, "p1", out, tail.len); assertContentEquals(data, out.toByteArray())
        // el AD de tubería lleva el largo: leído como archivo en serie no abre
        assertFailsWith<Exception> { BigReader.decrypt(dest, key, "p1", ByteArrayOutputStream()) }
    }

    // F-7c (6): el SHA-256 de un archivo de hasta 1 GB tarda segundos: no se calcula con el candado de los h cogido (el h de OTRO archivo esperaba)
    @Test fun f7c6_elShaSeCalculaSinElCandado() {
        val dir = createTempDir(); val key = BigFile.key("57".repeat(32)); val data = Random.nextBytes(R + 9); val lock = Any()
        fun entero(id: String): Pair<File, File> { val r = pasar(data, key, id, { null }, dir); return File(r.dest.path + ".part") to r.dest }
        var con = 0; var sin = 0
        val sha = { f: File -> if (Thread.holdsLock(lock)) con++ else sin++; BigFile.sha256Archivo(f) }
        val (p1, d1) = entero("s1"); val h1 = BigFile.sha256Archivo(p1)
        assertEquals(BigPipe.Pone.PUESTO, BigPipe.ponerFuera(lock, p1, d1, { h1 }, sha = sha)); assertTrue(d1.exists()); assertFalse(p1.exists())
        assertEquals(0, con); assertEquals(1, sin)
        // h distinto: borrado, como antes
        val (p2, d2) = entero("s2"); assertEquals(BigPipe.Pone.DISTINTO, BigPipe.ponerFuera(lock, p2, d2, { "11".repeat(32) }, sha = sha)); assertFalse(p2.exists()); assertFalse(d2.exists())
        // si mientras se calcula lo instala otro, no se toca nada
        val (p3, d3) = entero("s3"); val h3 = BigFile.sha256Archivo(p3)
        assertEquals(BigPipe.Pone.NADA, BigPipe.ponerFuera(lock, p3, d3, { h3 }) { f -> val s = BigFile.sha256Archivo(f); assertTrue(BigPipe.ponerH(p3, d3, h3)); s }); assertTrue(d3.exists())
        // si mientras se calcula el .part es otro (otra corrida), el SHA viejo no vale: se calcula de nuevo
        val (p4, d4) = entero("s4"); val bueno = p4.readBytes(); val h4 = BigFile.sha256Archivo(p4); var vez = 0
        assertEquals(BigPipe.Pone.PUESTO, BigPipe.ponerFuera(lock, p4, d4, { h4 }) { f -> if (vez++ == 0) { f.writeBytes(ByteArray(5)); BigFile.sha256Archivo(f).also { f.writeBytes(bueno); f.setLastModified(1000L) } } else BigFile.sha256Archivo(f) })
        assertEquals(2, vez); assertTrue(d4.exists())
    }

    @Test fun hConocidoSeEntregaYHDistintoBorra() {
        val dir = createTempDir(); val key = BigFile.key("66".repeat(32)); val data = Random.nextBytes(R + 3)
        val mal = pasar(data, key, "p2", { "00".repeat(32) }, dir)
        assertFalse(mal.recibido); assertEquals(null, mal.conH); assertFalse(mal.dest.exists())
        assertFalse(File(mal.dest.path + ".part").exists())                                  // h distinto → .part borrado, sin confirmación
        val p3 = pasar(data, key, "p3", { null }, dir); val part = File(p3.dest.path + ".part")
        assertFalse(BigPipe.ponerH(part, p3.dest, "11".repeat(32))); assertFalse(part.exists())
        // h que llega ANTES del último registro se retiene y se usa al final: entregado y confirmado con 1
        var hTemprano: String? = null
        val src = tmp(); val tail = BigTail(BigFile.encLen(data.size.toLong()))
        cifrar(src, key, "p4", data, tail).join(); hTemprano = BigFile.sha256Archivo(src)
        val pipe = BigPipe(key, tail.len, BigFile.recs(data.size.toLong()), RUN) { hTemprano }
        val pin = PipedInputStream(1 shl 20); val pout = PipedOutputStream(pin); val ack = java.io.ByteArrayInputStream(byteArrayOf(1))
        val tx = thread { try { BigNet.send(ack, pout, "p4", "tk", src, tail = tail) } catch (e: Exception) { } finally { pout.close() } }
        val d4 = File(dir, "p4.enc")
        assertTrue(BigNet.receive(pin, ByteArrayOutputStream(), "p4", "tk", d4, BigFile.MAX_BYTES * 2, pipe = pipe)); tx.join(2000)
        assertTrue(d4.exists()); assertFalse(BigPipe.esperaH(File(d4.path + ".part")))
    }

    @Test fun n3_registroDeMasUltimoFueraDeSitioOBytesDeMasSeRechazan() {
        val key = BigFile.key("77".repeat(32)); val data = Random.nextBytes(2 * R + 10)
        val f = tmp(); val tail = BigTail(BigFile.encLen(data.size.toLong())); cifrar(f, key, "n3", data, tail).join()
        val enc = f.readBytes()
        val bien = BigPipe(key, tail.len, 3, RUN) { null }
        BigRecCheck(bien, "n3", 0).also { it.feed(enc, 0, enc.size); assertTrue(it.done) }
        assertFailsWith<Exception> { BigRecCheck(bien, "n3", 0).feed(enc + ByteArray(1), 0, enc.size + 1) }                 // byte más allá de len
        val tocado = enc.copyOf().also { it[BigFile.REC_ENC.toInt() + 40] = (it[BigFile.REC_ENC.toInt() + 40] + 1).toByte() }
        val c = BigRecCheck(bien, "n3", 0)
        assertFailsWith<Exception> { c.feed(tocado, 0, tocado.size) }; assertEquals(BigFile.REC_ENC, c.verified)          // t1: solo lo verificado
        val cambiado = enc.copyOf().also { it[4] = 1 }                                                                      // «último» en el registro 0
        assertFailsWith<Exception> { BigRecCheck(bien, "n3", 0).feed(cambiado, 0, cambiado.size) }
        assertFailsWith<Exception> { BigRecCheck(bien, "otro", 0).feed(enc, 0, enc.size) }                                // otro id (AD)
        assertFailsWith<IllegalArgumentException> { BigPipe(key, tail.len, 2, RUN) { null } }                              // nº y largo no cuadran
        assertFailsWith<IllegalArgumentException> { BigRecCheck(bien, "n3", 10) }                                          // reanudar a medias
    }

    @Test fun cabeceraConOtroLargoQueElSelladoSeRechaza() {
        val key = BigFile.key("88".repeat(32)); val data = Random.nextBytes(R + 1)
        val f = tmp(); val tail = BigTail(BigFile.encLen(data.size.toLong())); cifrar(f, key, "c1", data, tail).join()
        val pipe = BigPipe(key, tail.len + BigFile.REC_ENC, 3, RUN) { null }
        val pin = PipedInputStream(1 shl 20); val pout = PipedOutputStream(pin)
        val tx = thread { try { BigNet.send(java.io.ByteArrayInputStream(byteArrayOf()), pout, "c1", "tk", f) } catch (e: Exception) { } finally { pout.close() } }
        assertFalse(BigNet.receive(pin, ByteArrayOutputStream(), "c1", "tk", File(createTempDir(), "c1.enc"), BigFile.MAX_BYTES * 2, pipe = pipe))
        tx.join(2000)
    }

    @Test fun otroTokenDeCorridaBorraElPartYReanudarDesdeLoVerificado() {
        val dir = createTempDir(); val key = BigFile.key("99".repeat(32)); val data = Random.nextBytes(3 * R + 5)
        val f = tmp(); val tail = BigTail(BigFile.encLen(data.size.toLong())); cifrar(f, key, "r1", data, tail).join()
        val dest = File(dir, "r1.enc"); val part = File(dest.path + ".part")
        val enc = f.readBytes(); val corte = BigFile.REC_ENC.toInt() * 2 + 100
        part.writeBytes(enc.copyOf(corte)); BigFile.okFile(part).writeText((BigFile.REC_ENC * 2).toString()); BigPipe.runFile(part).writeText("cd".repeat(16))
        val pipeOtro = BigPipe(key, tail.len, 4, RUN) { BigFile.sha256Archivo(f) }
        // emisor (proceso nuevo) pide reanudar en 2 registros: el .part es de otra corrida → se borra y no se reanuda
        val pin = PipedInputStream(1 shl 20); val pout = PipedOutputStream(pin)
        val tx = thread { try { BigNet.send(java.io.ByteArrayInputStream(byteArrayOf()), pout, "r1", "tk", f, from = BigFile.REC_ENC * 2) } catch (e: Exception) { } finally { pout.close() } }
        assertFalse(BigNet.receive(pin, ByteArrayOutputStream(), "r1", "tk", dest, BigFile.MAX_BYTES * 2, pipe = pipeOtro)); tx.join(2000)
        assertFalse(part.exists())
        // misma corrida: reanuda desde lo verificado y el resultado es idéntico (sin registro duplicado)
        part.writeBytes(enc.copyOf(corte)); BigFile.okFile(part).writeText((BigFile.REC_ENC * 2).toString()); BigPipe.runFile(part).writeText(RUN)
        val pin2 = PipedInputStream(1 shl 20); val pout2 = PipedOutputStream(pin2); val ack = java.io.ByteArrayInputStream(byteArrayOf(1))
        val tx2 = thread { try { BigNet.send(ack, pout2, "r1", "tk", f, from = BigFile.REC_ENC * 2) } catch (e: Exception) { } finally { pout2.close() } }
        assertTrue(BigNet.receive(pin2, ByteArrayOutputStream(), "r1", "tk", dest, BigFile.MAX_BYTES * 2, pipe = pipeOtro)); tx2.join(2000)
        assertContentEquals(enc, dest.readBytes())
    }

    // CAMBIOS m1: un byte más allá del largo sellado se rechaza de verdad en receive (antes nunca se leía y se confirmaba)
    @Test fun m1_byteDeMasTrasElLargoSelladoSeRechaza() {
        val key = BigFile.key("99".repeat(32)); val data = Random.nextBytes(R + 5)
        val f = tmp(); val tail = BigTail(BigFile.encLen(data.size.toLong())); cifrar(f, key, "m1", data, tail).join()
        val enc = f.readBytes(); val h = BigFile.sha256Archivo(f)
        fun flujo(extra: Int): java.io.ByteArrayInputStream { val b = ByteArrayOutputStream(); java.io.DataOutputStream(b).apply {
            writeUTF(org.json.JSONObject().put("big", 1).put("id", "m1").put("token", "tk").put("len", enc.size.toLong()).toString()); write(enc); write(ByteArray(extra)); flush() }
            return java.io.ByteArrayInputStream(b.toByteArray()) }
        val pipe = BigPipe(key, tail.len, BigFile.recs(data.size.toLong()), RUN) { h }
        val dir = createTempDir()
        val ok = BigNet.receive(flujo(0), ByteArrayOutputStream(), "m1", "tk", File(dir, "a.enc"), BigFile.MAX_BYTES * 2, pipe = pipe)
        assertTrue(ok, "sin bytes de más se entrega")
        val dest = File(dir, "b.enc"); val out = ByteArrayOutputStream()
        val mas = try { BigNet.receive(flujo(1), out, "m1", "tk", dest, BigFile.MAX_BYTES * 2, pipe = pipe) } catch (e: Exception) { false }
        assertFalse(mas, "un byte de más no se confirma"); assertFalse(dest.exists()); assertEquals(0, out.size())
    }

    // CAMBIOS m3: «tengo el .enc» y el final del receptor en una pieza pura (sin el plugin)
    @Test fun m3_finPuro() {
        val dir = createTempDir(); val enc = File(dir, "x.enc").apply { writeBytes(ByteArray(3)) }
        assertTrue(BigFin.tengo(enc, escribiendo = false))
        assertFalse(BigFin.tengo(enc, escribiendo = true))
        BigFin.marca(enc).writeBytes(byteArrayOf(1)); assertFalse(BigFin.tengo(enc, escribiendo = false), "tubería a medias no cuenta")
        assertFalse(BigFin.tengo(File(dir, "no.enc"), escribiendo = false))
        assertEquals(BigFin.Fin.NADA, BigFin.decidir(esperaH = false, h = null, trasRecibir = false))
        assertEquals(BigFin.Fin.INSTALAR, BigFin.decidir(esperaH = false, h = null, trasRecibir = true))
        assertEquals(BigFin.Fin.ESPERA_H, BigFin.decidir(esperaH = true, h = null, trasRecibir = true))
        assertEquals(BigFin.Fin.NADA, BigFin.decidir(esperaH = true, h = null, trasRecibir = false))
        assertEquals(BigFin.Fin.PONER_H, BigFin.decidir(esperaH = true, h = "aa".repeat(32), trasRecibir = false))
    }

    // Frío F-7a, hallazgo 1: reintento ya con el .enc entero (sin tail) a un receptor de tubería que aún no tiene el h: confirma con 2
    // y eso es «llegó todo, falta el h» (false), no «sin confirmación»
    @Test fun f1_reintentoSinTailConHPendienteNoEsError() {
        val dir = createTempDir(); val key = BigFile.key("a1".repeat(32)); val data = Random.nextBytes(2 * R + 7)
        val src = tmp(); val tail = BigTail(BigFile.encLen(data.size.toLong())); cifrar(src, key, "f1", data, tail).join()
        val pipe = BigPipe(key, tail.len, BigFile.recs(data.size.toLong()), RUN) { null }
        val dest = File(dir, "f1.enc")
        val server = ServerSocket(0, 5, InetAddress.getLoopbackAddress())
        val rx = thread { server.use { s -> s.accept().use { c -> BigNet.receive(c, "f1", "tk", dest, BigFile.MAX_BYTES * 2, pipe = pipe) } } }
        val r = Socket(InetAddress.getLoopbackAddress(), server.localPort).use { BigNet.send(it, "f1", "tk", src) }
        rx.join()
        assertEquals(false, r); assertTrue(BigPipe.esperaH(File(dest.path + ".part")))
    }

    // Frío F-7a, hallazgo 2: el h que llega por 'bh' (aún sin oferta o sin .part) queda en disco, no solo en memoria: sobrevive a que muera el proceso
    @Test fun f2_hGuardadoSobreviveAReiniciar() {
        val dir = createTempDir(); val h = "c3".repeat(32)
        BigHs(dir).poner("ana", "f2", h)
        assertEquals(h, BigHs(dir).leer("ana", "f2"), "otro proceso (nuevo BigHs) lo lee")
        assertEquals(null, BigHs(dir).leer("ana", "otro")); assertEquals(null, BigHs(dir).leer("beto", "f2"))
        assertFailsWith<Exception> { BigHs(dir).poner("ana", "f3", "no-hex") }
        BigHs(dir).quitar("ana", "f2"); assertEquals(null, BigHs(dir).leer("ana", "f2"))
        // lo viejo se barre como los .part (24 h)
        BigHs(dir).poner("ana", "f4", h); val viejo = dir.listFiles()!!.single { it.name.endsWith(".h") }
        viejo.setLastModified(System.currentTimeMillis() - BigFile.PART_KEEP_MS - 60000); BigFile.barrer(dir)
        assertEquals(null, BigHs(dir).leer("ana", "f4"))
    }

    // F-7c (1): dos ofertas a la vez sobre el mismo .hpend: la segunda ya no ve nada que poner (la primera instaló) → no es «h distinto»;
    // una excepción tampoco: sale con su error real. Solo es BIG_SHA si no se instaló y el archivo de destino no cuadra con el h.
    @Test fun f7c1_trasPonerConcurrenteYExcepcionNoSonSha() {
        assertEquals(BigFin.Puesto.INSTALADO, BigFin.trasPoner(ok = true, error = null, existente = BigFile.EXISTE_NO))
        assertEquals(BigFin.Puesto.INSTALADO, BigFin.trasPoner(ok = false, error = null, existente = BigFile.EXISTE_OK), "lo instaló la otra oferta")
        assertEquals(BigFin.Puesto.ERROR, BigFin.trasPoner(ok = false, error = "disco lleno", existente = BigFile.EXISTE_NO))
        assertEquals(BigFin.Puesto.SHA, BigFin.trasPoner(ok = false, error = null, existente = BigFile.EXISTE_NO))
        assertEquals(BigFin.Puesto.SHA, BigFin.trasPoner(ok = false, error = null, existente = BigFile.EXISTE_DISTINTO))
    }

    // F-7c (2): el .enc.h viejo NO se barre mientras su recepción sigue viva (.part o .part.hpend recientes): si no, el h de 'bh' (que no
    // se repite) se pierde y el archivo entero queda «incompleto» para siempre. Sin nada vivo, a las 24 h se va como antes.
    @Test fun f7c_barrerNoQuitaElHConSuRecepcionViva() {
        val dir = createTempDir(); val h = "e5".repeat(32); val viejo = System.currentTimeMillis() - BigFile.PART_KEEP_MS - 60000
        val hDe = { id: String -> File(BigFile.recvFile(dir, "ana", id).path + ".h") }
        BigHs(dir).poner("ana", "p1", h); hDe("p1").setLastModified(viejo)
        File(BigFile.recvFile(dir, "ana", "p1").path + ".part").writeBytes(ByteArray(10))
        BigHs(dir).poner("ana", "p2", h); hDe("p2").setLastModified(viejo)
        BigPipe.hPendFile(File(BigFile.recvFile(dir, "ana", "p2").path + ".part")).writeBytes(ByteArray(1))
        BigHs(dir).poner("ana", "p3", h); hDe("p3").setLastModified(viejo)
        BigFile.barrer(dir)
        assertEquals(h, BigHs(dir).leer("ana", "p1"), "con su .part reciente el h se queda")
        assertEquals(h, BigHs(dir).leer("ana", "p2"), "con su .part.hpend reciente el h se queda")
        assertEquals(null, BigHs(dir).leer("ana", "p3"), "sin recepción viva, a las 24 h se barre")
    }

    // Frío F-7a, hallazgo 3: al servir de nuevo con el .part entero esperando su h y el h ya en la oferta (meta) → se pone, no «falta h»
    @Test fun f3_servirConHPendienteYHEnLaOfertaLoPone() {
        val h = "d4".repeat(32)
        assertEquals(BigFin.Servir.PONER_H, BigFin.alServir(esperaH = true, h = h))
        assertEquals(BigFin.Servir.FALTA_H, BigFin.alServir(esperaH = true, h = null))
        assertEquals(BigFin.Servir.SEGUIR, BigFin.alServir(esperaH = false, h = h))
        assertEquals(BigFin.Servir.SEGUIR, BigFin.alServir(esperaH = false, h = null))
    }
}
