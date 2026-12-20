import com.nexo.ble.PendingScanPolicy
import com.nexo.ble.RestartPolicy
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// #90 (b) (diseño APR + CONF d1–d6): despertar por BT LE con la app muerta, por escaneo del sistema (PendingIntent).
class PendingScanTest {
    private fun repo(): File { var d: File? = File("").absoluteFile; while (d != null && !File(d, "android/app/src/main/AndroidManifest.xml").isFile) d = d.parentFile; return d!! }
    private fun ble(n: String) = File(repo(), "plugins/nexo-ble/android/src/main/java/com/nexo/ble/$n").readText()
    @Test fun d3_first_match_solo_con_offload() {
        assertEquals(PendingScanPolicy.CB_FIRST_MATCH or PendingScanPolicy.CB_MATCH_LOST, PendingScanPolicy.callbackType(true))
        assertEquals(PendingScanPolicy.CB_ALL_MATCHES, PendingScanPolicy.callbackType(false), "sin offload: ALL_MATCHES")
    }
    @Test fun rearmado_respeta_cupo_un_arranque_por_minuto() {
        val t = 10_000_000L
        assertTrue(PendingScanPolicy.reArmDue(0, t, false), "primera vez")
        assertFalse(PendingScanPolicy.reArmDue(t - 30_000, t, true), "alta nueva antes de 60 s: no")
        assertTrue(PendingScanPolicy.reArmDue(t - 61_000, t, true), "alta nueva tras 60 s")
        assertFalse(PendingScanPolicy.reArmDue(t - 4 * 60_000, t, false), "periódico: no antes de 5 min")
        assertTrue(PendingScanPolicy.reArmDue(t - 5 * 60_000, t, false), "vecino quieto + mensaje nuevo: re-alta a los 5 min")
        assertTrue(PendingScanPolicy.reArmDue(t + 1000, t, false), "reloj atrasado: se re-arma")
    }
    @Test fun d1_sin_exencion_en_android12_no_arranca_servicio() {
        assertEquals(RestartPolicy.Wake.SHORT, RestartPolicy.wakeMode(RestartPolicy.Reason.BLE_SCAN, 34, false), "d1: sin exención, trabajo corto")
        assertEquals(RestartPolicy.Wake.SERVICE, RestartPolicy.wakeMode(RestartPolicy.Reason.BLE_SCAN, 34, true))
        assertEquals(RestartPolicy.Wake.SERVICE, RestartPolicy.wakeMode(RestartPolicy.Reason.BLE_SCAN, 30, false), "antes de Android 12 se puede")
        assertEquals(RestartPolicy.Wake.SERVICE, RestartPolicy.wakeMode(RestartPolicy.Reason.WATCHDOG, 34, false), "lo demás no cambia")
        assertEquals(RestartPolicy.Reason.BLE_SCAN, RestartPolicy.reasonOf(RestartPolicy.ACTION_BLE_SCAN))
    }
    @Test fun d2_d5_un_solo_pendingintent_explicito_sin_conexion() {
        val s = ble("PendingScan.kt")
        assertTrue(s.contains("Intent(ctx, NexoRestartReceiver::class.java).setAction(RestartPolicy.ACTION_BLE_SCAN)"), "d2: intent explícito al receptor no exportado")
        assertTrue(s.contains("FLAG_MUTABLE") && !s.contains("FLAG_IMMUTABLE"), "d2: mutable (el sistema rellena resultados)")
        assertTrue(s.contains("stopScan(p)") && s.contains("startScan(filters, st, p)"), "d2: uno solo, se reemplaza")
        assertFalse(s.contains("connectGatt"), "d5: solo despierta, no conecta")
        assertTrue(s.contains("setManufacturerData(NexoBlePlugin.MANUFACTURER_ID"), "filtro NEXO (anuncio sin UUID de servicio)")
        val man = File(repo(), "android/app/src/main/AndroidManifest.xml").readText()
        assertTrue(Regex("NexoRestartReceiver\"\\s+android:exported=\"false\"").containsMatchIn(man), "receptor no exportado")
        val others = File(repo(), "plugins/nexo-ble/android/src/main/java/com/nexo/ble").listFiles()!!.filter { it.name != "PendingScan.kt" && it.name != "ScanRunner.kt" }
        assertTrue(others.none { Regex("startScan\\([^)]*PendingIntent|startScan\\(filters, st, p").containsMatchIn(it.readText()) }, "startScan por PendingIntent solo en PendingScan")
    }
    @Test fun d4_realta_tras_actualizar_y_reiniciar() {
        val r = ble("NexoRestartReceiver.kt")
        assertTrue(r.contains("PendingScan.arm(ctx, force = reason != RestartPolicy.Reason.BLE_SCAN)"), "BOOT/REPLACED/vuelta: re-alta (el de BLE_SCAN, a 5 min)")
        assertTrue(r.contains("PendingScan.arm(ctx, force = false)"), "con el servicio vivo, la alarma de vigilancia re-arma")
        assertTrue(ble("BleService.kt").contains("PendingScan.arm(this, force = false)"), "el servicio al arrancar")
    }
}
