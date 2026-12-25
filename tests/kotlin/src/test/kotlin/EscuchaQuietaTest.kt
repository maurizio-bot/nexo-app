import com.nexo.ble.NetBg
import java.io.File
import java.security.MessageDigestSpi
import java.security.MessageDigest
import java.security.Provider
import java.security.Security
import java.util.concurrent.atomic.AtomicLong
import kotlin.test.*

/** F-32: con la app detrás y sin que pase nada, el repaso de la escucha nativa (cada 5 s) volvía a sacar a qué relé le toca cada etiqueta: un
 *  SHA-256 por etiqueta, por relé de la lista y por relé abierto, miles cada vez, todo el día. Se cuentan los SHA-256 de verdad (un proveedor
 *  de Java que los cuenta): quieta, casi ninguno. Relés: netbg_helper.mjs relay. */
class EscuchaQuietaTest {
    class Contado : MessageDigestSpi() {
        private val md = MessageDigest.getInstance("SHA-256", "SUN")
        override fun engineUpdate(b: Byte) = md.update(b)
        override fun engineUpdate(b: ByteArray, o: Int, n: Int) = md.update(b, o, n)
        override fun engineDigest(): ByteArray { cuenta.incrementAndGet(); return md.digest() }
        override fun engineReset() = md.reset()
        override fun engineGetDigestLength() = 32
    }
    class Cuenta : Provider("CuentaSha", "1", "") { init { put("MessageDigest.SHA-256", Contado::class.java.name) } }
    companion object { val cuenta = AtomicLong() }
    private val helper = File("netbg_helper.mjs").takeIf { it.exists() } ?: File("tests/kotlin/netbg_helper.mjs")

    @Test fun quietaNoRepiteElReparto() {
        val ps = List(5) { ProcessBuilder(listOf("node", helper.path, "relay")).redirectErrorStream(false).start() }
        val bg = NetBg({ _, _, _, _, _, _ -> }, { }, { _, _ -> })
        Security.insertProviderAt(Cuenta(), 1)
        try {
            val urls = ps.map { p -> val rd = p.inputStream.bufferedReader(); val u = rd.readLine().removePrefix("URL ").trim(); Thread { try { while (rd.readLine() != null) { } } catch (e: Exception) { } }.apply { isDaemon = true; start() }; u }
            bg.configure("nxbbbbbbbb", urls, System.currentTimeMillis() - 60_000, (0 until 20).map { NetBg.Contact("nxaaaaaa" + (10 + it), "C$it", ByteArray(32) { j -> (j * 7 + it).toByte() }, urls, true, true) }, ru = urls)
            bg.start()
            val t0 = System.currentTimeMillis(); while (bg.openUrls().size < 5 && System.currentTimeMillis() - t0 < 20_000) Thread.sleep(50)
            assertEquals(5, bg.openUrls().size, "los relés abren")
            // ya asentada: hasta que un repaso entero (5 s) no traiga identificaciones nuevas; 40 s como mucho
            var antes: Long; val t1 = System.currentTimeMillis()
            do { antes = cuenta.get(); Thread.sleep(11_000) } while (cuenta.get() - antes > 100 && System.currentTimeMillis() - t1 < 40_000)
            assertTrue(antes > 0, "el contador cuenta")
            antes = cuenta.get(); Thread.sleep(11_000); val n = cuenta.get() - antes
            println("  SHA-256 en 11 s quieta (dos repasos), 20 contactos y 5 relés: $n")
            assertTrue(n <= 100, "$n SHA-256 sin que pase nada")
        } finally { bg.stop(); Security.removeProvider("CuentaSha"); ps.forEach { it.destroy() } }
    }
}
