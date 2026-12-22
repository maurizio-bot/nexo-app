package com.nexo.ble

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors

/**
 * D-8 (dueño 22-12): pone el aviso de un mensaje con su texto (AvisoDescifra) cuando la app está congelada o cerrada. Leer y descifrar
 * nexo_ratchet.json va en su hilo, nunca en el principal. El aviso sale SIEMPRE y una sola vez: sin texto si el chat lo oculta
 * (AvisoTexto), si no se puede abrir o si leerlo tarda más de lo debido (AvisoTurno). Ni el texto ni la clave van al registro.
 */
object AvisoLector {
    private val hilo = Executors.newSingleThreadExecutor { r -> Thread(r, "nexo-aviso").apply { isDaemon = true } }
    private val reloj by lazy { Handler(Looper.getMainLooper()) }

    fun conTexto(ctx: Context, from: String, msgId: String, paquete: String, pon: (String) -> Unit) {
        if (paquete.isEmpty()) { pon(""); return }
        val app = ctx.applicationContext ?: ctx
        AvisoTurno({ f -> hilo.execute(f) }, { ms, f -> reloj.postDelayed(f, ms) }, { NetBgHome.log(app, "aviso sin poner ($it)", "WARN") })
            .pon({ sobra(from) }, { lee(app, from, msgId, paquete) }, pon)
    }

    // Lo que se miró antes de leer puede haber cambiado: la app ya está a la vista (lo enseña ella), o el chat se silenció o bloqueó
    private fun sobra(from: String): Boolean = NexoBlePlugin.live?.let { !it.appInBackground && !it.closedMode } == true ||
        MutedChats.isBlocked(from) || MutedChats.silences(false, from, "", false)

    private fun lee(ctx: Context, from: String, msgId: String, paquete: String): String {
        AvisoTexto.ensureLoaded { NetBgHome.lee(ctx, AvisoTexto.FILE) }
        val clave = AvisoTexto.clave(from); val yo = AvisoTexto.yo
        if (AvisoTexto.oculto(from) || clave.isEmpty() || yo.isEmpty()) return ""
        val t = AvisoDescifra.texto(NetBgHome.lee(ctx, AvisoDescifra.FILE), from, yo, msgId, paquete, clave) ?: ""
        return if (AvisoTexto.oculto(from)) "" else t // se ocultó mientras se abría
    }
}
