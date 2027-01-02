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

    /** F-213: [f] corre cuando ya salieron los avisos que estaban en marcha (van uno detrás de otro en su hilo). */
    fun tras(f: () -> Unit) { try { hilo.execute { f() } } catch (e: Throwable) { } }

    /** [grupo] = el del chat donde sale el aviso (este teléfono lo conoce) o "" (uno a uno). */
    fun conTexto(ctx: Context, from: String, msgId: String, paquete: String, grupo: String = "", pon: (String) -> Unit) {
        if (paquete.isEmpty()) { pon(""); return }
        val app = ctx.applicationContext ?: ctx
        AvisoTurno({ f -> hilo.execute(f) }, { ms, f -> reloj.postDelayed(f, ms) }, { NetBgHome.log(app, "aviso sin poner ($it)", "WARN") })
            .pon({ sobra(from, grupo) }, { lee(app, from, msgId, paquete, grupo) }, { t -> if (t == AvisoDescifra.NADA) NetBgHome.log(app, "sobre de $from (msgId $msgId): interno del grupo, no es un mensaje: sin aviso") else pon(t) }) // F-289
    }

    /**
     * D-8b: un mensaje que llegó en trozos. Su aviso salió, genérico, con el primero; al estar entero cambia a su texto, sin sonar. Se llama al
     * completarse ([entero]) y al poner el aviso (cualquiera de las dos puede ser la última) y se abre una vez (AvisoUnaVez). Si el aviso no
     * está puesto, no se pone aquí.
     */
    fun largo(ctx: Context, from: String, msgId: String, grupo: String, entero: Boolean, paquete: () -> String?) {
        val app = ctx.applicationContext ?: ctx
        if (entero) vez.entero(from, msgId)
        if (entero && grupo.isNotEmpty() && MutedChats.silences(false, from, grupo, true)) { mencion(ctx, from, msgId, grupo, paquete); return } // D-1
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
        val quien = if (g.isEmpty()) "" else MutedChats.firma(from, NetBgHome.peek()?.nameOf(from) ?: return) // sin saber quién es, como hasta ahora
        val t = lee(app, from, msgId, paquete() ?: return, g)
        if (t == AvisoDescifra.NADA) { MsgNotifier.get(app).drop(msgId, from); return } // F-289: su aviso salió con el primer trozo
        if (t.isNotEmpty() && !sobra(from, g)) MsgNotifier.get(app).texto(g.ifEmpty { from }, msgId, quien + t)
    }

    /**
     * D-1: un mensaje de un grupo SILENCIADO. Solo avisa si, abierto, me menciona (y no se apagó en ese grupo). Si no se puede abrir o su
     * grupo o su autor no se conocen, callado como hasta ahora. Con el texto oculto en ese chat, sale sin él.
     */
    fun mencion(ctx: Context, from: String, msgId: String, grupo: String, paquete: () -> String?) {
        if (msgId.isEmpty() || !MutedChats.avisaMencion(from, grupo)) return
        val app = ctx.applicationContext ?: ctx
        try { hilo.execute { try { mencionYa(app, from.lowercase(), msgId, grupo.lowercase(), paquete) } catch (e: Throwable) { NetBgHome.log(app, "mención sin mirar (${e.javaClass.simpleName})", "WARN") } } } catch (e: Throwable) { }
    }
    private fun mencionYa(app: Context, from: String, msgId: String, g: String, paquete: () -> String?) {
        // con ese grupo abierto en un parpadeo a segundo plano, tampoco (BgNotifyPolicy)
        val abierto = { NexoBlePlugin.live?.let { !it.closedMode && BgNotifyPolicy.silentFor(it.activeChatNx, from, g, System.currentTimeMillis() - it.bgSinceMs) } == true }
        val fuera = { aLaVista() || abierto() || MutedChats.ignores(from, g) || !MutedChats.avisaMencion(from, g) }
        val p = paquete()
        if (p.isNullOrEmpty() || fuera()) return
        val quien = NetBgHome.peek()?.nameOf(from) ?: return; val nombre = NetBgHome.groupNameOf(app, g) ?: return
        val t = abre(app, from, msgId, p, g, true) ?: return
        if (!fuera()) MsgNotifier.get(app).message(g, nombre, msgId, MutedChats.firma(from, quien) + if (AvisoTexto.oculto(g)) NativeLang.t(app, "msg_new") else t, AvisoBotones.Viene.TELEFONO, from)
    }

    /** F-269: una solicitud sellada, abierta en este hilo solo para su aviso (el freno y el texto, los de siempre: NetBgHome.requestNotify). */
    fun sellada(app: Context, yo: String, sobre: String, pon: (NetBg.Req) -> Unit) {
        val ahora = System.currentTimeMillis(); if (!SolicitudSellada.cabe(ahora)) { NetBgHome.log(app, "Solicitudes selladas: demasiadas en una hora: sin aviso, para la app"); return }
        try { hilo.execute { try {
            AvisoTexto.ensureLoaded { NetBgHome.lee(app, AvisoTexto.FILE) }
            SolicitudSellada.abre(NetBgHome.lee(app, SolicitudSellada.FILE), yo, sobre, AvisoTexto.inv, ahora)?.let(pon)
        } catch (e: Throwable) { NetBgHome.log(app, "Solicitud sellada sin aviso (${e.javaClass.simpleName})", "WARN") } } } catch (e: Throwable) { }
    }

    internal fun aLaVista(): Boolean = NexoBlePlugin.live?.let { !it.appInBackground && !it.closedMode } == true
    // Lo que se miró antes de leer puede haber cambiado: la app ya está a la vista (lo enseña ella), o el chat se silenció o bloqueó
    // (el bloqueo de un contacto no toca lo de un grupo: BgInbox.classify)
    private fun sobra(from: String, grupo: String): Boolean = aLaVista() ||
        MutedChats.ignores(from, grupo) || MutedChats.silences(false, from, grupo, grupo.isNotEmpty())

    private fun lee(ctx: Context, from: String, msgId: String, paquete: String, grupo: String): String {
        AvisoTexto.ensureLoaded { NetBgHome.lee(ctx, AvisoTexto.FILE) }
        val chat = grupo.ifEmpty { from }
        if (grupo.isEmpty() && AvisoTexto.oculto(chat)) return ""
        val t = abre(ctx, from, msgId, paquete, grupo, false) ?: ""
        if (t == AvisoDescifra.NADA) return t // F-289: también con el texto oculto: no hay mensaje
        return if (AvisoTexto.oculto(chat)) "" else t // se ocultó mientras se abría
    }
    private fun abre(ctx: Context, from: String, msgId: String, paquete: String, grupo: String, soloMencion: Boolean): String? {
        AvisoTexto.ensureLoaded { NetBgHome.lee(ctx, AvisoTexto.FILE) }
        val clave = AvisoTexto.clave(from); val yo = AvisoTexto.yo
        if (clave.isEmpty() || yo.isEmpty()) return null; AvisoDescifra.latigo = NativeLang.t(ctx, "lat_txt") // F-203
        return AvisoDescifra.texto(NetBgHome.lee(ctx, AvisoDescifra.FILE), from, yo, msgId, paquete, clave, grupo, if (grupo.isEmpty()) null else NetBgHome.lee(ctx, "nexo_groups.json"), if (soloMencion) yo else "", marca = !soloMencion)
    }
}
