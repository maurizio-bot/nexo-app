package com.nexo.ble

import android.content.Context
import android.util.Log
import com.nexo.ble.NexoBlePlugin.Companion.TAG
import com.nexo.ble.NexoBlePlugin.Companion.RX_WAKE_MS

// Mantener despierto el teléfono: al recibir (rxWake), la Wi-Fi mientras escucha internet (wifiLockHold) y durante una
// transferencia grande (xferAwakeHold). 07-12 (tamano.js): código movido TAL CUAL desde NexoBlePlugin.kt. Son extensiones de
// NexoBlePlugin (los campos siguen en la clase); antes eran @Synchronized: synchronized(this) toma el mismo candado (el plugin).

// ===== Ronda 2772: recibir con la pantalla apagada (informe del dueño: "aunque ambos teléfonos tienen Wi-Fi, si mando
// un mensaje y el otro tiene la pantalla apagada no llegan los mensajes, y lo mismo con las notificaciones") =====
// Con la pantalla apagada el teléfono duerme en cuanto nada lo mantiene despierto: el paquete que llega lo despierta
// un instante (lo justo para leerlo) y la app no llegaba a descifrarlo, confirmarlo (✓✓) ni avisar; el aviso de
// respaldo (BG_NOTIFY_DELAY_MS, Handler.postDelayed) usa un reloj que no avanza dormido: salía al encender la
// pantalla. Ahora, al llegar un mensaje con la app en segundo plano, el teléfono se queda despierto 15 s (se renueva
// con cada mensaje). Android lo permite en reposo (Doze) a las apps con servicio en primer plano (BleService); Google
// Play vigila que no pase de 2 h al día: aquí son 15 s por mensaje. Reproducido en tests/sim/notify.js (fase 1c).
internal fun NexoBlePlugin.rxWake() {
    synchronized(this) {
        val ctx = appCtx ?: return
        try {
            val wl = rxWakeLock ?: (ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager)
                .newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "nexo:recibir").also { it.setReferenceCounted(false); rxWakeLock = it }
            wl.acquire(RX_WAKE_MS)
            rxWakes++
        } catch (e: Exception) { Log.w(TAG, "Despertar al recibir: ${e.message}") }
    }
}

// ===== Ronda 2785 (#87, informe del dueño: con la app CERRADA y la pantalla apagada no llegan los mensajes por
// internet, pero WhatsApp sí): mantener la Wi-Fi despierta mientras la escucha nativa (NetBg) está en marcha.
// Con la pantalla apagada Android pone la radio Wi-Fi en ahorro de energía y la conexión al relé (un socket que vive
// en el proceso, no un push de Google como WhatsApp) deja de recibir paquetes al momento: el aviso salía al encender
// la pantalla. El WifiLock (FULL_HIGH_PERF) apaga ese ahorro para que el paquete del relé llegue y despierte la CPU
// (y entonces rxWake da 15 s para avisar). Solo mientras NetBg escucha (en segundo plano/cerrada); se suelta al
// volver a la app. No aplica a datos móviles (ahí no hay WifiLock); el dueño prueba por Wi-Fi.
internal fun NexoBlePlugin.wifiLockHold(on: Boolean) {
    synchronized(this) {
        try {
            val ctx = appCtx ?: return
            if (on) {
                val wm = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as? android.net.wifi.WifiManager ?: return
                @Suppress("DEPRECATION")
                val wl = wifiLock ?: wm.createWifiLock(android.net.wifi.WifiManager.WIFI_MODE_FULL_HIGH_PERF, "nexo:net")
                    .also { it.setReferenceCounted(false); wifiLock = it }
                if (!wl.isHeld) { wl.acquire(); nlog()?.add("INFO", "WIFI", "WifiLock tomado (Wi-Fi despierta para recibir por internet en segundo plano)") }
            } else {
                wifiLock?.let { if (it.isHeld) { it.release(); nlog()?.add("INFO", "WIFI", "WifiLock soltado (la app vuelve al primer plano)") } }
            }
        } catch (e: Exception) { Log.w(TAG, "WifiLock: ${e.message}") }
    }
}

// ===== #dueño 06-11 (paso 2b del envío de 25 MB a alguien lejos): mientras RECIBO un archivo GRANDE por internet,
// mantener la CPU y la Wi-Fi despiertas de CORRIDO (no solo los 15 s por evento de rxWake) para no dormirse a mitad
// del envío largo con la pantalla apagada / la app en segundo plano. La LÓGICA (umbral, TTL, tope) vive en la clase
// pura XferAwake.kt (probada en JVM). Acá va el I/O real, espejando rxWake/wifiLockHold:
//   - al TOMAR: un wakelock parcial dedicado "nexo:xfer" con un TOPE DURO de seguridad (XferAwake.MAX_HOLD_MS, 20 min)
//     para que una transferencia atascada NO deje la radio tomada para siempre; el JS lo re-toma en cada bloque, así
//     que se renueva mientras el archivo avanza. Más la Wi-Fi despierta (idempotente; datos móviles no usan WifiLock).
//   - al SOLTAR (archivo completo): se libera el wakelock. La Wi-Fi la maneja el ciclo de vida (onPause la toma,
//     onResume la suelta), así que no la toco acá (NetBg puede seguir necesitándola en segundo plano).
internal fun NexoBlePlugin.xferAwakeHold(on: Boolean) {
    synchronized(this) {
        val ctx = appCtx ?: return
        try {
            if (on) {
                val wl = xferWakeLock ?: (ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager)
                    .newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "nexo:xfer").also { it.setReferenceCounted(false); xferWakeLock = it }
                wl.acquire(XferAwake.MAX_HOLD_MS)
                wifiLockHold(true)
                // 2995: el JS lo re-toma en cada bloque (~2 veces por segundo): una línea cada 30 s, no una por bloque (taparon el diagnóstico del dueño)
                val nowMs = System.currentTimeMillis()
                if (nowMs - xferLogAt > 30_000) { xferLogAt = nowMs; nlog()?.add("INFO", "XFER", "Despierto para una transferencia grande por internet (tope ${XferAwake.MAX_HOLD_MS / 60000} min)") }
            } else {
                xferWakeLock?.let { if (it.isHeld) it.release() }
                nlog()?.add("INFO", "XFER", "Transferencia grande terminada: liberado el wakelock")
            }
        } catch (e: Exception) { Log.w(TAG, "xferAwakeHold: ${e.message}") }
    }
}
