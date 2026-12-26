import com.nexo.ble.NetBg
import com.nexo.ble.NetOutbox
import com.nexo.ble.Secp256k1
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * F-100 (dueño 23-12): un solo servicio despierta la app cerrada. Con ese servicio caído:
 *  1. Quien manda con la app cerrada: el toque que no salió se repite (antes, uno por mensaje y nunca más hasta abrir la app).
 *  2. Quien recibe dormido: si las conexiones con los relés se quedaron muertas sin avisar (la red las olvidó), el repaso de la alarma
 *     (~15 min) lo nota y las rehace (antes la alarma no miraba internet y el mensaje esperaba a que algo despertara al teléfono).
 */
class NetBgToqueTest {
    private val kraw = ByteArray(32) { (it * 7 + 3).toByte() }
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"
    private fun hasta(ms: Long = Hecho.TOPE_MS, f: () -> Boolean): Boolean = Hecho.espera(ms, f)

    /** Entre NetBg y el relé: `congela` deja las conexiones abiertas pero mudas en los dos sentidos (las nuevas funcionan). */
    private class Paso(destino: URI) {
        private val srv = ServerSocket(0, 50, java.net.InetAddress.getByName("127.0.0.1"))
        private class Con(val a: Socket, val b: Socket) { @Volatile var muda = false }
        private val cons = CopyOnWriteArrayList<Con>()
        val url = "ws://127.0.0.1:${srv.localPort}"
        val abiertas get() = cons.size
        init {
            hilo { while (true) { val a = srv.accept(); val c = Con(a, Socket(destino.host, destino.port)); cons.add(c); hilo { copia(c, c.a, c.b) }; hilo { copia(c, c.b, c.a) } } }
        }
        private fun hilo(f: () -> Unit) { Thread { try { f() } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        private fun copia(c: Con, de: Socket, a: Socket) {
            val buf = ByteArray(8192); val i = de.getInputStream(); val o = a.getOutputStream()
            while (true) { val n = i.read(buf); if (n < 0) break; if (!c.muda) { o.write(buf, 0, n); o.flush() } }
            if (!c.muda) { a.close(); de.close() }
        }
        fun congela() { cons.forEach { it.muda = true } }
        fun fin() { srv.close(); cons.forEach { it.a.close(); it.b.close() } }
    }

    private inner class Banco(wake: (String, String) -> Unit = { _, _ -> }) {
        private val p: Process = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        private val rd = BufferedReader(InputStreamReader(p.inputStream))
        val paso = Paso(URI(rd.readLine().removePrefix("URL ").trim()))
        private val w = p.outputStream.bufferedWriter()
        val avisos = CopyOnWriteArrayList<String>(); val logs = CopyOnWriteArrayList<String>()
        val bg = NetBg({ _, _, id, _, _, _ -> avisos.add(id) }, { logs.add(it) }, wake = wake)
        init {
            Thread { try { while (rd.readLine() != null) { } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
            bg.configure(B, listOf(paso.url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact(A, "Ana", kraw)))
            bg.setNet("wifi"); bg.start()
        }
        fun manda(id: String) {
            val body = JSONObject().put("t", 1).put("n", id).put("p", "{\"type\":\"chat\",\"msgId\":\"$id\"}")
            w.write("{\"kraw\":\"${Secp256k1.hex(kraw)}\",\"from\":\"$A\",\"to\":\"$B\",\"body\":$body}\n"); w.flush()
        }
        fun fin() { bg.stop(); paso.fin(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
    // Por reflexión: con el NetBg de antes no existen
    private fun toqueFin(bg: NetBg, token: String, code: Int) { bg.javaClass.methods.firstOrNull { it.name == "toqueFin" }?.invoke(bg, token, code) }
    private fun repasa(bg: NetBg, contesta: Long = 1500L): Boolean = try {
        val k = Class.forName("com.nexo.ble.NetBgVida"); val m = k.methods.first { it.name == "repasa" }
        m.invoke(k.getField("INSTANCE").get(null), bg, 500L, contesta, null) as Boolean
    } catch (e: ClassNotFoundException) { false }

    @Test fun elToqueQueNoSalioSeRepite() {
        val tok = "s1." + "T".repeat(40); val toques = CopyOnWriteArrayList<Long>()
        var b: Banco? = null // el servicio falla las dos primeras veces y vuelve en la 3.ª (por cuenta, no por reloj)
        try {
            b = Banco { _, t -> toques.add(System.currentTimeMillis()); val bg = b?.bg; if (bg != null) toqueFin(bg, t, if (toques.size < 3) 503 else 200) }
            b.bg.javaClass.methods.firstOrNull { it.name.startsWith("getToques") }?.invoke(b.bg)?.let { q -> q.javaClass.methods.first { it.name == "setEsperas" }.invoke(q, listOf(1000L, 1000L)) }
            b.bg.outboxSet(listOf(NetOutbox.Item("msj_100a", A, "{\"v\":1,\"type\":\"chat\",\"msgId\":\"msj_100a\"}", System.currentTimeMillis(), tok, "")), "", "https://sender.test/wake")
            assertTrue(hasta { toques.size >= 1 }, "primer toque: ${b.logs}")
            assertTrue(hasta { toques.size >= 2 }, "con el servicio caído el toque no se repitió")
            assertTrue(hasta { toques.size >= 3 }, "sale al volver el servicio")
            Thread.sleep(7000)
            assertEquals(3, toques.size, "salió: no se repite más")
        } finally { b?.fin() }
    }

    @Test fun conexionMudaSeRehaceConElRepasoDeLaAlarma() {
        val b = Banco()
        try {
            b.manda("vivo0001"); assertTrue(hasta { b.avisos.contains("vivo0001") }, "escucha: ${b.logs}")
            Thread.sleep(1000)
            val antes = b.paso.abiertas
            // sana: el repaso la comprueba y no la toca
            assertFalse(repasa(b.bg, Hecho.TOPE_MS), "conexión sana: contesta el latido"); Thread.sleep(500)
            assertEquals(antes, b.paso.abiertas, "conexión sana: no se rehace")
            b.paso.congela()
            b.manda("dormido1")
            assertFalse(hasta(3000) { "dormido1" in b.avisos }, "la conexión está muda")
            assertTrue(repasa(b.bg), "el repaso rehace la muda")
            assertTrue(hasta { "dormido1" in b.avisos }, "tras el repaso de la alarma el mensaje no llegó: ${b.logs}")
        } finally { b.fin() }
    }
}
