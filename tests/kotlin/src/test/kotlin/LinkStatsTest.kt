import com.nexo.ble.LinkFsm
import kotlin.test.*

/** M9c (plan §5.7): las medidas del diagnóstico que cuenta la máquina del enlace (solo cuentan; no cambian decisiones). */
class LinkStatsTest {
    private val MAC = "AA:BB:CC:DD:EE:01"; private val NX = "nx_bob"

    private fun lpId(acts: List<LinkFsm.Action>): String = acts.filterIsInstance<LinkFsm.Action.SendLp>().last().id

    /** Conecta los papeles dados a `t0` y queda listo a `t0 + ms` (respuesta `lp` probada). */
    private fun ready(f: LinkFsm, t0: Long, ms: Long, roles: List<String> = listOf("c")) {
        val acts = ArrayList<LinkFsm.Action>()
        for (r in roles) { acts += f.connected(r, MAC, t0); acts += f.subscribed(r, MAC, true, t0) }
        f.lpAck(MAC, lpId(acts), "ok", true, t0 + ms)
    }

    @Test fun medidas() {
        val f = LinkFsm("nx_ana", 0L)
        f.identified(MAC, NX, 1_000)
        ready(f, 1_000, 700)
        var s = f.stats(2_000)
        assertEquals(listOf(700L), s.readyMs, "de conectado a listo")
        assertTrue(s.reconn.isEmpty(), "la primera vez no es reconexión")

        // cae y vuelve a los 2 min: una reconexión
        f.dropped("c", MAC, 60_000)
        ready(f, 180_000, 1_200)
        s = f.stats(190_000)
        assertEquals(listOf(700L, 1_200L), s.readyMs)
        assertEquals(1, s.reconn[NX]?.get(0)); assertEquals(1, s.reconn[NX]?.get(1))

        // corte NUESTRO de un enlace listo (tope): se cuenta con su motivo; uno de un enlace no listo, no
        f.cutReq(MAC, "tope", 200_000)
        f.dropped("c", MAC, 201_000)
        assertEquals(mapOf("tope" to 1), f.stats(202_000).cuts)
        f.connected("c", MAC, 203_000)
        f.cutReq(MAC, "conexion", 204_000)
        f.dropped("c", MAC, 205_000)
        assertEquals(mapOf("tope" to 1), f.stats(206_000).cuts)

        // vuelve tras más de 10 min: no es reconexión; los dos papeles por la misma dirección son UNA conexión: no es un enlace repetido (F-189)
        ready(f, 900_000, 500, listOf("c", "s"))
        s = f.stats(910_000)
        assertEquals(1, s.reconn[NX]?.get(0), "más de 10 min después no cuenta")
        assertNull(s.dupMs[NX], "una sola conexión")
        // F-189: por OTRA dirección, sí: dos conexiones con el mismo contacto
        val otra = "aabbccddee99"; f.identified(otra, NX, 911_000)
        val acts = f.connected("s", otra, 911_000) + f.subscribed("s", otra, true, 911_000)
        f.lpAck(otra, lpId(acts), "ok", true, 911_500)
        assertEquals(8_500L, f.stats(920_000).dupMs[NX], "dos conexiones listas desde 911 500")
        f.dropped("s", otra, 921_000)
        assertEquals(9_500L, f.stats(999_000).dupMs[NX], "el repetido terminó al caer una")
    }

    /** F-92 C33: la cuenta es del DÍA. Al cambiar de día empieza de cero, también lo que estaba a medias (el enlace repetido). */
    @Test fun cuentaPorDia() {
        val f = LinkFsm("nx_ana", 0L); val DIA = 86_400_000L; f.diaDe = { it / DIA }
        val t = DIA - 600_000
        f.identified(MAC, NX, t); ready(f, t, 700)
        for (i in 1..3) { f.dropped("c", MAC, t + i * 10_000L); ready(f, t + i * 10_000L + 1_000, 500) }
        f.cutReq(MAC, "tope", t + 60_000); f.dropped("c", MAC, t + 61_000)
        var s = f.stats(t + 62_000)
        assertEquals(0L, s.dia); assertEquals(3, s.reconn[NX]?.get(0)); assertEquals(3, s.reconn[NX]?.get(1), "tres en un minuto"); assertEquals(1, s.cuts["tope"])
        ready(f, DIA - 20_000, 500)
        val otra = "aabbccddee99"; f.identified(otra, NX, DIA - 20_000) // F-189: por otra dirección, que es lo que cuenta como repetido
        val acts = f.connected("s", otra, DIA - 20_000) + f.subscribed("s", otra, true, DIA - 20_000); f.lpAck(otra, lpId(acts), "ok", true, DIA - 19_500)
        // pasa la medianoche con dos enlaces listos: lo de ayer no se arrastra
        s = f.stats(DIA + 5_000)
        assertEquals(1L, s.dia); assertEquals(DIA + 5_000, s.since)
        assertTrue(s.reconn.isEmpty() && s.cuts.isEmpty() && s.readyMs.isEmpty(), "el día nuevo empieza de cero: $s")
        assertEquals(10_000L, f.stats(DIA + 15_000).dupMs[NX], "del repetido, solo lo de hoy")
        f.dropped("s", otra, DIA + 20_000); f.dropped("c", MAC, DIA + 21_000); ready(f, DIA + 30_000, 500)
        s = f.stats(DIA + 40_000)
        assertEquals(1, s.reconn[NX]?.get(0)); assertEquals(1, s.reconn[NX]?.get(1), "el máximo de ayer no pasa a hoy")
    }

    /** Un enlace del que aún no se sabe de quién es cuenta cuando se sabe. */
    @Test fun sinIdentificar() {
        val f = LinkFsm("nx_ana", 0L); val m2 = "AA:BB:CC:DD:EE:02"
        f.identified(MAC, NX, 1_000); ready(f, 1_000, 500); f.dropped("c", MAC, 10_000)
        f.connected("c", m2, 12_000); f.subscribed("c", m2, true, 12_000); f.tick(13_000)
        assertTrue(f.stats(13_000).reconn.isEmpty())
        val a = f.identified(m2, NX, 14_000) + f.tick(14_000)
        a.filterIsInstance<LinkFsm.Action.SendLp>().lastOrNull()?.let { f.lpAck(m2, it.id, "ok", true, 14_500) }
        assertEquals(1, f.stats(15_000).reconn[NX]?.get(0))
    }
}
