import com.nexo.ble.*
import org.json.JSONObject
import kotlin.test.*

// Lo que llega por otro teléfono, con la app cerrada: de quién es y si suena (SobreOculto.kt, BgInbox.kt)
class SobreOcultoTest {
    private val me = "nx99999999"; private val el = "nx12345678"
    private val clave = ByteArray(32) { it.toByte() }
    @BeforeTest fun antes() { limpia(); SobreOculto.claves["nxotro0000"] = ByteArray(32) { 9 }; SobreOculto.claves[el] = clave }
    @AfterTest fun limpia() { SobreOculto.olvida(); MutedChats.clear() }
    private fun trozo(id: String, fr: String? = "sx:S1:Abc", cl: Int = 0, t: String = "c", sello: Boolean = false): JSONObject {
        val o = JSONObject().put("v", 2).put("t", t).put("m", id).put("i", 0).put("n", 3).put("d", "x").put("dt", me).put("k", "a")
        if (fr != null) o.put("fr", fr); if (cl == 1) o.put("cl", 1)
        if (sello) o.put("so", NetBg.ackMac(clave, SobreOculto.campos(o, el, me)))
        return o
    }
    private fun ve(o: JSONObject) = BgInbox.classify(o.toString(), me)

    // El mismo sello que hace la app (sello_oculto.js): campos en este orden
    @Test fun campos() { assertEquals("msgo|c|cs1|$el|$me|0|1|0", SobreOculto.campos(trozo("cs1", cl = 1), "NX12345678", "NX99999999")) }

    @Test fun conSelloDiceQuien() {
        val c = ve(trozo("cs1", cl = 1, sello = true)); assertEquals(el, c.from); assertEquals("call", c.what)
        assertEquals(el, ve(trozo("f1", t = "f", sello = true)).from)
        assertEquals("", ve(trozo("m1", sello = true).put("cl", 1)).from, "la marca de llamada va atada")
        assertEquals("", ve(trozo("m1", sello = true).put("m", "m2")).from, "y el id")
        MutedChats.set(emptyMap(), setOf(el))
        assertEquals(BgInbox.Kind.IGNORE, ve(trozo("cs2", cl = 1, sello = true)).kind, "bloqueado: nada")
    }

    @Test fun sinQuienNada() {
        for (fr in listOf(null, "", "nadie", "nx12", "sx")) assertEquals(BgInbox.Kind.IGNORE, ve(trozo("cs1", fr, 1)).kind, "fr=$fr")
    }

    @Test fun sinSelloConFreno() {
        assertEquals("call", ve(trozo("cs1", cl = 1)).what, "versión anterior: suena")
        assertEquals("call", ve(trozo("cs1", cl = 1)).what, "el mismo envío repetido: lo mismo")
        val b = ve(trozo("cs2", cl = 1)); assertEquals("text", b.what); assertFalse(b.call); assertEquals(BgInbox.Kind.NOTIFY_ONLY, b.kind)
        assertEquals("call", ve(trozo("cs3", cl = 1, sello = true)).what, "la de un contacto con sello no la frena")
        SobreOculto.llamadas.clear(); MutedChats.sinSello = false
        assertEquals("text", ve(trozo("cs4", cl = 1)).what, "todos al día: solo aviso")
    }

    @Test fun repetidaMasTarde() {
        assertFalse(SobreOculto.vieja(el, "cs1", 0)); assertFalse(SobreOculto.vieja(el, "cs1", 119_000)); assertTrue(SobreOculto.vieja(el, "cs1", 120_000)); assertFalse(SobreOculto.vieja(el, "cs2", 120_000))
    }

    @Test fun sinIdNiCallada() {
        val o = trozo("x", cl = 1); o.remove("m"); assertEquals(BgInbox.Kind.IGNORE, ve(o).kind, "sin id")
        ve(trozo("cs7", cl = 1).put("q", 1)); assertEquals("call", ve(trozo("cs8", cl = 1)).what, "una callada no gasta el freno")
    }

    @Test fun freno() {
        val f = SobreOculto.Freno(); val m = 60_000L
        assertTrue(f.pasa("a", 0)); assertTrue(f.pasa("a", 1)); assertFalse(f.pasa("b", m - 1)); assertFalse(f.pasa("b", m + 1), "lo dicho de un envío no cambia")
        assertTrue(f.pasa("c", m)); assertTrue(f.pasa("d", 2 * m)); assertFalse(f.pasa("e", 3 * m)); assertFalse(f.pasa("g", 60 * m - 1)); assertTrue(f.pasa("h", 60 * m))
        val r = SobreOculto.Freno(); assertEquals(3, (0L until 29L).count { r.pasa("cs1", it * 121_000L) }, "el mismo envío una y otra vez: tres por hora")
    }

    @Test fun seGuarda() {
        assertTrue(MutedChats.sinSello, "sin saberlo: como antes")
        MutedChats.sinSello = false; val j = MutedChats.json(emptyMap()); MutedChats.clear(); assertTrue(MutedChats.sinSello)
        MutedChats.ensureLoaded({ j }); assertFalse(MutedChats.sinSello)
        MutedChats.clear(); MutedChats.ensureLoaded({ """{"v":1,"chats":[]}""" }); assertTrue(MutedChats.sinSello)
    }
}
