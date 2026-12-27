import com.nexo.ble.CuentaRed
import com.nexo.ble.LanHub
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.Socket
import java.util.Base64
import java.util.Random
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * F-210 (videollamada por el Wi-Fi local): cada imagen y cada voz cifradas viajaban como texto (base64), un tercio más de lo que ocupan. Entre dos
 * teléfonos que lo entienden van en binario; al otro lado sale EL MISMO texto, letra por letra. Con uno que no lo dice, como siempre.
 */
class LanCortoTest {
    class Rec : LanHub.Listener {
        val up = CopyOnWriteArrayList<String>(); val msgs = CopyOnWriteArrayList<String>(); val down = CopyOnWriteArrayList<String>()
        override fun onUp(nx: String) { up.add(nx) }
        override fun onDown(nx: String) { down.add(nx) }
        override fun onMessage(nx: String, text: String) { msgs.add(text) }
    }
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val azar = Random(7)
    private fun espera(f: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (System.currentTimeMillis() - t0 < 5000) { if (f()) return true; Thread.sleep(10) }; return f() }
    private fun b64(n: Int): String { val b = ByteArray(n); azar.nextBytes(b); return Base64.getEncoder().encodeToString(b) }
    private fun vf(n: Int, k: String = "", s: Int = 5) = """{"type":"vf","c":"abcdef0123456789abcdef01","s":$s,"d":"${b64(n)}"${if (k.isEmpty()) "" else ""","k":"$k""""}}"""
    private fun hub(id: String, r: Rec, c: CuentaRed) = LanHub({ id }, r, autoPing = false, red = c)
    private fun dos(f: (LanHub, LanHub, Rec, Rec, CuentaRed, CuentaRed) -> Unit) {
        val ra = Rec(); val rb = Rec(); val ca = CuentaRed(); val cb = CuentaRed(); val a = hub(A, ra, ca); val b = hub(B, rb, cb)
        try {
            a.start(); a.connect("127.0.0.1", b.start()); assertTrue(espera { a.isUp(B) && b.isUp(A) }); a.markVerified(B); b.markVerified(A)
            f(a, b, ra, rb, ca, cb)
        } finally { a.stop(); b.stop() }
    }

    @Test fun laLlamadaPesaUnCuartoMenosYLlegaIgual() = dos { a, b, ra, rb, ca, cb ->
        val van = (0 until 150).flatMap { listOf(vf(3300 + it, "v", it), vf(170 + it % 40, "", it)) }
        for (t in van) assertTrue(a.send(B, t))
        assertTrue(espera { rb.msgs.size == van.size }); assertEquals(van, rb.msgs.toList())
        val vuelta = vf(3301, "v"); assertTrue(b.send(A, vuelta)); assertTrue(espera { ra.msgs.size == 1 }); assertEquals(vuelta, ra.msgs[0])
        val texto = van.sumOf { it.length }.toLong(); val sale = ca.foto()["local"]!!; val entra = cb.foto()["local"]!!
        println("LANCORTO texto=$texto en la red=${sale[1]} (${100 * sale[1] / texto} %) paquetes=${sale[0]}")
        assertTrue(sale[1] <= texto * 78 / 100, "en la red ${sale[1]} de $texto")
        assertEquals(sale[1], entra[3], "lo recibido se cuenta como lo que viajó"); assertEquals(sale[0], entra[2])
        assertEquals(150L * 3 + 150, sale[0], "una imagen de 3,3 KB: 3 paquetes, no 4")
    }

    @Test fun loRaroViajaTalCual() = dos { a, _, _, rb, _, _ ->
        val d = b64(300)
        val raros = listOf("hola ñ €", """{"type":"vf"}""", """{"type":"vf","c":"x","s":1,"d":""}""", """{"type":"vf","c":"x","s":1,"d":"$d""", """{"type":"vf","c":"ñ€","s":1,"d":"$d","k":"v"}""",
            """{"type":"vf","c":"x","s":1,"d":"${d.dropLast(1)}*"}""", """{"type":"vf","c":"x","s":1,"d":"${d}A"}""", """{"type":"vf","c":"x","s":1,"d":"${"A".repeat(98)}B="}""", """{"type":"vf","c":"x","s":1,"d":"${"A".repeat(97)}B=="}""",
            """{"type":"vf","c":"${"y".repeat(70000)}","s":1,"d":"$d"}""", """{"type":"vf","c":"x","s":1,"d":"$d","z":"${"y".repeat(70000)}"}""", """{"type":"vf","c":"x","s":1,"d":"${d.take(200)}\n$d"}""", """{"type":"chat","d":"$d"}""", "\u0001\u0000\u0002hola")
        for (t in raros) assertTrue(a.send(B, t))
        assertTrue(espera { rb.msgs.size == raros.size }, "llegaron ${rb.msgs.size} de ${raros.size}"); assertEquals(raros, rb.msgs.toList())
    }

    // Uno que no dice que lo entiende (otra versión): recibe el texto de siempre, y lo que él manda entra igual
    private fun crudo(saludo: String, f: (LanHub, Rec, DataInputStream, DataOutputStream) -> Unit) {
        val r = Rec(); val h = hub(A, r, CuentaRed()); val s = Socket("127.0.0.1", h.start())
        try {
            val o = DataOutputStream(s.getOutputStream()); val i = DataInputStream(s.getInputStream()); s.soTimeout = 5000
            escribe(o, saludo.toByteArray()); lee(i); assertTrue(espera { h.isUp(B) }); h.markVerified(B); f(h, r, i, o)
        } finally { s.close(); h.stop() }
    }
    private fun escribe(o: DataOutputStream, b: ByteArray) { o.writeInt(b.size); o.write(b); o.flush() }
    private fun lee(i: DataInputStream): ByteArray { val b = ByteArray(i.readInt()); i.readFully(b); return b }

    @Test fun conQuienNoLoEntiendeVaComoSiempre() = crudo("""{"h":1,"nx":"$B"}""") { h, r, i, o ->
        val t = vf(3300, "v"); assertTrue(h.send(B, t)); assertEquals(t, String(lee(i)))
        escribe(o, t.toByteArray()); assertTrue(espera { r.msgs.size == 1 }); assertEquals(t, r.msgs[0])
    }

    @Test fun unMarcoCortoMalHechoSoloCierraEsaConexion() {
        for (m in listOf(byteArrayOf(-1), byteArrayOf(-1, 0, 0), byteArrayOf(-1, 127, 127, 0, 0, 65), byteArrayOf(-1, 0, 3, 0, 9, 65, 65, 65, 1))) crudo("""{"h":1,"nx":"$B","b":1}""") { h, r, _, o ->
            escribe(o, m); assertTrue(espera { !h.isUp(B) }, "sigue abierta con ${m.toList()}"); assertTrue(r.msgs.isEmpty())
        }
    }
}
