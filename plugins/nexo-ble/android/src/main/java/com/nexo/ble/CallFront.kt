package com.nexo.ble

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import java.lang.ref.WeakReference

/**
 * F-132 (dueño 23-12): la llamada o videollamada entrante (también de grupo) a toda la pantalla: bloqueado, en otra app o en el inicio.
 *
 * Por qué no salía con el teléfono bloqueado: la ventana de la app es una sola (singleTask) y casi siempre ya existe, parada. «Mostrar sobre
 * el bloqueo» se pedía al RECIBIR el aviso (checkNotificationIntent), y Android no se lo entrega a una ventana parada y tapada por el
 * bloqueo hasta que se ve: no se pedía nunca. Ahora se pide antes de poner el aviso.
 *
 * Sobre el bloqueo solo se ve la llamada: hasta que la página dice que su pantalla de llamada está puesta (callScreenShown) va encima una
 * tapa negra con quién llama, y vuelve si la llamada se minimiza o termina sin desbloquear (CallFrontState).
 */
object CallFront {
    private val main = Handler(Looper.getMainLooper())
    private val st = CallFrontState()
    private var tapa: WeakReference<View>? = null
    @Volatile private var vistaEn: WeakReference<Activity>? = null // la ventana cuya página habló por última vez
    @Volatile private var callado = "" // de quién es el aviso puesto sin sonido (la app se abre sola y pone ella el tono)
    @Volatile private var quien = ""
    @Volatile private var que = ""
    private const val ESPERA_MS = 1500L

    private fun bloqueado(ctx: Context) = try { (ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (e: Exception) { true }
    internal fun encendida(ctx: Context) = try { (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive } catch (e: Exception) { true }
    private fun visible() = NexoBlePlugin.live?.let { !it.appInBackground } ?: false
    fun sobreOtras(ctx: Context): Boolean = try { Settings.canDrawOverlays(ctx) } catch (e: Exception) { false }
    fun completa(ctx: Context): Boolean = Build.VERSION.SDK_INT < 34 ||
        (try { ctx.getSystemService(android.app.NotificationManager::class.java)?.canUseFullScreenIntent() } catch (e: Exception) { null } ?: true)

    /** F-291: ¿se ve ahora mismo la pantalla de llamada? (con ella, sin barra arriba) */
    fun pantallaVista(): Boolean = st.aLaVista && visible()
    /** F-291: la app se va detrás: si aún suena, la barra de arriba. */
    fun seOculta(ctx: Context) { if (MsgNotifier.get(ctx).suenaAlguna()) onMain { MsgNotifier.get(ctx).pantallaFuera() } }

    /** Antes del aviso: deja lista la ventana. Devuelve cómo va a salir la llamada. */
    fun alSonar(ctx: Context, from: String, name: String, texto: String, avisos: Boolean = true): CallFrontPlan.Modo {
        val bl = bloqueado(ctx); val sobre = sobreOtras(ctx)
        val m = CallFrontPlan.alSonar(visible(), bl, encendida(ctx), sobre)
        MsgNotifier.get(ctx).logNative("INFO", "Llamada entrante a toda la pantalla: $m (${if (bl) "bloqueado" else "sin bloqueo"}, pantalla ${if (encendida(ctx)) "encendida" else "apagada"}, " +
            "app ${if (visible()) "a la vista" else if (NexoBlePlugin.live != null) "detrás" else "cerrada"}; permisos: pantalla completa ${if (completa(ctx)) "sí" else "NO"}, sobre otras ${if (sobre) "sí" else "NO"})")
        quien = name.ifBlank { "Nexbeat" }; que = texto
        callado = if (m == CallFrontPlan.Modo.ABRE || !avisos) from.lowercase() else "" // sin avisos permitidos, el tono solo puede ponerlo la app
        if (vistaEn?.get() !== NexoBlePlugin.live?.activity) st.ventanaNueva()
        if (m == CallFrontPlan.Modo.SOBRE_BLOQUEO) {
            st.suena(bl)
            onMain { pinta(NexoBlePlugin.live?.activity, nueva = true); NexoBlePlugin.live?.showOverLock(true) } // la tapa, antes de dejarse ver
        }
        return m
    }

    /** Con el aviso ya puesto. [abrir]: abre la app por esa llamada (el mismo intent que tocar el aviso). [sonoro]: repone el aviso con su sonido. */
    fun trasAviso(ctx: Context, m: CallFrontPlan.Modo, suena: () -> Boolean, abrir: () -> Unit, sonoro: () -> Unit) {
        if (m == CallFrontPlan.Modo.NADA || m == CallFrontPlan.Modo.AVISO) return
        val n = MsgNotifier.get(ctx)
        if (m == CallFrontPlan.Modo.ABRE) abre(n, abrir)
        if (CallFrontPlan.enciendeYa(m, completa(ctx), sobreOtras(ctx))) n.wakeScreen(20000)
        main.postDelayed({
            if (!suena()) return@postDelayed
            if (callado.isNotEmpty()) noSeAbrio(n, suena, sonoro, CallFrontPlan.ABRIENDO_MS)
            if (CallFrontPlan.reintenta(m, visible(), sobreOtras(ctx))) abre(n, abrir)
            if (m == CallFrontPlan.Modo.SOBRE_BLOQUEO) n.wakeScreen(20000) // ya encendida: no hace nada
            main.postDelayed({ if (suena()) n.logNative(if (visible()) "INFO" else "WARN", "Llamada entrante: la app ${if (visible()) "está" else "NO está"} a la vista") }, 1500)
        }, ESPERA_MS)
    }
    /** F-291: si la app ya se está abriendo se le da un poco más: el aviso saldría encima de la pantalla de llamada. */
    private fun noSeAbrio(n: MsgNotifier, suena: () -> Boolean, sonoro: () -> Unit, queda: Long) {
        if (!suena() || callado.isEmpty()) return
        if (CallFrontPlan.esperaMas(visible(), queda)) { main.postDelayed({ noSeAbrio(n, suena, sonoro, queda - 500) }, 500); return }
        callado = ""; sonoro(); n.logNative("WARN", "La app no se abrió sola con la llamada: queda el aviso con sonido")
    }
    private fun abre(n: MsgNotifier, abrir: () -> Unit) = try { abrir() } catch (e: Throwable) { n.logNative("WARN", "No se pudo abrir la app con la llamada: ${e.message}") }

    /** La ventana nace por una llamada (MainActivity.onCreate, con el testigo comprobado): tapada hasta que haya pantalla de llamada. */
    @JvmStatic fun alCrear(act: Activity) { st.ventanaNueva(); st.suena(bloqueado(act)); pinta(act) }

    /** Abierta con el testigo de una llamada (pantalla completa, tocar el aviso o Contestar): se ve sobre el bloqueo, y tapada hasta que haya llamada. */
    fun alAbrir(p: NexoBlePlugin) { val act = p.activity ?: return; st.suena(bloqueado(act)); onMain { pinta(act) }; p.showOverLock(true) }

    /** La página pone o quita su pantalla de llamada. Devuelve true si el tono lo tiene que poner ella (aviso callado). */
    fun vista(ctx: Context, on: Boolean): Boolean {
        val pone = on && callado.isNotEmpty()
        if (on) callado = ""
        if (on) MsgNotifier.get(ctx).pantallaPuesta() // F-291
        val bl = bloqueado(ctx); vistaEn = NexoBlePlugin.live?.activity?.let { WeakReference(it) }
        onMain { val c = st.vista(on, bl); pinta(NexoBlePlugin.live?.activity); if (c != CallFrontState.Cambio.NADA) NexoBlePlugin.live?.showOverLock(c == CallFrontState.Cambio.ARMA) }
        return pone
    }

    /** Lo que enseña contactos desde una llamada («Agregar») pide antes desbloquear el teléfono. [listo] recibe si se puede seguir. */
    fun desbloquea(act: Activity?, listo: (Boolean) -> Unit) {
        if (act == null || !bloqueado(act)) { listo(true); return }
        if (Build.VERSION.SDK_INT < 26) { listo(false); return }
        onMain {
            (act.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).requestDismissKeyguard(act, object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() { listo(true) }
                override fun onDismissCancelled() { listo(false) }
                override fun onDismissError() { listo(false) }
            })
        }
    }

    /** Terminó, o nadie la atendió: la app vuelve detrás del bloqueo. Mientras otra suene, no. */
    fun fin(ctx: Context) {
        if (MsgNotifier.get(ctx).suenaAlguna()) return
        callado = ""
        val bl = bloqueado(ctx)
        onMain { st.fin(bl); pinta(NexoBlePlugin.live?.activity); NexoBlePlugin.live?.showOverLock(false) }
    }
    /** Lo mismo, dicho por el nativo (rechazada, perdida): si la página la tiene a la vista o hay una en curso, lo dirá ella. */
    fun finSinApp(ctx: Context) { if (!st.aLaVista && !BleService.inCall) fin(ctx) }

    /** La app vuelve a la vista: ya desbloqueado, fuera la tapa. */
    fun alVolver(act: Activity?) { if (act != null && st.tapada) mira(act) }

    private fun mira(act: Activity) {
        if (!bloqueado(act)) { st.desbloqueado(); pinta(act); return }
        main.postDelayed({ if (st.tapada && visible() && !act.isFinishing) mira(act) }, 400) // se puede desbloquear sin que la ventana se entere
    }

    private fun onMain(f: () -> Unit) { val g = { try { f() } catch (e: Throwable) { android.util.Log.w("NexoCallFront", "${e.message}") }; Unit }; if (Looper.myLooper() == Looper.getMainLooper()) g() else main.post { g() } }

    /** [nueva]: suena otra llamada: la tapa que hubiera (de una anterior) diría quién llamaba antes. */
    private fun pinta(act: Activity?, nueva: Boolean = false) {
        if (nueva) { tapa?.get()?.let { (it.parent as? ViewGroup)?.removeView(it) }; tapa = null }
        val v = tapa?.get()
        if (!st.tapada) { (v?.parent as? ViewGroup)?.removeView(v); tapa = null; return }
        if (act == null || (v != null && v.parent != null && v.context === act)) return
        (v?.parent as? ViewGroup)?.removeView(v)
        val d = act.resources.displayMetrics.density
        fun txt(s: String, sp: Float, c: Int) = TextView(act).apply { text = s; textSize = sp; setTextColor(c); gravity = Gravity.CENTER; setPadding((24 * d).toInt(), (6 * d).toInt(), (24 * d).toInt(), 0) }
        val caja = LinearLayout(act).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setBackgroundColor(0xFF000000.toInt()); isClickable = true
            if (MsgNotifier.get(act).suenaAlguna()) { addView(txt(quien, 28f, 0xFFFFFFFF.toInt())); addView(txt(que, 15f, 0xD1FFFFFF.toInt())) }
        }
        act.addContentView(caja, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        tapa = WeakReference(caja)
        if (visible()) mira(act)
    }
}
