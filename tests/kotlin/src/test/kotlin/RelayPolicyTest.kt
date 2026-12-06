import com.nexo.ble.RelayPolicy
import com.nexo.ble.RelayPolicy.Pause
import com.nexo.ble.RelayPolicy.View
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Fase 1 (internet) del contrato de los caminos (28-11): la política de relés de la parte nativa (RelayPolicy.kt) da EXACTAMENTE lo mismo que
 * la de la app (src/core/ruta/politica_reles.js) con los vectores compartidos tests/vectores/politica_reles.json (los mismos que usa
 * tests/sim/politicareles.js). Si se cambia una sin la otra, falla.
 */
class RelayPolicyTest {
    private val v = JSONObject(File("../vectores/politica_reles.json").readText())
    private fun pause(o: JSONObject?): Pause? = o?.let { Pause(it.getString("kind"), it.getInt("n"), it.getLong("at"), it.getLong("hasta"), it.optBoolean("pesado")) }
    private fun pauses(o: JSONObject?): Map<String, Pause> { val m = LinkedHashMap<String, Pause>(); o?.keys()?.forEach { m[it] = pause(o.getJSONObject(it))!! }; return m }
    private fun strs(a: JSONArray?): List<String>? = a?.let { (0 until it.length()).map { i -> it.getString(i) } }

    @Test fun tipoLimite() { val a = v.getJSONArray("tipoLimite"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getString(1), RelayPolicy.limitKind(c.getString(0)), c.getString(0)) } }
    @Test fun pausaMs() { val a = v.getJSONArray("pausaMs"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getLong(2), RelayPolicy.coolMs(c.getString(0), c.getInt(1), c.optBoolean(3)), c.toString()) } }
    @Test fun anotarLimite() {
        val a = v.getJSONArray("anotarLimite")
        for (i in 0 until a.length()) { val c = a.getJSONObject(i); assertEquals(pause(c.optJSONObject("out")), RelayPolicy.note(pause(c.optJSONObject("prev")), c.getString("msg"), c.getLong("now"), c.optBoolean("pesado")), c.toString()) }
    }
    @Test fun juntarPausas() {
        val a = v.getJSONArray("juntarPausas")
        for (i in 0 until a.length()) { val c = a.getJSONObject(i); assertEquals(pauses(c.getJSONObject("out")), RelayPolicy.merge(pauses(c.optJSONObject("a")), pauses(c.optJSONObject("b")), c.getLong("now")), c.toString()) }
    }
    @Test fun lecturasDe() {
        val a = v.getJSONArray("lecturasDe")
        for (i in 0 until a.length()) {
            val c = a.getJSONObject(i); val an = c.optJSONObject("anuncio")
            val got = if (an == null || an.optJSONArray("lee") == null || !an.has("at")) null else RelayPolicy.readsOf(strs(an.getJSONArray("lee")), an.getLong("at"), strs(c.getJSONArray("pool"))!!, c.getLong("now"))
            assertEquals(strs(c.optJSONArray("out")), got, c.toString())
        }
    }
    @Test fun destinos() {
        val a = v.getJSONArray("destinos")
        for (i in 0 until a.length()) {
            val c = a.getJSONObject(i); val rs = c.getJSONArray("relays")
            val views = (0 until rs.length()).map { val r = rs.getJSONObject(it); View(r.getString("url"), r.optBoolean("abierto"), r.optLong("hasta", 0L), r.optBoolean("soloLeer"), r.optBoolean("puente"), r.optLong("hastaPesado", 0L)) }
            val t = RelayPolicy.targets(views, strs(c.optJSONArray("lee")), c.getLong("now"), c.optBoolean("pesado")); val o = c.getJSONObject("out")
            assertEquals(strs(o.getJSONArray("publicar")), t.publicar, c.optString("_")); assertEquals(strs(o.getJSONArray("pausados")), t.pausados, c.optString("_")); assertEquals(o.getString("motivo"), t.motivo, c.optString("_"))
        }
    }
    // 02-12: tope de sobres por minuto por relé (damus «you are noting too much»)
    private fun cupo(o: Any?): RelayPolicy.Cupo? = (o as? JSONObject)?.let { RelayPolicy.Cupo(it.getInt("cap"), it.getLong("at")) }
    @Test fun cupoRele() { val a = v.getJSONArray("cupoRele"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getInt(3), RelayPolicy.cupoRele(cupo(c.opt(0)), c.getString(1), c.getLong(2)), c.toString()) } }
    @Test fun aprenderCupo() { val a = v.getJSONArray("aprenderCupo"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(cupo(c.opt(4)), RelayPolicy.aprenderCupo(cupo(c.opt(0)), c.getString(1), c.getInt(2), c.getLong(3)), c.toString()) } }
    @Test fun topeDeRitmo() { val a = v.getJSONArray("topeDeRitmo"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getBoolean(1), RelayPolicy.topeDeRitmo(c.getString(0)), c.toString()) } }
    @Test fun cabeEnRele() { val a = v.getJSONArray("cabeEnRele"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getBoolean(3), RelayPolicy.cabeEnRele(c.getInt(0), c.getInt(1), c.getBoolean(2)), c.toString()) } }
    // 06-12: cupo con prioridades y 2 copias por sobre (reles_puntos.elegirCopias)
    @Test fun limitePrio() { val a = v.getJSONArray("limitePrio"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getInt(2), RelayPolicy.limitePrio(c.getInt(0), c.getString(1)), c.toString()) } }
    @Test fun cabePrio() { val a = v.getJSONArray("cabePrio"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getBoolean(3), RelayPolicy.cabePrio(c.getInt(0), c.getInt(1), c.getString(2)), c.toString()) } }
    @Test fun cercaDelTope() { val a = v.getJSONArray("cercaDelTope"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getBoolean(2), RelayPolicy.cercaDelTope(c.getInt(0), c.getInt(1)), c.toString()) } }
    @Test fun elegirCopias() {
        val a = v.getJSONArray("elegirCopias")
        for (i in 0 until a.length()) {
            val c = a.getJSONObject(i); val ca = c.getJSONArray("cand")
            val cand = (0 until ca.length()).map { val x = ca.getJSONObject(it); RelayPolicy.Cand(x.getString("u"), x.optDouble("p", 0.5), x.optBoolean("cerca"), if (x.isNull("libre")) Int.MAX_VALUE else x.getInt("libre")) }
            assertEquals(strs(c.getJSONArray("out")), RelayPolicy.elegirCopias(cand, c.getInt("rot")), c.getString("_"))
        }
    }
    // El reparto de las copias de un sobre: 2 salen ya; un «no» o uno callado deja sitio a la reserva; con 2 OK se acaba
    @Test fun copiasReparto() {
        val c = RelayPolicy.Copias(listOf("a", "b", "c", "d"))
        assertEquals(listOf("a", "b"), c.primeras()); c.enviado("a", true); c.enviado("b", true)
        assertNull(c.siguiente(), "con 2 en camino no sale otra")
        c.respuesta("a", false); assertEquals("c", c.siguiente(), "a dijo que no: sale c"); c.enviado("c", true); assertNull(c.siguiente())
        c.tarde("b"); assertEquals("d", c.siguiente(), "b callado 4 s: sale d"); c.enviado("d", true)
        c.respuesta("c", true); assertFalse(c.fin)
        c.respuesta("b", true); assertNull(c.siguiente()); assertTrue(c.fin, "la tardía que dice OK también cuenta: 2 OK")
        val u = RelayPolicy.Copias(listOf("a")); assertEquals(1, u.need); u.enviado("a", true); u.respuesta("a", false); assertNull(u.siguiente()); assertTrue(u.fin, "sin reserva: se acaba")
    }
    @Test fun daGuardado() { val a = v.getJSONArray("daGuardado"); for (i in 0 until a.length()) { val c = a.getJSONArray(i); assertEquals(c.getBoolean(2), RelayPolicy.givesSaved(c.getString(0), strs(c.optJSONArray(1))), c.toString()) } }
}
