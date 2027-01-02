import com.nexo.ble.*
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/** F-269: el aviso con la app cerrada de quien aceptó mi enlace (solicitud SELLADA). Sobres y enlace hechos por la app de verdad (netbg_helper.mjs selladas). */
class SolicitudSelladaTest {
    private val v: JSONObject by lazy {
        val p = ProcessBuilder("node", File("netbg_helper.mjs").absolutePath, "selladas").redirectError(ProcessBuilder.Redirect.INHERIT).start()
        val t = p.inputStream.bufferedReader().readText(); p.waitFor(); JSONObject(t)
    }
    private val yo get() = v.getString("to"); private val el get() = v.getString("from")
    private val ahora = System.currentTimeMillis()
    private fun inv(k: String) = v.getJSONObject(k).let { o -> o.keys().asSequence().associateWith { o.getLong(it) } }
    private fun abre(k: String, i: Map<String, Long> = inv("vigentes"), a: Long = ahora, me: String = yo) = SolicitudSellada.abre(v.getString("id"), me, v.getString(k), i, a)
    @BeforeTest @AfterTest fun limpiar() { AvisoTexto.clear(); MutedChats.clear(); SolicitudSellada.olvida() }

    @Test fun quienAceptaMiEnlace() {
        assertEquals(1, inv("vigentes").size)
        val r = assertNotNull(abre("enlace"), "la app la hizo y el nativo no la abre")
        assertEquals("inv", r.kind); assertEquals(el, r.from); assertTrue(r.name.startsWith("Ana")); assertTrue(r.sellada)
        assertEquals("Ana aceptó tu invitación.", ReqNotifyPolicy.body("es", "Ana", r.from, false, "", r.kind))
        assertEquals("Ana accepted your invitation.", ReqNotifyPolicy.body("en", "Ana", r.from, false, "", r.kind))
        assertTrue(ReqNotifyPolicy.body("es", "Ana", r.from, false, "Ana", r.kind).contains("impostor"), "con el nombre de otro contacto, la advertencia")
    }
    @Test fun soloConMiEnlaceVigente() {
        assertEquals("req", abre("otroSecreto")?.kind); assertEquals("req", abre("porId")?.kind)
        assertEquals(0, inv("usada").size); assertEquals("req", abre("enlace", inv("usada"))?.kind, "el enlace ya se usó")
        assertEquals("req", abre("enlace", a = ahora + 7 * 86400_000L - 60_000L, i = inv("vigentes").mapValues { ahora })?.kind, "venció")
    }
    @Test fun elSiAMiSolicitud() {
        assertEquals("acc", abre("acepta")?.kind); assertEquals("ya", abre("aceptaEnlace")?.kind)
        assertEquals("Dora te aceptó. Ya están conectados.", ReqNotifyPolicy.body("es", "Dora", el, false, "", "ya"))
    }
    @Test fun anteLaDudaNada() {
        for (k in listOf("otroId", "vieja", "paraOtro")) assertNull(abre(k), k)
        assertNull(abre("enlace", me = "nxzzzzzzzz"), "no era para mí")
        val s = v.getString("enlace"); assertNull(SolicitudSellada.abre(v.getString("id"), yo, s.dropLast(6) + "AAAAA=", inv("vigentes"), ahora)); assertNull(SolicitudSellada.abre(null, yo, s, inv("vigentes"), ahora))
        for (m in listOf("", "S1:", "S1:a:b:c", "E1:" + s.drop(3), "S1:" + "A".repeat(20_000))) assertNull(SolicitudSellada.abre(v.getString("id"), yo, m, emptyMap(), ahora), m.take(12))
    }
    @Test fun conTopePorHora() {
        repeat(SolicitudSellada.POR_HORA) { assertTrue(SolicitudSellada.cabe(1000L)) }; assertFalse(SolicitudSellada.cabe(2000L)); assertTrue(SolicitudSellada.cabe(3_700_000L))
    }
    @Test fun losEnlacesSeGuardanCifradosConLosAvisos() {
        val h = inv("vigentes"); val a = AvisoTexto.fromApp(JSONObject().put("all", false).put("hid", org.json.JSONArray()).put("inv", v.getJSONObject("vigentes").put("raro", 5)))!!
        val t = AvisoTexto.json(a); AvisoTexto.ensureLoaded { t }; assertEquals(h, AvisoTexto.inv)
    }
    /** El camino entero: llega al buzón con la app cerrada → queda para la app y se avisa; de un contacto, de un bloqueado o un «sí» que no espero, no. */
    @Test fun delBuzonAlAviso() {
        fun llega(k: String, known: Map<String, String> = emptyMap(), out: Set<String> = emptySet(), desde: Long = 0L): List<String> {
            val got = CopyOnWriteArrayList<String>()
            val bg = NetBg({ _, _, _, _, _, _ -> fail("no es un mensaje") }, { }, { _, _ -> }, { got.add(it.kind + "|" + it.from) })
            bg.sellada = { me, s, pon -> SolicitudSellada.abre(v.getString("id"), me, s, inv("vigentes"), ahora)?.let(pon) }
            bg.configure(yo, emptyList(), 0L, emptyList(), known, out, desde)
            val m = NetBg::class.java.getDeclaredMethod("onReqEvent", JSONObject::class.java, Long::class.javaPrimitiveType).apply { isAccessible = true }
            m.invoke(bg, JSONObject().put("id", k).put("content", v.getString(k)), ahora)
            assertEquals(1, bg.drainForApp().size, "$k: queda para la app"); return got.toList()
        }
        assertEquals(listOf("inv|$el"), llega("enlace")); assertEquals(listOf("req|$el"), llega("porId"))
        assertEquals(emptyList(), llega("enlace", known = mapOf(el to "Ana"))); assertEquals(emptyList(), llega("enlace", desde = ahora + 1))
        assertEquals(emptyList(), llega("acepta")); assertEquals(listOf("acc|$el"), llega("acepta", out = setOf(el))); assertEquals(listOf("ya|$el"), llega("aceptaEnlace", out = setOf(el)))
        MutedChats.set(emptyMap(), setOf(el)); assertEquals(emptyList(), llega("enlace"))
    }
}
