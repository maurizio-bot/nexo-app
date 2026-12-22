import com.nexo.ble.NetBg
import com.nexo.ble.NetChunkSpool
import com.nexo.ble.NetForApp
import com.nexo.ble.Secp256k1
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

// F-65 (22-12, matriz «tres estados»): con la app dormida la escucha de internet daba la ✓✓ de un archivo (o de un texto largo) al llegar su
// PRIMER trozo, y la de cualquier mensaje aunque no se hubiera podido guardar en disco: si el proceso moría, el otro lo daba por entregado
// y se perdía. La ✓✓ solo sale con lo COMPLETO en disco. El aviso sigue saliendo con el primer trozo.
class NetBgAcuseTest {
    private val kraw = ByteArray(32) { (it * 7 + 3).toByte() }
    private fun tmp(): File = Files.createTempDirectory("acuse").toFile()
    private fun trozo(t: String, m: String, i: Int, n: Int) = "{\"v\":1,\"t\":\"$t\",\"m\":\"$m\",\"i\":$i,\"n\":$n,\"d\":\"QUJD\"}"

    private inner class Banco(keep: NetForApp?, spool: NetChunkSpool? = NetChunkSpool(tmp())) {
        val p: Process = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        val lines = CopyOnWriteArrayList<String>()
        val avisos = CopyOnWriteArrayList<String>()
        private val rd = BufferedReader(InputStreamReader(p.inputStream))
        private val url = rd.readLine().removePrefix("URL ").trim()
        private val w = p.outputStream.bufferedWriter()
        val bg = NetBg({ _, _, id, _, _, _ -> avisos.add(id) })
        init {
            Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
            bg.spool = spool; bg.keep = keep
            bg.configure("nxbbbbbbbb", listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact("nxaaaaaaaa", "Ana", kraw)))
            bg.start()
        }
        fun manda(pj: String, n: String = "") {
            val body = JSONObject().put("t", 1).put("p", pj); if (n.isNotEmpty()) body.put("n", n)
            w.write("{\"kraw\":\"${Secp256k1.hex(kraw)}\",\"from\":\"nxaaaaaaaa\",\"to\":\"nxbbbbbbbb\",\"body\":$body}\n"); w.flush()
        }
        fun acuses(): List<String> {
            lines.removeIf { it.startsWith("EVENTS ") }
            w.write("DUMP\n"); w.flush()
            val t0 = System.currentTimeMillis()
            while (lines.none { it.startsWith("EVENTS ") } && System.currentTimeMillis() - t0 < 5000) Thread.sleep(20)
            val evs = JSONArray(lines.last { it.startsWith("EVENTS ") }.removePrefix("EVENTS "))
            return (0 until evs.length()).mapNotNull { NetBg.open(kraw, "nxbbbbbbbb", "nxaaaaaaaa", evs.getJSONObject(it).getString("content")) }
                .mapNotNull { try { JSONObject(it.getString("p")) } catch (e: Exception) { null } }.filter { it.optString("type") == "ack" }.map { it.getString("msgId") }
        }
        fun hasta(ms: Long = 10000, f: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (System.currentTimeMillis() - t0 < ms) { if (f()) return true; Thread.sleep(50) }; return false }
        // «testigo»: un mensaje suelto mandado DESPUÉS; con su aviso dado, lo de antes ya pasó por el nativo
        fun testigo(id: String) { manda("{\"type\":\"chat\",\"msgId\":\"$id\"}", id); assertTrue(hasta { id in avisos }, "el testigo $id no llegó: $avisos") }
        fun fin() { bg.stop(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    private fun enTrozos(t: String) {
        val b = Banco(NetForApp(File(tmp(), NetForApp.FILE)))
        try {
            b.manda(trozo(t, "largo123", 0, 3), "largo123")
            b.manda(trozo(t, "largo123", 2, 3))
            b.testigo("tst1")
            assertTrue("largo123" in b.avisos, "el aviso sale con el primer trozo")
            assertTrue(b.hasta { "tst1" in b.acuses() }, "el mensaje suelto guardado sí se confirma")
            assertFalse("largo123" in b.acuses(), "✓✓ con 2 de 3 trozos en disco ($t)")
            b.manda(trozo(t, "largo123", 1, 3))
            assertTrue(b.hasta { "largo123" in b.acuses() }, "completo en disco: ✓✓ ($t)")
            assertEquals(4, b.bg.drainForApp().size, "todo para la app")
        } finally { b.fin() }
    }
    @Test fun archivoSoloConfirmaCompleto() = enTrozos("f")
    @Test fun textoLargoSoloConfirmaCompleto() = enTrozos("c")

    // El trozo que trae el aviso puede llegar el último (varios relés)
    @Test fun elPrimerTrozoLlegaElUltimo() {
        val b = Banco(NetForApp(File(tmp(), NetForApp.FILE)))
        try {
            b.manda(trozo("f", "alreves1", 1, 2)); b.manda(trozo("f", "alreves1", 0, 2), "alreves1")
            assertTrue(b.hasta { "alreves1" in b.acuses() })
        } finally { b.fin() }
    }

    // Sin poder escribir en disco (la carpeta no existe ni se puede crear): queda en memoria para la app y NO se confirma
    @Test fun sinDiscoNoConfirma() {
        val roto = File(File(tmp(), "f").also { it.writeText("x") }, "no/" + NetForApp.FILE)
        val b = Banco(NetForApp(roto), null)
        try {
            b.testigo("sindisco1"); Thread.sleep(800)
            assertEquals(emptyList(), b.acuses(), "✓✓ de algo que solo está en memoria")
            assertEquals(1, b.bg.drainForApp().size, "queda para la app")
        } finally { b.fin() }
    }

    // Buzón lleno: antes salía lo más viejo, que ya tenía su ✓✓ (se perdía); ahora lo nuevo espera en memoria sin ✓✓ (el otro insiste)
    @Test fun buzonLlenoNoTiraLoConfirmado() {
        val dir = tmp(); val b = Banco(NetForApp(File(dir, NetForApp.FILE), maxCount = 2))
        try {
            b.testigo("lleno1"); b.testigo("lleno2"); b.testigo("lleno3"); Thread.sleep(800)
            assertEquals(listOf("lleno1", "lleno2"), b.acuses().sorted(), "✓✓ solo de lo que está en disco")
            assertEquals(2, NetForApp(File(dir, NetForApp.FILE)).size(), "lo confirmado sigue en disco")
            assertEquals(3, b.bg.drainForApp().size, "y los tres pasan a la app")
        } finally { b.fin() }
    }

    // M1b: un texto largo que SIGUE desde donde quedó (ro > 0): lo de antes lo tiene la app en memoria, no este disco → lo confirma ella
    @Test fun loQueSigueDeUnIntentoAnteriorNoLoConfirmaElNativo() {
        val b = Banco(NetForApp(File(tmp(), NetForApp.FILE)))
        try {
            b.manda(JSONObject(trozo("c", "sigue123", 0, 2)).put("ro", 500).toString(), "sigue123"); b.manda(trozo("c", "sigue123", 1, 2))
            b.testigo("tst2"); assertTrue(b.hasta { "tst2" in b.acuses() })
            assertFalse("sigue123" in b.acuses())
        } finally { b.fin() }
    }

    // Lo que ya se llevó la app a medias no cuenta como «en disco»: el último trozo suelto no da la ✓✓
    @Test fun recogidoAMediasNoSeConfirma() {
        val b = Banco(NetForApp(File(tmp(), NetForApp.FILE)))
        try {
            b.manda(trozo("f", "medias12", 0, 2), "medias12"); b.testigo("tst3")
            assertEquals(2, b.bg.drainForApp().size)
            b.manda(trozo("f", "medias12", 1, 2)); b.testigo("tst4"); assertTrue(b.hasta { "tst4" in b.acuses() })
            assertFalse("medias12" in b.acuses())
        } finally { b.fin() }
    }
}
