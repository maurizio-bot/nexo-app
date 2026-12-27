package com.nexo.ble

// 3189 (diagnósticos tableta SM-T220 y S24 17-11 04:46, #87): «NEXO vuelve sola». La tableta tenía NEXO en segundo plano con la
// pantalla apagada; a las 23:56 Google Play actualizó Android System WebView y Android mató el proceso («stop
// com.google.android.webview due to installPackageLI»). BleService es START_STICKY, pero Android NO reinicia los servicios de un
// proceso matado así (ni tras actualizar la propia NEXO sin abrirla, ni tras reiniciar el teléfono): no volvió hasta que el dueño la
// abrió a mano a las 04:46, casi 5 h sin recibir nada. Lo único que la revivía era un toque FCM, y solo si alguien tenía algo pendiente
// para ella. Ahora vuelve sola (NexoRestartReceiver, por el MISMO camino que el toque FCM: arrancar BleService) tras:
//  - MY_PACKAGE_REPLACED: actualización de NEXO sin abrirla,
//  - BOOT_COMPLETED: reinicio (llega después de desbloquear, cuando los datos ya no están cifrados; por eso NO LOCKED_BOOT_COMPLETED),
//  - la alarma de vigilancia propia, inexacta, cada ~15 min: cubre la actualización del WebView y cualquier otra muerte del proceso.
// Aquí, sin Android, lo que se decide (se prueba en JVM: RestartPolicyTest).
object RestartPolicy {
    const val ACTION_BOOT = "android.intent.action.BOOT_COMPLETED"
    const val ACTION_UPDATED = "android.intent.action.MY_PACKAGE_REPLACED"
    // La alarma de vigilancia (intent explícito al receptor, que no está exportado: solo la puede mandar NEXO o el sistema)
    const val ACTION_WATCHDOG = "com.nexo.ble.action.VUELVE_SOLA"
    // #95 (dueño 20-12): quitar NEXO de Recientes. BleService.onTaskRemoved programa este reinicio (mismo receptor, mismo camino)
    const val ACTION_TASK_REMOVED = "com.nexo.ble.action.QUITADA_RECIENTES"
    // Extra del intent a BleService: por qué vuelve (nombre de Reason). Sin él, es un arranque normal (la app o el toque FCM).
    const val EXTRA_REASON = "nexo_restart_reason"

    enum class Reason(val why: String) {
        BOOT("un reinicio del teléfono"),
        UPDATE("una actualización de Nexbeat"),
        WATCHDOG("un cierre del sistema (alarma de vigilancia)"),
        TASK_REMOVED("quitarla de Recientes"),
    }

    fun reasonOf(action: String?): Reason? = when (action) {
        ACTION_BOOT -> Reason.BOOT
        ACTION_UPDATED -> Reason.UPDATE
        ACTION_WATCHDOG -> Reason.WATCHDOG
        ACTION_TASK_REMOVED -> Reason.TASK_REMOVED
        else -> null
    }
    fun reasonByName(name: String?): Reason? = Reason.values().firstOrNull { it.name == name }

    // Batería: cada ~15 min y INEXACTA (setAndAllowWhileIdle, sin permiso de alarmas exactas): Android la junta con otras alarmas y
    // despertares y, en reposo profundo (Doze), la deja para su ventana de mantenimiento. Con NEXO viva solo se reprograma
    // (mirar si existe un archivo y volver a poner la alarma): casi gratis. Solo hace trabajo de verdad cuando NEXO estaba muerta.
    const val INTERVAL_MS = 15 * 60_000L
    // F-206: [cambioMs] = lo que falta para que cambie el código del anuncio Bluetooth (-1: no cambia). La misma alarma suena entonces y lo
    // renueva: siguen siendo unas 96 al día. Con lo que Android la puede retrasar (3/4 del plazo) cae dentro de la época de margen del otro
    fun nextAt(nowElapsedMs: Long, cambioMs: Long = -1L): Long = nowElapsedMs + if (cambioMs in 1L..INTERVAL_MS) cambioMs + 1_000L else INTERVAL_MS

    // Solo con NEXO configurada en el teléfono: hay NEXO ID guardado. Es el archivo que escribe la app al crear o recuperar la
    // cuenta (ble_helpers.js _saveNexoIdToVault, fenix.js; cifrado en reposo: aquí solo se mira que exista y no esté vacío). Ni el
    // servicio ni el toque FCM lo miraban: arrancaban siempre. Recién instalada sin cuenta, o tras pasar la cuenta a otro teléfono
    // (AccountMove.wipe lo borra), no hace nada y la alarma se cancela.
    const val NEXO_ID_FILE = "nexo_advertising_id.json"
    fun configured(idFileExists: Boolean, idFileBytes: Long): Boolean = idFileExists && idFileBytes > 0

    // Qué hacer cuando llega uno de los tres avisos. NEXO no tiene «cerrar sesión»: sin cuenta en el teléfono, STOP (cancela la alarma).
    // alive = en este proceso sigue el servicio, o la app (el plugin, también con la app cerrada y el proceso vivo, ronda 2758). Con
    // la app viva, el servicio lo maneja ella (lo para a propósito al ocultarse o con la cámara): la alarma no se mete.
    enum class Step { STOP, REARM, START }
    fun step(configured: Boolean, alive: Boolean): Step = when {
        !configured -> Step.STOP
        alive -> Step.REARM   // NEXO sigue viva: solo la próxima alarma, sin escribir en el registro
        else -> Step.START    // NEXO estaba muerta: arrancar el servicio (y la próxima alarma)
    }

    // Tipos del servicio en primer plano al volver: SOLO «dispositivo conectado». Desde Android 15 un servicio arrancado por
    // BOOT_COMPLETED no puede ser de micrófono (ni dataSync, camera, mediaPlayback, phoneCall, mediaProjection), y el de micrófono
    // tampoco se puede pedir desde segundo plano. El micrófono lo añade la llamada cuando hace falta (BleService.foreground).
    val BOOT_FORBIDDEN_TYPES = setOf("dataSync", "camera", "mediaPlayback", "phoneCall", "mediaProjection", "microphone")
    fun fgsTypes(reason: Reason): Set<String> = setOf("connectedDevice")
    fun micAllowed(reason: Reason?): Boolean = reason == null

    // #95 c3: tope anti-bucle del reinicio por «quitada de recientes»: como mucho 3 en 60 s (marcas que matan y reinician sin parar).
    const val TASK_MAX = 3
    const val TASK_WINDOW_MS = 60_000L
    // CAMBIOS 16:30 (3): reloj hacia atrás. Una marca «del futuro» a menos de una ventana sigue contando (si no, atrasar el reloj
    // saltaría el tope); una muy lejana (reloj atrasado horas) se descarta y se poda, para no trabar el reinicio para siempre.
    fun inTaskWindow(t: Long, now: Long): Boolean = now - t > -TASK_WINDOW_MS && now - t < TASK_WINDOW_MS
    fun taskRestartAllowed(history: List<Long>, now: Long): Boolean = history.count { inTaskWindow(it, now) } < TASK_MAX
    fun taskHistoryAfter(history: List<Long>, now: Long): List<Long> = history.filter { inTaskWindow(it, now) } + now
    // #95 c1: alarma EXACTA solo con permiso (Android 12+: canScheduleExactAlarms); si no, inexacta y el arranque del FGS puede negarse
    // (ForegroundServiceStartNotAllowedException, capturada en el receptor: se reintenta con el siguiente toque o la vigilancia)
    fun useExactAlarm(sdk: Int, canExact: Boolean): Boolean = sdk < 31 || canExact
    const val TASK_DELAY_MS = 1_000L

    // CAMBIOS 16:30: qué hace onTaskRemoved, en un solo sitio y probado por conducta (RecientesTest).
    // (2) el usuario apagó Nexbeat (marca explícita al apagar, se borra al encender) → no se rearranca; (1) sin permiso de alarma
    // exacta (SCHEDULE_EXACT_ALARM llega con #90 e) en Android 12+ va INEXACT: sin exención de arranque del FGS, el respaldo es la
    // vigilancia de 15 min (docs/diseños_grandes/95_recientes.md).
    enum class TaskPlan { NO_ACCOUNT, USER_OFF, CAPPED, EXACT, INEXACT }
    fun taskPlan(configured: Boolean, userOff: Boolean, history: List<Long>, now: Long, sdk: Int, canExact: Boolean): TaskPlan = when {
        !configured -> TaskPlan.NO_ACCOUNT
        userOff -> TaskPlan.USER_OFF
        !taskRestartAllowed(history, now) -> TaskPlan.CAPPED
        useExactAlarm(sdk, canExact) -> TaskPlan.EXACT
        else -> TaskPlan.INEXACT
    }
    fun fgsExempt(plan: TaskPlan): Boolean = plan == TaskPlan.EXACT
    // Al recibir la alarma: si entretanto el usuario lo apagó, no arranca (las demás razones siguen su camino de siempre)
    fun taskReceive(userOff: Boolean, reason: Reason): Boolean = !(userOff && reason == Reason.TASK_REMOVED)
    // s20-uoff (CONF 732dde0b u1–u4): Nexbeat apagado por el usuario (user_off) no lo arranca NINGÚN aviso (vigilancia de 15 min,
    // reinicio del teléfono, actualización ni Recientes): STOP = cancela la alarma. Encenderlo (PluginScan setUserOff(false)) la rearma.
    fun tickPlan(configured: Boolean, userOff: Boolean, alive: Boolean): Step = if (configured && userOff) Step.STOP else step(configured, alive)
    // c4 (validador): la decisión del receptor POR RAZÓN (vigilancia, reinicio, actualización, Recientes): ninguna se salta user_off
    @Suppress("UNUSED_PARAMETER")
    fun receivePlan(configured: Boolean, userOff: Boolean, alive: Boolean, reason: Reason): Step = tickPlan(configured, userOff, alive)
    // c2 (validador): setNexoId solo arranca el servicio si el usuario no lo apagó (si ya vive, solo actualiza su anuncio)
    fun setIdStarts(userOff: Boolean, alive: Boolean): Boolean = !userOff || alive
    // FGS negado al volver de Recientes: se reintenta por el mismo camino (taskPlan), así que el tope de 3/60 s lo acota
    fun retryOnFgsDenied(reason: Reason): Boolean = reason == Reason.TASK_REMOVED
}
