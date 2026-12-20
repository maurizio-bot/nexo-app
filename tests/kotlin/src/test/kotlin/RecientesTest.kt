import com.nexo.ble.ExitReasons
import com.nexo.ble.RestartPolicy
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// #95 (dueño 20-12, diseño APR + CONF c1–c5): quitar NEXO de Recientes no la deja muerta.
class RecientesTest {
    private fun repo(): File { var d: File? = File("").absoluteFile; while (d != null && !File(d, "android/app/src/main/AndroidManifest.xml").isFile) d = d.parentFile; return d!! }
    @Test fun reinicio_por_recientes_usa_el_mismo_receptor_y_motivo() {
        assertEquals(RestartPolicy.Reason.TASK_REMOVED, RestartPolicy.reasonOf(RestartPolicy.ACTION_TASK_REMOVED))
        assertEquals(setOf("connectedDevice"), RestartPolicy.fgsTypes(RestartPolicy.Reason.TASK_REMOVED), "c2: desde fondo solo connectedDevice")
        assertFalse(RestartPolicy.micAllowed(RestartPolicy.Reason.TASK_REMOVED), "c2: sin micrófono desde fondo")
    }
    @Test fun tope_anti_bucle_3_en_60_s() {
        val t = 1_000_000L
        assertTrue(RestartPolicy.taskRestartAllowed(emptyList(), t))
        assertTrue(RestartPolicy.taskRestartAllowed(listOf(t - 1000, t - 2000), t))
        assertFalse(RestartPolicy.taskRestartAllowed(listOf(t - 1000, t - 2000, t - 3000), t), "c3: el 4.º en 60 s no")
        assertTrue(RestartPolicy.taskRestartAllowed(listOf(t - 61_000, t - 62_000, t - 63_000), t), "pasada la ventana vuelve a valer")
    }
    @Test fun alarma_exacta_solo_con_permiso() {
        assertTrue(RestartPolicy.useExactAlarm(30, false), "antes de Android 12 no hace falta permiso")
        assertTrue(RestartPolicy.useExactAlarm(34, true))
        assertFalse(RestartPolicy.useExactAlarm(34, false), "c1: sin permiso exacto, inexacta (el FGS puede negarse y se captura)")
    }
    @Test fun exitreasons_separa_recientes_de_forzar_detencion() {
        assertTrue(ExitReasons.removedFromRecents(10, "remove task"))
        assertFalse(ExitReasons.removedFromRecents(10, "force stop"))
        assertFalse(ExitReasons.removedFromRecents(10, null))
        assertEquals("quitada de Recientes", ExitReasons.labelDesc(10, "[REMOVE TASK] remove task"))
        assertTrue(ExitReasons.labelDesc(10, "force stop").contains("forzar detención"))
        assertFalse(ExitReasons.isProblem(10), "c4: solo registro, no es un problema")
    }
    @Test fun manifest_y_servicio_declaran_stopWithTask_y_onTaskRemoved() {
        val m = File(repo(), "android/app/src/main/AndroidManifest.xml").readText()
        val svc = m.substringAfter("com.nexo.ble.BleService").substringBefore("/>")
        assertTrue(svc.contains("android:stopWithTask=\"false\""), "BleService stopWithTask=false")
        val src = File(repo(), "plugins/nexo-ble/android/src/main/java/com/nexo/ble/BleService.kt").readText()
        assertTrue(src.contains("override fun onTaskRemoved") && src.contains("scheduleAfterTaskRemoved"))
        val rcv = File(repo(), "plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoRestartReceiver.kt").readText()
        assertTrue(rcv.contains("FLAG_IMMUTABLE") && rcv.contains("setExactAndAllowWhileIdle") && rcv.contains("canScheduleExactAlarms"), "c1")
        assertTrue(rcv.contains("catch (e: Throwable)") && rcv.contains("ForegroundServiceStartNotAllowedException"), "c5: el FGS negado se captura")
    }
}
