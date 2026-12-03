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

        // vuelve tras más de 10 min: no es reconexión; con los dos papeles listos a la vez cuenta el enlace repetido
        ready(f, 900_000, 500, listOf("c", "s"))
        s = f.stats(910_000)
        assertEquals(1, s.reconn[NX]?.get(0), "más de 10 min después no cuenta")
        assertEquals(9_500L, s.dupMs[NX], "dos enlaces listos desde 900 500")
        f.dropped("s", MAC, 920_000)
        assertEquals(19_500L, f.stats(999_000).dupMs[NX], "el repetido terminó al caer uno")
    }
}
