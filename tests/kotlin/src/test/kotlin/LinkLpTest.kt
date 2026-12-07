import com.nexo.ble.LinkLp
import org.json.JSONObject
import java.io.File
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.test.*

/**
 * Fase 2 de Bluetooth, paso 2: la prueba de vida del enlace del nativo (LinkLp.kt: preguntar, contestar y comprobar `lp`/`lpa`) da
 * EXACTAMENTE lo mismo que el gemelo del simulador (tests/sim/link_lp.js) con los vectores comunes tests/vectores/link_lp.json
 * (los que corre tests/sim/linkvec.js). La firma de los vectores es la de verdad (la del ✓✓: HMAC-SHA256 de «nexo-ack|campos»,
 * 12 bytes en base64), así que también fija el formato que firma y comprueba el plugin con `ackTag`.
 */
class LinkLpTest {
    private val v = JSONObject(File("../vectores/link_lp.json").readText())

    private fun sign(set: String): (String, String) -> String? {
        val keys = v.getJSONObject("llaves").getJSONObject(set)
        return { nx, fields ->
            if (!keys.has(nx)) null else {
                val mac = Mac.getInstance("HmacSHA256"); mac.init(SecretKeySpec(Base64.getDecoder().decode(keys.getString(nx)), "HmacSHA256"))
                Base64.getEncoder().encodeToString(mac.doFinal(("nexo-ack|" + fields).toByteArray(Charsets.UTF_8)).copyOf(12))
            }
        }
    }

    private fun txt(p: LinkLp.Packet?): String? = if (p == null) null else "ack=${p.ack} id=${p.id} fr=${p.fr} aw=${p.aw} t=${p.t}"
    private fun txt(o: Any?): String? = if (o == null || o == JSONObject.NULL) null else (o as JSONObject).let { "ack=${it.getBoolean("ack")} id=${it.getString("id")} fr=${it.getString("fr")} aw=${it.getInt("aw")} t=${it.getString("t")}" }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos"); var n = 0
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val donde = "#" + (i + 1) + " " + c.getString("op") + " (" + c.getString("nota") + ")"
            when (c.getString("op")) {
                "build" -> assertEquals(c.getString("out"), LinkLp.build(c.getString("id"), c.getString("me"), c.getString("to"), c.getBoolean("awake"), sign(c.getString("llaves"))), donde)
                "read" -> assertEquals(txt(c.opt("out")), txt(LinkLp.read(c.getString("json"))), donde)
                "proof" -> assertEquals(c.getString("out"), LinkLp.proofOf(LinkLp.read(c.getString("json"))!!, c.getString("me"), sign(c.getString("llaves"))).name, donde)
                "answer" -> assertEquals(c.getString("out"), LinkLp.answer(LinkLp.read(c.getString("json"))!!, c.getString("me"), c.getBoolean("awake"), c.getBoolean("keysLoaded"), sign(c.getString("llaves"))), donde)
                "check" -> assertEquals(c.getString("out"), LinkLp.check(LinkLp.read(c.getString("json"))!!, c.getString("me"), c.getString("to"), sign = sign(c.getString("llaves"))).name, donde)
                else -> fail("operación desconocida en los vectores: " + c.getString("op"))
            }
            n++
        }
        assertTrue(n >= 40, "los vectores se quedaron cortos: $n")
    }

    /** Lo que pide el plan: la pregunta y la respuesta caben holgadas en un paquete corto y no se confunden con otro mensaje. */
    @Test fun cortoYSinFalsosPositivos() {
        val s: (String, String) -> String? = { _, _ -> "AAAAAAAAAAAAAAAA" }
        val q = LinkLp.build("0000a001", "nxaaaaaaaa", "nxbbbbbbbb", true, s)
        val r = LinkLp.answer(LinkLp.read(q)!!, "nxbbbbbbbb", true, true) { _, f -> if (f.startsWith("lp|")) "AAAAAAAAAAAAAAAA" else "BBBBBBBBBBBBBBBB" }
        assertTrue(q.length < 120 && r.length < 120, "más de 120 bytes: ${q.length} / ${r.length}")
        assertTrue(LinkLp.looksLike(q) && LinkLp.looksLike(r))
        for (otro in listOf("""{"v":1,"type":"ping","pingId":"p"}""", """{"v":1,"type":"kx","from":"nxaaaaaaaa"}""", """{"t":"c","m":"x","d":"lp"}""", "", "lp")) {
            assertFalse(LinkLp.looksLike(otro), otro); assertNull(LinkLp.read(otro))
        }
        // un JSON descomunal o roto con la forma de la prueba no rompe nada
        assertNull(LinkLp.read("""{"type":"lp","id":"0000a001","x":""" + "[".repeat(200)))
    }

    /** Seguridad 07-12: un error al calcular la firma (clave rota) no es «sin clave»: comprobar da MALA/MALO; preguntar sale sin firma. */
    @Test fun firmaQueFalla_noCuentaComoSinClave() {
        val ok: (String, String) -> String? = { _, _ -> "AAAAAAAAAAAAAAAA" }
        val roto: (String, String) -> String? = { _, _ -> throw IllegalArgumentException("clave vacía") }
        val q = LinkLp.read(LinkLp.build("0000a001", "nxaaaaaaaa", "nxbbbbbbbb", true, ok))!!
        assertEquals(LinkLp.Proof.MALO, LinkLp.proofOf(q, "nxbbbbbbbb", roto))
        val r = LinkLp.read(LinkLp.answer(q, "nxbbbbbbbb", true, true, ok))!!
        assertEquals(LinkLp.Check.MALA, LinkLp.check(r, "nxaaaaaaaa", "nxbbbbbbbb", sign = roto))
        assertFalse(LinkLp.build("0000a002", "nxaaaaaaaa", "nxbbbbbbbb", true, roto).contains("\"t\":"))
        assertTrue(LinkLp.answer(q, "nxbbbbbbbb", true, true, roto).let { !it.contains("\"fr\"") })
    }
}
