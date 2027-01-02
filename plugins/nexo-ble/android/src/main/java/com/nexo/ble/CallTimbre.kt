package com.nexo.ble

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper

/** F-291. El tono y la vibración que ponía el aviso, mientras la pantalla de llamada está a la vista: el mismo tono, sin corte. Como mucho, lo que dura el timbre. */
object CallTimbre {
    private val main = Handler(Looper.getMainLooper())
    private var tono: Ringtone? = null
    private var vib: android.os.Vibrator? = null
    private val sigue = object : Runnable { override fun run() { val t = tono ?: return; try { if (!t.isPlaying) t.play() } catch (e: Exception) { }; main.postDelayed(this, 1000) } }
    private val tope = Runnable { para() }

    fun suena(): Boolean = tono != null || vib != null
    @Synchronized fun toca(ctx: Context) {
        if (suena()) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        val modo = (ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager)?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL
        val molestar = try { (nm?.currentInterruptionFilter ?: 1) <= NotificationManager.INTERRUPTION_FILTER_ALL } catch (e: Exception) { true }
        if (modo == AudioManager.RINGER_MODE_SILENT || !molestar) return
        val at = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        val canal = if (Build.VERSION.SDK_INT >= 26) nm?.getNotificationChannel(MsgNotifier.CALL_CHANNEL_ID) else null // lo que el dueño del teléfono haya puesto en el canal manda
        if (modo == AudioManager.RINGER_MODE_NORMAL) try {
            val uri = if (canal != null) canal.sound else MsgNotifier.get(ctx).callRingtoneUri(ctx)
            tono = uri?.let { RingtoneManager.getRingtone(ctx, it) }?.also { it.audioAttributes = at; it.play(); main.postDelayed(sigue, 1000) }
        } catch (e: Exception) { tono = null }
        if (Build.VERSION.SDK_INT >= 26 && canal?.shouldVibrate() != false) try {
            vib = (ctx.getSystemService(Context.VIBRATOR_SERVICE) as? android.os.Vibrator)?.takeIf { it.hasVibrator() }
                ?.also { it.vibrate(android.os.VibrationEffect.createWaveform(longArrayOf(0, 900, 700, 900, 1000), 0), at) }
        } catch (e: Exception) { vib = null }
        main.removeCallbacks(tope); main.postDelayed(tope, CallMiss.RING_MS)
    }
    @Synchronized fun para() {
        main.removeCallbacks(sigue); main.removeCallbacks(tope)
        try { tono?.stop() } catch (e: Exception) { }
        try { vib?.cancel() } catch (e: Exception) { }
        tono = null; vib = null
    }
}
