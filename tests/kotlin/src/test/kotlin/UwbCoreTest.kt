import com.nexo.ble.UwbCore
import org.json.JSONObject
import kotlin.test.*

/** D-19: qué se le deja pedir a la radio UWB, cada cuánto se avisa a la app y cuándo se apaga sola. */
class UwbCoreTest {
    private fun bueno() = JSONObject().put("s", 77).put("inicia", true).put("mia", "0a1b").put("suya", "2c3d").put("k", "000102030405060708090a0b0c0d0e0f").put("c", 9).put("q", 11)

    @Test fun loBuenoPasa() {
        val p = assertNotNull(UwbCore.pedido(bueno()))
        assertEquals(77, p.sesion); assertTrue(p.inicia); assertEquals(16, p.clave.size); assertEquals(0x1b, p.mia[1].toInt()); assertEquals(9, p.canal); assertEquals(11, p.preambulo)
    }

    @Test fun loMaloNoEnciendeLaRadio() {
        val malos = mapOf("s" to 0, "mia" to "0a", "suya" to "ffff", "k" to "00010203", "c" to 7, "q" to 40)
        malos.forEach { (campo, v) -> assertNull(UwbCore.pedido(bueno().put(campo, v)), campo) }
        assertNull(UwbCore.pedido(bueno().put("suya", "0a1b")), "las dos direcciones iguales")
        assertNull(UwbCore.pedido(bueno().put("k", "00".repeat(16))), "clave vacía")
        assertNull(UwbCore.pedido(bueno().put("k", "zz".repeat(16))), "clave que no es hexadecimal")
        assertNull(UwbCore.pedido(JSONObject(bueno().toString()).also { it.remove("inicia") }), "sin decir quién empieza")
    }

    @Test fun avisaComoMuchoUnaVezPorSegundo() {
        val r = UwbCore.Ritmo(0)
        val dichas = (0L..6000L step 600L).count { r.medida(it) }
        assertEquals(6, dichas) // 0, 1200, 2400, 3600, 4800 y 6000
    }

    @Test fun seApagaSola() {
        val r = UwbCore.Ritmo(0)
        assertNull(r.apagar(14_999)); assertEquals("sin_nadie", r.apagar(15_000))
        r.medida(14_000); assertNull(r.apagar(28_999)); assertEquals("sin_nadie", r.apagar(29_000))
        r.medida(UwbCore.TOPE_MS - 100); assertEquals("tope", r.apagar(UwbCore.TOPE_MS))
    }
}
