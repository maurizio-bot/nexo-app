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
// F-213: 15 s es el tope; se suelta antes si consta que lo recibido está guardado, avisado y confirmado (RxDespierto, RxTurno).
internal fun NexoBlePlugin.rxWake(llamada: Boolean = false) {
    val ctx = appCtx ?: return
    try {
        // F-210: fuera del cerrojo del plugin (dePaso lee un archivo y pregunta a la bandeja: F-157)
        synchronized(this) { rxWakes++; rxDespierto ?: RxDespierto(despiertoDe(ctx, "nexo:recibir", "recibir"), RX_WAKE_MS, NetBgHome::quieto, AvisoLector::tras).also { rx -> rxDespierto = rx; rx.dePaso = quedaPorDar(ctx) } }.llega(llamada)
    } catch (e: Exception) { Log.w(TAG, "Despertar al recibir: ${e.message}") }
}
// F-210: cada anuncio de rutas hace además que la app mande lo pendiente a ese vecino y lo guardado de paso (_kickPeer, _flushQueue): habiendo
// algo así que pueda salir por un enlace de ahora, el teléfono sigue despierto el plazo entero, como siempre
private fun NexoBlePlugin.quedaPorDar(ctx: Context): () -> Boolean {
    val cola = ColaDePaso(java.io.File(ctx.filesDir, "nexo_relay_queue.json")) { atRest().read("nexo_relay_queue.json") }
    return { cola.hay() || NetBgHome.peek()?.outbox?.conAlgo()?.any { lanHub?.isUp(it) == true || outBle().enlacesDe(it).isNotEmpty() } == true }
}

// ===== Ronda 2785 (#87, informe del dueño: con la app CERRADA y la pantalla apagada no llegan los mensajes por
// internet, pero WhatsApp sí): mantener la Wi-Fi despierta mientras la escucha nativa (NetBg) está en marcha.
// Con la pantalla apagada Android pone la radio Wi-Fi en ahorro de energía y la conexión al relé (un socket que vive
// en el proceso, no un push de Google como WhatsApp) deja de recibir paquetes al momento: el aviso salía al encender
// la pantalla. El WifiLock (FULL_HIGH_PERF) apaga ese ahorro para que el paquete del relé llegue y despierte la CPU
// (y entonces rxWake da 15 s para avisar). Solo mientras NetBg escucha (en segundo plano/cerrada); se suelta al
// volver a la app. No aplica a datos móviles (ahí no hay WifiLock); el dueño prueba por Wi-Fi.
internal fun NexoBlePlugin.wifiLockHold(on: Boolean) {
    // Arreglos 3247 (zona 6): el lock es uno para todo el proceso (WifiShared), con la app como uno de sus dueños
    val ctx = appCtx ?: return
    if (WifiShared.hold(ctx, "app", on)) nlog()?.add("INFO", "WIFI", if (on) "WifiLock tomado (Wi-Fi despierta para recibir por internet en segundo plano)" else "WifiLock soltado (la app vuelve al primer plano)")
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
    if (on && appCtx != null) try { wifiLockHold(true); BlePerfil.marca(System.currentTimeMillis()) } catch (e: Exception) { Log.w(TAG, "xferAwakeHold: ${e.message}") } // F7: transferencia grande = modo alto. F-157: fuera del cerrojo del plugin (marca pregunta a otros)
    synchronized(this) {
        val ctx = appCtx ?: return
        try {
            if (on) {
                val wl = xferWakeLock ?: (ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager)
                    .newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "nexo:xfer").also { it.setReferenceCounted(false); xferWakeLock = it }
                wl.acquire(XferAwake.MAX_HOLD_MS); MedidaBatHome.candado("archivo", XferAwake.MAX_HOLD_MS)
                // 2995: el JS lo re-toma en cada bloque (~2 veces por segundo): una línea cada 30 s, no una por bloque (taparon el diagnóstico del dueño)
                val nowMs = System.currentTimeMillis()
                if (nowMs - xferLogAt > 30_000) { xferLogAt = nowMs; nlog()?.add("INFO", "XFER", "Despierto para una transferencia grande por internet (tope ${XferAwake.MAX_HOLD_MS / 60000} min)") }
            } else {
                xferWakeLock?.let { if (it.isHeld) it.release() }; MedidaBatHome.suelta("archivo")
                nlog()?.add("INFO", "XFER", "Transferencia grande terminada: liberado el wakelock")
            }
        } catch (e: Exception) { Log.w(TAG, "xferAwakeHold: ${e.message}") }
    }
}

// ===== F1 E2b (#48, diseño F1_oir_al_otro.md «E2b», CONF validador): con la CPU dormida el reloj del Handler (uptime) no avanza, y
// el plazo de una pregunta `lp` solo se evaluaba al siguiente despertar, siempre «tarde» (gracia por salto): un par muerto seguía
// «listo» decenas de minutos. Mientras haya una `lp` en vuelo se mantiene la CPU despierta con plazo DURO (T_VERIFY_SLOW + 2 s, ≤ 20 s)
// para que el plazo venza a tiempo en el MISMO despertar; se suelta en cuanto no queda ninguna (respuesta ~100 ms, oído o corte).
// Un lock para todo el proceso (no un campo del plugin): una instancia retirada no deja nada tomado más allá del plazo duro.
internal object LpWake {
    const val HOLD_MS = LinkConf.T_VERIFY_SLOW_MS + 2_000L
    @Volatile var lock: android.os.PowerManager.WakeLock? = null
    @Volatile var held = false
    val tope = LpWakeTope()
    @Volatile var n = 0; @Volatile var negadas = 0; @Volatile var logAt = 0L   // medido (CONF m2): resumen en el registro cada ≥ 10 min
}

internal fun NexoBlePlugin.lpWakeHold(on: Boolean) {
    // se toma al PRIMER `lp` en vuelo; solo se vuelve a tomar si su plazo duro ya venció y sigue habiendo `lp` (la cadena acaba en corte)
    if (on == LpWake.held && (!on || LpWake.lock?.isHeld == true)) return
    synchronized(LpWake) {
        val ctx = appCtx ?: return
        try {
            val wl = LpWake.lock ?: (ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager)
                .newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "nexo:lp").also { it.setReferenceCounted(false); LpWake.lock = it }
            if (on) {
                val now = android.os.SystemClock.elapsedRealtime()
                val ok = LpWake.tope.tomar(now)
                if (ok) { wl.acquire(LpWake.HOLD_MS); LpWake.n++; MedidaBatHome.candado("lp", LpWake.HOLD_MS) } else LpWake.negadas++
                if (now - LpWake.logAt >= 600_000L) { LpWake.logAt = now; nlog()?.add("INFO", "LINK", "wakelock de lp (≤ ${LpWake.HOLD_MS / 1000} s): ${LpWake.n} tomas, ${LpWake.negadas} negadas por tope ${LpWakeTope.MAX_POR_HORA}/h") }
                if (!ok) return
            } else if (wl.isHeld) { wl.release(); MedidaBatHome.suelta("lp") }
            LpWake.held = on
        } catch (e: Exception) { Log.w(TAG, "lpWakeHold: ${e.message}") }
    }
}
