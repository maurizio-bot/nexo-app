import com.nexo.ble.ConciertoCore
import com.nexo.ble.MutedChats
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Base64
import kotlin.test.*

/**
 * Modo concierto, parte nativa (ConciertoCore.kt): la marca `cs` del que busca y la ubicación cifrada del buscado dan EXACTAMENTE lo
 * mismo que la app (src/ui/concierto.js) con los vectores comunes tests/vectores/concierto.json (los que corre tests/sim/conciertonativo.js).
 * Y las reglas: recíproco (los dos en el modo), firma de ESE integrante, búsqueda ≤ 20 min, «ya no te busco», 15 s entre ubicaciones.
 */
class ConciertoCoreTest {
    private val v = JSONObject(File("../vectores/concierto.json").readText())
    private val kA = Base64.getDecoder().decode(v.getString("kA"))
    private val g = v.getString("g"); private val a = v.getString("a"); private val b = v.getString("b")
    private val u = v.getLong("u")

    /** B (el buscado) con su modo y A dentro; reloj a mano. */
    private fun coreB(t: LongArray, aUntil: Long = u + 3600000L, meUntil: Long = u + 3600000L): ConciertoCore {
        val c = ConciertoCore { t[0] }
        val modes = JSONObject().put("me", b).put("modes", JSONArray().put(JSONObject().put("g", g).put("u", meUntil).put("k", v.getString("kB"))
            .put("mem", JSONArray().put(JSONObject().put("nx", a).put("u", aUntil).put("k", v.getString("kA"))))))
        c.setModes(modes.toString())
        return c
    }

    @Test fun vectores() {
        assertEquals(v.getString("markAB"), ConciertoCore.mark(kA, g, a, b, u))
        assertEquals(v.getString("endAB"), ConciertoCore.mark(kA, g, a, b, 0L))
        val iv = ByteArray(12) { 7 }
        assertEquals(v.getString("locBA"), ConciertoCore.sealLoc(kA, g, b, a, v.getString("locPlain"), iv))
        assertEquals(v.getString("locPlain"), ConciertoCore.openLoc(kA, g, b, a, v.getString("locBA")))
        assertNull(ConciertoCore.openLoc(kA, g, a, b, v.getString("locBA")), "otros datos asociados: no abre")
    }

    @Test fun marcaValidaEnciendeYTermina() {
        val t = longArrayOf(u - 60000L)
        val c = coreB(t)
        assertEquals("seek", c.onMark(a, v.getString("markAB")))
        assertEquals(1, c.active().size)
        assertTrue(c.active()[0].until <= t[0] + ConciertoCore.SEEK_MS + 60000L)
        assertEquals("end", c.onMark(a, v.getString("endAB")))
        assertTrue(c.active().isEmpty())
    }

    @Test fun firmaAjenaOModoApagadoNoValen() {
        val t = longArrayOf(u - 60000L)
        assertNull(coreB(t).onMark(b, v.getString("markAB")), "la marca es de A, no de otro")
        assertNull(coreB(t).onMark(a, v.getString("markAB").dropLast(2) + "AA"), "firma cambiada")
        assertNull(coreB(t, aUntil = t[0] - 1).onMark(a, v.getString("markAB")), "A ya salió del modo")
        assertNull(coreB(t, meUntil = t[0] - 1).onMark(a, v.getString("markAB")), "yo ya salí del modo")
        val tarde = longArrayOf(u + 1)
        assertNull(coreB(tarde).onMark(a, v.getString("markAB")), "búsqueda vencida")
    }

    @Test fun ubicacionCada15sYSeAcaba() {
        val t = longArrayOf(u - 60000L)
        val c = coreB(t)
        c.onMark(a, v.getString("markAB"))
        val l1 = c.locFor(19.4326, -99.1332, 8.0, 1700000005000L, 0L)
        assertEquals(1, l1.size)
        assertEquals(a, l1[0].first)
        val plain = ConciertoCore.openLoc(kA, g, b, a, l1[0].third)
        assertEquals(19.4326, JSONObject(plain!!).getDouble("la"))
        t[0] += 5000L
        assertTrue(c.locFor(19.0, -99.0, 8.0, t[0], 0L).isEmpty(), "antes de 15 s no sale otra")
        t[0] += ConciertoCore.LOC_MS
        assertEquals(1, c.locFor(19.0, -99.0, 8.0, t[0], 0L).size)
        t[0] = u + 1
        assertTrue(c.active().isEmpty(), "a los 20 min se acaba sola")
        assertTrue(c.locFor(19.0, -99.0, 8.0, t[0], 0L).isEmpty())
    }

    /** F-135: aunque la app no haya vuelto a dar los modos, a un bloqueado no le sale la ubicación ni enciende el GPS. */
    @Test fun aUnBloqueadoNoLeSaleLaUbicacion() {
        val t = longArrayOf(u - 60000L)
        try {
            val c = coreB(t)
            assertEquals("seek", c.onMark(a, v.getString("markAB")))
            MutedChats.set(emptyMap(), setOf(a)) // lo bloqueo a media búsqueda
            assertTrue(c.locFor(19.0, -99.0, 8.0, t[0], 0L).isEmpty(), "bloqueado: no sale la ubicación")
            assertTrue(c.active().isEmpty(), "bloqueado: se apaga el GPS")
            assertNull(c.onMark(a, v.getString("markAB")), "bloqueado: su búsqueda no vale")
            MutedChats.set(emptyMap(), emptySet())
            assertEquals("seek", c.onMark(a, v.getString("markAB")), "desbloqueado: como siempre")
        } finally { MutedChats.clear() }
    }

    @Test fun sinModosNoHaceNada() {
        val c = ConciertoCore { u }
        c.setModes("{\"me\":\"$b\",\"modes\":[]}")
        assertFalse(c.hasModes())
        assertNull(c.onMark(a, v.getString("markAB")))
        c.setModes("{basura")
        assertNull(c.onMark(a, v.getString("markAB")))
    }
}
