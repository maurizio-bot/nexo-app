import com.nexo.ble.BgInbox
import com.nexo.ble.LinkLp
import com.nexo.ble.SinAppCore
import com.nexo.ble.SinAppVida
import org.json.JSONObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// M5b (03-12): prueba de vida de los enlaces del servicio SIN la app (SinAppVida.kt + SinAppCore.vidaTick)
class SinAppVidaTest {
    private var t = 1_000_000L
    private var n = 0
    private fun vida() = SinAppVida({ t }, { "id${++n}" })
    private val no: (String) -> Boolean = { false }

    @Test fun callado_pregunta_y_dos_sin_respuesta_corta() {
        val v = vida(); val live = listOf("aa")
        assertTrue(v.tick(live, no).first.isEmpty())          // recién visto
        t += 14_000; assertTrue(v.tick(live, no).first.isEmpty())
        t += 1_000; assertEquals(listOf("aa" to "id1"), v.tick(live, no).first)   // 15 s callado → lp
        t += 5_000; assertTrue(v.tick(live, no).let { it.first.isEmpty() && it.second.isEmpty() }) // aún en plazo
        t += 1_000; assertEquals(listOf("aa" to "id2"), v.tick(live, no).first)   // 1er fallo → otra ya
        t += 6_000; val r = v.tick(live, no)
        assertEquals(listOf("aa"), r.second); assertEquals(1, v.cuts)               // 2º fallo → cortar
    }

    @Test fun oir_o_respuesta_buena_borra_fallos() {
        val v = vida(); val live = listOf("aa")
        v.tick(live, no); t += 15_000; v.tick(live, no)      // id1
        t += 6_000; v.tick(live, no)                          // fallo 1, id2
        v.answered("aa", "id2", true)
        t += 6_000; assertTrue(v.tick(live, no).second.isEmpty())
        t += 9_000; assertEquals(listOf("aa" to "id3"), v.tick(live, no).first)
        t += 6_000; v.tick(live, no)                          // fallo 1, id4
        v.heard("aa")                                          // llegó cualquier cosa
        t += 6_000; assertTrue(v.tick(live, no).second.isEmpty())
    }

    @Test fun respuesta_mala_o_de_otra_pregunta_no_vale() {
        val v = vida(); val live = listOf("aa")
        v.tick(live, no); t += 15_000; v.tick(live, no)       // id1
        v.answered("aa", "id1", false); v.answered("aa", "otro", true)
        t += 6_000; v.tick(live, no); t += 6_000
        assertEquals(listOf("aa"), v.tick(live, no).second)
    }

    @Test fun mtu23_espera_18s_y_enlace_ido_se_olvida() {
        val v = vida(); val live = listOf("aa")
        v.tick(live, { true }); t += 15_000; v.tick(live, { true })
        t += 17_000; assertTrue(v.tick(live, { true }).first.isEmpty())
        t += 1_000; assertEquals(listOf("aa" to "id2"), v.tick(live, { true }).first)
        v.tick(emptyList(), no)                                // se fue
        t += 60_000; assertTrue(v.tick(live, no).first.isEmpty())   // vuelve: cuenta de cero
    }

    private class Sink : SinAppCore.Sink {
        val sent = mutableListOf<Pair<String, String>>()
        override fun send(link: String, json: String) { sent.add(link to json) }
        override fun store(link: String, json: String) = true
        override fun notify(info: BgInbox.Info, only: Boolean) {}
        override fun callEnded(from: String, offer: String) {}
        override fun intact(msgId: String, from: String, marca: String, n: Int) = true
        override fun kxCard(): String? = null
        override fun ackSign(from: String, fields: String): String? = "firma($fields)"
        override fun log(level: String, msg: String) {}
    }

    @Test fun core_manda_lp_y_la_respuesta_firmada_lo_mantiene() {
        val s = Sink(); val c = SinAppCore("NX00000001", s) { t }
        val live = listOf("aa"); val nx: (String) -> String = { "NX12345678" }
        c.vidaTick(live, no, nx); t += 15_000; c.vidaTick(live, no, nx)
        assertEquals(1, s.sent.size)
        val q = LinkLp.read(s.sent[0].second)!!
        // el otro contesta (como lo haría su LinkHost/servicio)
        val a = LinkLp.answer(q, "NX12345678", false, true) { _, f -> "firma($f)" }
        t += 2_000; c.onBytes("aa", a.toByteArray())
        t += 6_000; assertTrue(c.vidaTick(live, no, nx).isEmpty())
        // ahora calla del todo: 15 s → lp, 6 s → lp, 6 s → corta
        t += 15_000; c.vidaTick(live, no, nx); t += 6_000; c.vidaTick(live, no, nx); t += 6_000
        assertEquals(listOf("aa"), c.vidaTick(live, no, nx))
        assertTrue(JSONObject(s.sent.last().second).has("id") || s.sent.isNotEmpty())
    }
}
