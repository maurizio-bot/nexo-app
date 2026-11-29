import com.nexo.ble.LinkCap
import com.nexo.ble.LinkConf
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Fase 2 de Bluetooth, paso 3: el tope de enlaces del nativo (LinkCap.kt = linkPlan / linkTrim de la app) da EXACTAMENTE lo mismo que
 * el gemelo del simulador (tests/sim/link_cap.js) con los vectores comunes tests/vectores/link_cap.json (todos los casos de
 * tests/sim/enlacestope.js; los corre tests/sim/linkcapvec.js). Si se cambia uno sin el otro, falla.
 */
class LinkCapTest {
    private val v = JSONObject(File("../vectores/link_cap.json").readText())

    private fun strs(a: JSONArray): List<String> = (0 until a.length()).map { a.getString(it) }
    private fun links(a: JSONArray): List<LinkCap.Link> = (0 until a.length()).map {
        val o = a.getJSONObject(it); val prio = o.getInt("prio")
        LinkCap.Link(o.getString("key"), prio, if (o.has("contact")) o.getBoolean("contact") else prio >= LinkCap.CERCA, o.optBoolean("fresh"), o.optLong("lastAt"), o.optString("nx"), o.optString("role"))
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos"); var pasos = 0
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val ls = links(c.getJSONArray("enlaces")); val antes = ls.toList(); val ps = c.getJSONArray("pasos")
            for (j in 0 until ps.length()) {
                val p = ps.getJSONObject(j); val op = p.getString("op"); val donde = c.getString("nombre") + " #" + (j + 1) + " " + op
                val o = p.optJSONObject("opts") ?: JSONObject()
                when (op) {
                    "plan" -> {
                        val w = p.getJSONObject("want"); val s = p.getJSONObject("sale")
                        val got = LinkCap.plan(ls, LinkCap.Want(w.getInt("prio"), w.optBoolean("manual")), o.optInt("cap"), o.optInt("near"), o.optBoolean("waiting"), o.optBoolean("addOpen"))
                        assertEquals(LinkCap.Plan(s.getBoolean("allow"), strs(s.getJSONArray("close")), s.getString("why"), s.getBoolean("hold")), got, donde)
                    }
                    "trim" -> assertEquals(strs(p.getJSONArray("sale")), LinkCap.trim(ls, p.getLong("now"), o.optInt("cap"), o.optInt("near"), o.optLong("idleMs"), o.optBoolean("addOpen")), donde)
                    "link" -> {
                        val a = p.getJSONArray("args"); val s = p.getJSONObject("sale")
                        val l = LinkCap.link(a.getString(0), a.getInt(1), a.getBoolean(2), a.getBoolean(3), a.getLong(4), a.getLong(5), a.getLong(6))
                        assertEquals(s.getBoolean("fresh"), l.fresh, donde); assertEquals(s.getLong("lastAt"), l.lastAt, donde)
                        assertEquals(a.getString(0), l.key, donde); assertEquals(a.getInt(1), l.prio, donde); assertEquals(a.getBoolean(2), l.contact, donde)
                    }
                    "prio" -> { val a = p.getJSONArray("args"); assertEquals(p.getInt("sale"), LinkCap.prio(a.getBoolean(0), a.getBoolean(1), a.getBoolean(2), a.getBoolean(3)), donde) }
                    "trimDue" -> { val a = p.getJSONArray("args"); assertEquals(p.getBoolean("sale"), LinkCap.trimDue(a.getInt(0), a.getInt(1)), donde) }
                    else -> fail("operación desconocida en los vectores: $op")
                }
                pasos++
            }
            assertEquals(antes, ls, c.getString("nombre") + ": decidir cambió la lista de enlaces")
        }
        assertTrue(casos.length() >= 33 && pasos >= 100, "los vectores se quedaron cortos: ${casos.length()} casos, $pasos pasos")
    }

    @Test fun constantes() {
        val conf = v.getJSONObject("conf")
        val kt = mapOf("CAP_LINKS" to LinkConf.CAP_LINKS.toLong(), "CAP_NEAR" to LinkConf.CAP_NEAR.toLong(), "LINK_IDLE_MS" to LinkConf.LINK_IDLE_MS, "LINK_FRESH_MS" to LinkConf.LINK_FRESH_MS, "LINK_WAIT_MS" to LinkConf.LINK_WAIT_MS)
        assertEquals(kt.keys, conf.keys().asSequence().toSet(), "las constantes de los vectores y las de esta prueba")
        for ((k, n) in kt) assertEquals(conf.getLong(k), n, k)
        val prio = v.getJSONObject("prio")
        val pk = mapOf("OCUPADO" to LinkCap.OCUPADO, "PENDIENTE" to LinkCap.PENDIENTE, "CHAT" to LinkCap.CHAT, "CERCA" to LinkCap.CERCA, "PASO" to LinkCap.PASO)
        assertEquals(pk.keys, prio.keys().asSequence().toSet(), "las prioridades de los vectores y las de esta prueba")
        for ((k, n) in pk) assertEquals(prio.getInt(k), n, k)
        // los números del dueño (22-11) y los de la app (ble_linkmgr.js)
        assertEquals(6, LinkConf.CAP_LINKS); assertEquals(4, LinkConf.CAP_NEAR); assertEquals(120_000L, LinkConf.LINK_IDLE_MS); assertEquals(15_000L, LinkConf.LINK_FRESH_MS)
    }

    /** Lo que vale cada cosa si no se dice: un enlace con prioridad ≥ CERCA es de un contacto; los topes, los de LinkConf. */
    @Test fun valoresPorDefecto() {
        assertTrue(LinkCap.Link("a", LinkCap.CERCA).contact); assertTrue(LinkCap.Link("a", LinkCap.PENDIENTE).contact); assertFalse(LinkCap.Link("a", LinkCap.PASO).contact)
        val cuatro = listOf("a", "b", "c", "d").map { LinkCap.Link(it, LinkCap.CERCA, lastAt = 9_995_000) }
        assertEquals(LinkCap.Plan(false, emptyList(), "ya hay 4 contactos enlazados: a demanda"), LinkCap.plan(cuatro, LinkCap.Want(LinkCap.CERCA)))
        assertEquals(LinkCap.Plan(true, emptyList(), "hay sitio"), LinkCap.plan(cuatro, LinkCap.Want(LinkCap.PENDIENTE)))
        assertEquals(emptyList(), LinkCap.trim(cuatro, 10_000_000))
        assertFalse(LinkCap.trimDue(4)); assertTrue(LinkCap.trimDue(5))
    }

    /** Multitud (S10 del plan): 10 contactos dormidos cerca; solo 4 se enlazan por cercanía, el que trae un pendiente entra y, lleno, desaloja al más callado. */
    @Test fun multitud() {
        val now = 10_000_000L; val links = ArrayList<LinkCap.Link>(); var rechazados = 0
        for (i in 1..10) {
            if (LinkCap.plan(links, LinkCap.Want(LinkCap.CERCA)).allow) links.add(LinkCap.Link("c$i", LinkCap.CERCA, lastAt = now - 300_000L + i)) else rechazados++
        }
        assertEquals(4, links.size); assertEquals(6, rechazados)
        // dos con pendientes ocupan los huecos reservados; el tercero ya desaloja al contacto más callado (c1), nunca a uno con pendientes
        for (k in 1..2) { val p = LinkCap.plan(links, LinkCap.Want(LinkCap.PENDIENTE)); assertTrue(p.allow && p.close.isEmpty()); links.add(LinkCap.Link("p$k", LinkCap.PENDIENTE, lastAt = now)) }
        assertEquals(6, links.size)
        val p3 = LinkCap.plan(links, LinkCap.Want(LinkCap.PENDIENTE))
        assertEquals(LinkCap.Plan(true, listOf("c1"), "desaloja a un contacto callado"), p3)
        assertFalse(LinkCap.plan(links, LinkCap.Want(LinkCap.PASO)).allow)
        assertTrue(links.size <= LinkConf.CAP_LINKS)
    }
}
