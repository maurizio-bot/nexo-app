import com.nexo.ble.LinkFsm
import com.nexo.ble.LinkHost
import kotlin.test.*

/** Fase 2 de Bluetooth, paso 1: LinkHost avisa a quien esté enganchado de cada contacto que cambia, con su foto ya al día, y sin nadie
 *  enganchado no se pierde nada (la foto se pide después). */
class LinkHostTest {
    @Test fun avisaYGuarda() {
        val got = ArrayList<LinkFsm.Snap>()
        LinkHost.sink = null
        LinkHost.sync(emptyList(), emptyList(), 1)
        LinkHost.setMy("nxaaaaaaaa", 1)
        // sin nadie enganchado: no avisa, pero lo sabe
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, "nxbbbbbbbb")), emptyList(), 1000)
        assertEquals("LISTO", LinkHost.snap("nxbbbbbbbb", 1001).state.name)
        LinkHost.sink = { got.add(it) }
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, "nxbbbbbbbb")), emptyList(), 1100)
        assertTrue(got.isEmpty(), "sin cambios no se avisa")
        LinkHost.sync(emptyList(), listOf(LinkFsm.In("11:22:33:44:55:66", true, true, 0)), 2000)
        assertEquals(listOf("a:112233445566", "nxbbbbbbbb"), got.map { it.nx })
        assertEquals(listOf("LISTO", "SIN_ENLACE"), got.map { it.state.name })
        assertTrue(got[0].mtuExplicit && got[0].mtu == 23)
        got.clear()
        LinkHost.identified("112233445566", "nxcccccccc", 2100)
        assertEquals(listOf("a:112233445566", "nxcccccccc"), got.map { it.nx })
        assertEquals("nxcccccccc", LinkHost.contactOf("11:22:33:44:55:66"))
        // quien escucha falla: no rompe a quien llama
        LinkHost.sink = { throw IllegalStateException("x") }
        LinkHost.btOff(3000)
        assertEquals("SIN_ENLACE", LinkHost.snap("nxcccccccc", 3001).state.name)
        LinkHost.sink = null; LinkHost.btOn(3002)
    }
}
