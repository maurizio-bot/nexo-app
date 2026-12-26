import com.nexo.ble.NetBg
import com.nexo.ble.Secp256k1
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

// Escucha de internet en segundo plano (NetBg) contra lo que hace la app (net_link.js con noble y WebCrypto):
// mismas firmas Schnorr, mismas etiquetas del día, mismos sobres y mismos ids de evento; y de punta a punta con un
// relé Nostr local que exige identificación (NIP-42).
class NetBgTest {
    private val helper = File("netbg_helper.mjs").absoluteFile
    private fun node(vararg args: String): Process = ProcessBuilder(listOf("node", helper.path) + args).redirectErrorStream(false).start()

    private val vectors: JSONObject by lazy {
        val p = node("vectors"); val out = p.inputStream.bufferedReader().readText(); p.waitFor()
        JSONObject(out)
    }

    @Test fun firmasSchnorrIgualesQueNoble() {
        val sigs = vectors.getJSONArray("sigs")
        for (i in 0 until sigs.length()) {
            val v = sigs.getJSONObject(i)
            val sk = Secp256k1.unhex(v.getString("sk"))
            assertEquals(v.getString("pub"), Secp256k1.hex(Secp256k1.xOnly(sk)))
            assertEquals(v.getString("sig"), Secp256k1.hex(Secp256k1.sign(Secp256k1.unhex(v.getString("msg")), sk, Secp256k1.unhex(v.getString("aux")))))
        }
    }

    @Test fun etiquetasDelDiaIgualesQueLaApp() {
        assertEquals(vectors.getString("today"), NetBg.day(0))
        val tags = vectors.getJSONArray("tags")
        for (i in 0 until tags.length()) {
            val v = tags.getJSONObject(i)
            val sk = NetBg.tagKey(Secp256k1.unhex(v.getString("kraw")), v.getString("to"), v.getString("day"))
            assertEquals(v.getString("sk"), Secp256k1.hex(sk))
            assertEquals(v.getString("pub"), Secp256k1.hex(Secp256k1.xOnly(sk)))
        }
    }

    @Test fun abreElSobreDeLaParejaYSoloEse() {
        val v = vectors.getJSONArray("seals").getJSONObject(0)
        val kraw = Secp256k1.unhex(v.getString("kraw"))
        val o = NetBg.open(kraw, v.getString("from"), v.getString("to"), v.getString("b64"))
        assertNotNull(o); assertEquals("m1", o.getString("n"))
        assertNull(NetBg.open(kraw, "nxcccccccc", v.getString("to"), v.getString("b64")), "otro remitente: no se abre")
        assertNull(NetBg.open(ByteArray(32), v.getString("from"), v.getString("to"), v.getString("b64")), "otra pareja: no se abre")
    }

    // Fase 1b (29-11, F8): un sobre juntado trae varios paquetes; cada uno con su id (aviso y ✓✓ de cada uno con la app dormida)
    @Test fun sobreJuntadoDaCadaPaquete() {
        val solo = JSONObject().put("t", 1).put("p", "{\"type\":\"chat\"}").put("n", "m1")
        assertEquals(listOf("m1"), NetBg.partsOf(solo).map { it.optString("n") }, "sin pp: el propio sobre")
        val pp = JSONArray().put(JSONObject().put("p", "a").put("n", "m1")).put(JSONObject().put("p", "{\"type\":\"ack\",\"msgId\":\"x9\"}")).put(JSONObject().put("p", "c").put("n", "m3")).put("basura").put(JSONObject().put("n", "sin-p"))
        val parts = NetBg.partsOf(JSONObject().put("t", 1).put("pp", pp))
        assertEquals(listOf("m1", "", "m3"), parts.map { it.optString("n") })
        assertEquals("x9", com.nexo.ble.NetOutbox.receiptOf(parts[1].optString("p")), "la confirmación juntada se reconoce")
        val muchos = JSONArray(); repeat(100) { muchos.put(JSONObject().put("p", "x").put("n", "m$it")) }
        assertEquals(NetBg.JOIN_MAX, NetBg.partsOf(JSONObject().put("pp", muchos)).size, "tope")
    }

    // Fase 1b (29-11, G.2): con datos móviles el nativo anuncia solo los relés que escucha de verdad (como la app); con Wi-Fi, todos
    @Test fun anunciaDondeEscuchaDeVerdad() {
        val all = listOf("wss://a", "wss://b", "wss://c", "wss://d")
        assertEquals(all, NetBg.myReadsOf(false, all, listOf("wss://a", "wss://b")), "Wi-Fi: todos")
        assertEquals(listOf("wss://a", "wss://c"), NetBg.myReadsOf(true, all, listOf("wss://a", "wss://c")), "datos: los 2 escuchados")
        assertEquals(all, NetBg.myReadsOf(true, all, emptyList()), "datos y aún sin saber cuáles: todos (como antes)")
        assertEquals(listOf("wss://a"), NetBg.myReadsOf(true, all, listOf("wss://a", "wss://x")), "nunca uno que no es de mi lista")
    }

    @Test fun idDeEventoComoJsonStringify() {
        val v = vectors.getJSONArray("ids").getJSONObject(0)
        val tags = v.getJSONArray("tags"); val list = (0 until tags.length()).map { i -> val t = tags.getJSONArray(i); (0 until t.length()).map { t.getString(it) } }
        val ev = NetBg.event(Secp256k1.unhex(v.getString("sk")), 22242, list, v.getString("content"), v.getLong("created_at"))
        assertEquals(v.getString("id"), ev.getString("id"))
    }

    @Test fun dePuntaAPuntaConUnReleQueExigeIdentificarse() {
        val p = node("relay")
        val rd = BufferedReader(InputStreamReader(p.inputStream))
        val url = rd.readLine().removePrefix("URL ").trim()
        val lines = CopyOnWriteArrayList<String>()
        Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val w = p.outputStream.bufferedWriter()
        try {
            val kraw = ByteArray(32) { (it * 7 + 3).toByte() }
            val ackKey = ByteArray(32) { (it * 5 + 1).toByte() }   // #87: la clave con la que se firma la confirmación de entrega
            val got = CopyOnWriteArrayList<String>()
            val ended = CopyOnWriteArrayList<String>()
            // 3089: video = oferta de VIDEOllamada (cv:1); 3087: onCallEnd = el que llama colgó (ce)
            val bg = NetBg({ nx, name, msgId, isCall, group, video -> got.add("$nx|$name|$msgId" + (if (isCall) "|CALL" else "") + (if (video) "|VIDEO" else "") + (if (group.isNotEmpty()) "|$group" else "")) },
                {}, { nx, offer -> ended.add("$nx|$offer") })
            bg.configure("nxbbbbbbbb", listOf(url), System.currentTimeMillis() - 60000, listOf(NetBg.Contact("nxaaaaaaaa", "Ana", kraw)))
            bg.setAckKeys(mapOf("nxaaaaaaaa" to ackKey))
            bg.start()
            assertTrue(Hecho.escucha(bg), "no escucha")
            fun send(body: String) { w.write("{\"kraw\":\"${Secp256k1.hex(kraw)}\",\"from\":\"nxaaaaaaaa\",\"to\":\"nxbbbbbbbb\",\"body\":$body}\n"); w.flush() }
            send("{\"t\":1,\"h\":1}")                                                     // saludo: no avisa
            send("{\"t\":1,\"p\":\"{\\\"t\\\":\\\"a\\\"}\"}")                              // confirmación: no avisa
            send("{\"t\":1,\"p\":\"{\\\"type\\\":\\\"chat\\\",\\\"msgId\\\":\\\"m1\\\"}\",\"n\":\"m1\"}")  // mensaje: avisa
            send("{\"t\":1,\"p\":\"x\",\"n\":\"m2\"}")
            // #130b (dueño 31-10): una oferta de llamada (sobre marcado cl:1) sale como LLAMADA (pantalla completa), no
            // como aviso de mensaje. Aplica a 1-a-1 (nexo_call) y a la invitación de grupo (nexo_gcall), que viajan igual.
            send("{\"t\":1,\"p\":\"x\",\"n\":\"cl9\",\"cl\":1}")
            // 3089: oferta de VIDEOllamada (cl:1 y cv:1): «Videollamada entrante»; 3087: «colgar» del que llama (ce) quita lo que suena
            send("{\"t\":1,\"p\":\"x\",\"n\":\"cv7\",\"cl\":1,\"cv\":1}")
            send("{\"t\":1,\"p\":\"x\",\"ce\":\"cs0123456789ab\"}")
            // 3076: mensaje de un GRUPO (el sobre lleva g por fuera): avisa con el id del grupo (el aviso cae en el grupo)
            send("{\"t\":1,\"p\":\"{\\\"type\\\":\\\"chat\\\",\\\"msgId\\\":\\\"gm1_ab\\\",\\\"g\\\":\\\"grabcdefgh\\\"}\",\"n\":\"gm1_ab\"}")
            // Para otro contacto (otra pareja): no se ve
            w.write("{\"kraw\":\"${Secp256k1.hex(ByteArray(32))}\",\"from\":\"nxcccccccc\",\"to\":\"nxbbbbbbbb\",\"body\":{\"t\":1,\"p\":\"x\",\"n\":\"m9\"}}\n"); w.flush()
            Hecho.espera { got.size >= 5 }
            Thread.sleep(800) // y ni uno más
            assertEquals(listOf("nxaaaaaaaa|Ana|m1", "nxaaaaaaaa|Ana|m2", "nxaaaaaaaa|Ana|cl9|CALL", "nxaaaaaaaa|Ana|cv7|CALL|VIDEO", "nxaaaaaaaa|Ana|gm1_ab|grabcdefgh"), got.toList())
            assertEquals(listOf("nxaaaaaaaa|cs0123456789ab"), ended.toList(), "el que llama colgó: la llamada que suena se quita")
            // 3033: lo recibido queda guardado para la app (evento del relé tal cual): confirmación + 2 mensajes + oferta; ni el
            // saludo ni lo de otra pareja. Al recogerlo se vacía.
            val kept = bg.drainForApp()
            assertEquals(7, kept.size, "eventos guardados para la app: $kept")
            kept.forEach { val e = JSONObject(it); assertTrue(e.has("id") && e.has("sig") && e.has("content"), "evento completo (la app verifica la firma)") }
            assertTrue(bg.drainForApp().isEmpty(), "al recogerlo se vacía")
            // #87: NetBg devolvió la confirmación de ENTREGA (✓✓) de cada mensaje NUEVO, por el buzón del EMISOR (su
            // etiqueta del día), sellada para que solo él la abra y firmada con la clave de la pareja. Ni el saludo ni la
            // confirmación entrante ni el mensaje de otro contacto generan confirmación (solo los que traen msgId).
            var dump: String? = null
            Hecho.espera { // el ✓✓ sale DESPUÉS del aviso: se espera a que el relé tenga los 5
                val n0 = lines.size; w.write("DUMP\n"); w.flush(); Hecho.espera { lines.size > n0 && lines.drop(n0).any { it.startsWith("EVENTS ") } }
                dump = lines.lastOrNull { it.startsWith("EVENTS ") }; dump != null && JSONArray(dump!!.removePrefix("EVENTS ")).let { a -> (0 until a.length()).count { NetBg.open(kraw, "nxbbbbbbbb", "nxaaaaaaaa", a.getJSONObject(it).getString("content")) != null } } >= 5
            }
            assertNotNull(dump, "el relé no devolvió sus eventos (DUMP)")
            val events = JSONArray(dump!!.removePrefix("EVENTS "))
            val ackTagPub = Secp256k1.hex(Secp256k1.xOnly(NetBg.tagKey(kraw, "nxaaaaaaaa", NetBg.day(0))))
            val acks = HashMap<String, JSONObject>()
            for (i in 0 until events.length()) {
                val e = events.getJSONObject(i); val tgs = e.getJSONArray("tags")
                var toEmisor = false
                for (j in 0 until tgs.length()) { val t = tgs.getJSONArray(j); if (t.getString(0) == "p" && t.getString(1) == ackTagPub) toEmisor = true }
                if (!toEmisor) continue
                val body = NetBg.open(kraw, "nxbbbbbbbb", "nxaaaaaaaa", e.getString("content"))
                assertNotNull(body, "la confirmación de entrega no se abre con la clave de la pareja")
                val a = JSONObject(body!!.getString("p")); acks[a.getString("msgId")] = a
            }
            assertEquals(setOf("m1", "m2", "cl9", "cv7", "gm1_ab"), acks.keys, "una confirmación de entrega por cada mensaje/oferta nuevos (y solo por esos)")
            for ((msgId, a) in acks) {
                assertEquals("ack", a.getString("type"))
                assertEquals("nxbbbbbbbb", a.getString("from"))
                assertEquals(NetBg.ackMac(ackKey, "ack|$msgId|nxbbbbbbbb|nxaaaaaaaa"), a.getString("a"), "la confirmación va firmada con la clave de la pareja")
            }
            w.write("STATS\n"); w.flush(); Hecho.espera { lines.any { it.startsWith("STATS ") } }
            val stats = lines.lastOrNull { it.startsWith("STATS ") }
            assertNotNull(stats); assertTrue(JSONObject(stats.removePrefix("STATS ")).getInt("auths") >= 1, "se identificó ante el relé (NIP-42): $stats")
            bg.stop()
        } finally { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
}
