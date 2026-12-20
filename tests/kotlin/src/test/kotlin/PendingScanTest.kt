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
    @Test fun d1_matriz_de_despertar_por_escaneo() {
        val B = RestartPolicy.Reason.BLE_SCAN
        assertEquals(RestartPolicy.Wake.SHORT, RestartPolicy.wakeMode(B, 34, false, false), "d1: sin exención ni alarma exacta, trabajo corto")
        assertEquals(RestartPolicy.Wake.EXACT, RestartPolicy.wakeMode(B, 34, false, true), "(e): con permiso exacto, alarma exacta (su disparo exime el FGS)")
        assertEquals(RestartPolicy.Wake.SERVICE, RestartPolicy.wakeMode(B, 34, true, false), "con exención de batería, servicio directo")
        assertEquals(RestartPolicy.Wake.SERVICE, RestartPolicy.wakeMode(B, 30, false, false), "antes de Android 12 se puede")
        assertEquals(RestartPolicy.Wake.SERVICE, RestartPolicy.wakeMode(RestartPolicy.Reason.BLE_EXACT, 34, false, true), "la alarma exacta ya disparó: arranca el servicio")
        assertEquals(RestartPolicy.Wake.SERVICE, RestartPolicy.wakeMode(RestartPolicy.Reason.WATCHDOG, 34, false, false), "lo demás no cambia")
        assertEquals(RestartPolicy.Reason.BLE_SCAN, RestartPolicy.reasonOf(RestartPolicy.ACTION_BLE_SCAN))
        assertEquals(RestartPolicy.Reason.BLE_EXACT, RestartPolicy.reasonOf(RestartPolicy.ACTION_BLE_EXACT))
        assertEquals(RestartPolicy.Reason.EXACT_PERMISSION, RestartPolicy.reasonOf("android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"))
    }
    @Test fun c1_tope_de_3_despertares_por_escaneo_en_60_s() {
        val t = 5_000_000L
        assertTrue(RestartPolicy.scanWakeAllowed(listOf(t - 1000, t - 2000), t))
        assertFalse(RestartPolicy.scanWakeAllowed(listOf(t - 1000, t - 2000, t - 3000), t), "el 4.º en 60 s se ignora (anunciante ajeno, vecino que parpadea)")
        assertTrue(RestartPolicy.scanWakeAllowed(listOf(t - 61_000, t - 62_000, t - 63_000), t))
        val r = ble("NexoRestartReceiver.kt")
        assertTrue(r.contains("(reason == RestartPolicy.Reason.BLE_SCAN || reason == RestartPolicy.Reason.BLE_EXACT) && !scanWakeOk(ctx)"), "f: tope 3/60 s COMPARTIDO por el escaneo y su alarma exacta, antes de despertar")
    }
    @Test fun c2_sin_exencion_hay_trabajo_corto_real_y_se_mide() {
        assertEquals(30_000L, RestartPolicy.SHORT_DELAY_MS)
        val r = ble("NexoRestartReceiver.kt")
        assertTrue(r.contains("RestartPolicy.Wake.SHORT ->") && r.contains("scheduleSoon(ctx, RestartPolicy.ACTION_WATCHDOG, REQ_SHORT, false"), "SHORT = alarma de vigilancia en ~30 s")
        assertTrue(r.contains("noteOutcome(ctx, reason, \"sin exención de batería ni alarmas exactas"), "se anota para medir")
        assertTrue(r.contains("RestartPolicy.Wake.EXACT -> scheduleSoon(ctx, RestartPolicy.ACTION_BLE_EXACT, REQ_EXACT, true"), "EXACT = setExactAndAllowWhileIdle a ~1 s")
    }
    @Test fun c3_realta_al_volver_bt_y_al_conceder_alarmas_exactas() {
        assertTrue(ble("ScanRunner.kt").contains("fun btOn() { aplica(hub.btOn(now())); try { ctx?.let { PendingScan.arm(it, force = true) } }"), "BT vuelve: re-alta")
        val r = ble("NexoRestartReceiver.kt")
        assertTrue(r.contains("reason == RestartPolicy.Reason.EXACT_PERMISSION) { if (configured(ctx)) { schedule(ctx); PendingScan.arm(ctx, force = true) }; return }"), "permiso concedido: re-alta y vigilancia, sin arrancar nada")
    }
    @Test fun e_manifiesto_pide_alarmas_exactas_y_oye_su_concesion_sin_exportar() {
        val man = File(repo(), "android/app/src/main/AndroidManifest.xml").readText()
        assertTrue(man.contains("android.permission.SCHEDULE_EXACT_ALARM\""), "permiso declarado")
        assertFalse(man.contains("USE_EXACT_ALARM"), "sin USE_EXACT_ALARM (política de Play: solo reloj/calendario)")
        assertTrue(man.contains("android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"), "re-registro al conceder")
        val a = ble("PluginAlerts.kt")
        assertTrue(a.contains("\"exactAlarm\" -> if (Build.VERSION.SDK_INT >= 31) Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) else null") && a.contains("put(\"exactAlarm\""), "el ajuste se abre y se informa a la app")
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
