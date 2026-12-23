import com.nexo.ble.AvisoDescifra
import com.nexo.ble.AvisoTrozos
import com.nexo.ble.AvisoUnaVez
import org.json.JSONObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** D-8b: juntar los trozos («c») de un texto largo o de grupo para que su aviso diga el texto. */
class AvisoTrozosTest {
    private fun t(i: Int, n: Int, d: String, a: String = "x", m: String = "m1", tipo: String = "c", mas: (JSONObject) -> Unit = {}) =
        JSONObject().put("v", 2).put("t", tipo).put("m", m).put("i", i).put("n", n).put("d", d).put("a", a).also(mas).toString()
    private val ana = "nxaaaaaaaa"

    @Test fun `J1 enteros, en su orden, y si falta uno nada`() {
        assertEquals("E2:abc", AvisoTrozos.junta(listOf(t(2, 3, "c"), t(0, 3, "E2:a"), t(1, 3, "b"))))
        assertNull(AvisoTrozos.junta(listOf(t(0, 3, "E2:a"), t(2, 3, "c")))); assertNull(AvisoTrozos.junta(emptyList()))
    }
    @Test fun `J2 no mezcla dos intentos, ni archivos, ni uno que sigue a otro`() {
        assertNull(AvisoTrozos.junta(listOf(t(0, 2, "a", a = "x"), t(1, 2, "b", a = "y"))))
        assertEquals("ab", AvisoTrozos.junta(listOf(t(0, 2, "z", a = "x"), t(0, 2, "a", a = "y"), t(1, 2, "b", a = "y"))))
        assertNull(AvisoTrozos.junta(listOf(t(0, 1, "a", tipo = "f")))); assertNull(AvisoTrozos.junta(listOf(t(0, 1, "a") { it.put("ro", 300) }))); assertNull(AvisoTrozos.junta(listOf("{roto")))
    }
    @Test fun `J3 demasiado largo, nada`() {
        val d = "a".repeat(AvisoDescifra.MAX_PACKED / 2 + 1)
        assertNull(AvisoTrozos.junta(listOf(t(0, 2, d), t(1, 2, d))))
    }
    @Test fun `J4 por internet - se da una vez, al llegar el que faltaba, con el grupo del primero`() {
        val a = AvisoTrozos()
        assertNull(a.llega(ana, t(1, 2, "b"))); assertNull(a.llega(ana, t(1, 2, "b")))
        val e = assertNotNull(a.llega(ana, t(0, 2, "a") { it.put("g", "grABCDEFGH".lowercase()) }))
        assertEquals("m1", e.msgId); assertEquals("grabcdefgh", e.grupo); assertEquals("ab", e.paquete)
        assertEquals("solo", a.llega(ana, t(0, 1, "solo", m = "m2"))!!.paquete)
    }
    @Test fun `J5 por internet - cada remitente lo suyo`() {
        val a = AvisoTrozos()
        assertNull(a.llega(ana, t(0, 2, "a"))); assertNull(a.llega("nxbbbbbbbb", t(1, 2, "falso")))
        assertEquals("ab", a.llega(ana, t(1, 2, "b"))!!.paquete)
    }
    @Test fun `J6 por internet - lo que quedo a medias se olvida, por tiempo y por cuantos`() {
        var ahora = 0L; val a = AvisoTrozos { ahora }
        a.llega(ana, t(0, 2, "a")); ahora = AvisoTrozos.OLVIDA_MS + 1; assertNull(a.llega(ana, t(1, 2, "b")))
        a.llega(ana, t(0, 2, "a", m = "viejo")); for (i in 1..AvisoTrozos.MAX_ABIERTOS) a.llega(ana, t(0, 2, "a", m = "n$i"))
        assertNull(a.llega(ana, t(1, 2, "b", m = "viejo")))
        for (malo in listOf(t(0, 0, "a"), t(5, 2, "a"), t(0, 9_999_999, "a"), t(0, 1, "a", m = ""), t(0, 1, "a", tipo = "f"), "nada", "{\"t\":\"c\"")) assertNull(a.llega(ana, malo))
    }
    @Test fun `J7 se abre una vez, entero y avisado, aunque repitan su primer trozo`() {
        val v = AvisoUnaVez(3)
        repeat(5) { assertEquals(false, v.toca(ana, "m1"), "aún no está entero") }
        v.entero(ana, "m1"); assertEquals(true, v.toca("NXAAAAAAAA", "m1"))
        repeat(5) { v.entero(ana, "m1"); assertEquals(false, v.toca(ana, "m1")) }
        v.entero("nxbbbbbbbb", "m1"); assertEquals(true, v.toca("nxbbbbbbbb", "m1"), "el mismo id de otro contacto es otro mensaje")
    }
}
