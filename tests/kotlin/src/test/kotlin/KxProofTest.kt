import com.nexo.ble.KxProof
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** S10 z1 (15-12): el nombre del teléfono con la app cerrada solo a quien PRUEBA ser el contacto (kt con la llave de la pareja). */
class KxProofTest {
    private val now = 1_800_000_000_000L
    private val tag: (String, String) -> String? = { from, f -> if (from == "nxcontact1") "T(" + f + ")" else null }
    private fun kx(from: String = "nxcontact1", nn: String = "n1", ts: Long = now, kt: String? = null): String {
        val k = kt ?: "T(kx|$from|$nn|$ts)"
        return """{"type":"kx","from":"$from","nn":"$nn","ts":$ts,"kt":"$k","rq":1}"""
    }
    @BeforeTest fun limpia() { KxProof.reset() }

    @Test fun contactoConMarcaValida_sí() { assertTrue(KxProof.ok(kx(), now, tag)) }
    @Test fun idDeUnContactoSinMarca_no() { assertFalse(KxProof.ok("""{"type":"kx","from":"nxcontact1","nn":"n1","ts":$now,"rq":1}""", now, tag)) }
    @Test fun idDeUnContactoConMarcaAjena_no() { assertFalse(KxProof.ok(kx(kt = "AAAA"), now, tag)) }
    @Test fun desconocido_no() { assertFalse(KxProof.ok(kx(from = "nxextrano1"), now, tag)) }
    @Test fun repetido_no() { assertTrue(KxProof.ok(kx(), now, tag)); assertFalse(KxProof.ok(kx(), now, tag)) }
    @Test fun viejo_no() { assertFalse(KxProof.ok(kx(ts = now - 11 * 60 * 1000L), now, tag)) }
    @Test fun basura_no() { assertFalse(KxProof.ok("no es json", now, tag)) }
}
