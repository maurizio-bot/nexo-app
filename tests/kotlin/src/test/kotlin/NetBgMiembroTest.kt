import com.nexo.ble.NetBg
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetForApp
import com.nexo.ble.Secp256k1
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.io.path.createTempDirectory
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// F-84: con la app oculta, el nativo escucha también a los miembros de mis grupos que NO son contactos (gm). De ellos solo avisa lo del grupo:
// ni suena una llamada, ni avisa ni confirma lo del chat 1 a 1, ni contesta su saludo (no le digo que estoy en línea). Todo queda para la app.
class NetBgMiembroTest {
    private val kraw = ByteArray(32) { (it * 5 + 2).toByte() }
    private val de = "nxaaaaaaaa"; private val yo = "nxbbbbbbbb"

    private fun corre(gm: Boolean): Triple<List<String>, Int, Int> {
        val p = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        val lines = CopyOnWriteArrayList<String>(); val avisos = CopyOnWriteArrayList<String>()
        val rd = BufferedReader(InputStreamReader(p.inputStream)); val url = rd.readLine().removePrefix("URL ").trim(); val w = p.outputStream.bufferedWriter()
        val bg = NetBg({ _, _, id, call, g, _ -> avisos.add(id + (if (call) "|llamada" else "") + "|" + g) })
        Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        bg.keep = NetForApp(File(createTempDirectory("gm").toFile(), NetForApp.FILE))
        fun manda(b: JSONObject) { w.write("{\"kraw\":\"${Secp256k1.hex(kraw)}\",\"from\":\"$de\",\"to\":\"$yo\",\"body\":$b}\n"); w.flush() }
        fun chat(id: String, extra: String = "") = JSONObject().put("t", System.currentTimeMillis()).put("n", id).put("p", "{\"v\":1,\"type\":\"chat\",\"msgId\":\"$id\"$extra}")
        try {
            bg.configure(yo, listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact(de, "Ana", kraw, gm = gm)))
            bg.start()
            manda(JSONObject().put("t", System.currentTimeMillis()).put("w", 1).put("h", 1))
            manda(chat("privado1"))
            manda(chat("cs0123456789ab", ",\"cl\":1").put("cl", 1))
            manda(chat("gm123abc_bbbbbbbb", ",\"gr\":\"gr12345678\""))
            val t0 = System.currentTimeMillis()
            while (avisos.none { it.startsWith("gm123abc") } && System.currentTimeMillis() - t0 < 10000) Thread.sleep(50)
            Thread.sleep(700)
            w.write("DUMP\n"); w.flush()
            val t1 = System.currentTimeMillis()
            while (lines.none { it.startsWith("EVENTS ") } && System.currentTimeMillis() - t1 < 5000) Thread.sleep(20)
            val evs = JSONArray(lines.last { it.startsWith("EVENTS ") }.removePrefix("EVENTS "))
            val mios = (0 until evs.length()).count { NetBg.open(kraw, yo, de, evs.getJSONObject(it).getString("content")) != null }
            return Triple(avisos.toList(), mios, bg.drainForApp().size)
        } finally { bg.stop(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    @Test fun deUnMiembroSoloAvisaLoDelGrupo() {
        val (avisos, salio, paraApp) = corre(true)
        assertEquals(listOf("gm123abc_bbbbbbbb"), avisos.map { it.substringBefore("|") }, "avisos: $avisos")
        assertEquals(0, salio, "a un miembro que no es contacto no le sale nada (ni saludo ni ✓✓)")
        assertEquals(3, paraApp, "los tres mensajes quedan para la app")
    }
    @Test fun deUnContactoComoSiempre() {
        val (avisos, salio, _) = corre(false)
        assertTrue(avisos.any { it.startsWith("privado1") } && avisos.any { it.contains("|llamada") } && avisos.any { it.startsWith("gm123abc") }, "avisos: $avisos")
        assertTrue(salio >= 2, "saludo y ✓✓ de siempre: $salio")
    }
    // Un miembro que no es contacto pide agregarme: avisa, como la solicitud de cualquiera (y la de un contacto, no)
    private fun avisaSolicitud(gm: Boolean): Boolean {
        val p = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        val rd = BufferedReader(InputStreamReader(p.inputStream)); val url = rd.readLine().removePrefix("URL ").trim(); val w = p.outputStream.bufferedWriter()
        Thread { try { while (rd.readLine() != null) { } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val req = CopyOnWriteArrayList<String>(); val bg = NetBg({ _, _, _, _, _, _ -> }, onRequest = { req.add(it.from) })
        val keep = NetForApp(File(createTempDirectory("gm").toFile(), NetForApp.FILE)); bg.keep = keep
        try {
            bg.configure(yo, listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact(de, "Ana", kraw, gm = gm))); bg.start(); Thread.sleep(1500)
            w.write("{\"req\":{\"from\":\"$de\",\"to\":\"$yo\",\"t\":\"req\",\"name\":\"Ana\"}}\n"); w.flush()
            val t0 = System.currentTimeMillis(); while (bg.daForApp().evs.isEmpty() && System.currentTimeMillis() - t0 < 10000) Thread.sleep(50)
            Thread.sleep(300); return de in req
        } finally { bg.stop(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
    @Test fun laSolicitudDeUnMiembroAvisa() { assertTrue(avisaSolicitud(true)); assertTrue(!avisaSolicitud(false), "la de un contacto no avisa") }
    @Test fun seGuardaQueEsMiembro() {
        val c = NetBgSaved.Config(yo, listOf("wss://a.example"), 5L, listOf(NetBg.Contact(de, "Ana", kraw, gm = true), NetBg.Contact("nxcccccccc", "Eva", kraw)))
        assertEquals(listOf(true, false), NetBgSaved.configFrom(NetBgSaved.configJson(c))!!.contacts.map { it.gm })
    }
}
