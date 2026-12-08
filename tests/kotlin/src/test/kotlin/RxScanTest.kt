import com.nexo.ble.RxScan
import org.json.JSONObject
import kotlin.test.*

// Arreglos 3247 (zona 6): el reensamblado incremental da lo mismo que el de siempre (referencia copiada de PluginRx.kt antes del
// cambio) con cualquier troceo, y no vuelve a recorrer lo pendiente con cada trozo.
class RxScanTest {
    // Referencia: el algoritmo de antes (recorre todo desde el principio).
    private fun refExtract(buffer: String): Pair<String, String>? {
        var i = 0
        while (i < buffer.length) {
            while (i < buffer.length && buffer[i] != '{') i++
            if (i >= buffer.length) return null
            val startIdx = i; var bc = 0; var inS = false; var esc = false; var j = i
            while (j < buffer.length) {
                val c = buffer[j]
                if (esc) { esc = false; j++; continue }
                if (c == '\\') { esc = true; j++; continue }
                if (c == '"') { inS = !inS; j++; continue }
                if (!inS) {
                    if (c == '{') bc++ else if (c == '}') {
                        bc--
                        if (bc == 0) {
                            val cand = buffer.substring(startIdx, j + 1)
                            if (!RxScan.defaultValid(cand)) { i = startIdx + 1; break }
                            return cand to buffer.substring(j + 1)
                        }
                    }
                }
                j++
            }
            if (j >= buffer.length) return null
        }
        return null
    }
    private fun refAll(chunks: List<String>): List<String> {
        val out = ArrayList<String>(); var rem = ""
        for (ch in chunks) { rem += ch; while (true) { val e = refExtract(rem) ?: break; out.add(e.first); rem = e.second } }
        return out
    }
    private fun newAll(chunks: List<String>): List<String> {
        val out = ArrayList<String>(); val sb = StringBuilder(); val sc = RxScan()
        for (ch in chunks) { sb.append(ch); while (true) { out.add(sc.take(sb) ?: break) } }
        return out
    }
    private fun chop(s: String, rnd: java.util.Random): List<String> {
        val r = ArrayList<String>(); var i = 0
        while (i < s.length) { val n = 1 + rnd.nextInt(30); r.add(s.substring(i, minOf(s.length, i + n))); i += n }
        return r
    }

    @Test fun igualQueAntesConCualquierTroceo() {
        val flujo = listOf(
            """{"type":"chat","t":"hola {no} \"cuenta\" }"}""",
            "basura{no es json}",
            """{"type":"kx","b2":{"v":2,"a":{"b":1}},"s":"\\"}""",
            """{"a":"é{"}""",
            "}}}{{",
            """{"type":"lp","n":1}""",
        ).joinToString("")
        val rnd = java.util.Random(7)
        repeat(300) {
            val ch = chop(flujo, rnd)
            assertEquals(refAll(ch), newAll(ch), "troceo $ch")
        }
        assertEquals(3, newAll(listOf(flujo)).size.coerceAtMost(3))
    }

    @Test fun unTextoGrandeEnTrozosChicosNoEsCuadratico() {
        val texto = "x".repeat(2_000_000)
        val msg = JSONObject().put("type", "chat").put("t", texto).toString()
        val sb = StringBuilder(); val sc = RxScan(); var got: String? = null
        val t0 = System.nanoTime()
        var i = 0
        while (i < msg.length) { sb.append(msg, i, minOf(msg.length, i + 20)); i += 20; sc.take(sb)?.let { got = it } }
        val ms = (System.nanoTime() - t0) / 1_000_000
        assertEquals(msg, got)
        assertTrue(ms < 5000, "2 MB en trozos de 20: $ms ms (antes, O(n²): minutos)")
    }

    @Test fun siElBufferSeVaciaPorFueraSeReinicia() {
        val sb = StringBuilder("{\"a\":\"xxxxxxxx"); val sc = RxScan()
        assertNull(sc.take(sb))
        sb.setLength(0); sb.append("{\"b\":1}")
        assertEquals("{\"b\":1}", sc.take(sb))
    }
}
