import com.nexo.ble.LinkDia
import com.nexo.ble.LinkFsm
import com.nexo.ble.LinkHost
import com.nexo.ble.ScanHub
import com.nexo.ble.ScanPlan
import kotlin.test.*

/** F-92 C33: la cuenta del Bluetooth del DÍA la lleva el nativo y sobrevive a que Android mate el proceso. */
class LinkDiaTest {
    private val DIA = 86_400_000L; private val MAC = "AA:BB:CC:DD:EE:01"; private val NX = "nxbbbbbbbb"; private val ME = "nxaaaaaaaa"
    @AfterTest fun limpia() { LinkHost.resetForTest() }

    /** Un proceso: el contacto se conecta, cae y vuelve; luego un corte nuestro. Lo que haría Android: contestar la pregunta `lp`. */
    private fun proceso(t: Long, hub: ScanHub) {
        LinkHost.resetForTest(); LinkHost.setMy(ME, 1); LinkHost.diaDe = { it / DIA }; LinkHost.hubDia = hub
        val pedidas = ArrayList<String>()
        LinkHost.actor = { a -> if (a is com.nexo.ble.LinkCore.Out.SendLp) pedidas.add(a.id) }
        LinkHost.identified(MAC, NX, t)
        for (i in 0..1) {
            LinkHost.sync(listOf(LinkFsm.In(MAC, true, true, 247, false, NX)), emptyList(), t + i * 20_000)
            LinkHost.lpRx("c", MAC, "{\"v\":1,\"type\":\"lpa\",\"id\":\"${pedidas.last()}\",\"fr\":\"$NX\",\"aw\":1}", ME, true, false, { _, _ -> null }, t + i * 20_000 + 500)
            LinkHost.sync(emptyList(), emptyList(), t + i * 20_000 + 10_000)
        }
    }
    @Suppress("UNCHECKED_CAST") private fun reconn(now: Long) = (LinkHost.statsMap(now)["reconn"] as Map<String, List<Int>>)[NX]
    private fun hub() = ScanHub().also { h -> h.diaDe = { it / DIA } }

    @Test fun sobreviveAlReinicioDelProceso() {
        val t = 5 * DIA + 1_000_000
        val h1 = hub(); h1.request(ScanPlan.Who.USUARIO, 0, t); h1.started(t)
        proceso(t, h1)
        assertEquals(listOf(1, 1), reconn(t + 60_000))
        val guardado = LinkHost.diaTexto(t + 60_000)
        // Android mata el proceso y arranca otro el mismo día: se suma a lo de antes
        val h2 = hub(); h2.request(ScanPlan.Who.USUARIO, 0, t + 3_600_000); h2.started(t + 3_600_000)
        proceso(t + 3_600_000, h2); LinkHost.diaLoad(guardado)
        val m = LinkHost.statsMap(t + 3_700_000)
        assertEquals(listOf(2, 1), reconn(t + 3_700_000))
        assertEquals(4, (m["readyMs"] as List<*>).size)
        assertEquals(t, m["since"], "desde la primera cuenta del día")
        assertEquals(2, m["escHoy"]); assertEquals(1, m["escMax"])
        // guardar y leer otra vez no cambia nada
        assertEquals(LinkHost.diaTexto(t + 3_700_000), LinkDia.lee(LinkHost.diaTexto(t + 3_700_000)).texto())
    }

    @Test fun loDeAyerNoCuentaHoy() {
        val t = 5 * DIA + 1_000_000
        proceso(t, hub()); val ayer = LinkHost.diaTexto(t + 60_000)
        proceso(t + DIA, hub()); LinkHost.diaLoad(ayer)
        assertEquals(listOf(1, 1), reconn(t + DIA + 60_000))
        assertNull(reconn(t + 2 * DIA), "sin nada que contar, el día nuevo sale vacío")
    }

    @Test fun textoRotoNoRompe() {
        for (x in listOf(null, "", "x", "3|a|b", "3|1|2,x|a:1|b|c:|d", "|||||||")) assertTrue(LinkDia.lee(x).reconn.isEmpty())
        // un motivo con los separadores del texto no lo rompe
        val d = LinkDia(3, 5, listOf(1L), mapOf(NX to intArrayOf(2, 1)), mapOf("la app" to 2, "a|b,c:d" to 1), mapOf(NX to 1500L), 7, 4)
        val l = LinkDia.lee(d.texto())
        assertEquals(2, l.cuts["la app"]); assertEquals(3, l.cuts.values.sum()); assertEquals(1500L, l.dupMs[NX]); assertEquals(7, l.esc); assertEquals(4, l.escMax)
    }

    @Test fun elDiaEsElDelTelefono() {
        val mx = java.util.TimeZone.getTimeZone("America/Mexico_City")
        val f = java.text.SimpleDateFormat("yyyy-MM-dd HH:mm").apply { timeZone = mx }
        fun d(s: String) = LinkDia.dia(f.parse(s)!!.time, mx)
        assertEquals(d("2026-12-24 00:01"), d("2026-12-24 23:59")); assertEquals(d("2026-12-24 23:59") + 1, d("2026-12-25 00:00"))
    }
}
