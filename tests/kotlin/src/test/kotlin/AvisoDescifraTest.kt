import com.nexo.ble.AvisoDescifra
import com.nexo.ble.NativeText
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** D-8: el texto del mensaje en el aviso con la app cerrada. Vectores del e2e_ratchet.js de verdad (tests/vectores/aviso_descifra.gen.cjs). */
class AvisoDescifraTest {
    private val v = JSONObject(File("../vectores/aviso_descifra.json").readText())
    private val de = v.getString("de"); private val para = v.getString("para"); private val clave = v.getString("clave")
    private val casos = v.getJSONArray("casos").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
    private fun abre(c: JSONObject, from: String = de, id: String = c.getString("id"), k: String = clave, packed: String = c.getString("packed"), est: String = c.getString("estado")) =
        AvisoDescifra.texto(est, from, para, id, packed, k, c.optString("grupo"), v.getString("grupos")) // D-8b
    private val bueno = casos.first { it.getString("nombre") == "misma cadena" }

    @Test fun `D1 cada caso da su texto o el aviso de siempre`() {
        for (c in casos) assertEquals(if (c.isNull("texto")) null else c.getString("texto"), abre(c), c.getString("nombre"))
    }
    @Test fun `D2 el estado se puede leer las veces que haga falta con el mismo resultado`() { repeat(3) { assertEquals("cuarto", abre(bueno)) } }
    @Test fun `D3 sesion de otra clave que la aceptada, sin clave o sin estado - generico`() {
        assertNull(abre(bueno, k = v.getString("otra"))); assertNull(abre(bueno, k = "")); assertNull(AvisoDescifra.texto(null, de, para, "m4", bueno.getString("packed"), clave))
    }
    @Test fun `D4 otro id, otro remitente o el paquete tocado - generico`() {
        assertNotNull(abre(bueno)); assertNull(abre(bueno, id = "m9")); assertNull(abre(bueno, from = "nxcccccccc"))
        val p = bueno.getString("packed"); val i = p.lastIndexOf(':') + 5
        assertNull(abre(bueno, packed = p.substring(0, i) + (if (p[i] == 'A') 'B' else 'A') + p.substring(i + 1)))
        assertNull(abre(bueno, packed = p.replaceFirst(".", ".x"))); assertNull(abre(bueno, packed = "E1:a:b")); assertNull(abre(bueno, est = "{roto"))
    }
    @Test fun `D5 demasiados saltados o una clave que no es de la curva - generico`() {
        val p = bueno.getString("packed").split(':'); val f = p[1].split('.')
        assertNull(abre(bueno, packed = "E2:${f[0]}.${f[1]}.5000:${p[2]}"))
        val mala = java.util.Base64.getEncoder().encodeToString(ByteArray(65) { if (it == 0) 4 else 7 })
        assertNull(abre(bueno, packed = "E2:$mala.0.0:${p[2]}"))
    }
    @Test fun `D7 grupo - sin la lista de grupos o con ella rota, generico`() {
        val c = casos.first { it.getString("nombre") == "grupo: texto de un miembro" }
        assertNotNull(abre(c))
        for (g in listOf(null, "", "{roto", "{}")) assertNull(AvisoDescifra.texto(c.getString("estado"), de, para, c.getString("id"), c.getString("packed"), clave, "graaaaaaa1", g))
        assertNull(AvisoDescifra.texto(c.getString("estado"), de, para, c.getString("id"), c.getString("packed"), v.getString("otra"), "graaaaaaa1", v.getString("grupos")), "clave que no es la aceptada")
    }
    @Test fun `D6 lo que no es un texto no se ensena`() {
        assertNull(AvisoDescifra.visible("""{"type":"nexo_grp","g":"gr1","c":"hola"}""")); assertNull(AvisoDescifra.visible("  ")); assertNull(AvisoDescifra.visible("""{"type":"nexo_txt","t":5}"""))
        AvisoDescifra.latigo = NativeText.t("it", "lat_txt"); assertEquals("🐙 Scrollone!", AvisoDescifra.visible("""{"type":"nexo_txt","t":"🐙 ¡Sacudida!","lat":1}"""), "F-203: en el idioma de este teléfono")
        assertEquals("🐙 ¡Sacudida!", AvisoDescifra.visible("""{"type":"nexo_txt","t":"🐙 ¡Sacudida!"}"""), "escrito a mano, tal cual")
        assertEquals("{hola}", AvisoDescifra.visible("{hola}"))
    }
    /** F-289 (dueño 1-01: «vi la notificación, pero al entrar no vi nada en ningún lado»): lo que la app no enseña como mensaje no avisa. */
    @Test fun `D9 grupo - lo interno se reconoce para no avisar, y un mensaje de verdad no`() {
        val g = "graaaaaaa1"; val grupos = """{"groups":{"$g":{"members":["nxbbbbbbbb","nxaaaaaaaa"]}}}"""
        fun lee(c: String, mas: (JSONObject) -> Unit = {}, marca: Boolean = true) = AvisoDescifra.deGrupo(JSONObject().put("type", "nexo_grp").put("g", g).put("c", c).also(mas).toString(), g, "nxaaaaaaaa", grupos, "", marca)
        val ctl = """{"type":"nexo_txt","t":"","gs":1}"""
        for (c in listOf(ctl, """{"type":"nexo_txt","t":"Se unió","gj":1}""", """{"type":"nexo_act","act":"gwp","img":"x"}""")) { assertEquals(AvisoDescifra.NADA, lee(c), c); assertNull(lee(c, marca = false), c) }
        assertEquals(AvisoDescifra.NADA, lee(ctl, { it.put("q", 1) })); assertEquals(AvisoDescifra.NADA, lee(ctl, { it.put("s", org.json.JSONArray()) }))
        assertEquals("hola", lee("hola")); assertEquals("hola", lee("""{"type":"nexo_txt","t":"hola"}"""))
        for (c in listOf("""{"type":"nexo_txt","t":"Nuevo en el grupo: Ana","gs":1}""", """{"type":"nexo_txt","t":"Salió del grupo","gl":1}""", """{"type":"attachment"}""")) assertNull(lee(c), "se ve en el chat: el aviso de siempre · $c")
    }
    /** D-1: en un grupo silenciado, solo el texto que me menciona (y con las mismas comprobaciones que cualquier otro del grupo). */
    @Test fun `D8 mencion - solo el texto que me menciona a mi`() {
        val g = "graaaaaaa1"; val yo = "nxbbbbbbbb"; val el = "nxaaaaaaaa"
        val grupos = """{"groups":{"$g":{"members":["$yo","$el"]}}}"""
        fun sobre(t: String, mn: String?) = JSONObject().put("type", "nexo_grp").put("g", g).put("c", if (mn == null) t else """{"type":"nexo_txt","t":"$t","mn":$mn}""").toString()
        fun lee(t: String, mn: String?, de: String = el) = AvisoDescifra.deGrupo(sobre(t, mn), g, de, grupos, yo)
        assertEquals("oye @Beto ven", lee("oye @Beto ven", """[["$yo","Beto"]]"""))
        assertEquals("oye @Beto ven", lee("oye @Beto ven", """[["nxcccccccc","Caro"],["${yo.uppercase()}","Beto"]]"""))
        assertNull(lee("oye @Beto ven", null), "sin marca")
        assertNull(lee("oye @Caro ven", """[["nxcccccccc","Caro"]]"""), "a otro")
        assertNull(lee("ya no está", """[["$yo","Beto"]]"""), "el nombre ya no está en el texto (editado)")
        assertNull(lee("oye @Beto ven", """[["$yo","Beto"]]""", "nxdddddddd"), "de quien no es miembro")
        for (roto in listOf("5", "{}", "[5]", "[[]]", """[["$yo"]]""", """[["$yo",""]]""")) assertNull(lee("oye @Beto ven", roto), roto)
        assertEquals("oye @Beto ven", AvisoDescifra.deGrupo(sobre("oye @Beto ven", null), g, el, grupos), "sin pedir mención, como siempre")
    }
}
