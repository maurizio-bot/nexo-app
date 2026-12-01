import com.nexo.ble.LinkRssi
import kotlin.test.*

/** E1 del cambio de caminos (docs/CAMBIO_CAMINOS_PLAN.md §1): media y pendiente del RSSI del enlace abierto. */
class LinkRssiTest {
    @Test fun alejarseDaPendienteNegativaYLaMediaSigue() {
        val mac = "aa0000000001"; LinkRssi.olvidar(mac)
        var r: LinkRssi.Lectura? = null
        // −60, −64, −68, −72, −76 cada 10 s: baja 4 dB cada 10 s
        for (i in 0 until 5) r = LinkRssi.anotar(mac, -60 - 4 * i, 1_000L + i * 10_000L)
        assertEquals(-4.0, r!!.pendiente10s); assertEquals(5, r.n)
        assertTrue(r.media in -72..-66, "media suavizada entre medias: ${r.media}")
    }

    @Test fun quietoDaPendienteCeroYDosLecturasNoBastan() {
        val mac = "aa0000000002"; LinkRssi.olvidar(mac)
        assertEquals(0.0, LinkRssi.anotar(mac, -70, 0)!!.pendiente10s)
        assertEquals(0.0, LinkRssi.anotar(mac, -80, 10_000)!!.pendiente10s) // 2 lecturas = ruido
        val m = "aa0000000003"; LinkRssi.olvidar(m)
        var r: LinkRssi.Lectura? = null
        for (i in 0 until 6) r = LinkRssi.anotar(m, -70, i * 10_000L)
        assertEquals(0.0, r!!.pendiente10s); assertEquals(-70, r.media)
    }

    @Test fun lecturasInvalidasNoCuentanYUnHuecoLargoEmpiezaDeCero() {
        val mac = "aa0000000004"; LinkRssi.olvidar(mac)
        assertNull(LinkRssi.anotar(mac, 0, 0)); assertNull(LinkRssi.anotar(mac, 5, 0)); assertNull(LinkRssi.anotar(mac, -200, 0))
        LinkRssi.anotar(mac, -90, 0); LinkRssi.anotar(mac, -90, 10_000)
        val r = LinkRssi.anotar(mac, -50, 200_000)!! // > 60 s después: enlace nuevo
        assertEquals(1, r.n); assertEquals(-50, r.media)
    }

    @Test fun laVentanaGuardaComoMuchoOchoLecturas() {
        val mac = "aa0000000005"; LinkRssi.olvidar(mac)
        var r: LinkRssi.Lectura? = null
        for (i in 0 until 20) r = LinkRssi.anotar(mac, -70, i * 2_000L)
        assertEquals(LinkRssi.MAX_LECTURAS, r!!.n)
    }
}
