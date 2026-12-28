import com.nexo.ble.NetBg
import com.nexo.ble.NetBgVispera
import com.nexo.ble.Secp256k1
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * F-234: quien tiene el reloj unos minutos adelantado escribe, justo antes de mi medianoche UTC, en la etiqueta de MAÑANA. Con la app cerrada
 * NetBg también la escucha, solo en los últimos 15 min. Un relé local que exige identificarse; NetBg de verdad, con el reloj de las etiquetas
 * puesto a la hora de cada caso.
 */
class NetBgVisperaTest {
    private val helper = File("netbg_helper.mjs").absoluteFile
    @AfterTest fun reloj() { NetBgVispera.ahora = { System.currentTimeMillis() } }

    /** Lo que avisa NetBg si, a las [hora] (ms del día), el contacto escribe en la etiqueta de mañana y luego en la de hoy. */
    private fun avisos(hora: Long): List<String> {
        val hoy = System.currentTimeMillis() / 86_400_000L * 86_400_000L; NetBgVispera.ahora = { hoy + hora }
        val p = ProcessBuilder(listOf("node", helper.path, "relay")).redirectError(ProcessBuilder.Redirect.INHERIT).start()
        val rd = BufferedReader(InputStreamReader(p.inputStream)); val url = rd.readLine().removePrefix("URL ").trim(); val w = p.outputStream.bufferedWriter()
        try {
            val kraw = ByteArray(32) { (it * 7 + 3).toByte() }; val got = CopyOnWriteArrayList<String>()
            val bg = NetBg({ _, _, msgId, _, _, _ -> got.add(msgId) })
            bg.configure("nxbbbbbbbb", listOf(url), System.currentTimeMillis() - 60_000, listOf(NetBg.Contact("nxaaaaaaaa", "Ana", kraw))); bg.start()
            assertTrue(Hecho.escucha(bg), "no escucha")
            for ((id, d) in listOf("manana" to 1, "hoy" to 0)) {
                w.write("{\"kraw\":\"${Secp256k1.hex(kraw)}\",\"from\":\"nxaaaaaaaa\",\"to\":\"nxbbbbbbbb\",\"dia\":\"${NetBg.day(d, hoy)}\",\"body\":{\"t\":1,\"p\":\"x\",\"n\":\"$id\"}}\n"); w.flush()
            }
            Hecho.espera { "hoy" in got } // van en serie: con la de hoy oída, la de mañana ya habría llegado
            bg.stop(); return got.toList()
        } finally { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }

    @Test fun enLosUltimosMinutosTambienLaDeManana() = assertEquals(listOf("manana", "hoy"), avisos(86_400_000L - 120_000L))
    @Test fun aMediodiaSoloHoyYAyer() = assertEquals(listOf("hoy"), avisos(43_200_000L))
    @Test fun losDias() {
        val m = 20_000L * NetBgVispera.DIA_MS
        assertContentEquals(intArrayOf(0, -1), NetBgVispera.dias(m)); assertContentEquals(intArrayOf(0, -1), NetBgVispera.dias(m - NetBgVispera.MS - 1))
        assertContentEquals(intArrayOf(0, -1, 1), NetBgVispera.dias(m - NetBgVispera.MS)); assertContentEquals(intArrayOf(0, -1, 1), NetBgVispera.dias(m - 1))
    }
}
