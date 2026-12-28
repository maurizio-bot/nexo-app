import com.nexo.ble.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/** F-233: contestar desde el aviso sin la app. Llaves y paquetes del e2e_ratchet.js de verdad (tests/vectores/resp_llaves.gen.cjs, que además los abre). */
class RespLlavesTest {
    private val v = JSONObject(File("../vectores/resp_llaves.json").readText()); private val yo = v.getString("yo"); private val b = v.getString("para"); private val c = "nxcccccccc"; private val gr = "gr00000001"
    private val casos = v.getJSONArray("casos").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
    private class D : RespLlaves.Disco { var t: String? = null; var roto = false; var n = 0; override fun lee() = t; override fun escribe(t: String) { if (roto) throw IllegalStateException("disco"); n++; this.t = t } }
    private val clave = ByteArray(32) { 7 }; private val HOY = 1_800_000_000_500L
    init { v.getJSONArray("es").let { a -> (0 until a.length()).forEach { a.getJSONObject(it).put("t", HOY - 1000) } } }
    private fun firma(nx: String, f: String): String? = javax.crypto.Mac.getInstance("HmacSHA256").run { init(javax.crypto.spec.SecretKeySpec(clave, "HmacSHA256")); java.util.Base64.getEncoder().encodeToString(doFinal("nexo-ack|$f".toByteArray()).copyOf(12)) }
    private fun de(es: JSONArray = v.getJSONArray("es"), sid: String = v.getString("sid")) = JSONObject().put("ik", v.getString("ik")).put("sid", sid).put("ad", v.getString("ad")).put("wk", "tok").put("mas", JSONArray(es.toString()))
    private fun da(vararg p: Pair<String, JSONObject>, g: JSONObject = JSONObject()) = JSONObject().put("yo", yo.uppercase()).put("nom", "Ana").put("leer", 1).put("g", g).put("c", JSONObject().also { o -> p.forEach { o.put(it.first, it.second) } })
    private fun resp(id: String, t: String, chat: String = b) = AvisoBotones.Resp(id, chat, t, 1_800_000_000_000L, emptyList())
    private fun RespLlaves.sale(r: AvisoBotones.Resp, vale: (String) -> Boolean = { true }) = sella(r, 1_800_000_000_500L, vale, ::firma)
    private fun cab(p: String) = JSONObject(p).getJSONObject("payload").getString("text").split(":")[1]
    private fun RespLlaves.n(nx: String = b) = quedan(HOY).optJSONObject(nx)?.optInt("n") ?: 0

    @Test fun `R1 el paquete es el mismo que haria la app, letra por letra, y sus sellos valen`() {
        val d = D(); val l = RespLlaves(d); l.pon(da(b to de())); assertEquals(4, l.n())
        casos.forEachIndexed { i, x ->
            if (x.getString("t").length > RespLlaves.MAX_TEXTO) { assertNull(l.sale(resp(x.getString("id"), x.getString("t"))), "demasiado larga: la manda la app"); return@forEachIndexed }
            val h = l.sale(resp(x.getString("id"), x.getString("t")))!!; val it = h.items.single(); val o = JSONObject(it.p)
            assertTrue(h.entera); assertEquals(b, it.nx); assertEquals("tok", it.wake); assertEquals(3 - i, l.n())
            assertEquals(x.getString("p"), o.getJSONObject("payload").getString("text"), "caso $i")
            assertEquals(true, BgInbox.sealCheck(it.p, b, 1L) { f -> firma(yo, f) }, "sello"); assertEquals(b, o.getString("dn"))
            assertFalse(d.t!!.contains(x.getString("t")), "lo escrito no va al disco de las llaves")
        }
        val e = v.getJSONArray("es").getJSONObject(3); assertEquals(casos[3].getString("p"), RespLlaves.cifra(java.util.Base64.getDecoder().decode(e.getString("k")), e.getString("h"), v.getString("ad"), "$yo|$b|${casos[3].getString("id")}", casos[3].getString("t")), "más de 4 KB")
    }
    @Test fun `R2 una llave nunca se usa dos veces, tampoco si Android corta en medio o el disco falla`() {
        val d = D(); RespLlaves(d).pon(da(b to de())); val usadas = ArrayList<String>()
        repeat(4) { i -> usadas.add(cab(RespLlaves(d).sale(resp("msg180000000000${i}abcdefghi", "voy"))!!.items.single().p)) } // cada vez, un proceso nuevo
        assertEquals(4, usadas.toSet().size); assertNull(RespLlaves(d).sale(resp("msg1800000000009abcdefghi", "voy")), "sin llaves")
        val d2 = D(); val l = RespLlaves(d2); l.pon(da(b to de())); d2.roto = true
        assertFails { l.sale(resp("msg1800000000001abcdefghi", "voy")) }; d2.roto = false; assertEquals(4, l.n(), "no se cifró con ella: sigue ahí")
        // la llave ya no está en el disco antes de que exista el paquete
        val antes = d2.n; var enDisco = -1; l.sella(resp("msg1800000000001abcdefghi", "voy"), HOY, { true }) { nx, f -> if (enDisco < 0) { assertEquals(antes + 1, d2.n); enDisco = JSONObject(d2.t!!).getJSONObject("c").getJSONObject(b).getJSONArray("es").length() }; firma(nx, f) }
        assertEquals(3, enDisco)
    }
    @Test fun `R3 lo que da la app se suma, otra sesion u otra clave sustituye, y quien falta se borra`() {
        val d = D(); val l = RespLlaves(d); val es = v.getJSONArray("es"); fun una(i: Int) = JSONArray().put(es.getJSONObject(i))
        l.pon(da(b to de(una(0)))); l.pon(da(b to de(una(1)))); assertEquals(2, l.n()); l.pon(da(b to de(JSONArray()))); assertEquals(2, l.n())
        assertEquals(es.getJSONObject(0).getString("h"), cab(l.sale(resp("msg1800000000001abcdefghi", "voy"))!!.items[0].p), "primero la más vieja")
        l.pon(da(b to de(una(2), sid = "iotra"))); assertEquals(1, l.n()); l.pon(da(c to de(una(3)))); assertEquals(0, l.n()); assertEquals(1, l.n(c))
        d.t = "{roto"; assertEquals(0, RespLlaves(d).n(c)); l.olvida(); assertEquals(0, l.n(c))
    }
    @Test fun `R4 a un bloqueado, sin su clave o escrita con el telefono bloqueado no sale ni gasta llave`() {
        val l = RespLlaves(D()); l.pon(da(b to de())); val r = resp("msg1800000000001abcdefghi", "voy")
        assertNull(l.sale(r) { false }); assertNull(l.sale(r.copy(no = true))); assertNull(l.sale(r.copy(chat = c))); assertEquals(4, l.n())
        assertNull(l.sella(r, HOY, { true }) { _, _ -> null }, "sin la clave de la pareja no hay sello")
    }
    @Test fun `R5 grupo, una copia para cada miembro con su llave, y se dice si no llega a todos`() {
        val es = v.getJSONArray("es"); val g = JSONObject().put(gr, JSONObject().put("to", JSONArray(listOf(b, c))).put("e", JSONObject().put("type", "nexo_grp").put("g", gr).put("n", "Paseo").put("m", JSONArray(listOf(yo, b, c))).put("sv", 3)))
        val l = RespLlaves(D()); l.pon(da(b to de(JSONArray().put(es.getJSONObject(0)).put(es.getJSONObject(1))), c to de(JSONArray().put(es.getJSONObject(2))), g = g))
        val h = l.sale(resp("gm1800000000001abcdefghi", "voy", gr))!!; assertTrue(h.entera); assertEquals(listOf("gm1800000000001abcdefghi_bbbbbbbb", "gm1800000000001abcdefghi_cccccccc"), h.items.map { it.id })
        h.items.forEach { assertEquals(gr, JSONObject(it.p).getString("g")); assertEquals(true, BgInbox.sealCheck(it.p, it.nx, 1L) { f -> firma(yo, f) }) }
        val h2 = l.sale(resp("gm1800000000002abcdefghi", "voy", gr))!!; assertFalse(h2.entera, "a uno no le quedan llaves"); assertEquals(1, h2.items.size)
        assertNull(l.sale(resp("gm1800000000003abcdefghi", "voy", "gr00000009")), "grupo donde no escribo")
    }
    @Test fun `R7 caducan, se cambian por otras, y las caducadas salen del disco`() {
        val d = D(); val l = RespLlaves(d); l.pon(da(b to de())); val k = v.getJSONArray("es").getJSONObject(0).getString("k"); assertTrue(d.t!!.contains(k)); assertEquals(HOY - 1000, l.quedan(HOY).getJSONObject(b).getLong("t"))
        assertNull(l.sella(resp("msg1800000000001abcdefghi", "voy"), HOY + RespLlaves.CADUCA_MS, { true }, ::firma)); assertFalse(d.t!!.contains(k)); assertEquals(0, l.n())
        l.pon(da(b to de())); val es = v.getJSONArray("es"); l.pon(da(b to de(JSONArray().put(es.getJSONObject(3))).put("nuevo", 1))); assertEquals(1, l.n()); assertFalse(d.t!!.contains(k))
    }
    @Test fun `R8 dos y tres respuestas seguidas quedan en orden en la bandeja, detras de lo que ya habia`() {
        val o = NetOutbox(); val l = RespLlaves(D()); l.pon(da(b to de())); o.set(listOf(NetOutbox.Item("msgvieja", b, "{}", HOY)))
        val ids = (1..3).map { n -> val h = l.sale(resp("msg180000000000${n}abcdefghi", "voy $n"))!!; o.set(o.con(h.items)); h.items[0].id }
        assertEquals(listOf("msgvieja") + ids, o.due(HOY).map { it.id }); assertEquals(o.ids(), OutboxRitmo.elegir(o.due(HOY)) { it.nx }.map { it.id })
        o.set((1..100).map { NetOutbox.Item("msgllena$it", c, "{}", HOY) }); val h = l.sale(resp("msg1800000000009abcdefghi", "voy"))!!; o.set(o.con(h.items)); assertTrue("msg1800000000009abcdefghi" in o.ids(), "llena: lo recién escrito entra")
    }
    @Test fun `R6 la bandeja dice si alguna copia aun no salio`() {
        val o = NetOutbox(); val l = RespLlaves(D()); l.pon(da(b to de())); val it = l.sale(resp("msg1800000000001abcdefghi", "voy"))!!.items[0]
        o.set(listOf(it)); assertTrue(o.faltaSalir(it.id)); o.published(it.id, "e".repeat(64), 1L); assertTrue(o.faltaSalir(it.id), "subido y sin contestar"); o.accepted("e".repeat(64), 2L); assertFalse(o.faltaSalir(it.id))
        o.set(listOf(NetOutbox.Item("gm1_b", b, "{}", 1L))); assertTrue(o.faltaSalir("gm1")); o.drop("gm1_b"); assertFalse(o.faltaSalir("gm1"))
    }
}
