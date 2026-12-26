import com.nexo.ble.NetBg
import com.nexo.ble.NetBgRele
import com.nexo.ble.NetBgViejas
import com.nexo.ble.WsClient
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * 3190 (dueño 17-11): suscripción de NetBg a MI buzón de solicitudes, con la API de siempre (configure de 4 parámetros, drainForApp),
 * para poder correrla también contra el NetBg de antes (contraprueba: ahí NetBg no escucha el buzón y, sin contactos por internet, ni
 * arranca). Un relé local que exige identificarse (NIP-42); la solicitud la hace el código REAL de la app (netbg_helper.mjs).
 *  - sin contactos por internet (alguien nuevo que espera solicitudes): NetBg arranca y la solicitud queda guardada para la app;
 *  - F-176: con el teléfono apagado 3 días, la solicitud de entonces llega (la de hace 6 caducó), y se pide una vez al día por relé;
 *  - con un contacto: lo mismo (antes solo oía las etiquetas de sus contactos).
 */
class NetBgReqSubTest {
    private val helper = File("netbg_helper.mjs").absoluteFile

    private fun keptAfterRequest(contacts: List<NetBg.Contact>): List<JSONObject> {
        val p = ProcessBuilder(listOf("node", helper.path, "relay")).redirectError(ProcessBuilder.Redirect.INHERIT).start()
        val rd = BufferedReader(InputStreamReader(p.inputStream))
        val url = rd.readLine().removePrefix("URL ").trim()
        val lines = CopyOnWriteArrayList<String>()
        Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        val w = p.outputStream.bufferedWriter()
        try {
            val bg = NetBg({ _, _, _, _, _, _ -> })
            bg.configure("nxbbbbbbbb", listOf(url), System.currentTimeMillis() - 600_000, contacts)
            bg.start()
            assertTrue(Hecho.escucha(bg), "no escucha")
            w.write("{\"req\":{\"from\":\"nxaaaaaaaa\",\"to\":\"nxbbbbbbbb\",\"t\":\"req\",\"name\":\"Luis\"}}\n"); w.flush()
            Hecho.espera { lines.any { it.startsWith("PUBLISHED ") } }
            assertTrue(lines.any { it.startsWith("PUBLISHED ") }, "el relé no guardó la solicitud: $lines")
            val kept = ArrayList<JSONObject>(); fun recoge() = bg.drainForApp().forEach { kept.add(JSONObject(it)) }
            Hecho.espera { recoge(); kept.isNotEmpty() }; Thread.sleep(1500); recoge() // una, y ni una más
            bg.stop()
            return kept
        } finally { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    @Test fun aLosTresDiasLlegaYALosSeisNo() {
        val p = ProcessBuilder(listOf("node", helper.path, "relay")).redirectError(ProcessBuilder.Redirect.INHERIT).start()
        val rd = BufferedReader(InputStreamReader(p.inputStream)); val url = rd.readLine().removePrefix("URL ").trim(); val w = p.outputStream.bufferedWriter()
        try {
            for (q in listOf("nxaaaaaaaa" to 3, "nxdddddddd" to 6)) {
                w.write("{\"req\":{\"from\":\"${q.first}\",\"to\":\"nxbbbbbbbb\",\"t\":\"req\",\"name\":\"Luis\",\"ago\":${q.second * 86_400}}}\n"); w.flush()
                while (true) { val l = rd.readLine() ?: fail("el relé se cerró"); if (l.startsWith("ERROR")) fail(l); if (l.startsWith("PUBLISHED ")) { assertEquals("PUBLISHED true", l.trim()); break } }
            }
            NetBgViejas.etiquetas("nxbbbbbbbb"); NetBgViejas.hecho(url, System.currentTimeMillis()) // peor caso: a otra prueba le tocó este mismo puerto, y «una vez al día» ya estaba gastada
            NetBgViejas.olvida()
            val dicho = CopyOnWriteArrayList<String>(); val avisos = CopyOnWriteArrayList<String>(); val bg = NetBg({ _, _, _, _, _, _ -> }, { dicho.add(it) }, onRequest = { avisos.add(it.from) })
            // la marca va por delante (oyó otras cosas hace 10 min): lo de esos días se pide con la suya
            bg.configure("nxbbbbbbbb", listOf(url), System.currentTimeMillis() - 600_000, emptyList()); bg.start()
            // el hecho, no un rato: el relé da lo guardado del más viejo al más nuevo, así que al llegar la de 3 días la de 6 ya habría llegado. El minuto, para no colgarse
            val t0 = System.nanoTime(); while (avisos.isEmpty() && System.nanoTime() - t0 < 60_000_000_000L) Thread.sleep(20)
            bg.stop(); assertEquals(listOf("nxaaaaaaaa"), avisos.toList(), "$dicho")
        } finally { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    /** Una vez al día por relé, y hecho solo cuando contestó con ellas aceptadas. */
    @Test fun lasDeAntesDeAyerUnaVezAlDia() {
        val d = NetBgViejas.DIA_MS; val t = 1_798_000_000_000L; val u = "ws://viejas.test"; NetBgViejas.etiquetas("nxviejas00")
        assertTrue(NetBgViejas.toca(u, t)); NetBgViejas.hecho(u, t); assertFalse(NetBgViejas.toca(u, t + d - 1)); assertTrue(NetBgViejas.toca(u, t + d)); assertTrue(NetBgViejas.toca(u, t - 1), "reloj hacia atrás")
        val u2 = "ws://viejas2.test"; val v = setOf("v2", "v3"); val pubs = listOf("hoy", "v2", "v3"); fun ahora() = System.currentTimeMillis()
        val r = NetBgRele(u2); r.conecta(0L); r.ws = WsClient("ws://127.0.0.1:1", {}, {}); r.nuevoReto("x")
        fun filtros() = org.json.JSONArray(r.pide("s", 1059, pubs, 5L, emptySet(), v)).length() - 2
        assertEquals(2, filtros()); r.eose(); assertTrue(NetBgViejas.toca(u2, ahora()), "contestó sin haberlas aceptado: no vale")
        v.forEach { r.firmada(it, "e$it", 0L); r.authContesta("e$it", true) }
        assertEquals(2, filtros()); r.eose(); assertFalse(NetBgViejas.toca(u2, ahora())); assertTrue(r.tocanViejas(ahora()), "en esta conexión se siguen oyendo")
        assertEquals(1, filtros(), "ya contestadas: sin su filtro"); r.conecta(0L); assertFalse(r.tocanViejas(ahora()), "en la siguiente, no")
    }

    @Test fun sinContactosPorInternetEscuchaElBuzon() {
        val kept = keptAfterRequest(emptyList())
        assertEquals(1, kept.size, "la solicitud queda para la app (NetBg escuchó el buzón sin contactos)")
    }

    @Test fun conUnContactoTambienEscuchaElBuzon() {
        val kept = keptAfterRequest(listOf(NetBg.Contact("nxcccccccc", "Ana", ByteArray(32) { (it * 3 + 1).toByte() })))
        assertEquals(1, kept.size, "la solicitud queda para la app")
        assertEquals(1059, kept[0].getInt("kind"))
    }
}
