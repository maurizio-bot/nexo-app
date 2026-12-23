package com.nexo.ble

import android.content.Context
import android.net.wifi.WifiManager
import android.util.Log

// Arreglos 3247 (zona 6): el WifiLock único del proceso (ver WifiOwners). Dueños: "app" (la app en segundo plano) y "netbg" (la
// escucha de internet sin la app). Se toma con el primer dueño y se suelta con el último.
internal object WifiShared {
    private val owners = WifiOwners()
    private var lock: WifiManager.WifiLock? = null

    /** Devuelve true si el lock cambió (tomado o soltado) por esta llamada. */
    @Synchronized fun hold(ctx: Context, owner: String, on: Boolean): Boolean {
        return try {
            when (owners.hold(owner, on)) {
                WifiOwners.Act.ACQUIRE -> {
                    val wm = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                    if (wm == null) { owners.hold(owner, false); return false }
                    @Suppress("DEPRECATION")
                    val wl = lock ?: wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "nexo:net").also { it.setReferenceCounted(false); lock = it }
                    if (!wl.isHeld) wl.acquire()
                    MedidaBatHome.marca("wifi", true)
                    true
                }
                WifiOwners.Act.RELEASE -> { lock?.let { if (it.isHeld) it.release() }; MedidaBatHome.marca("wifi", false); true }
                WifiOwners.Act.NONE -> false
            }
        } catch (e: Exception) { Log.w("NexoBle", "WifiLock: ${e.message}"); false }
    }
}
