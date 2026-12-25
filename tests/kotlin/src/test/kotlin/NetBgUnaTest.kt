import com.nexo.ble.NetBg
import com.nexo.ble.Secp256k1
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/** F-170: la escucha nativa de verdad con un relé como nos.lol y nostr.mom (una clave por conexión, 20 intentos en toda ella, leer no la pide):
 *  no queda «en pausa por identificarse» y un contacto añadido después se oye enseguida (antes, hasta 10 min). Relé: netbg_helper.mjs relay una. */
class NetBgUnaTest {
    private val helper = File("netbg_helper.mjs").takeIf { it.exists() } ?: File("tests/kotlin/netbg_helper.mjs")
    private fun kraw(i: Int) = ByteArray(32) { (it * 7 + i).toByte() }
    private fun nx(i: Int) = "nxaaaaaa" + (10 + i)

    @Test fun unaClavePorConexion() {
        val p = ProcessBuilder(listOf("node", helper.path, "relay", "una")).redirectErrorStream(false).start()
        val rd = p.inputStream.bufferedReader(); val url = rd.readLine().removePrefix("URL ").trim()
        Thread { try { while (rd.readLine() != null) { } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val w = p.outputStream.bufferedWriter(); val got = CopyOnWriteArrayList<String>(); val log = CopyOnWriteArrayList<String>()
        val bg = NetBg({ _, _, msgId, _, _, _ -> got.add(msgId) }, { log.add(it) }, { _, _ -> })
        fun configura(n: Int) = bg.configure("nxbbbbbbbb", listOf(url), System.currentTimeMillis() - 60_000, (0 until n).map { NetBg.Contact(nx(it), "C$it", kraw(it)) })
        fun manda(i: Int, id: String) { w.write("{\"kraw\":\"${Secp256k1.hex(kraw(i))}\",\"from\":\"${nx(i)}\",\"to\":\"nxbbbbbbbb\",\"body\":{\"t\":1,\"p\":\"x\",\"n\":\"$id\"}}\n"); w.flush() }
        fun llega(id: String): Boolean { val t0 = System.currentTimeMillis(); while (id !in got && System.currentTimeMillis() - t0 < 8000) Thread.sleep(50); return id in got }
        try {
            configura(26); bg.start(); Thread.sleep(2500)
            manda(25, "m1"); assertTrue(llega("m1"), "el último de los 26: $log")
            configura(27); Thread.sleep(500); manda(26, "m2"); assertTrue(llega("m2"), "el añadido después: $log")
            assertTrue(log.none { "limita la identificación" in it }, "sin pausa: $log")
        } finally { bg.stop(); p.destroy() }
    }
}
