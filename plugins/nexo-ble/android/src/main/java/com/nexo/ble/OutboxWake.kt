package com.nexo.ble

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log

/**
 * 3280 (remate de la FASE 3; faltaba desde la 3271): el DESPERTADOR de la bandeja de salida por Bluetooth.
 *
 * El nativo busca a quien tiene algo pendiente con escaneos cortos cada cierto tiempo (OutboxDial). Pero con la pantalla apagada el
 * teléfono se duerme del todo a los pocos segundos y esos repasos no corren (solo cuando otra cosa lo despierta): dos teléfonos
 * dormidos en el bolsillo, sin internet, podían tardar muchísimo en encontrarse. Ahora, mientras haya algo que NO tiene otro camino
 * (ningún relé lo aceptó), se pone una alarma para el próximo escaneo: despierta el teléfono unos segundos, busca, conecta y escribe.
 *
 * Es inexacta (setAndAllowWhileIdle, sin permiso de alarmas exactas): Android la junta con otros despertares y en reposo profundo la
 * espacia a su ritmo (~9 min). Va al mismo receptor que la alarma de vigilancia (no exportado). Sin nada urgente no hay alarma: lo
 * que ya está a salvo en el buzón de internet se repasa con la de vigilancia (cada ~15 min), que ya existía.
 */
internal object OutboxWake {
    const val ACTION = "com.nexo.ble.action.BANDEJA"
    private const val TAG = "NEXO_BANDEJA"
    private const val REQ = 4701
    private const val KICK_MS = 2_000L   // despierto lo justo para que corra el repaso (que decide si toca buscar)
    const val AWAKE_MS = 12_000L // si toca: escaneo (4 s) + conectar + escribir + su ✓✓
    private const val SCAN_AWAKE_MS = OutboxDial.SCAN_MS + 1_500L
    @Volatile private var armedFor = 0L

    private fun intent(ctx: Context, flags: Int): PendingIntent? {
        val i = Intent(ctx, NexoRestartReceiver::class.java).setAction(ACTION)
        return PendingIntent.getBroadcast(ctx, REQ, i, flags or PendingIntent.FLAG_IMMUTABLE)
    }

    /** Pone (o mueve) la alarma para dentro de inMs; inMs < 0 la quita. Si ya hay una para casi el mismo momento, no se toca. */
    fun set(ctx: Context, inMs: Long) {
        if (inMs < 0) { cancel(ctx); return }
        val at = SystemClock.elapsedRealtime() + inMs
        val cur = armedFor
        if (cur > SystemClock.elapsedRealtime() && Math.abs(cur - at) < 5_000L) return
        try {
            val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val pi = intent(ctx, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
            am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi)
            armedFor = at
        } catch (e: Throwable) { Log.w(TAG, "no se pudo poner el despertador: ${e.message}") }
    }

    fun cancel(ctx: Context) {
        if (armedFor == 0L) return
        armedFor = 0L
        try {
            val pi = intent(ctx, PendingIntent.FLAG_NO_CREATE) ?: return
            (ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager)?.cancel(pi)
            pi.cancel()
        } catch (e: Throwable) { }
    }

    /** F-100: la alarma de vigilancia con NEXO viva: ¿siguen vivas las conexiones con los relés? (NetBgVida). Casi siempre no hay nada que mirar. */
    fun repasoInternet(ctx: Context) {
        val bg = NetBgHome.peek() ?: return
        if (!NetBgVida.toca(bg)) return
        val pregunta = awake(ctx, NetBgVida.ESPERA_MS + 1_000L); var rehace: Despierto.Trabajo? = null
        Thread({ try {
            NetBgVida.repasa(bg) { rehace = awake(ctx, AWAKE_MS) }; if (bg.quieto()) pregunta?.listo()
            rehace?.let { if (NetBgVida.hastaAlDia(bg, AWAKE_MS)) it.listo() } // F-213
        } catch (e: Throwable) { Log.w(TAG, "repaso de internet: ${e.javaClass.simpleName}") } }, "nexo-repaso").apply { isDaemon = true }.start()
    }

    // F-213: un candado para todo; se suelta al acabar lo último (o en su tope)
    private var despierto: BandejaDespierto? = null
    @Synchronized private fun despierto(ctx: Context) = despierto ?: BandejaDespierto(despiertoDe(ctx.applicationContext ?: ctx, "nexo:bandeja", "bandeja")).also { despierto = it }
    private fun awake(ctx: Context, ms: Long): Despierto.Trabajo? = try { despierto(ctx).abre(ms) } catch (e: Throwable) { null }
    /** Empieza un escaneo: el teléfono despierto hasta que quien lo pide llame a lo que devuelve (acabó y ya se miró a quién conectar).
     *  F-BTSINRED-c: [soloCerca] = buscar sin nada pendiente: solo lo que dura el escaneo (si aparece alguien, al conectar se pide lo demás). */
    fun escanea(ctx: Context, soloCerca: Boolean, want: Set<String>): () -> Unit {
        val t = awake(ctx, if (soloCerca) SCAN_AWAKE_MS else AWAKE_MS)
        // a quien no se buscaba ([want]) es que ya tiene enlace: con algo suyo saliendo por él, hasta el tope
        return { if (NetBgHome.peek()?.outbox?.nxs()?.all { it in want } != false) t?.listo() }
    }
    /** Se abre un enlace con ese contacto: despierto hasta que no quede nada suyo ([revisa]) o el enlace se cierre. */
    fun conecta(ctx: Context, nx: String) { try { despierto(ctx).enlace(nx, AWAKE_MS, NetBgHome.peek()?.outbox?.hasFor(nx) == true) } catch (e: Throwable) { } }
    fun revisa(o: NetOutbox) { val d = synchronized(this) { despierto } ?: return; try { d.revisa { o.hasFor(it) } } catch (e: Throwable) { } }
    fun cerrado(nx: String) { val d = synchronized(this) { despierto } ?: return; try { d.cerrado(nx) } catch (e: Throwable) { } }

    /**
     * Sonó el despertador (o la alarma de vigilancia con NEXO viva): si queda algo en la bandeja (o alguien a quien buscar), el teléfono despierto unos segundos y
     * un repaso YA de quien lleve el Bluetooth (la app dormida o cerrada, o el servicio sin la app). Devuelve si había algo.
     */
    fun fired(ctx: Context): Boolean {
        armedFor = 0L
        val pending = try { NetBgHome.peek()?.outbox?.busca() == true } catch (e: Throwable) { false }
        if (!pending) return false
        awake(ctx, KICK_MS)
        Handler(Looper.getMainLooper()).post {
            try {
                val p = NexoBlePlugin.live ?: NexoBlePlugin.orphan
                if (p != null) p.outboxKick() else BleSinApp.current?.outboxKick()
            } catch (e: Throwable) { Log.w(TAG, "repaso sin hacer: ${e.javaClass.simpleName}") }
        }
        return true
    }
}

/** F-BTSINRED-c: la medida de SinRedCuenta, guardada en el teléfono (se borra con la cuenta: AccountMove.WIPE_PREFS). */
internal object SinRedMedida {
    private var c: SinRedCuenta? = null
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("nexo_prefs", Context.MODE_PRIVATE)
    @Synchronized private fun cuenta(ctx: Context) = c ?: SinRedCuenta(prefs(ctx).getString("sinred", null)).also { c = it }
    fun nota(ctx: Context, activa: Boolean, escaneo: Boolean) {
        try {
            val dia = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date())
            val m = cuenta(ctx)
            if (m.paso(dia, SystemClock.elapsedRealtime(), activa, escaneo)) prefs(ctx).edit().putString("sinred", m.texto()).apply()
        } catch (e: Throwable) { }
    }
    fun porDia(ctx: Context): Map<String, List<Long>> = try { cuenta(ctx).porDia() } catch (e: Throwable) { emptyMap() }
}
