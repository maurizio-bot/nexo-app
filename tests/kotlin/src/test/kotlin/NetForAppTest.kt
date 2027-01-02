import com.nexo.ble.NetForApp
import java.io.File
import java.nio.file.Files
import kotlin.test.*

// 03-12 (diag. S24 09:26): lo que la escucha de internet sin la app recibe y ya confirmó (✓✓) se guarda en DISCO para la app:
// sobrevive a que el proceso muera (forzar cierre, ahorro de batería, actualización) y la app lo recoge al volver, también en frío.
class NetForAppTest {
    private fun tmp(): File = Files.createTempDirectory("forapp").toFile()
    private fun ev(i: Int) = "{\"id\":\"e$i\",\"content\":\"x\"}"

    @Test fun sobreviveAQueMueraElProceso() {
        val dir = tmp()
        val a = NetForApp(File(dir, NetForApp.FILE))
        assertTrue(a.add(ev(1))); assertTrue(a.add(ev(2)))
        // «proceso nuevo»: ni la escucha ni la lista en memoria existen; solo el archivo
        assertEquals(listOf(ev(1), ev(2)), NetForApp.drainFile(dir))
        assertEquals(emptyList(), NetForApp.drainFile(dir), "recogido una sola vez")
    }

    // F-201: la hora en que lo recibió el teléfono va fuera de lo firmado; ni el id ni lo demás cambian
    @Test fun conLaHoraEnQueLoRecibioElTelefono() {
        val x = NetForApp.conHora(org.json.JSONObject(ev(1)), 1798268416000).toString()
        assertEquals(1798268416000, org.json.JSONObject(x).getLong("_rx"))
        assertEquals(NetForApp.idDe(ev(1)), NetForApp.idDe(x))
        assertEquals(5L, NetForApp.conHora(org.json.JSONObject(x), 5).getLong("_rx"), "la del teléfono manda sobre una que traiga")
        // F-292: lo que da aviso entra antes en la app; una marca que traiga el evento no vale
        assertEquals(1, NetForApp.conAviso(org.json.JSONObject(ev(1)), true).getInt("_av")); assertTrue(!NetForApp.conAviso(org.json.JSONObject("{\"_av\":1}"), false).has("_av"))
        assertTrue(NetForApp(File(tmp(), NetForApp.FILE)).add(x))
    }
    @Test fun conTopeSaleLoMasViejo() {
        val k = NetForApp(File(tmp(), NetForApp.FILE), maxCount = 3, maxChars = 1_000_000)
        for (i in 1..5) assertTrue(k.add(ev(i)))
        assertEquals(listOf(ev(3), ev(4), ev(5)), k.drain())
    }

    @Test fun rechazaLoQueRomperiaLasLineas() {
        val k = NetForApp(File(tmp(), NetForApp.FILE))
        assertFalse(k.add("{\"a\":\"x\ny\"}")); assertFalse(k.add(""))
        assertEquals(0, k.size())
    }
}
