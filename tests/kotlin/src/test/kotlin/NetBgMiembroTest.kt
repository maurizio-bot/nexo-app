import com.nexo.ble.NetBg
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetChunkSpool
import com.nexo.ble.NetForApp
import com.nexo.ble.NetOutbox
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
    private val testigo = "nxtttttttt"; private val krawT = ByteArray(32) { (it * 11 + 2).toByte() }
    private val de = "nxaaaaaaaa"; private val yo = "nxbbbbbbbb"

    private fun corre(gm: Boolean, id1: String = "privado1", antes: (NetBg) -> Unit = {}): Triple<List<String>, Int, Int> {
        val p = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        val lines = CopyOnWriteArrayList<String>(); val avisos = CopyOnWriteArrayList<String>()
        val rd = BufferedReader(InputStreamReader(p.inputStream)); val url = rd.readLine().removePrefix("URL ").trim(); val w = p.outputStream.bufferedWriter()
        val bg = NetBg({ _, _, id, call, g, _ -> if (id != "testigo1") avisos.add(id + (if (call) "|llamada" else "") + "|" + g) })
        Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        bg.keep = NetForApp(File(createTempDirectory("gm").toFile(), NetForApp.FILE))
        fun manda(b: JSONObject) { w.write("{\"kraw\":\"${Secp256k1.hex(kraw)}\",\"from\":\"$de\",\"to\":\"$yo\",\"body\":$b}\n"); w.flush() }
        fun chat(id: String, extra: String = "") = JSONObject().put("t", System.currentTimeMillis()).put("n", id).put("p", "{\"v\":1,\"type\":\"chat\",\"msgId\":\"$id\"$extra}")
        try {
            bg.configure(yo, listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact(de, "Ana", kraw, gm = gm), NetBg.Contact(testigo, "Eva", krawT)))
            antes(bg); bg.start()
            manda(JSONObject().put("t", System.currentTimeMillis()).put("w", 1).put("h", 1))
            manda(chat(id1))
            manda(chat("cs0123456789ab", ",\"cl\":1").put("cl", 1))
            manda(JSONObject().put("t", System.currentTimeMillis()).put("p", "{\"v\":1,\"type\":\"ack\",\"msgId\":\"gm777abc_aaaaaaaa\"}"))
            // un trozo de un texto largo (t:"c"): solo el primero dice de qué grupo es; los demás, por su id
            if (com.nexo.ble.MutedChats.isBlocked(de)) for (m in listOf("gm555abc_bbbbbbbb", "msg1700000000001abc")) manda(JSONObject().put("t", System.currentTimeMillis()).put("p", "{\"v\":1,\"t\":\"c\",\"m\":\"$m\",\"i\":1,\"n\":3,\"d\":\"hola hola\",\"a\":\"x\"}"))
            manda(chat("gm123abc_bbbbbbbb", ",\"g\":\"gr12345678\""))
            // «testigo»: el último mensaje, de OTRO contacto; con su ✓✓ en el relé, lo de antes ya pasó entero por el nativo (avise o no)
            w.write("{\"kraw\":\"${Secp256k1.hex(krawT)}\",\"from\":\"$testigo\",\"to\":\"$yo\",\"body\":${chat("testigo1")}}\n"); w.flush()
            fun relee(): List<String> { val n0 = lines.size; w.write("DUMP\n"); w.flush(); Hecho.espera { lines.drop(n0).any { it.startsWith("EVENTS ") } }
                val e = JSONArray(lines.last { it.startsWith("EVENTS ") }.removePrefix("EVENTS ")); return (0 until e.length()).map { e.getJSONObject(it).getString("content") } }
            assertTrue(Hecho.espera { relee().any { NetBg.open(krawT, yo, testigo, it) != null } }, "el testigo no pasó")
            Thread.sleep(700); relee()
            if (com.nexo.ble.MutedChats.isBlocked(de)) { assertTrue(!bg.sendCcLoc(de, "gr12345678.AAAA"), "mi ubicación no le sale"); bg.setAckKeys(mapOf(de to ByteArray(32) { 3 })); assertTrue(!bg.rejectCall(de, "cs9"), "ni el rechazo de su llamada"); Thread.sleep(300); lines.clear(); w.write("DUMP\n"); w.flush(); Hecho.espera { lines.any { it.startsWith("EVENTS ") } } }
            val evs = JSONArray(lines.last { it.startsWith("EVENTS ") }.removePrefix("EVENTS "))
            val mios = (0 until evs.length()).count { NetBg.open(kraw, yo, de, evs.getJSONObject(it).getString("content")) != null }
            return Triple(avisos.toList(), mios, bg.drainForApp().count { it != "{}" && NetBg.open(krawT, testigo, yo, JSONObject(it).getString("content")) == null }) // «{}»: el trozo guardado antes de bloquear (F-135)
        } finally { bg.stop(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    @Test fun deUnMiembroSoloAvisaLoDelGrupo() {
        val (avisos, salio, paraApp) = corre(true)
        assertEquals(listOf("gm123abc_bbbbbbbb"), avisos.map { it.substringBefore("|") }, "avisos: $avisos")
        assertEquals(0, salio, "a un miembro que no es contacto no le sale nada (ni saludo ni ✓✓)")
        assertEquals(4, paraApp, "los tres mensajes y el ✓✓ quedan para la app")
    }
    // SEG-R 10: por internet, igual: de un bloqueado o eliminado, solo lo de un grupo mío en el que esté
    @Test fun deUnMudoSoloLosGruposEnComun() {
        try {
            com.nexo.ble.MutedChats.set(emptyMap(), setOf(de)); com.nexo.ble.MutedChats.setComun(mapOf(de to emptySet<String>()))
            val (avisos, _, paraApp) = corre(true)
            assertEquals(listOf<String>(), avisos, "sin grupos en común, no avisa"); assertEquals(1, paraApp, "para la app, solo el ✓✓ de uno mío")
            com.nexo.ble.MutedChats.clear(); com.nexo.ble.MutedChats.setRemoved(setOf(de), setOf(de)); com.nexo.ble.MutedChats.setComun(mapOf(de to setOf("gr12345678")))
            val (a2, _, p2) = corre(true)
            assertEquals(listOf("gm123abc_bbbbbbbb"), a2.map { it.substringBefore("|") }, "eliminado: el grupo en común avisa"); assertEquals(2, p2, "eliminado: su mensaje de grupo y el ✓✓; lo privado no")
        } finally { com.nexo.ble.MutedChats.clear() }
    }
    // F-135: de un BLOQUEADO con quien comparto grupo, solo lo del grupo: lo 1 a 1 ni ocupa sitio en el almacén (la app lo pide ella y lo
    // tira), no le sale nada mío (ni ✓✓, ni acuse de trozos ya guardados, ni mi ubicación). También antes de que la app dé la lista nueva
    @Test fun deUnBloqueadoSoloLoDelGrupo() {
        for (gm in listOf(true, false)) try {
            com.nexo.ble.MutedChats.set(emptyMap(), setOf(de))
            val (avisos, salio, paraApp) = corre(gm) { bg ->
                bg.spool = NetChunkSpool(createTempDirectory("sp").toFile())
                bg.spool!!.add(de, NetChunkSpool.Frame("msg1700000000000abc", 0, 9, ""), "{}") // guardado antes de bloquearlo, sin acuse aún
            }
            assertEquals(listOf("gm123abc_bbbbbbbb"), avisos.map { it.substringBefore("|") }, "gm=$gm avisos: $avisos")
            assertEquals(0, salio, "gm=$gm: a un bloqueado no le sale nada")
            assertEquals(3, paraApp, "gm=$gm: para la app, su mensaje de grupo, el trozo de otro y el ✓✓ de uno mío; lo privado no")
        } finally { com.nexo.ble.MutedChats.clear() }
    }
    @Test fun deUnContactoComoSiempre() {
        val (avisos, salio, _) = corre(false)
        assertTrue(avisos.any { it.startsWith("privado1") } && avisos.any { it.contains("|llamada") } && avisos.any { it.startsWith("gm123abc") }, "avisos: $avisos")
        assertTrue(salio >= 2, "saludo y ✓✓ de siempre: $salio")
    }
    // F-90: lo que un contacto escribió mientras lo tuve bloqueado: ni avisa ni se confirma si llega después
    @Test fun loDeMientrasEstuvoBloqueadoNiAvisaNiSeConfirma() {
        val t = System.currentTimeMillis(); val id = "msg${t - 60_000}abc"
        val (_, conTodo, _) = corre(false, id)
        try {
            com.nexo.ble.MutedChats.setPast(mapOf(de to longArrayOf(t - 120_000, t - 20_000)))
            val (avisos, salio, _) = corre(false, id)
            assertTrue(avisos.none { it.startsWith(id) } && avisos.any { it.startsWith("gm123abc") }, "avisos: $avisos")
            assertEquals(conTodo - 1, salio, "su ✓✓ no sale; lo demás, igual")
        } finally { com.nexo.ble.MutedChats.clear() }
    }
    // Un miembro que no es contacto pide agregarme: avisa, como la solicitud de cualquiera (y la de un contacto, no)
    private fun avisaSolicitud(gm: Boolean): Boolean {
        val p = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        val rd = BufferedReader(InputStreamReader(p.inputStream)); val url = rd.readLine().removePrefix("URL ").trim(); val w = p.outputStream.bufferedWriter()
        Thread { try { while (rd.readLine() != null) { } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val req = CopyOnWriteArrayList<String>(); val bg = NetBg({ _, _, _, _, _, _ -> }, onRequest = { req.add(it.from) })
        val keep = NetForApp(File(createTempDirectory("gm").toFile(), NetForApp.FILE)); bg.keep = keep
        try {
            bg.configure(yo, listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact(de, "Ana", kraw, gm = gm))); bg.start(); assertTrue(Hecho.escucha(bg), "no escucha")
            w.write("{\"req\":{\"from\":\"$de\",\"to\":\"$yo\",\"t\":\"req\",\"name\":\"Ana\"}}\n"); w.flush()
            Hecho.espera { bg.daForApp().evs.isNotEmpty() }; if (gm) Hecho.espera { de in req } // se guarda antes de avisar
            Thread.sleep(300); return de in req
        } finally { bg.stop(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
    @Test fun laSolicitudDeUnMiembroAvisa() { assertTrue(avisaSolicitud(true)); assertTrue(!avisaSolicitud(false), "la de un contacto no avisa") }
    // F-84b: lo que le escribí en el grupo sale del teléfono con la app cerrada, SIN mi token del toque (a quien no es contacto no se le da), y al
    // llegar su ✓✓ se deja de insistir. El ✓✓ de otro mensaje no lo quita
    @Test fun loMioParaUnMiembroSaleYSuAcuseLoRetira() = loMioSale(true)
    // F-135: recién bloqueado, con la lista de la app aún sin poner al día (gm = false): tampoco se le da
    @Test fun loMioDelGrupoParaUnBloqueadoSaleSinMiToken() { try { com.nexo.ble.MutedChats.set(emptyMap(), setOf(de)); loMioSale(false) } finally { com.nexo.ble.MutedChats.clear() } }
    private fun loMioSale(gm: Boolean) {
        val p = ProcessBuilder(listOf("node", File("netbg_helper.mjs").absoluteFile.path, "relay")).start()
        val lines = CopyOnWriteArrayList<String>()
        val rd = BufferedReader(InputStreamReader(p.inputStream)); val url = rd.readLine().removePrefix("URL ").trim(); val w = p.outputStream.bufferedWriter()
        Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val bg = NetBg({ _, _, _, _, _, _ -> }); bg.keep = NetForApp(File(createTempDirectory("gm").toFile(), NetForApp.FILE))
        val mio = "gm123abc_aaaaaaaa"
        fun acuse(id: String) { val b = JSONObject().put("t", System.currentTimeMillis()).put("p", JSONObject().put("v", 1).put("type", "ack").put("msgId", id).toString())
            w.write("{\"kraw\":\"${Secp256k1.hex(kraw)}\",\"from\":\"$de\",\"to\":\"$yo\",\"body\":$b}\n"); w.flush() }
        try {
            bg.configure(yo, listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact(de, "Ana", kraw, gm = gm)))
            bg.outboxSet(listOf(NetOutbox.Item(mio, de, "{\"v\":1,\"type\":\"chat\",\"msgId\":\"$mio\"}", System.currentTimeMillis(), "", "")), "token-del-toque-de-prueba-0123456789", "")
            bg.start()
            var salio: JSONObject? = null
            assertTrue(Hecho.espera {
                lines.clear(); w.write("DUMP\n"); w.flush(); Hecho.espera { lines.any { it.startsWith("EVENTS ") } }
                val evs = JSONArray((lines.lastOrNull { it.startsWith("EVENTS ") } ?: "EVENTS []").removePrefix("EVENTS "))
                salio = (0 until evs.length()).mapNotNull { NetBg.open(kraw, yo, de, evs.getJSONObject(it).getString("content")) }.firstOrNull { it.optString("n") == mio }
                salio != null
            }, "su copia del grupo no salió")
            assertEquals("", salio!!.optString("f"), "a un miembro que no es contacto no se le da mi token del toque")
            acuse("gm999zzz_aaaaaaaa"); acuse("otro"); Thread.sleep(800)
            assertEquals(1, bg.outbox.size(), "el ✓✓ de otro mensaje no la quita")
            acuse(mio)
            assertTrue(Hecho.espera { bg.outbox.size() == 0 }, "con su ✓✓ deja de insistir")
        } finally { bg.stop(); try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
    @Test fun seGuardaQueEsMiembro() {
        val c = NetBgSaved.Config(yo, listOf("wss://a.example"), 5L, listOf(NetBg.Contact(de, "Ana", kraw, gm = true), NetBg.Contact("nxcccccccc", "Eva", kraw)))
        assertEquals(listOf(true, false), NetBgSaved.configFrom(NetBgSaved.configJson(c))!!.contacts.map { it.gm })
    }
}
