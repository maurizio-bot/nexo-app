package com.nexo.ble

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.io.File

// F-109, parte 2: actualizar desde un teléfono cercano, la parte nativa. La página pide y muestra; aquí se decide. Aún no la llama nadie (parte 3).
// En la app de tienda todo contesta «tienda» sin mirar lo que diga la página.

internal object UpdCercaVivo {
    // Fuera del plugin: si la pantalla se rehace, lo pedido sigue valiendo
    val pedidos = UpdPedidos()
    val cifrando = java.util.concurrent.atomic.AtomicBoolean(false)
    fun ahora() = SystemClock.elapsedRealtime()   // no lo mueve cambiar la hora del teléfono
}

private fun NexoBlePlugin.updCercaDir() = File(File(context.cacheDir, "nexo_open"), "upd").also { it.mkdirs() }

/** Motivo por el que no se abre canal para una actualización (null = se abre, o no es una actualización). Lo miran los tres caminos. */
internal fun NexoBlePlugin.updCercaNoCanal(from: String, id: String, sha: String?): String? {
    if (!UpdPedidos.esId(id)) return null
    val no = if (!UpdCerca.permitida(context.packageName)) "tienda" else UpdCercaVivo.pedidos.rechazoCanal(from, id, sha, UpdCercaVivo.ahora())
    if (no != null) remLog("WARN", "UPDATE", "Actualización de otro teléfono rechazada: $no")
    return no
}
/** Lo más que ese canal puede escribir en disco. */
internal fun bigTope(id: String): Long = UpdCercaVivo.pedidos.tope(id, UpdCercaVivo.ahora())

/** Mientras llega: si ya no la quiero (cancelada, caducada o pedida a otro), se corta. */
internal fun updCercaCorta(id: String) {
    if (UpdPedidos.esId(id) && UpdCercaVivo.pedidos.actual(UpdCercaVivo.ahora())?.id != id) throw UpdError("cancelada")
}
/** Lo recibido entero pasa a su nombre final (BigFile.instalar); una actualización que ya no se quiere, no: se borra. */
internal fun NexoBlePlugin.bigInstalar(from: String, id: String) {
    try { updCercaCorta(id) } catch (e: UpdError) { BigFile.recvFile(bigDir(), from, id).delete(); throw e }
    BigFile.instalar(bigDir(), from, id)
}

internal fun NexoBlePlugin.updCercaBarrer() {
    try { UpdCaja.barrer(updCercaDir(), bigDir(), UpdCercaLee.aqui(context).version) } catch (e: Exception) { remLog("WARN", "UPDATE", "Limpieza de actualizaciones: ${e.message}") }
}

internal fun NexoBlePlugin.updCercaImpl(call: PluginCall) {
    val no = { motivo: String -> call.resolve(JSObject().put("ok", false).put("reason", motivo)) }
    if (!UpdCerca.permitida(context.packageName)) { no("tienda"); return }
    val de = BigFile.safeId(call.getString("from") ?: ""); val id = BigFile.safeId(call.getString("id") ?: "")
    val v = UpdCercaVivo
    when (call.getString("mode")) {
        // ¿puedo pasar la mía?, ¿hay una lista para instalar?
        "estado" -> Thread {
            updCercaBarrer()
            val apk = UpdCercaLee.instaladaParaPasar(context)
            call.resolve(JSObject().put("ok", true).put("puedoPasar", apk != null).put("size", apk?.length() ?: 0L)
                .put("lista", UpdCaja.versionLista(updCercaDir()) ?: 0L).put("pedida", v.pedidos.actual(v.ahora())?.id ?: ""))
        }.start()
        // quien recibe: 1) pide a un contacto, 2) apunta lo que contestó, 3) abre lo que llegó, 4) instala
        "pedir" -> { if (de.isEmpty()) no("contacto") else { Thread { updCercaBarrer() }.start(); call.resolve(JSObject().put("ok", true).put("id", v.pedidos.pedir(de, v.ahora()))) } }
        "oferta" -> {
            val size = (call.getDouble("size") ?: 0.0).toLong()
            val primera = v.pedidos.vigente(de, id, v.ahora())?.sha == null   // repetida: el sitio ya se miró, y parte ya puede estar bajada
            if (!v.pedidos.oferta(de, id, size, call.getString("sha") ?: "", v.ahora())) no("no_pedida")
            else if (primera && !UpdCaja.cabe(size, context.filesDir.usableSpace)) { v.pedidos.quitar(id); no("espacio") }
            else call.resolve(JSObject().put("ok", true))
        }
        "recibida" -> {
            val key = try { BigFile.key(call.getString("key") ?: "") } catch (e: Exception) {
                if (v.pedidos.tomar(de, id, v.ahora()) != null) { v.pedidos.quitar(id); BigFile.encFile(bigDir(), id).delete() }   // no se podrá abrir nunca: fuera
                no("clave"); return
            }
            Thread {
                val p = v.pedidos.tomar(de, id, v.ahora())
                if (p == null) { if (UpdPedidos.esId(id) && !v.pedidos.sigue(id)) BigFile.encFile(bigDir(), id).delete(); no("no_pedida"); return@Thread }
                try {
                    val apk = UpdCaja.abrir(p, BigFile.encFile(bigDir(), id), key, updCercaDir(), { UpdCercaLee.rechazo(context, it) }, { UpdCercaLee.archivo(context, it)?.version }, { v.pedidos.sigue(id) })
                    val version = UpdCaja.versionLista(updCercaDir()) ?: 0L
                    remLog("INFO", "UPDATE", "Actualización $version recibida de otro teléfono (${apk.length()} bytes): lista para instalar")
                    call.resolve(JSObject().put("ok", true).put("version", version))
                } catch (e: UpdError) {
                    remLog("WARN", "UPDATE", "La actualización de otro teléfono no vale (${e.motivo}): borrada"); no(e.motivo)
                } finally { v.pedidos.quitar(id) }
            }.start()
        }
        "instalar" -> Thread { updCercaInstalar(call, no) }.start()
        // quien la tiene, después de que su dueño diga que sí
        "preparar" -> {
            if (!UpdPedidos.esId(id) || id != call.getString("id")) { no("id"); return }
            if (!v.cifrando.compareAndSet(false, true)) { no("ocupado"); return }
            Thread {
                try {
                    updCercaBarrer()
                    val apk = UpdCercaLee.instaladaParaPasar(context) ?: throw UpdError("no_se_puede_pasar")
                    val enc = BigFile.encFile(bigDir(), id)
                    if (enc.exists()) throw UpdError("ya_existe")
                    if (context.filesDir.usableSpace < BigFile.encLen(apk.length()) + (32L shl 20)) throw UpdError("espacio")
                    val key = ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }
                    val h = UpdCaja.cifrar(apk, enc, key, id)
                    call.resolve(JSObject().put("ok", true).put("key", BigFile.hex(key)).put("sha", h.sha).put("size", h.size).put("enc", enc.length()))
                } catch (e: UpdError) { remLog("WARN", "UPDATE", "No se pudo preparar la actualización para otro teléfono: ${e.motivo}"); no(e.motivo) }
                catch (e: Exception) { remLog("WARN", "UPDATE", "No se pudo preparar la actualización para otro teléfono: ${e.message}"); no("cifrar") }
                finally { v.cifrando.set(false) }
            }.start()
        }
        // cualquiera de los dos: se olvida y se borra lo de ese id
        "quitar" -> {
            if (!UpdPedidos.esId(id)) { no("id"); return }
            v.pedidos.quitar(id)
            BigFile.encFile(bigDir(), id).delete()
            if (de.isNotEmpty()) { val r = BigFile.recvFile(bigDir(), de, id); val part = File(r.path + ".part"); r.delete(); part.delete(); BigFile.okFile(part).delete() }
            call.resolve(JSObject().put("ok", true))
        }
        else -> no("modo")
    }
}

private fun NexoBlePlugin.updCercaInstalar(call: PluginCall, no: (String) -> Unit) {
    val apk = UpdCaja.versionLista(updCercaDir())?.let { UpdCaja.lista(updCercaDir(), it) }
    if (apk == null) { no("missing"); return }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
        mainHandler.post {
            try { activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (e: Exception) {}
            no("install_permission")
        }
        return
    }
    // Se comprueba otra vez justo antes de abrir el instalador
    val mal = synchronized(UpdCaja.candado) { UpdCercaLee.rechazo(context, apk)?.also { apk.delete() } }
    if (mal != null) { remLog("WARN", "UPDATE", "La actualización de otro teléfono no vale ($mal): borrada"); no(mal); return }
    mainHandler.post {
        try { launchView(apk, "application/vnd.android.package-archive"); call.resolve(JSObject().put("ok", true)) }
        catch (e: ActivityNotFoundException) { no("no_app") }
        catch (e: Exception) { no("launch") }
    }
}
