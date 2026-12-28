import com.nexo.ble.NetBg
import com.nexo.ble.Secp256k1
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/** F-240: cada paso de la app al teléfono volvía a identificar TODAS las etiquetas en el relé que las quiere todas (offchain.pub: 1.507 de las 2.073
 *  del teléfono en un día). La escucha de verdad (NetBg) con un relé que lo exige (netbg_helper.mjs relay): se para como al volver a la app y
 *  se arranca como al ocultarla. */
class NetBgDescansaTest {
    private val helper = File("netbg_helper.mjs").takeIf { it.exists() } ?: File("tests/kotlin/netbg_helper.mjs")
    private val yo = "nxbbbbbbbb"
    private fun kraw(i: Int) = ByteArray(32) { (it * 7 + i).toByte() }
    private fun nx(i: Int) = "nxaaaaaa" + (10 + i)

    private inner class Mesa(val n: Int = 10) : AutoCloseable {
        val p = ProcessBuilder(listOf("node", helper.path, "relay")).start(); val lines = CopyOnWriteArrayList<String>(); val w = p.outputStream.bufferedWriter()
        init { val rd = p.inputStream.bufferedReader(); Thread { try { while (true) lines.add(rd.readLine() ?: break) } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        val url = espera("URL ")
        val got = CopyOnWriteArrayList<String>(); val log = CopyOnWriteArrayList<String>(); val bg = NetBg({ _, _, msgId, _, _, _ -> got.add(msgId) }, { log.add(it) }, { _, _ -> })
        fun espera(pre: String, de: Int = 0): String { assertTrue(Hecho.espera { lines.drop(de).any { it.startsWith(pre) } }, "no llegó $pre: $lines"); return lines.drop(de).first { it.startsWith(pre) }.removePrefix(pre).trim() }
        fun pide(c: String, pre: String): String { val k = lines.size; w.write(c + "\n"); w.flush(); return espera(pre, k) }
        fun rele(): JSONObject = JSONObject(pide("STATS", "STATS "))
        fun auths() = rele().getInt("auths")
        fun configura(k: Int = n) = bg.configure(yo, listOf(url), System.currentTimeMillis() - 60_000, (0 until k).map { NetBg.Contact(nx(it), "C$it", kraw(it)) })
        fun manda(i: Int, id: String) = pide(JSONObject().put("kraw", Secp256k1.hex(kraw(i))).put("from", nx(i)).put("to", yo).put("body", JSONObject().put("t", 1).put("p", "x").put("n", id)).toString(), "PUBLISHED ")
        /** Vuelve la app: tiene un relé vivo y el teléfono para (PluginRelevo). */
        fun vuelve() { bg.relevo = true; bg.stop() }
        fun seOculta(k: Int = n) { configura(k); bg.start(); assertTrue(Hecho.escucha(bg), "escucha: $log") }
        override fun close() { try { bg.stop() } catch (e: Exception) { }; p.destroy() }
    }

    @Test fun volverUnRatoALaAppNoIdentificaTodoOtraVez() = Mesa().use { m ->
        m.bg.setNet("wifi"); m.seOculta(); m.manda(0, "a"); assertTrue(Hecho.espera { "a" in m.got })
        val antes = m.auths(); assertTrue(antes >= 20, "una por etiqueta: $antes")
        for (v in 1..3) {
            m.vuelve(); Thread.sleep(2500); m.manda(v, "con la app $v"); Thread.sleep(300); assertFalse("con la app $v" in m.got, "con la app a la vista recibe ella, no el teléfono")
            m.seOculta(); m.manda(v, "detrás $v"); assertTrue(Hecho.espera { "detrás $v" in m.got && "con la app $v" in m.got }, "detrás llega todo: ${m.got} ${m.log}")
        }
        assertEquals(antes, m.auths(), "sin identificarse otra vez en cada paso")
    }
}
