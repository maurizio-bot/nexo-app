package com.nexo.ble

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors

/**
 * D-8 (dueño 22-12): pone el aviso de un mensaje con su texto (AvisoDescifra) cuando la app está congelada o cerrada. Leer y descifrar
 * nexo_ratchet.json va en su hilo, nunca en el principal. El aviso sale SIEMPRE y una sola vez: sin texto si el chat lo oculta
 * (AvisoTexto), si no se puede abrir o si leerlo tarda más de lo debido (AvisoTurno). Ni el texto ni la clave van al registro.
 * D-8b: también el de un grupo ([conTexto] con su id) y el que llega en trozos ([largo]).
 */
object AvisoLector {
    private val hilo = Executors.newSingleThreadExecutor { r -> Thread(r, "nexo-aviso").apply { isDaemon = true } }
    private val reloj by lazy { Handler(Looper.getMainLooper()) }

    /** [grupo] = el del chat donde sale el aviso (este teléfono lo conoce) o "" (uno a uno). */
    fun conTexto(ctx: Context, from: String, msgId: String, paquete: String, grupo: String = "", pon: (String) -> Unit) {
        if (paquete.isEmpty()) { pon(""); return }
        val app = ctx.applicationContext ?: ctx
        AvisoTurno({ f -> hilo.execute(f) }, { ms, f -> reloj.postDelayed(f, ms) }, { NetBgHome.log(app, "aviso sin poner ($it)", "WARN") })
            .pon({ sobra(from, grupo) }, { lee(app, from, msgId, paquete, grupo) }, pon)
    }

    /**
     * D-8b: un mensaje que llegó en trozos. Su aviso salió, genérico, con el primero; al estar entero cambia a su texto, sin sonar. Se llama al
     * completarse ([entero]) y al poner el aviso (cualquiera de las dos puede ser la última) y se abre una vez (AvisoUnaVez). Si el aviso no
     * está puesto, no se pone aquí.
     */
    fun largo(ctx: Context, from: String, msgId: String, grupo: String, entero: Boolean, paquete: () -> String?) {
        val app = ctx.applicationContext ?: ctx
        if (entero) vez.entero(from, msgId)
        val book = MsgNotifier.get(app).book; val g = if (grupo.isNotEmpty() && book.avisadoEn(grupo, msgId)) grupo else ""
        if ((g.isEmpty() && !book.avisadoEn(from, msgId)) || !vez.toca(from, msgId)) return
        try { hilo.execute { try { largoYa(app, from.lowercase(), msgId, g, paquete) } catch (e: Throwable) { NetBgHome.log(app, "aviso sin su texto (${e.javaClass.simpleName})", "WARN") } } } catch (e: Throwable) { }
    }
    /** Lo mismo, con sus trozos en el buzón (Bluetooth y Wi-Fi local). */
    fun largo(ctx: Context, info: BgInbox.Info, entero: Boolean) {
        if (info.what != "text" || info.kind != BgInbox.Kind.NOTIFY_ONLY || info.from.isEmpty() || info.call || info.quiet) return
        val app = ctx.applicationContext ?: ctx
        largo(app, info.from, info.msgId, info.group, entero) { AvisoTrozos.junta(BgInbox(java.io.File(app.filesDir, BgInbox.FILE)).trozosDe(info.msgId, info.from)) }
    }
    private val vez = AvisoUnaVez()
    private fun largoYa(app: Context, from: String, msgId: String, g: String, paquete: () -> String?) {
        if (sobra(from, g)) return
        val quien = if (g.isEmpty()) "" else (NetBgHome.peek()?.nameOf(from) ?: return) + ": " // sin saber quién es, como hasta ahora
        val t = lee(app, from, msgId, paquete() ?: return, g)
        if (t.isNotEmpty() && !sobra(from, g)) MsgNotifier.get(app).texto(g.ifEmpty { from }, msgId, quien + t)
    }

    // Lo que se miró antes de leer puede haber cambiado: la app ya está a la vista (lo enseña ella), o el chat se silenció o bloqueó
    // (el bloqueo de un contacto no toca lo de un grupo: BgInbox.classify)
    private fun sobra(from: String, grupo: String): Boolean = NexoBlePlugin.live?.let { !it.appInBackground && !it.closedMode } == true ||
        (grupo.isEmpty() && MutedChats.isBlocked(from)) || MutedChats.silences(false, from, grupo, grupo.isNotEmpty())

    private fun lee(ctx: Context, from: String, msgId: String, paquete: String, grupo: String): String {
        AvisoTexto.ensureLoaded { NetBgHome.lee(ctx, AvisoTexto.FILE) }
        val clave = AvisoTexto.clave(from); val yo = AvisoTexto.yo; val chat = grupo.ifEmpty { from }
        if (AvisoTexto.oculto(chat) || clave.isEmpty() || yo.isEmpty()) return ""
        val t = AvisoDescifra.texto(NetBgHome.lee(ctx, AvisoDescifra.FILE), from, yo, msgId, paquete, clave, grupo, if (grupo.isEmpty()) null else NetBgHome.lee(ctx, "nexo_groups.json")) ?: ""
        return if (AvisoTexto.oculto(chat)) "" else t // se ocultó mientras se abría
    }
}
