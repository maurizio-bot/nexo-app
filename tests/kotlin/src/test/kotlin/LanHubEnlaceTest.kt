import com.nexo.ble.LanHub
import java.net.InetAddress
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/** F-38: LanHub por una red concreta (Wi-Fi Aware): atar el socket es obligatorio y se cierra solo la conexión de esa red. */
class LanHubEnlaceTest {
    class Rec : LanHub.Listener {
        val down = CopyOnWriteArrayList<String>(); val msgs = CopyOnWriteArrayList<String>()
        override fun onUp(nx: String) {}
        override fun onDown(nx: String) { down.add(nx) }
        override fun onMessage(nx: String, text: String) { msgs.add(text) }
    }
    private fun espera(f: () -> Boolean): Boolean { val t0 = System.nanoTime(); while (System.nanoTime() - t0 < 20_000_000_000L) { if (f()) return true; Thread.sleep(5) }; return f() }
    private val lo = InetAddress.getByName("127.0.0.1")
    @Volatile private var hora = 1_000L
    private fun hub(id: String, r: Rec, prep: Boolean = false) = LanHub({ id }, r, autoPing = false, clock = { hora }, prepare = if (prep) { _ -> error("no debe usarse el Wi-Fi") } else null)

    @Test fun conectaPorSuRedYNoPorElWifi() {
        val ra = Rec(); val rb = Rec(); val a = hub("nxaaaaaaaa", ra, true); val b = hub("nxbbbbbbbb", rb)
        a.start(); var atado = 0; val fin = CopyOnWriteArrayList<Boolean>()
        a.connectPor(lo, b.start(), { atado++ }) { ok, _ -> fin.add(ok) }
        assertTrue(espera { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") && fin.size == 1 })
        assertEquals(listOf(true), fin.toList()); assertEquals(1, atado)
        assertTrue(a.send("nxbbbbbbbb", "hola")); assertTrue(espera { rb.msgs.contains("hola") })
        a.stop(); b.stop()
    }

    @Test fun siNoSePuedeAtarNoConecta() {
        val a = hub("nxaaaaaaaa", Rec()); val b = hub("nxbbbbbbbb", Rec()); val fin = CopyOnWriteArrayList<Boolean>()
        a.start(); a.connectPor(lo, b.start(), { throw java.io.IOException("sin red") }) { ok, _ -> fin.add(ok) }
        assertTrue(espera { fin.size == 1 }); assertEquals(listOf(false), fin.toList()); assertFalse(a.isUp("nxbbbbbbbb"))
        a.stop(); b.stop()
    }

    @Test fun cierraSoloLaDeEsaDireccionYCuentaElUso() {
        val ra = Rec(); val a = hub("nxaaaaaaaa", ra); val rb = Rec(); val b = hub("nxbbbbbbbb", rb); a.start()
        a.connectPor(lo, b.start(), {}) { _, _ -> }
        assertTrue(espera { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
        a.cuentaUso = true; b.cuentaUso = true
        val otra = InetAddress.getByName("127.0.0.9")
        assertEquals(-1L, a.quietoSi("nxbbbbbbbb", otra)); assertFalse(a.closeSi("nxbbbbbbbb", otra)); assertTrue(a.isUp("nxbbbbbbbb"))
        hora += 20_000; a.tick(hora, 4_000) // el latido no es uso
        assertEquals(20_000L, a.quietoSi("nxbbbbbbbb", lo))
        val rt = "{\"type\":\"rt\",\"v\":1}" // un aviso de fondo tampoco, ni para quien manda ni para quien recibe
        assertTrue(a.send("nxbbbbbbbb", rt)); assertTrue(espera { rb.msgs.contains(rt) })
        assertEquals(20_000L, a.quietoSi("nxbbbbbbbb", lo)); assertEquals(20_000L, b.quietoSi("nxaaaaaaaa", lo))
        assertTrue(a.send("nxbbbbbbbb", "x")); assertEquals(0L, a.quietoSi("nxbbbbbbbb", lo))
        assertTrue(espera { rb.msgs.contains("x") }); assertEquals(0L, b.quietoSi("nxaaaaaaaa", lo))
        assertTrue(a.closeSi("nxbbbbbbbb", lo)); assertTrue(espera { !b.isUp("nxaaaaaaaa") }); assertEquals(listOf("nxbbbbbbbb"), ra.down.toList())
        a.stop(); b.stop()
    }

    // F-38/F-210: la llamada por Wi-Fi Aware viaja en binario como por el Wi-Fi local, y llega el mismo texto
    @Test fun laLlamadaPorElEnlaceVaEnBinario() {
        val rb = Rec(); val a = hub("nxaaaaaaaa", Rec()); val b = hub("nxbbbbbbbb", rb); a.start()
        val bytes = java.util.concurrent.atomic.AtomicLong(0)
        val tubo = java.net.ServerSocket(0, 5, lo); val pb = b.start()
        fun pasa(de: java.net.Socket, x: java.net.Socket, cuenta: Boolean) = Thread { try { val bf = ByteArray(65536); while (true) { val n = de.getInputStream().read(bf); if (n < 0) break; if (cuenta) bytes.addAndGet(n.toLong()); x.getOutputStream().write(bf, 0, n) } } catch (e: Exception) {} }.apply { isDaemon = true }.start()
        Thread { val s = tubo.accept(); val d = java.net.Socket(lo, pb); pasa(s, d, true); pasa(d, s, false) }.apply { isDaemon = true }.start()
        a.connectPor(lo, tubo.localPort, {}) { _, _ -> }
        assertTrue(espera { a.isUp("nxbbbbbbbb") && b.isUp("nxaaaaaaaa") })
        val dato = java.util.Base64.getEncoder().encodeToString(ByteArray(30_000) { (it * 7).toByte() })
        val t = "{\"type\":\"vf\",\"v\":1,\"d\":\"$dato\",\"n\":7}"
        val antes = bytes.get(); assertTrue(a.send("nxbbbbbbbb", t)); assertTrue(espera { rb.msgs.contains(t) })
        assertTrue(bytes.get() - antes < 30_200, "viajaron ${bytes.get() - antes} bytes")
        a.stop(); b.stop(); tubo.close()
    }
}
