import com.nexo.ble.UpdateBaja
import com.nexo.ble.UpdateSpec
import java.io.File
import java.net.HttpURLConnection
import java.net.ServerSocket
import java.net.URL
import java.util.Collections
import kotlin.concurrent.thread
import kotlin.test.*

/** F-239: una descarga de versión que se corta sigue desde donde iba, y no empieza la otra (más grande) desde cero. Servidor local que corta de verdad. */
class UpdateBajaTest {
    private val dir = java.nio.file.Files.createTempDirectory("upd").toFile()
    @AfterTest fun limpia() { dir.deleteRecursively() }

    /** GitHub de mentira: /x manda a /cdn/x. Como el de verdad (visto el 28-12), da el trozo pedido aunque la marca (If-Range) no sea la suya. */
    private class Git(val archivos: Map<String, ByteArray>) : AutoCloseable {
        val srv = ServerSocket(0, 50, java.net.InetAddress.getByName("127.0.0.1")); val pedidos = Collections.synchronizedList(ArrayList<String>()); @Volatile var mandados = 0L
        @Volatile var cortes = ArrayDeque<Int>(); @Volatile var marca = "\"a1\""; @Volatile var trozos = true; @Volatile var codigo = 0
        init { thread(isDaemon = true) { try { while (true) { val s = srv.accept(); thread(isDaemon = true) { try { s.use { atiende(it) } } catch (e: Exception) { } } } } catch (e: Exception) { } } }
        fun url(n: String) = "http://127.0.0.1:${srv.localPort}/$n"
        private fun atiende(s: java.net.Socket) {
            val l = s.getInputStream().bufferedReader(); val ruta = l.readLine().split(' ')[1].substring(1); var desde = 0L
            while (true) { val h = l.readLine() ?: break; if (h.isEmpty()) break; Regex("^Range: bytes=(\\d+)-$", RegexOption.IGNORE_CASE).find(h)?.let { desde = it.groupValues[1].toLong() } }
            val o = s.getOutputStream(); fun cab(t: String) = o.write((t + "Connection: close\r\n\r\n").toByteArray())
            if (!ruta.startsWith("cdn/")) { cab("HTTP/1.1 302 Found\r\nLocation: ${url("cdn/$ruta")}\r\nContent-Length: 0\r\n"); return }
            val n = ruta.substring(4); pedidos.add("$n@$desde"); if (codigo > 0) { cab("HTTP/1.1 $codigo No\r\nContent-Length: 0\r\n"); return }
            val b = archivos.getValue(n); val d = if (trozos) desde.toInt() else 0
            cab((if (d > 0) "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes $d-${b.size - 1}/${b.size}\r\n" else "HTTP/1.1 200 OK\r\n") + "ETag: $marca\r\nContent-Length: ${b.size - d}\r\n")
            val hasta = minOf(b.size, d + (synchronized(this) { cortes.removeFirstOrNull() } ?: b.size)); o.write(b, d, hasta - d); o.flush(); mandados += hasta - d
        }
        override fun close() = srv.close()
    }
    private val chica = ByteArray(300_000) { (it * 31 % 251).toByte() }; private val normal = ByteArray(400_000) { (it * 17 % 241).toByte() }
    private val N64 = "nexo-nightly-9-abcdef0-arm64.apk64"; private val NN = "nexo-nightly-9-abcdef0.apk"
    private val out get() = File(dir, "nexo-update-9.part")
    private var bajado = 0L
    private fun baja(g: Git, n: String = N64) = UpdateBaja.baja(g.url(n), dir, out, { (URL(it).openConnection() as HttpURLConnection).apply { connectTimeout = 5000; readTimeout = 5000 } }, { it.startsWith(g.url("cdn/")) }, { bajado += it })
    /** Lo que hace el botón: la de 64 bits y, si no sirve, la normal. */
    private fun toca(g: Git) = UpdateSpec.conRespaldo(g.url(N64)) { baja(g, it.substringAfterLast('/')) }
    private fun git() = Git(mapOf(N64 to chica, NN to normal))

    @Test fun cortadaSigueDesdeDondeIbaYNoEmpiezaLaOtra() = git().use { g ->
        g.cortes = ArrayDeque(listOf(200_000)); assertEquals("net", toca(g)); assertEquals(listOf("$N64@0"), g.pedidos.toList(), "un corte no empieza la normal")
        assertNull(toca(g)); assertContentEquals(chica, out.readBytes()); assertEquals(2, g.pedidos.size); assertEquals(300_000L, bajado, "ni un byte dos veces"); Unit
    }
    @Test fun variosCortesYElProcesoMuere() = git().use { g ->
        g.cortes = ArrayDeque(listOf(100_000, 50_000, 100_000)); repeat(3) { assertEquals("net", toca(g)) }; assertNull(toca(g))
        assertContentEquals(chica, out.readBytes()); assertEquals(300_000L, bajado)
    }
    @Test fun siElArchivoCambioEmpiezaDeCero() = git().use { g ->
        g.cortes = ArrayDeque(listOf(200_000)); toca(g); g.marca = "\"b2\""; var r = toca(g); if (r != null) r = toca(g)
        assertNull(r); assertContentEquals(chica, out.readBytes()); assertTrue(g.pedidos.last().endsWith("@0"))
    }
    @Test fun sinTrozosEmpiezaDeCeroYQuedaBien() = git().use { g ->
        g.cortes = ArrayDeque(listOf(200_000)); toca(g); g.trozos = false; assertNull(toca(g)); assertContentEquals(chica, out.readBytes())
    }
    @Test fun loDeOtraVersionNoSeMezcla() = git().use { g ->
        g.cortes = ArrayDeque(listOf(200_000)); toca(g); assertNull(baja(g, NN)); assertContentEquals(normal, out.readBytes()); assertEquals("$NN@0", g.pedidos.last())
    }
    @Test fun siDejaDeEstarVaLaNormal() = git().use { g ->
        g.cortes = ArrayDeque(listOf(200_000)); toca(g); g.codigo = 404; assertEquals("http_404", toca(g)); g.codigo = 0; assertNull(toca(g)); assertContentEquals(chica, out.readBytes())
    }
    @Test fun laQueNuncaAvanzaNoSeAtasca() = git().use { g ->
        g.cortes = ArrayDeque(listOf(200_000, 0, 0, 0)); repeat(3) { assertEquals("net", toca(g)) }
        assertNull(toca(g), "tras varios intentos sin avanzar, la normal"); assertContentEquals(normal, out.readBytes())
    }
}
