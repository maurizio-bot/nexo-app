package com.nexo.ble

import android.app.KeyguardManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.RemoteInput

/** F-196: la parte de Android de [AvisoLibro]: los botones, lo tocado y lo que lleva apuntado cada aviso. Nunca registra lo escrito. */
object AvisoBotonesHome {
    const val RESPONDER = "com.nexo.ble.action.AVISO_RESPONDER"
    const val SILENCIAR = "com.nexo.ble.action.AVISO_SILENCIAR"
    const val DESHACER = "com.nexo.ble.action.AVISO_DESHACER"
    private const val PUESTO = "nexo_puesto"; private const val ANTES = "nexo_antes"; private const val UNTIL = "until"
    private const val TEXTO = "nexo_resp_texto"; private const val NOMBRE = "nombre"
    private const val MAX_IDS = 500 // un aviso muy grande Android no lo pone
    private val hilo = java.util.concurrent.Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "nexo-aviso").apply { isDaemon = true } }
    private val azar = java.security.SecureRandom()

    // el aviso lleva apuntado lo que enseña: si Android cierra el proceso, el siguiente lo sabe
    private fun bundle(p: AvisoLibro.Puesto) = Bundle().apply {
        putString("chat", p.chat); putString("nombre", p.nombre); putString("nota", p.nota); putString("que", p.que.name); putBoolean("dudoso", p.dudoso)
        putStringArray("lineas", p.lineas.toTypedArray()); putStringArray("ids", p.ids.takeLast(MAX_IDS).toTypedArray())
    }
    private fun puesto(b: Bundle?): AvisoLibro.Puesto? = try {
        b?.getString("chat")?.takeIf { AvisoBotones.esChat(it) }?.let { AvisoLibro.Puesto(it, b.getString("nombre") ?: "", b.getStringArray("lineas")?.toList() ?: emptyList(),
            b.getStringArray("ids")?.toList() ?: emptyList(), b.getString("nota") ?: "", AvisoLibro.Que.valueOf(b.getString("que") ?: "MENSAJE"), b.getBoolean("dudoso")) }
    } catch (e: Throwable) { null }
    fun apunta(b: NotificationCompat.Builder, p: AvisoLibro.Puesto) { b.addExtras(Bundle().apply { putBundle(PUESTO, bundle(p)) }) }

    private class Android(val ctx: Context) : AvisoLibro.Tel {
        private val mn get() = MsgNotifier.get(ctx)
        override fun ahora() = System.currentTimeMillis()
        override fun azar(n: Int) = azar.nextInt(n)
        override fun archivos() = ctx.filesDir.list()?.toList() ?: emptyList()
        override fun lee(f: String) = NetBgHome.lee(ctx, f)
        override fun escribe(f: String, texto: String) {
            if (NexoBlePlugin.live?.moveFrozen == true) throw IllegalStateException("pasando la cuenta")
            if (AtRestKey.get(ctx, create = false) == null) throw IllegalStateException("sin llave")
            AtRestKey.store(ctx).write(f, texto)
        }
        override fun borra(f: String) { AtRestKey.store(ctx).delete(f) }
        override fun avisaApp(): Boolean = NexoBlePlugin.live?.let { try { it.notifyListenersExt("onAvisoBoton", com.getcapacitor.JSObject()); true } catch (e: Throwable) { false } } ?: false
        // F-233: sin la app: se cifra con una llave apartada (RespLlaves) y va a la bandeja de siempre (internet, Bluetooth, Wi-Fi, ✓✓)
        override fun manda(r: AvisoBotones.Resp): Int {
            if (NexoBlePlugin.live?.moveFrozen == true) return 0
            NetBgHome.startWithoutApp(ctx, "una respuesta en un aviso") // si ya escucha, no hace nada; sin ella no están las claves de la pareja
            val bg = NetBgHome.peek() ?: return 0
            val h = llaves(ctx).sella(r, ahora(), { !MutedChats.isBlocked(it) }) { nx, f -> NexoBlePlugin.ackKeys[nx]?.let { NexoBlePlugin.ackTag(it, f) } } ?: return 0
            bg.outboxSet(h.items + bg.outbox.todo(), bg.outbox.myToken, bg.outbox.wakeUrl) // delante: el tope no deja fuera lo recién escrito
            if (r.chat.startsWith("nx") && r.vistos.isNotEmpty() && llaves(ctx).leer()) leidos(r.chat, r.vistos.takeLast(MAX_LEIDOS), 0)
            NexoBlePlugin.live?.let { p -> android.os.Handler(android.os.Looper.getMainLooper()).post { try { p.outboxKick() } catch (e: Throwable) { } } }
            return if (h.entera) 2 else 1
        }
        // el leído, por internet; si aún no hay un relé abierto, dos veces más. Lo que no salga lo dice la app al abrirse
        private fun leidos(nx: String, ids: List<String>, n: Int) {
            val quedan = ids.filter { NetBgHome.peek()?.leido(nx, it) != true }
            if (quedan.isNotEmpty() && n < 2) enHilo(5_000L * (n + 1)) { leidos(nx, quedan, n + 1) }
        }
        override fun falta(id: String) = NetBgHome.peek()?.outbox?.faltaSalir(id) == true
        override fun puestos(): List<AvisoLibro.Puesto> = try {
            (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).activeNotifications.filter { it.tag == null }
                .mapNotNull { n -> puesto(n.notification.extras?.getBundle(PUESTO))?.takeIf { MsgNotifier.notifId(it.chat) == n.id } }
        } catch (e: Throwable) { emptyList() }
        override fun pinta(p: AvisoLibro.Puesto, deshacer: AvisoLibro.Antes?): Boolean = mn.avisoDe(p) { b ->
            if (deshacer == null) pon(ctx, b, p.chat, p.nombre, p.dudoso)
            else {
                val i = intento(ctx, DESHACER, p.chat, p.nombre).putExtra(UNTIL, deshacer.until); deshacer.p?.let { i.putExtra(ANTES, bundle(it)) }
                b.addAction(NotificationCompat.Action.Builder(0, texto("nb_undo"), pi(ctx, i)).setShowsUserInterface(false).build())
            }
        }
        override fun quita(chat: String) = mn.quitaAvisoDe(chat)
        override fun repinta(chat: String) = mn.repinta(chat)
        override fun ids(chat: String) = mn.book.ids(chat)
        override fun leido(chat: String, vistos: List<String>) { mn.book.leidos(chat, vistos) }
        override fun carga() { NetBgHome.loadMuted(ctx); NetBgHome.loadAviso(ctx) }
        override fun oculto(chat: String) = AvisoTexto.oculto(chat)
        // de Android 12 en adelante lo pide él mismo (setAuthenticationRequired)
        override fun bloqueado() = Build.VERSION.SDK_INT < 31 && (ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isDeviceLocked != false
        override fun texto(clave: String) = NativeLang.t(ctx, clave)
        override fun mudo(chat: String) = MutedChats.all()[chat]?.takeIf { MutedChats.alive(it, ahora()) }
        override fun mudos(m: List<AvisoBotones.Mudo>) {
            MutedChats.deAviso(m)
            if (NexoBlePlugin.live?.moveFrozen != true) NetBgHome.saveMute(ctx, AtRestKey.store(ctx), MutedChats.all())
        }
        override fun enHilo(ms: Long, f: () -> Unit) { hilo.schedule(f, ms, java.util.concurrent.TimeUnit.MILLISECONDS) }
        override fun despierto(ms: Long) {
            try {
                (ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexo:avisoresp")?.apply { setReferenceCounted(false) }?.acquire(ms)
                MedidaBatHome.candado("aviso", ms, true)
            } catch (e: Throwable) { }
        }
        override fun log(s: String) = NetBgHome.log(ctx, s)
        override fun falla(que: String, e: Throwable) = AvisoBotonesHome.falla(ctx, que, e)
    }
    private const val MAX_LEIDOS = 10
    @Volatile private var llav: RespLlaves? = null
    fun llaves(ctx: Context): RespLlaves = llav ?: synchronized(this) { llav ?: Android(ctx.applicationContext).let { a -> RespLlaves(object : RespLlaves.Disco {
        override fun lee() = a.lee(RespLlaves.FILE)
        override fun escribe(t: String) = a.escribe(RespLlaves.FILE, t)
    }) }.also { llav = it } }
    fun olvidaLlaves(ctx: Context) { llaves(ctx).olvida(); try { AtRestKey.store(ctx).delete(RespLlaves.FILE) } catch (e: Throwable) { falla(ctx, "borrar las llaves", e) } }
    /** F-233: algo salió de la bandeja o volvió la red. Solo si algún aviso lo espera. */
    fun cambiaBandeja(ctx: Context) { val l = uno ?: return; if (l.enRed) hilo.execute { try { l.alDia() } catch (e: Throwable) { falla(ctx, "poner al día", e) } } }
    fun reintenta(ctx: Context) = hilo.execute { try { libro(ctx).reintenta() } catch (e: Throwable) { falla(ctx, "mandar lo que faltaba", e) } }
    @Volatile private var uno: AvisoLibro? = null
    fun libro(ctx: Context): AvisoLibro = uno ?: synchronized(this) { uno ?: AvisoLibro(Android(ctx.applicationContext)).also { uno = it } }
    @Volatile private var otra = 0L
    private val vistos = java.util.concurrent.atomic.AtomicBoolean()
    /** Un silencio elegido en un aviso que no se pudo guardar en la lista (ilegible) sigue valiendo en el proceso siguiente. En su hilo: quien llama puede tener otro cerrojo. */
    fun mudosPendientes(ctx: Context) {
        val el = android.os.SystemClock.elapsedRealtime(); if (vistos.get() || el < otra || vistos.getAndSet(true)) return
        val app = ctx.applicationContext ?: ctx
        hilo.execute { try { libro(app).mudos().let { if (it.isNotEmpty()) MutedChats.deAviso(it) }; if (!libro(app).entero()) { otra = android.os.SystemClock.elapsedRealtime() + 30_000L; vistos.set(false) } /* otra vez, con el siguiente aviso */ } catch (e: Throwable) { falla(app, "leer los silencios", e) } }
    }
    /** Lo que toma el cerrojo del libro (disco y llave) no para la pantalla: desde su hilo se pasa al de los avisos, en orden. */
    fun fueraDeLaPantalla(ctx: Context, f: () -> Unit) {
        if (android.os.Looper.myLooper() != android.os.Looper.getMainLooper()) return f()
        hilo.execute { try { f() } catch (e: Throwable) { falla(ctx, "poner el aviso", e) } }
    }
    /** Cambió qué chats enseñan su texto: los avisos puestos también. Fuera del hilo de la app: pregunta a Android por cada uno. */
    fun cambianAvisos(ctx: Context) = hilo.execute { try { libro(ctx).cambianAvisos() } catch (e: Throwable) { falla(ctx, "ocultar", e) } }

    // ---------- los botones ----------
    private fun intento(ctx: Context, accion: String, chat: String, nombre: String) =
        Intent(ctx, AvisoBotonReceiver::class.java).setAction(accion).setData(Uri.fromParts("nexo-aviso", chat, null)).putExtra(NOMBRE, nombre) // data: el PendingIntent es de ese chat y de ningún otro
    private fun pi(ctx: Context, i: Intent, cambia: Boolean = false): PendingIntent = PendingIntent.getBroadcast(ctx, 0, i,
        PendingIntent.FLAG_UPDATE_CURRENT or if (!cambia) PendingIntent.FLAG_IMMUTABLE else if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)

    fun pon(ctx: Context, b: NotificationCompat.Builder, chat: String, nombre: String, dudoso: Boolean = false) {
        try {
            NetBgHome.loadMuted(ctx); NetBgHome.loadAviso(ctx)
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

    // ---------- lo tocado ----------
    fun toca(ctx: Context, i: Intent, fin: () -> Unit) = hilo.execute {
        var espera = false
        try {
            val chat = i.data?.schemeSpecificPart ?: ""; val nombre = i.getStringExtra(NOMBRE) ?: ""; val l = libro(ctx)
            if (AvisoBotones.esChat(chat)) {
                when (i.action) {
                    RESPONDER -> { espera = true; l.responde(chat, nombre, RemoteInput.getResultsFromIntent(i)?.getCharSequence(TEXTO)?.toString()?.trim() ?: "", fin) }
                    SILENCIAR -> l.silencia(chat, nombre)
                    DESHACER -> l.deshace(chat, AvisoLibro.Antes(i.getLongExtra(UNTIL, AvisoBotones.QUITAR), puesto(i.getBundleExtra(ANTES))))
                }
            }
        } catch (e: Throwable) { falla(ctx, "atender", e) } finally { if (!espera) fin() }
    }
    private fun falla(ctx: Context, que: String, e: Throwable) = NetBgHome.log(ctx, "Botón del aviso: no se pudo $que (${e.javaClass.simpleName})", "WARN")
}

class AvisoBotonReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) { val r = goAsync(); AvisoBotonesHome.toca(ctx.applicationContext, intent) { try { r.finish() } catch (e: Throwable) { } } }
}
