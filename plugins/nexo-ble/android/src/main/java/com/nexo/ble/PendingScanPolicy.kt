package com.nexo.ble

/** #90 (b), puro (probado en JVM: PendingScanTest). Ver PendingScan y docs/diseños_grandes/90_despertar.md (CONF d1–d6). */
object PendingScanPolicy {
    const val REQ = 4702
    const val REARM_MS = 5 * 60_000L      // el servicio vivo lo re-arma (FIRST_MATCH no repite por el mismo vecino quieto)
    const val MIN_GAP_MS = 60_000L        // ≤ 1 arranque por minuto (con ScanPlan ≤ 4/30 s no pasa de los 5 de Android)
    const val CB_ALL_MATCHES = 1; const val CB_FIRST_MATCH = 2; const val CB_MATCH_LOST = 4   // = ScanSettings.CALLBACK_TYPE_*

    /** d3: FIRST_MATCH|MATCH_LOST solo si el chip admite offload; si no, ALL_MATCHES. */
    fun callbackType(offload: Boolean): Int = if (offload) (CB_FIRST_MATCH or CB_MATCH_LOST) else CB_ALL_MATCHES

    /** ¿toca (re)registrar? `force` (alta nueva: arranque, BOOT, REPLACED) solo respeta el mínimo de 60 s; el re-armado periódico, 5 min. */
    fun reArmDue(lastMs: Long, now: Long, force: Boolean): Boolean = lastMs <= 0L || now < lastMs || now - lastMs >= (if (force) MIN_GAP_MS else REARM_MS)
}
