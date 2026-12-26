package com.nexo.ble

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod

// APK DE PRUEBAS (GitHub, assembleDebug): lo que solo lleva ella. La de tienda (bundleRelease) compila src/release/…/PluginActualizador.kt,
// que tiene lo mismo VACÍO: ni actualizador ni instalar paquetes (Google Play no lo admite). Lo que main use de aquí tiene que estar en los dos.
// Capacitor busca los @PluginMethod también en la clase madre (PluginHandle.getMethods).
abstract class PluginActualizador : Plugin() {
    private val yo get() = this as NexoBlePlugin
    @PluginMethod fun updateCheck(call: PluginCall) = yo.updateCheckImpl(call)
    @PluginMethod fun updateNotify(call: PluginCall) = yo.updateNotifyImpl(call)
    @PluginMethod fun updateNotifyCancel(call: PluginCall) { MsgNotifier.get(context).cancelUpdate(); call.resolve() }
    @PluginMethod fun updateInstall(call: PluginCall) = yo.updateInstallImpl(call)
}

private const val EXTRA_UPDATE_INSTALL = "nexo_update_install"
private const val UPDATE_NOTIF_ID = 3997
private const val TAG = "NexoMsgNotifier"

/** Botón «Actualizar» del aviso de versión nueva (el testigo ya está comprobado): la app baja e instala. */
internal fun NexoBlePlugin.toqueActualizar(intent: Intent) {
    if (!intent.hasExtra(EXTRA_UPDATE_INSTALL)) return
    val ub = intent.getIntExtra(EXTRA_UPDATE_INSTALL, 0)
    MsgNotifier.get(activity.applicationContext).cancelUpdate()
    notifyListeners("onUpdateAction", JSObject().put("install", true).put("build", ub), true)
    intent.removeExtra(EXTRA_UPDATE_INSTALL)
}

/** Abrir una APK recibida: true = no se abre todavía (la llamada ya está contestada). Android pide permitir a NEXO instalar apps, una vez. */
internal fun NexoBlePlugin.frenaApk(call: PluginCall): Boolean {
    if (call.getBoolean("store", false) == true) { call.resolve(JSObject().put("opened", false).put("reason", "store_apk")); return true }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()) return false
    activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    call.resolve(JSObject().put("opened", false).put("reason", "install_permission"))
    return true
}

// Aviso de actualización disponible: tocarlo abre NEXO; «Actualizar» abre NEXO e inicia la descarga + instalador (el sistema pide
// su confirmación; Android no deja instalar sin ese toque). Un solo aviso (id fijo): si llega otro número, sustituye al anterior.
internal fun MsgNotifier.updateAvailable(build: Int, sizeBytes: Long, notes: String = "") {
    val nm = NotificationManagerCompat.from(ctx)
    if (!nm.areNotificationsEnabled()) { Log.w(TAG, "Notificaciones desactivadas: sin aviso de actualización"); return }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val ch = NotificationChannel(MsgNotifier.UPDATE_CHANNEL_ID, NativeLang.t(ctx, "ch_updates"), NotificationManager.IMPORTANCE_DEFAULT)
        ch.description = NativeLang.t(ctx, "ch_updates_desc")
        ctx.getSystemService(NotificationManager::class.java)?.createNotificationChannel(ch)
    }
    val launch = MsgNotifier.notifLaunchIntent(ctx) ?: return
    val fl = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    val pf = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val openPi = PendingIntent.getActivity(ctx, 3996, Intent(launch).addFlags(fl), pf)
    val installPi = PendingIntent.getActivity(ctx, 3995, Intent(launch).putExtra(EXTRA_UPDATE_INSTALL, build).putExtra(MsgNotifier.EXTRA_CALL_TOKEN, MsgNotifier.callIntentToken).addFlags(fl), pf)
    val mb = if (sizeBytes > 0) " (" + maxOf(1L, sizeBytes / 1048576L) + " MB)" else ""
    val b = NotificationCompat.Builder(ctx, MsgNotifier.UPDATE_CHANNEL_ID)
        .setSmallIcon(MsgNotifier.msgIcon(ctx))
        .setContentTitle(NativeLang.t(ctx, "upd_title", "b" to build))
        .setContentText(NativeLang.t(ctx, "upd_text", "mb" to mb))
        .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
        // 3107 (dueño 15-11: «donde está el botón de actualizar, lo que se tocó y lo que se actualizó»): al desplegar el aviso, las
        // novedades de esa versión (ya en el idioma de la app; las manda la parte web, recortadas)
        .apply { val nt = notes.trim().take(1500); if (nt.isNotEmpty()) setStyle(NotificationCompat.BigTextStyle().bigText(NativeLang.t(ctx, "upd_text", "mb" to mb) + "\n\n$nt")) }
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .setAutoCancel(true)
        .setOnlyAlertOnce(true)
        .setContentIntent(openPi)
        .addAction(0, NativeLang.t(ctx, "upd_action"), installPi)
    try { nm.notify(UPDATE_NOTIF_ID, b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones") }
}

// 3008 (dueño 11-11): la actualización YA ESTÁ BAJADA en el teléfono. El único botón es «Instalar» (abre NEXO y el instalador del
// sistema con lo ya bajado, sin volver a descargar). Mismo id que el aviso de «versión nueva»: lo sustituye.
internal fun MsgNotifier.updateReady(build: Int) {
    val nm = NotificationManagerCompat.from(ctx)
    if (!nm.areNotificationsEnabled()) { Log.w(TAG, "Notificaciones desactivadas: sin aviso de actualización bajada"); return }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val ch = NotificationChannel(MsgNotifier.UPDATE_CHANNEL_ID, NativeLang.t(ctx, "ch_updates"), NotificationManager.IMPORTANCE_DEFAULT)
        ch.description = NativeLang.t(ctx, "ch_updates_desc")
        ctx.getSystemService(NotificationManager::class.java)?.createNotificationChannel(ch)
    }
    val launch = MsgNotifier.notifLaunchIntent(ctx) ?: return
    val fl = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    val pf = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val installPi = PendingIntent.getActivity(ctx, 3995, Intent(launch).putExtra(EXTRA_UPDATE_INSTALL, build).putExtra(MsgNotifier.EXTRA_CALL_TOKEN, MsgNotifier.callIntentToken).addFlags(fl), pf)
    val b = NotificationCompat.Builder(ctx, MsgNotifier.UPDATE_CHANNEL_ID)
        .setSmallIcon(MsgNotifier.msgIcon(ctx))
        .setContentTitle(NativeLang.t(ctx, "upd_ready_title", "b" to build))
        .setContentText(NativeLang.t(ctx, "upd_ready_text"))
        .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .setAutoCancel(true)
        .setContentIntent(installPi)
        .addAction(0, NativeLang.t(ctx, "upd_install"), installPi)
    try { nm.notify(UPDATE_NOTIF_ID, b.build()) } catch (e: SecurityException) { Log.w(TAG, "Sin permiso de notificaciones") }
}

internal fun MsgNotifier.cancelUpdate() { try { NotificationManagerCompat.from(ctx).cancel(UPDATE_NOTIF_ID) } catch (e: Exception) { } }
