package com.nexo.ble

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager

/** D-5: la parte de Android de [Programados]: guardar la lista, el despertador y el aviso. */
object ProgramadosHome {
    const val ACTION = "com.nexo.ble.action.PROGRAMADO"
    private const val REQ = 4703
    private const val OTRA_MS = 90_000L // si Android corta este proceso a medias, otra vuelta
    private const val ESPERA_APP_MS = 6_000L // despierta: la app viva pero dormida tiene este rato para mandarlo ella
    private val hilo = java.util.concurrent.Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "nexo-prog").apply { isDaemon = true } }

    // Ilegible (Keystore, archivo tocado) = vacía: la lista buena la vuelve a dar la app
    private fun lista(ctx: Context) = try { leida(ctx) } catch (e: Throwable) { falla(ctx, "leer", e); emptyList() }
    private fun leida(ctx: Context) = Programados.de(NetBgHome.lee(ctx, Programados.FILE))
    private fun guarda(ctx: Context, l: List<Programados.Uno>) = AtRestKey.store(ctx).write(Programados.FILE, Programados.json(l))

    /** La lista de la app. [listo] = si quedó guardada (si no, la app lo sabe y lo reintenta). */
    fun pon(ctx: Context, app: List<Programados.Uno>, fuera: List<String>, listo: (Boolean) -> Unit) = hilo.execute {
        listo(try { val l = Programados.une(lista(ctx), app); guarda(ctx, l); arma(ctx, l); true } catch (e: Throwable) { falla(ctx, "guardar", e); false })
        fuera.forEach { MsgNotifier.get(ctx).quitaProgramado(it) } // en este hilo: después de un aviso que se estuviera poniendo
    }

    /** Al encender el teléfono, al actualizar y al volver sola: las alarmas se pierden, la lista no. */
    fun rearma(ctx: Context) = hilo.execute { try { arma(ctx, leida(ctx)) } catch (e: Throwable) { falla(ctx, "rearmar", e) } }

    /** La cuenta se borra de este teléfono: fuera sus avisos y el despertador (antes de borrar los archivos). */
    fun olvida(ctx: Context) { try { lista(ctx).forEach { MsgNotifier.get(ctx).quitaProgramado(it.chat) }; arma(ctx, emptyList()) } catch (e: Throwable) { falla(ctx, "olvidar", e) } }

    private fun arma(ctx: Context, l: List<Programados.Uno>) = armaA(ctx, Programados.despertar(l))
    private fun armaA(ctx: Context, at: Long?) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val i = Intent(ctx, NexoRestartReceiver::class.java).setAction(ACTION)
        if (at == null) { PendingIntent.getBroadcast(ctx, REQ, i, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)?.let { am.cancel(it); it.cancel() }; return }
        val pi = PendingIntent.getBroadcast(ctx, REQ, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        // exacta si se puede (Android la deja a una app sin ahorro de batería); si no, Android la junta con otros despertares
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }

    /** Sonó el despertador: se le da un momento a la app; lo que siga en la lista, avisa. fin = el receptor ya puede acabar (goAsync). */
    fun toca(ctx: Context, fin: () -> Unit) {
        try { armaA(ctx, System.currentTimeMillis() + OTRA_MS) } catch (e: Throwable) { }
        try {
            (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexo:programado")
                ?.apply { setReferenceCounted(false) }?.acquire(ESPERA_APP_MS + 4_000L)
            MedidaBatHome.candado("programado", ESPERA_APP_MS + 4_000L, true)
        } catch (e: Throwable) { }
        val viva = NexoBlePlugin.live != null
        if (viva) try { NexoBlePlugin.live?.notifyListenersExt("onProgramado", com.getcapacitor.JSObject()) } catch (e: Throwable) { }
        hilo.schedule({
            try {
                val l = leida(ctx); val v = Programados.vencidos(l, System.currentTimeMillis())
                val puestos = v.filter { MsgNotifier.get(ctx).programado(it.chat, it.name) }.map { it.id }.toSet()
                // sin permiso de notificaciones no hay a quién decírselo: la app lo enseña al abrirse; no se insiste
                val n = Programados.avisa(l, v.map { it.id }.toSet())
                if (v.isNotEmpty()) { guarda(ctx, n); NetBgHome.log(ctx, "Mensaje programado: ${v.size} sin mandar a su hora (app ${if (viva) "dormida" else "cerrada"}): ${puestos.size} aviso(s)") }
                arma(ctx, n)
            } catch (e: Throwable) { falla(ctx, "avisar", e) } finally { fin() }
        }, if (viva) ESPERA_APP_MS else 0L, java.util.concurrent.TimeUnit.MILLISECONDS)
    }

    private fun falla(ctx: Context, que: String, e: Throwable) = NetBgHome.log(ctx, "Mensaje programado: no se pudo $que (${e.javaClass.simpleName})", "WARN")
}
