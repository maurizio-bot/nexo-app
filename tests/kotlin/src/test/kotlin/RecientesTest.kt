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
    @Test fun manifest_declara_stopWithTask_false() {
        val m = File(repo(), "android/app/src/main/AndroidManifest.xml").readText()
        val svc = m.substringAfter("com.nexo.ble.BleService").substringBefore("/>")
        assertTrue(svc.contains("android:stopWithTask=\"false\""), "BleService stopWithTask=false")
    }
    // CAMBIOS 16:30 (3): conducta, no texto. Cuatro «quitar de Recientes» seguidos: 3 reinicios y el 4.º bloqueado (historial real)
    @Test fun historial_cuatro_seguidos_el_cuarto_bloqueado() {
        var h = emptyList<Long>(); val t0 = 5_000_000L; val planes = mutableListOf<RestartPolicy.TaskPlan>()
        for (k in 0 until 4) { val now = t0 + k * 1000L; val p = RestartPolicy.taskPlan(true, false, h, now, 34, true); planes += p
            if (p == RestartPolicy.TaskPlan.EXACT || p == RestartPolicy.TaskPlan.INEXACT) h = RestartPolicy.taskHistoryAfter(h, now) }
        assertEquals(listOf(RestartPolicy.TaskPlan.EXACT, RestartPolicy.TaskPlan.EXACT, RestartPolicy.TaskPlan.EXACT, RestartPolicy.TaskPlan.CAPPED), planes)
    }
    // FGS negado (Android 12+ sin exención) → se reintenta, pero acotado por el mismo tope: nunca más de 3 en 60 s
    @Test fun fgs_negado_reintento_acotado() {
        assertTrue(RestartPolicy.retryOnFgsDenied(RestartPolicy.Reason.TASK_REMOVED))
        assertFalse(RestartPolicy.retryOnFgsDenied(RestartPolicy.Reason.WATCHDOG), "la vigilancia ya se reprograma sola")
        var h = emptyList<Long>(); var now = 9_000_000L; var intentos = 0
        while (intentos < 50) { val p = RestartPolicy.taskPlan(true, false, h, now, 34, false)
            if (p != RestartPolicy.TaskPlan.INEXACT) break
            h = RestartPolicy.taskHistoryAfter(h, now); intentos++; now += RestartPolicy.TASK_DELAY_MS }
        assertEquals(RestartPolicy.TASK_MAX, intentos, "reintentos tras FGS negado acotados al tope")
    }
    // Reloj hacia atrás: las marcas «del futuro» cercanas siguen contando (no se salta el tope); las muy lejanas se descartan (no traban)
    @Test fun reloj_hacia_atras_en_el_tope() {
        val t = 20_000_000L
        assertFalse(RestartPolicy.taskRestartAllowed(listOf(t + 10_000, t + 20_000, t + 30_000), t), "reloj atrasado 30 s: el tope sigue")
        val lejos = listOf(t + 7_200_000, t + 7_201_000, t + 7_202_000)
        assertTrue(RestartPolicy.taskRestartAllowed(lejos, t), "reloj atrasado 2 h: no traba para siempre")
        assertEquals(listOf(t), RestartPolicy.taskHistoryAfter(lejos, t), "las marcas lejanas se podan")
    }
    // CAMBIOS 16:30 (2): el usuario apagó Nexbeat → quitarla de Recientes NO la rearranca (ni al programar ni al recibir)
    @Test fun usuario_apago_no_rearranca() {
        assertEquals(RestartPolicy.TaskPlan.USER_OFF, RestartPolicy.taskPlan(true, true, emptyList(), 1L, 34, true))
        assertFalse(RestartPolicy.taskReceive(true, RestartPolicy.Reason.TASK_REMOVED))
        assertTrue(RestartPolicy.taskReceive(false, RestartPolicy.Reason.TASK_REMOVED))
        assertEquals(RestartPolicy.TaskPlan.NO_ACCOUNT, RestartPolicy.taskPlan(false, false, emptyList(), 1L, 34, true))
    }
    // s20-uoff: con Nexbeat apagado por el usuario (user_off) NINGÚN aviso lo vuelve a arrancar: ni el tic de 15 min, ni el reinicio
    // del teléfono, ni la actualización, ni quitarla de Recientes. STOP = cancela la alarma. Sin user_off, igual que step() de siempre.
    @Test fun usuario_apago_ningun_aviso_rearranca() {
        for (r in RestartPolicy.Reason.values()) for (alive in listOf(true, false))
            assertEquals(RestartPolicy.Step.STOP, RestartPolicy.tickPlan(true, true, alive), "user_off $r alive=$alive")
        assertEquals(RestartPolicy.Step.STOP, RestartPolicy.tickPlan(false, false, false))
        assertEquals(RestartPolicy.Step.REARM, RestartPolicy.tickPlan(true, false, true))
        assertEquals(RestartPolicy.Step.START, RestartPolicy.tickPlan(true, false, false))
        for (c in listOf(true, false)) for (a in listOf(true, false)) assertEquals(RestartPolicy.step(c, a), RestartPolicy.tickPlan(c, false, a))
    }
    // hermano (revisora 21:23): el toque FCM tampoco arranca el servicio con user_off (regla 0: lo decide el usuario)
    @Test fun fcm_no_arranca_con_user_off() {
        assertFalse(com.nexo.ble.FcmWakePolicy.startOnWake(true))
        assertTrue(com.nexo.ble.FcmWakePolicy.startOnWake(false))
        val src = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoFcmService.kt").readText()
        assertTrue(src.contains("FcmWakePolicy.startOnWake(NexoRestartReceiver.userOff("), "NexoFcmService debe mirar user_off antes de arrancar")
    }
    // y el receptor decide con tickPlan (no con step a secas), leyendo user_off para TODA razón
    @Test fun receptor_usa_tickPlan() {
        val src = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoRestartReceiver.kt").readText()
        assertTrue(src.contains("RestartPolicy.receivePlan(configured(ctx), userOff(ctx), alive, reason)"), "onReceive debe decidir con receivePlan por razón")
        assertFalse(src.contains("RestartPolicy.step(configured(ctx), alive)"), "onReceive no debe usar step a secas")
    }
    // c4 (validador 22:14): conducta del receptor POR RAZÓN: vigilancia, reinicio, actualización y Recientes × user_off → nunca arranca
    @Test fun receptor_por_razon_respeta_user_off() {
        for (r in RestartPolicy.Reason.values()) for (alive in listOf(true, false)) {
            assertEquals(RestartPolicy.Step.STOP, RestartPolicy.receivePlan(true, true, alive, r), "user_off $r alive=$alive")
            assertEquals(RestartPolicy.step(true, alive), RestartPolicy.receivePlan(true, false, alive, r), "sin user_off $r igual que hoy")
        }
    }
    // c2 (validador 22:14): setNexoId no arranca el servicio con user_off (si ya vive, solo actualiza); c1: user_off se borra tras BT y permisos
    @Test fun setNexoId_y_encender_respetan_user_off() {
        assertFalse(RestartPolicy.setIdStarts(true, false)); assertTrue(RestartPolicy.setIdStarts(true, true)); assertTrue(RestartPolicy.setIdStarts(false, false))
        val src = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginScan.kt").readText()
        assertTrue(src.contains("RestartPolicy.setIdStarts(NexoRestartReceiver.userOff(ctx), BleService.live != null)"), "setNexoId debe mirar user_off")
        val st = src.substringAfter("fun NexoBlePlugin.startAdvertisingImpl").substringBefore("internal fun")
        assertTrue(st.indexOf("setUserOff(ctx, false)") > st.indexOf("checkCoreBLEPermissions(ctx)"), "user_off se borra solo tras BT y permisos")
    }
    // CAMBIOS 16:30 (1): sin SCHEDULE_EXACT_ALARM (llega con #90 e) en Android 12+ va inexacta y sin exención de arranque FGS: el
    // respaldo es la vigilancia de 15 min. Hoy el manifest no lo declara: la conducta esperada es INEXACT y sin exención.
    @Test fun sin_permiso_exacto_inexacta_y_respaldo_vigilancia() {
        val m = File(repo(), "android/app/src/main/AndroidManifest.xml").readText()
        val tienePermiso = m.contains("SCHEDULE_EXACT_ALARM") || m.contains("USE_EXACT_ALARM")
        val p = RestartPolicy.taskPlan(true, false, emptyList(), 1L, 34, tienePermiso)
        assertEquals(if (tienePermiso) RestartPolicy.TaskPlan.EXACT else RestartPolicy.TaskPlan.INEXACT, p)
        assertFalse(RestartPolicy.fgsExempt(RestartPolicy.TaskPlan.INEXACT), "inexacta: Android no exime el arranque del FGS")
        assertTrue(RestartPolicy.fgsExempt(RestartPolicy.TaskPlan.EXACT))
        assertEquals(RestartPolicy.TaskPlan.EXACT, RestartPolicy.taskPlan(true, false, emptyList(), 1L, 30, false), "antes de Android 12 siempre exacta")
    }
}
