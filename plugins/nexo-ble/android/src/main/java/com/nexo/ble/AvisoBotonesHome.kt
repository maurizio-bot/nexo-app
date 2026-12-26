package com.nexo.ble

import android.app.KeyguardManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.RemoteInput

/** F-196: la parte de Android de [AvisoBotones]: los botones, lo tocado y lo que el aviso enseña después. Nunca registra lo escrito. */
object AvisoBotonesHome {
    const val RESPONDER = "com.nexo.ble.action.AVISO_RESPONDER"
    const val SILENCIAR = "com.nexo.ble.action.AVISO_SILENCIAR"
    const val DESHACER = "com.nexo.ble.action.AVISO_DESHACER"
    const val LINEAS = "nexo_lineas"
    private const val TEXTO = "nexo_resp_texto"; private const val NOMBRE = "nombre"; private const val ANTES = "antes"
    private const val ESPERA_APP_MS = 6_000L // la app viva tiene este rato para mandarla; si duerme, el aviso dice cuándo sale
    private val hilo = java.util.concurrent.Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "nexo-aviso").apply { isDaemon = true } }
    private val azar = java.security.SecureRandom()

    private val pend = LinkedHashMap<String, AvisoBotones.Cosa>() // lo que la app aún no cuida (en el disco, salvo lo de sinDisco)
    private val sinDisco = HashSet<String>(); private val dadas = HashSet<String>() // dadas: la app ya las tiene en la mano
    private val nombres = HashMap<String, String>()
    private val contestados = HashSet<String>(); private val callados = HashSet<String>() // avisos que ya no son «hay mensajes»
    @Volatile private var leido = false

    private fun nm(ctx: Context) = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    /** Lo guardado por un proceso anterior. Lo que hoy no se puede leer se queda en el disco y se intenta la próxima vez. */
    @Synchronized private fun lee(ctx: Context) {
        if (leido) return
        var todo = true
        (ctx.filesDir.list() ?: emptyArray()).mapNotNull { AvisoBotones.idDe(it) }.filter { it !in pend }.forEach { id ->
            try { AvisoBotones.de(NetBgHome.lee(ctx, AvisoBotones.archivo(id)))?.let { pend[id] = it } } catch (e: Throwable) { todo = false; falla(ctx, "leer", e) }
        }
        leido = todo
    }
    /** false = no quedó en el disco (sin la llave no se escribe en claro): solo en memoria. */
    @Synchronized private fun guarda(ctx: Context, c: AvisoBotones.Cosa): Boolean {
        pend[c.id] = c
        if (c is AvisoBotones.Mudo) pend.values.filter { it is AvisoBotones.Mudo && it.chat == c.chat && it.id != c.id }.forEach { borra(ctx, it.id) }
        return try {
            if (NexoBlePlugin.live?.moveFrozen == true) throw IllegalStateException("pasando la cuenta")
            if (AtRestKey.get(ctx, create = false) == null) throw IllegalStateException("sin llave")
            AtRestKey.store(ctx).write(AvisoBotones.archivo(c.id), AvisoBotones.json(c)); true
        } catch (e: Throwable) { sinDisco.add(c.id); falla(ctx, "guardar", e); false }
    }
    @Synchronized private fun borra(ctx: Context, id: String) {
        // si no se puede borrar se queda en la lista: la app lo vuelve a ver, comprueba que ya está en su chat y lo pide otra vez
        try { if (!sinDisco.remove(id)) AtRestKey.store(ctx).delete(AvisoBotones.archivo(id)); pend.remove(id); dadas.remove(id) } catch (e: Throwable) { falla(ctx, "borrar", e) }
    }
    @Synchronized fun mudos(ctx: Context): List<AvisoBotones.Mudo> { lee(ctx); return pend.values.filterIsInstance<AvisoBotones.Mudo>() }

    /** Lo que la app recoge; hechas = respuestas ya guardadas en su chat; mudosHechos = silencios ya en su lista. */
    @Synchronized fun recoge(ctx: Context, hechas: List<String>, mudosHechos: List<String>): List<AvisoBotones.Cosa> {
        lee(ctx)
        (hechas + mudosHechos).forEach { id ->
            val c = pend[id] ?: return@forEach
            borra(ctx, id)
            if (c is AvisoBotones.Resp && pend.values.none { it is AvisoBotones.Resp && it.chat == c.chat }) hilo.execute { saleYa(ctx, c.chat) }
        }
        return pend.values.toList().also { l -> dadas.addAll(l.map { it.id }) }
    }

    /** La cuenta se borra de este teléfono (los archivos los borra quien llama). */
    @Synchronized fun olvida(ctx: Context) { pend.keys.toList().forEach { borra(ctx, it) }; pend.clear(); sinDisco.clear(); dadas.clear(); (contestados + callados).forEach { MsgNotifier.get(ctx).quitaAvisoDe(it) }; contestados.clear(); callados.clear(); nombres.clear() }

    // ---------- los botones ----------
    private fun intento(ctx: Context, accion: String, chat: String, nombre: String) =
        Intent(ctx, AvisoBotonReceiver::class.java).setAction(accion).setData(Uri.fromParts("nexo-aviso", chat, null)).putExtra(NOMBRE, nombre) // data: el PendingIntent es de ese chat y de ningún otro
    private fun pi(ctx: Context, i: Intent, cambia: Boolean = false): PendingIntent = PendingIntent.getBroadcast(ctx, 0, i,
        PendingIntent.FLAG_UPDATE_CURRENT or if (!cambia) PendingIntent.FLAG_IMMUTABLE else if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)

    fun pon(ctx: Context, b: NotificationCompat.Builder, chat: String, nombre: String, dudoso: Boolean = false) {
        try {
            NetBgHome.loadMuted(ctx)
            if (!AvisoBotones.lleva(chat, dudoso)) return
            if (AvisoBotones.llevaResponder(chat)) {
                val txt = NativeLang.t(ctx, "nb_reply") // Android pone el texto escrito en este intento: por eso es el único que puede cambiar
                b.addAction(NotificationCompat.Action.Builder(0, txt, pi(ctx, intento(ctx, RESPONDER, chat, nombre), true))
                    .addRemoteInput(RemoteInput.Builder(TEXTO).setLabel(txt).build()).setAllowGeneratedReplies(false)
                    .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setAuthenticationRequired(true).setShowsUserInterface(false).build())
            }
            if (!MutedChats.isMuted(chat)) b.addAction(NotificationCompat.Action.Builder(0, NativeLang.t(ctx, "nb_mute"), pi(ctx, intento(ctx, SILENCIAR, chat, nombre)))
                .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MUTE).setShowsUserInterface(false).build())
        } catch (e: Throwable) { falla(ctx, "poner los botones", e) }
    }
    /** Un aviso nuevo de verdad deja atrás lo que enseñaba el de antes. */
    @Synchronized fun nuevo(chat: String) { contestados.remove(chat); callados.remove(chat) }
    /** «Silenciado 8 horas» no lo tapa una puesta al día callada del mismo aviso. */
    @Synchronized fun tapa(chat: String): Boolean = chat in callados
    /** La app a la vista puso al día sus avisos: lo ya contestado no hace falta. */
    @Synchronized fun aLaVista(ctx: Context) { contestados.filter { c -> pend.values.none { it is AvisoBotones.Resp && it.chat == c } }.forEach { MsgNotifier.get(ctx).quitaAvisoDe(it); contestados.remove(it) } }
    @Synchronized fun fuera(chat: String) { nuevo(chat) }

    // ---------- lo tocado ----------
    fun toca(ctx: Context, i: Intent, fin: () -> Unit) = hilo.execute {
        var espera = false
        try {
            val chat = i.data?.schemeSpecificPart ?: ""; val nombre = i.getStringExtra(NOMBRE) ?: ""
            if (AvisoBotones.esChat(chat)) {
                NetBgHome.loadMuted(ctx); synchronized(this) { lee(ctx); nombres[chat] = nombre }
                when (i.action) {
                    RESPONDER -> espera = responde(ctx, chat, RemoteInput.getResultsFromIntent(i)?.getCharSequence(TEXTO)?.toString()?.trim() ?: "", fin)
                    SILENCIAR -> silencia(ctx, chat, nombre)
                    DESHACER -> deshace(ctx, chat, i.getLongExtra(ANTES, AvisoBotones.QUITAR))
                }
            }
        } catch (e: Throwable) { falla(ctx, "atender", e) } finally { if (!espera) fin() }
    }
    private fun avisaApp(): Boolean = NexoBlePlugin.live?.let { try { it.notifyListenersExt("onAvisoBoton", com.getcapacitor.JSObject()); true } catch (e: Throwable) { false } } ?: false

    private fun responde(ctx: Context, chat: String, t: String, fin: () -> Unit): Boolean {
        val antes = lineasPuestas(ctx, chat)
        if (t.isEmpty()) { pinta(ctx, chat, antes, ""); return false } // sin esto el aviso se queda «enviando»
        val lineas = AvisoBotones.lineas(antes, NativeLang.t(ctx, "me"), t)
        // Android 12+ pide desbloquear él mismo (setAuthenticationRequired); antes, quien no lo desbloqueó no escribe en mi nombre
        if (Build.VERSION.SDK_INT < 31 && (ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isDeviceLocked != false) { pinta(ctx, chat, lineas, "nb_locked"); return false }
        val mn = MsgNotifier.get(ctx); val now = System.currentTimeMillis()
        val r = AvisoBotones.Resp(AvisoBotones.id(chat, now, azar::nextInt), chat, t, now, mn.book.get(chat)?.ids?.toList() ?: emptyList())
        val enDisco = guarda(ctx, r)
        mn.book.clear(chat); synchronized(this) { callados.remove(chat); contestados.add(chat) }
        try {
            (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexo:avisoresp")?.apply { setReferenceCounted(false) }?.acquire(ESPERA_APP_MS + 4_000L)
            MedidaBatHome.candado("aviso", ESPERA_APP_MS + 4_000L, true)
        } catch (e: Throwable) { }
        val viva = avisaApp()
        NetBgHome.log(ctx, "Aviso: respuesta ${r.id} guardada (disco: ${if (enDisco) "sí" else "no"}; app ${if (viva) "viva" else "cerrada"})")
        pinta(ctx, chat, lineas, if (viva) "" else nota(r.id))
        if (!viva) return false
        hilo.schedule({ try { if (synchronized(this) { r.id in pend } && mn.book.get(chat) == null) { val n = nota(r.id); if (n.isNotEmpty()) pinta(ctx, chat, lineasPuestas(ctx, chat).ifEmpty { lineas }, n) } } catch (e: Throwable) { falla(ctx, "avisar", e) } finally { fin() } },
            ESPERA_APP_MS, java.util.concurrent.TimeUnit.MILLISECONDS)
        return true
    }
    /** Qué decir de una que no ha salido. La que no quedó en el disco y la app no recogió se da por no enviada, y se olvida para que no salga dos veces. */
    @Synchronized private fun nota(id: String): String = if (id !in sinDisco) "nb_later" else if (id in dadas) "" else { sinDisco.remove(id); pend.remove(id); "nb_no" }

    private fun saleYa(ctx: Context, chat: String) { try { if (synchronized(this) { chat in contestados } && conNota(ctx, chat)) pinta(ctx, chat, lineasPuestas(ctx, chat), "") } catch (e: Throwable) { falla(ctx, "poner al día", e) } }

    private fun silencia(ctx: Context, chat: String, nombre: String) {
        val now = System.currentTimeMillis(); val antes = MutedChats.all()[chat]?.takeIf { MutedChats.alive(it, now) }
        pon(ctx, chat, AvisoBotones.hasta(antes, now), now)
        synchronized(this) { callados.add(chat); contestados.remove(chat) }
        val i = intento(ctx, DESHACER, chat, nombre).putExtra(ANTES, antes ?: AvisoBotones.QUITAR)
        MsgNotifier.get(ctx).avisoDe(chat, nombre, listOf(NativeLang.t(ctx, "nb_muted")), "") { it.addAction(NotificationCompat.Action.Builder(0, NativeLang.t(ctx, "nb_undo"), pi(ctx, i)).setShowsUserInterface(false).build()) }
        NetBgHome.log(ctx, "Aviso: $chat silenciado 8 horas")
    }
    private fun deshace(ctx: Context, chat: String, antes: Long) {
        pon(ctx, chat, antes, System.currentTimeMillis()); nuevo(chat)
        MsgNotifier.get(ctx).repinta(chat) // vuelve el aviso de sus mensajes, sin sonar
        NetBgHome.log(ctx, "Aviso: $chat vuelve a sonar")
    }
    private fun pon(ctx: Context, chat: String, until: Long, now: Long) {
        guarda(ctx, AvisoBotones.Mudo(AvisoBotones.id(chat, now, azar::nextInt, true), chat, until, now))
        val m = AvisoBotones.conMudos(MutedChats.all(), mudos(ctx)); MutedChats.set(m)
        if (NexoBlePlugin.live?.moveFrozen != true) NetBgHome.saveMute(ctx, AtRestKey.store(ctx), m)
        avisaApp()
    }

    // ---------- lo que enseña ----------
    private fun puesto(ctx: Context, chat: String) = try { nm(ctx).activeNotifications.firstOrNull { it.id == MsgNotifier.notifId(chat) && it.tag == null }?.notification } catch (e: Throwable) { null }
    private fun lineasPuestas(ctx: Context, chat: String): List<String> = puesto(ctx, chat)?.extras?.getStringArray(LINEAS)?.toList() ?: emptyList()
    private fun conNota(ctx: Context, chat: String) = puesto(ctx, chat)?.extras?.getBoolean("nexo_nota") == true
    private fun pinta(ctx: Context, chat: String, lineas: List<String>, nota: String) {
        val n = synchronized(this) { nombres[chat] } ?: ""
        MsgNotifier.get(ctx).avisoDe(chat, n, lineas, if (nota.isEmpty()) "" else NativeLang.t(ctx, nota)) { pon(ctx, it, chat, n) }
    }
    private fun falla(ctx: Context, que: String, e: Throwable) = NetBgHome.log(ctx, "Botón del aviso: no se pudo $que (${e.javaClass.simpleName})", "WARN")
}

class AvisoBotonReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) { val r = goAsync(); AvisoBotonesHome.toca(ctx.applicationContext, intent) { try { r.finish() } catch (e: Throwable) { } } }
}
