import com.nexo.ble.*
import org.json.JSONArray
import org.json.JSONObject
import kotlin.test.*

/** F-196: los botones del aviso de un mensaje: lo que se guarda, quién lleva botones y qué pasa con los silencios. */
class AvisoBotonesTest {
    private val A = "nxaaaaaaaa"; private val G = "gr12345678"; private val T = 1_800_000_000_000L; private val H8 = 8 * 3600_000L
    @AfterTest fun limpia() { MutedChats.clear(); AvisoTexto.clear() }
    private fun avisos(all: Boolean, hid: List<String> = emptyList(), nr: List<String> = emptyList()) =
        AvisoTexto.set(AvisoTexto.fromApp(JSONObject().put("all", all).put("hid", JSONArray(hid)).put("nr", JSONArray(nr)))!!)

    @Test fun `N1 el id es el de un mensaje de la app y su archivo no viaja con la cuenta`() {
        assertTrue(Regex("^msg1800000000000[0-9a-z]{9}$").matches(AvisoBotones.id(A, T, { it - 1 }))); assertTrue(AvisoBotones.id(G, T, { 0 }).startsWith("gm1800000000000"))
        val f = AvisoBotones.archivo(AvisoBotones.id(A, T, { 3 }))
        assertTrue(f.startsWith("nexo_netbg_")); assertEquals(AvisoBotones.id(A, T, { 3 }), AvisoBotones.idDe(f))
        for (x in listOf("nexo_netbg_prog.json", "nexo_netbg_resp_../x.json", f + ".ab12cd34.nxtmp")) assertNull(AvisoBotones.idDe(x), x)
    }
    @Test fun `N2 lo escrito vuelve igual, entero y con saltos`() {
        val r = AvisoBotones.Resp(AvisoBotones.id(A, T, { 1 }), A, "hola \"tú\"\n👋 " + "x".repeat(20_000), T, listOf("msg1", "msg2"))
        assertEquals(r, AvisoBotones.de(AvisoBotones.json(r)))
        val m = AvisoBotones.Mudo(AvisoBotones.id(G, T, { 1 }, true), G, AvisoBotones.QUITAR, T); assertEquals(m, AvisoBotones.de(AvisoBotones.json(m)))
        for (x in listOf(null, "", "{roto", "{}", AvisoBotones.json(r.copy(chat = "otro")), AvisoBotones.json(r.copy(t = "")))) assertNull(AvisoBotones.de(x))
    }
    @Test fun `N3 la lista de la app no borra lo elegido en el aviso`() {
        fun mu(c: String, u: Long, at: Long) = AvisoBotones.Mudo("mu$at" + "aaaaaaaaa", c, u, at)
        assertEquals(mapOf(A to T + H8), AvisoBotones.conMudos(emptyMap(), listOf(mu(A, T + H8, T))))
        assertEquals(mapOf(G to 0L), AvisoBotones.conMudos(mapOf(A to T, G to 0L), listOf(mu(A, AvisoBotones.QUITAR, T + 5), mu(A, T + H8, T))), "manda lo último")
    }
    @Test fun `N4 ocho horas, sin acortar lo que ya duraba más`() {
        assertEquals(T + H8, AvisoBotones.hasta(null, T)); assertEquals(T + H8, AvisoBotones.hasta(T + 1000, T))
        assertEquals(0L, AvisoBotones.hasta(0L, T)); assertEquals(T + 9 * H8, AvisoBotones.hasta(T + 9 * H8, T))
    }
    @Test fun `N5 quién lleva botones`() {
        assertFalse(AvisoBotones.lleva(A, false), "sin saber si se oculta, no")
        avisos(false); assertTrue(AvisoBotones.lleva(A, false)); assertTrue(AvisoBotones.lleva(G, false))
        assertFalse(AvisoBotones.lleva(A, true), "de quien no se sabe"); assertFalse(AvisoBotones.lleva("nexo_jump", false))
        MutedChats.setOcultos(mapOf(A to false), emptySet()); assertFalse(AvisoBotones.lleva(A, false), "chat oculto"); MutedChats.clear()
        avisos(false, hid = listOf(A)); assertFalse(AvisoBotones.lleva(A, false), "contenido oculto"); assertTrue(AvisoBotones.lleva(G, false))
        avisos(true); assertFalse(AvisoBotones.lleva(G, false), "app con bloqueo")
    }
    @Test fun `N6 en un grupo donde no puedo escribir no hay Responder, y se guarda`() {
        avisos(false, nr = listOf(G)); assertFalse(AvisoBotones.llevaResponder(G)); assertTrue(AvisoBotones.llevaResponder(A))
        val a = AvisoTexto.fromApp(JSONObject(AvisoTexto.json(AvisoTexto.fromApp(JSONObject().put("all", false).put("hid", JSONArray()).put("nr", JSONArray(listOf(G))))!!)))!!
        assertEquals(setOf(G), a.nr)
    }
    @Test fun `N7 el aviso enseña lo contestado y no crece sin fin`() {
        assertEquals(listOf("¿Vienes?", "Tú: voy"), AvisoBotones.lineas(listOf("¿Vienes?"), "Tú", "voy"))
        val l = AvisoBotones.lineas((1..10).map { "$it" }, "Tú", "y".repeat(900)); assertEquals(10, l.size); assertEquals("2", l.first()); assertEquals(505, l.last().length)
    }

    // F-196: una respuesta a un grupo nunca va en privado a quien lo mandó
    @Test fun `sin saber de qué chat es el mensaje, sin botones`() {
        val p = "nxaaaaaaaa"; val g = "grbbbbbbbb"
        assertFalse(AvisoBotones.inseguro(p, "msg1", "", false)); assertFalse(AvisoBotones.inseguro(g, "gm1", g, false)); assertFalse(AvisoBotones.inseguro(g, "gm1", "", false))
        assertTrue(AvisoBotones.inseguro(p, "gm1", g, false), "de un grupo que el teléfono no conoce, en el chat de quien lo mandó")
        assertTrue(AvisoBotones.inseguro(p, "gm1", "", false), "por un puente no trae el grupo por fuera"); assertTrue(AvisoBotones.inseguro(p, "msg1", g, false))
        assertTrue(AvisoBotones.inseguro(g, "gm1", "grcccccccc", false)); assertTrue(AvisoBotones.inseguro(p, "msg1", "", true))
    }
    @Test fun `mientras quede uno dudoso en el aviso, sin botones`() {
        val p = "nxaaaaaaaa"; val g = "grbbbbbbbb"; val b = UnreadBook()
        b.add(p, "Ana", "msg1", "a"); assertFalse(b.dudoso(p)); b.add(p, "Ana", "gm2", "b", true); assertTrue(b.dudoso(p)); b.add(p, "Ana", "msg3", "c"); assertTrue(b.dudoso(p), "sigue a la vista")
        assertEquals(listOf(p), b.takeFromOthers(g, "gm2")); assertFalse(b.dudoso(p), "la app lo pasó a su grupo")
        b.add(p, "Ana", "msg4", "d", true); assertTrue(b.aclara(p, "msg4"), "la app dijo que sí es de este chat"); assertFalse(b.dudoso(p)); assertFalse(b.aclara(p, "msg4"))
        b.add(p, "Ana", "gm5", "e", true); b.sync(mapOf(p to 5)); assertTrue(b.dudoso(p), "la cuenta de la app no dice de quién es la línea que se ve"); b.clear(p); b.add(p, "Ana", "msg6", "f"); assertFalse(b.dudoso(p))
    }
    @Test fun `al contestar quedan leídos los que enseñaba el aviso, no los de después`() {
        val p = "nxaaaaaaaa"; val b = UnreadBook(); b.add(p, "Ana", "m1", "uno"); b.add(p, "Ana", "m2", "dos"); b.add(p, "Ana", "m3", "tres")
        b.leidos(p, listOf("m1", "m2")); assertEquals(listOf("m3"), b.ids(p)); assertEquals(listOf("tres"), b.lines(p).map { it.second }); assertEquals(1, b.get(p)!!.count)
        b.leidos(p, listOf("m3")); assertNull(b.get(p)); b.leidos(p, listOf("m3"))
        b.add(p, "Ana", "m4", "x"); b.sync(mapOf(p to 4)); b.add(p, "Ana", "m5", "y"); b.leidos(p, emptyList()); assertEquals(listOf("m5"), b.ids(p)); assertEquals(1, b.get(p)!!.count)
        b.leidos(p, listOf("m0", "m5")); assertNull(b.get(p))
    }

    @Test fun elRepasoDelTelefonoNoHaAbiertoNada() { // F-200 con F-196: callado con el chat abierto, sale al acabar el margen
        val p = "nx00000000000000aa"; val g = "grbbbbbbbb"; fun d(id: String, gr: String, du: Boolean, v: AvisoBotones.Viene) = AvisoBotones.duda(p, id, gr, du, v)
        for (v in listOf(AvisoBotones.Viene.TELEFONO, AvisoBotones.Viene.REPASO)) {
            assertTrue(d("gm1", g, false, v), "$v: de un grupo que no conoce, sin Responder en privado"); assertTrue(d("gm1", "", false, v), "$v, por un puente"); assertTrue(d("msg1", "", true, v), "$v, sin comprobar"); assertFalse(d("msg1", "", false, v), "$v")
        }
        assertFalse(d("gm1", g, true, AvisoBotones.Viene.APP), "la app ya lo abrió")
    }
}
