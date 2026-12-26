package com.nexo.ble

import android.content.Context
import android.os.PowerManager
import android.os.SystemClock

/** F-213: Despierto con el candado de CPU de Android y contado en el diagnóstico (MedidaBat) como [k]. */
internal fun despiertoDe(ctx: Context, nombre: String, k: String): Despierto {
    val wl = (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, nombre).apply { setReferenceCounted(false) }
    return Despierto({ SystemClock.elapsedRealtime() },
        { ms, nueva -> wl.acquire(ms); if (nueva) MedidaBatHome.candado(k, ms) else MedidaBatHome.queda(k, ms) }, // sin contar referencias: vale el plazo nuevo
        { try { if (wl.isHeld) wl.release() } catch (e: Throwable) { }; MedidaBatHome.suelta(k) })
}
