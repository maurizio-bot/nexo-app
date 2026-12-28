import com.nexo.ble.CuentaRed
import com.nexo.ble.LanHub
import com.nexo.ble.MedidaHilos
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.*

// F-191 (b): de qué son los paquetes que manda y recibe la parte nativa, y qué hilos gastan el procesador. Solo números.
class MedidaGastoTest {
    private fun hilo(tid: Int, nombre: String, u: Int, s: Int, nace: Long) =
        "$tid ($nombre) S 1 1 0 0 -1 1077936448 10 0 0 0 $u $s 0 0 20 0 40 0 $nace 123 456"

    @Test fun losHilosSeSumanPorNombreSinNumeros() {
        val h = MedidaHilos(1)
        val f = h.foto(listOf(hilo(1, "com.nexo.app", 100, 20, 5), hilo(7, "pool-3-thread-1", 10, 0, 9), hilo(8, "pool-4-thread-2", 5, 5, 9)), 10)
        assertEquals(1200L, f["principal"]); assertEquals(200L, f["pool-thread"])
    }
    @Test fun unHiloQueAcabaNoRestaYUnoNuevoConElMismoNumeroCuenta() {
        val h = MedidaHilos(1)
        h.foto(listOf(hilo(7, "nexo-ws", 50, 0, 9)), 10)
        assertEquals(500L, h.foto(emptyList(), 10)["nexo-ws"])
        assertEquals(530L, h.foto(listOf(hilo(7, "nexo-ws", 3, 0, 77)), 10)["nexo-ws"]) // otro hilo: nació después
        assertEquals(550L, h.foto(listOf(hilo(7, "nexo-ws", 5, 0, 77)), 10)["nexo-ws"])
    }
    // F-211 (el octavo, nexo-prestada, de F-240): cada grupo de hilos del plugin con su nombre, entero en las 15 letras que guarda el sistema; ninguno sin nombre
    @Test fun losGruposDeHilosTienenNombrePropio() {
        val dir = generateSequence(java.io.File("").absoluteFile) { it.parentFile }.map { java.io.File(it, "plugins/nexo-ble/android/src/main/java/com/nexo/ble") }.first { it.isDirectory }
        val fuente = dir.listFiles()!!.filter { it.extension == "kt" }.joinToString("\n") { it.readText() }
        assertEquals(emptyList(), Regex("Executors\\.new\\w+\\(\\)(?! *\\{)").findAll(fuente).map { it.value }.toList())
        val nombres = Regex("hilosDe\\(\"([^\"]+)\"\\)").findAll(fuente).map { it.groupValues[1] }.toList()
        assertEquals(8, nombres.size); assertEquals(8, nombres.toSet().size); assertTrue(nombres.all { it.length <= 15 })
    }
    @Test fun nombreRaroOLineaRotaNoRompe() {
        val f = MedidaHilos(1).foto(listOf("", "x", hilo(4, "a) (b", 1, 1, 3), "9 (corto) S 1"), 10)
        assertEquals(mapOf("a) (b" to 20L), f)
    }
    @Test fun paquetesPorTamano() {
        val c = CuentaRed()
        c.nota("rele", true, 30); c.nota("rele", true, 1400); c.nota("rele", false, 1401); c.nota("rele", false, 0)
        assertContentEquals(longArrayOf(2, 1430, 3, 1401), c.foto()["rele"])
    }
    @Test fun unArchivoCuentaPorLoQueMideNoPorLecturas() {
        val c = CuentaRed()
        repeat(1000) { c.corrido("directo", false, 1448) }; c.corrido("directo", true, 100)
        assertContentEquals(longArrayOf(0, 100, 1034, 1448000), c.foto()["directo"])
    }
    // Por Bluetooth (L2CAP) van los mismos BigNet.send y receive, sin Socket: no es red
    @Test fun elArchivoPorBluetoothNoEsRed() {
        val dir = java.nio.file.Files.createTempDirectory("nexo").toFile(); val f = java.io.File(dir, "a.enc").apply { writeBytes(ByteArray(50_000) { 7 }) }
        fun antes() = CuentaRed.shared.foto()["directo"]?.sum() ?: 0L
        val a = antes(); val sale = java.io.ByteArrayOutputStream()
        assertTrue(com.nexo.ble.BigNet.send(java.io.ByteArrayInputStream(byteArrayOf(1)), sale, "id1", "tk", f))
        assertTrue(com.nexo.ble.BigNet.receive(java.io.ByteArrayInputStream(sale.toByteArray()), java.io.ByteArrayOutputStream(), "id1", "tk", java.io.File(dir, "b.enc"), 100_000L))
        assertEquals(a, antes()); dir.deleteRecursively()
    }
    // Dos LanHub de verdad por TCP: el latido va aparte de los mensajes
    @Test fun elLatidoDeLaRedLocalVaAparte() {
        val antes = CuentaRed.shared.foto(); val sube = CountDownLatch(2); val llega = CountDownLatch(1)
        fun oye() = object : LanHub.Listener {
            override fun onUp(nx: String) { sube.countDown() }
            override fun onDown(nx: String) {}
            override fun onMessage(nx: String, text: String) { llega.countDown() }
        }
        val a = LanHub({ "nxaaaaaaaa" }, oye(), autoPing = false); val b = LanHub({ "nxbbbbbbbb" }, oye(), autoPing = false)
        try {
            a.start(); a.connect("127.0.0.1", b.start())
            assertTrue(sube.await(20, TimeUnit.SECONDS))
            fun d(k: String, i: Int) = (CuentaRed.shared.foto()[k]?.get(i) ?: 0L) - (antes[k]?.get(i) ?: 0L)
            repeat(5) { a.tick(1000L * it, 4000L) }
            assertTrue(a.send("nxbbbbbbbb", "x".repeat(3000))); assertTrue(llega.await(20, TimeUnit.SECONDS))
            // detrás del mensaje no queda ningún latido sin leer: b ya leyó los 5 y a ya mandó los 5
            assertTrue(d("latido", 0) >= 5, "latidos mandados ${d("latido", 0)}"); assertTrue(d("latido", 2) >= 5)
            assertTrue(d("local", 0) >= 3 && d("local", 1) >= 3000); assertTrue(d("local", 2) >= 3 && d("local", 3) >= 3000)
        } finally { a.stop(); b.stop() }
    }

    /** F-226: lo contado por un proceso que Android mata sigue ahí para el siguiente; ni el suyo ni lo de hace más de un día, ni un archivo roto. */
    @Test fun loContadoSobreviveAlProceso() {
        var disco: String? = null; val t0 = System.currentTimeMillis(); val q = java.util.concurrent.LinkedBlockingQueue<String>()
        val a = CuentaRed(); a.conDisco(100L, null, t0 - CuentaRed.CADA_MS) { q.put(it) }; a.nota("latido", true, 30); a.nota("latido", false, 30); disco = q.poll(10, java.util.concurrent.TimeUnit.SECONDS); assertNotNull(disco, "se escribe")
        val b = CuentaRed(); b.conDisco(200L, disco) { q.put(it) }; assertEquals(1, b.deAntes().length()); b.deAntes().getJSONObject(0).let { assertEquals(100L, it.getLong("ini")); assertEquals(1L, it.getJSONObject("red").getJSONArray("latido").getLong(0)) }
        b.nota("rele", true, 5); Thread.sleep(50); assertTrue(q.isEmpty(), "no en cada paquete")
        val c = CuentaRed(); c.conDisco(100L, disco) { }; assertEquals(0, c.deAntes().length(), "el mismo proceso"); c.conDisco(3L, disco, t0 + 90_000_000L) { }; assertEquals(0, c.deAntes().length()); c.conDisco(3L, "{roto", t0) { }; assertEquals(0, c.deAntes().length())
    }
}
