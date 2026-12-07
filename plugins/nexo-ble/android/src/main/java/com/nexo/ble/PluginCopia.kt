package com.nexo.ble

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.google.android.gms.auth.blockstore.Blockstore
import com.google.android.gms.auth.blockstore.BlockstoreClient
import com.google.android.gms.auth.blockstore.DeleteBytesRequest
import com.google.android.gms.auth.blockstore.RetrieveBytesRequest
import com.google.android.gms.auth.blockstore.StoreBytesData
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.nexo.ble.NexoBlePlugin.Companion.TAG
import java.io.File

// Fénix fase 3 (06-12; docs/FENIX.md §Fase 3, puntos 2 y 3): la COPIA DE LA CUENTA. El cifrado lo hace la app (WebCrypto,
// src/fenix/copia_cripto.js); aquí solo se guarda y se lee lo que ya viene cifrado.
//  - Copia del teléfono (dueño 07-12: interruptor en Ajustes y lugar AUTOMÁTICO, sin que el usuario elija carpeta), copiaGuardar:
//      · Android 10+: MediaStore en Documentos/Nexbeat/Nexbeat-cuenta.nexbeat, sin permisos (el archivo es de esta instalación y se
//        reescribe solo). Tras reinstalar, el de la instalación anterior ya no es nuestro y no se puede reescribir: se crea uno nuevo
//        (Android lo llama «Nexbeat-cuenta (1).nexbeat») y se sigue.
//      · Android 8–9: archivo directo en Documentos/Nexbeat con el permiso de almacenamiento (un «Permitir», sin elegir carpeta). Si lo
//        niega, ÚLTIMO RECURSO: el selector de Android (SAF ACTION_CREATE_DOCUMENT) con permiso persistente, solo ahí.
//    Para recuperar, ACTION_OPEN_DOCUMENT sugerido en Documentos/Nexbeat (un toque; tras reinstalar es lo que deja leer el archivo de la
//    instalación anterior). allowBackup sigue en false.
//  - Google Block Store (solo con servicios de Google; límite de Google: 16 entradas de 4 KB): nube SOLO si va cifrada de extremo a
//    extremo con el bloqueo de pantalla (isEndToEndEncryptionAvailable); si no, solo en este teléfono. Sin Google: { disponible: false }.

private const val COPIA_MAX = 2_000_000
private const val BS_ENTRADA_MAX = 4096
private const val BS_PREFIJO = "nexbeat_"
private const val CARPETA = "Nexbeat"
private const val PERM_RW = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION

private fun carpetaSugerida(): Uri? = try {
    DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents/$CARPETA")
} catch (e: Exception) { null }

private fun Intent.sugerirCarpeta(): Intent {
    if (Build.VERSION.SDK_INT >= 26) carpetaSugerida()?.let { putExtra(DocumentsContract.EXTRA_INITIAL_URI, it) }
    return this
}

private fun nombreSeguro(n: String?): String = (n ?: "Nexbeat-cuenta.nexbeat").replace(Regex("[^A-Za-z0-9._-]"), "_").take(60)

/** null si se escribió; si no, el motivo ("perdido: …" = sin permiso, el archivo ya no existe o ya no es de esta instalación). */
private fun NexoBlePlugin.copiaEscribe(uri: Uri, texto: String): String? {
    return try {
        if (uri.scheme == "file") { File(uri.path ?: return "perdido: sin ruta").writeBytes(texto.toByteArray(Charsets.UTF_8)); return null }
        val cr = context.contentResolver
        val os = try { cr.openOutputStream(uri, "wt") } catch (e: IllegalArgumentException) { cr.openOutputStream(uri, "rwt") }
        if (os == null) return "perdido: no se pudo abrir"
        os.use { it.write(texto.toByteArray(Charsets.UTF_8)) }
        null
    } catch (e: SecurityException) { "perdido: ${e.message}" }   // también RecoverableSecurityException (archivo de otra instalación)
    catch (e: java.io.FileNotFoundException) { "perdido: ${e.message}" }
    catch (e: Exception) { e.message ?: "error" }
}

private fun NexoBlePlugin.copiaLee(uri: Uri): String {
    val ins = context.contentResolver.openInputStream(uri) ?: throw java.io.FileNotFoundException("no se pudo abrir")
    ins.use {
        val bytes = it.readBytes()
        if (bytes.size > COPIA_MAX) throw IllegalStateException("archivo demasiado grande")
        return String(bytes, Charsets.UTF_8)
    }
}

/** Android 10+: archivo NUEVO en Documentos/Nexbeat con MediaStore (sin permisos). → (uri, null) | (null, motivo) */
private fun NexoBlePlugin.copiaNuevaMediaStore(nombre: String, texto: String): Pair<Uri?, String?> {
    val cr = context.contentResolver
    return try {
        val v = ContentValues()
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, nombre)
        v.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream")
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOCUMENTS + "/" + CARPETA + "/")
        v.put(MediaStore.MediaColumns.IS_PENDING, 1)
        val uri = cr.insert(MediaStore.Files.getContentUri("external"), v) ?: return Pair(null, "MediaStore no creó el archivo")
        val err = copiaEscribe(uri, texto)
        if (err != null) { try { cr.delete(uri, null, null) } catch (e: Exception) {}; return Pair(null, err) }
        val fin = ContentValues(); fin.put(MediaStore.MediaColumns.IS_PENDING, 0)
        cr.update(uri, fin, null, null)
        Pair(uri, null)
    } catch (e: Exception) { Pair(null, e.message ?: "MediaStore falló") }
}

/** Android 8–9: archivo directo en Documentos/Nexbeat (necesita el permiso de almacenamiento). */
@Suppress("DEPRECATION")
private fun copiaNuevaArchivo(nombre: String, texto: String): Pair<Uri?, String?> = try {
    val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), CARPETA)
    if (!dir.isDirectory && !dir.mkdirs()) Pair(null, "no se pudo crear Documentos/$CARPETA")
    else { val f = File(dir, nombre); f.writeBytes(texto.toByteArray(Charsets.UTF_8)); Pair(Uri.fromFile(f), null) }
} catch (e: Exception) { Pair(null, e.message ?: "no se pudo escribir") }

private fun NexoBlePlugin.permisoAlmacen(): Boolean =
    Build.VERSION.SDK_INT >= 29 || context.checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED

private fun NexoBlePlugin.copiaResuelveNueva(call: PluginCall, r: Pair<Uri?, String?>, como: String) {
    val uri = r.first; val err = r.second
    remLog(if (uri != null) "INFO" else "WARN", "COPIA", if (uri != null) "Copia de la cuenta creada en Documentos/$CARPETA ($como)" else "No se pudo crear la copia ($como): $err")
    if (uri != null) call.resolve(JSObject().put("ok", true).put("uri", uri.toString()).put("nuevo", true))
    else call.resolve(JSObject().put("ok", false).put("perdido", true).put("error", err))
}

/**
 * copiaGuardar({ nombre, contenido, uri?, pedir? }): guarda la copia SIN que el usuario elija carpeta.
 * Con uri, la reescribe; si ya no se puede (borrada, de otra instalación, sin permiso), crea una nueva en Documentos/Nexbeat.
 * → { ok, uri, nuevo } | { ok: false, perdido, error } | { cancelado } (solo Android 8–9 con el selector de último recurso).
 * pedir = true solo cuando el usuario enciende el interruptor: en Android 8–9 se puede pedir el permiso (y, si lo niega, el selector).
 */
internal fun NexoBlePlugin.copiaGuardarImpl(call: PluginCall) {
    val contenido = call.getString("contenido")
    if (contenido.isNullOrEmpty() || contenido.length > COPIA_MAX) { call.reject("contenido vacío o demasiado grande"); return }
    val nombre = nombreSeguro(call.getString("nombre"))
    val u = call.getString("uri")
    val pedir = call.getBoolean("pedir", false) == true
    Thread {
        if (!u.isNullOrEmpty()) {
            val err = copiaEscribe(Uri.parse(u), contenido)
            if (err == null) { call.resolve(JSObject().put("ok", true).put("uri", u).put("nuevo", false)); return@Thread }
            if (!err.startsWith("perdido")) { call.resolve(JSObject().put("ok", false).put("error", err)); return@Thread }
            remLog("INFO", "COPIA", "La copia anterior ya no se puede reescribir ($err): creo una nueva")
        }
        when {
            Build.VERSION.SDK_INT >= 29 -> copiaResuelveNueva(call, copiaNuevaMediaStore(nombre, contenido), "MediaStore")
            permisoAlmacen() -> copiaResuelveNueva(call, copiaNuevaArchivo(nombre, contenido), "archivo")
            !pedir -> call.resolve(JSObject().put("ok", false).put("perdido", true).put("error", "sin permiso de almacenamiento"))
            else -> {
                val act = activity
                if (act == null) call.resolve(JSObject().put("ok", false).put("error", "sin pantalla"))
                else act.runOnUiThread { copiaPedirAlmacen(call) }
            }
        }
    }.start()
}
/** Android 8–9: respuesta al permiso de almacenamiento. Concedido → archivo en Documentos/Nexbeat; negado → selector (último recurso). */
internal fun NexoBlePlugin.copiaPermisoImpl(call: PluginCall) {
    val contenido = call.getString("contenido") ?: ""
    val nombre = nombreSeguro(call.getString("nombre"))
    if (permisoAlmacen()) { Thread { copiaResuelveNueva(call, copiaNuevaArchivo(nombre, contenido), "archivo") }.start(); return }
    // ÚLTIMO RECURSO (solo Android 8–9 y solo si negó el permiso): el usuario elige dónde con el selector, sugerido en Documentos/Nexbeat
    val i = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream")
        .putExtra(Intent.EXTRA_TITLE, nombre).sugerirCarpeta()
    try { startActivityForResult(call, i, "copiaCreada") } catch (e: Exception) { call.resolve(JSObject().put("cancelado", true).put("error", e.message ?: "sin selector")) }
}
internal fun NexoBlePlugin.copiaCreadaImpl(call: PluginCall?, result: ActivityResult) {
    if (call == null) return
    val uri = result.data?.data
    if (result.resultCode != Activity.RESULT_OK || uri == null) { call.resolve(JSObject().put("cancelado", true)); return }
    try { context.contentResolver.takePersistableUriPermission(uri, PERM_RW) } catch (e: Exception) { Log.w(TAG, "Copia: sin permiso persistente: ${e.message}") }
    val contenido = call.getString("contenido") ?: ""
    Thread {
        val err = copiaEscribe(uri, contenido)
        remLog(if (err == null) "INFO" else "WARN", "COPIA", if (err == null) "Copia de la cuenta creada con el selector (${contenido.length} B)" else "Copia creada pero no escrita: $err")
        if (err == null) call.resolve(JSObject().put("ok", true).put("uri", uri.toString()).put("nuevo", true))
        else call.resolve(JSObject().put("ok", false).put("error", err))
    }.start()
}

/** copiaBorrar({ uri }): al apagar el interruptor se borra el archivo → { ok } | { ok: false, error } */
internal fun NexoBlePlugin.copiaBorrarImpl(call: PluginCall) {
    val u = call.getString("uri")
    if (u.isNullOrEmpty()) { call.resolve(JSObject().put("ok", true)); return }
    Thread {
        val uri = Uri.parse(u)
        val err: String? = try {
            when {
                uri.scheme == "file" -> { val f = File(uri.path ?: ""); if (!f.exists() || f.delete()) null else "no se pudo borrar" }
                DocumentsContract.isDocumentUri(context, uri) -> if (DocumentsContract.deleteDocument(context.contentResolver, uri)) null else "no se pudo borrar"
                else -> { context.contentResolver.delete(uri, null, null); null }   // MediaStore: 0 filas = ya no estaba
            }
        } catch (e: java.io.FileNotFoundException) { null } catch (e: Exception) { e.message ?: "no se pudo borrar" }
        remLog(if (err == null) "INFO" else "WARN", "COPIA", if (err == null) "Copia de la cuenta borrada (interruptor apagado)" else "Interruptor apagado, pero la copia no se pudo borrar: $err")
        call.resolve(JSObject().put("ok", err == null).put("error", err))
    }.start()
}

/** copiaLeer({ uri }): { ok, contenido } | { ok: false, perdido } */
internal fun NexoBlePlugin.copiaLeerImpl(call: PluginCall) {
    val u = call.getString("uri")
    if (u.isNullOrEmpty()) { call.reject("falta uri"); return }
    Thread {
        try { call.resolve(JSObject().put("ok", true).put("contenido", copiaLee(Uri.parse(u)))) }
        catch (e: SecurityException) { call.resolve(JSObject().put("ok", false).put("perdido", true).put("error", e.message)) }
        catch (e: java.io.FileNotFoundException) { call.resolve(JSObject().put("ok", false).put("perdido", true).put("error", e.message)) }
        catch (e: Exception) { call.resolve(JSObject().put("ok", false).put("error", e.message)) }
    }.start()
}

/** copiaAbrir(): selector «Abrir» (un toque) → { uri, contenido, escribible } | { cancelado } */
internal fun NexoBlePlugin.copiaAbrirImpl(call: PluginCall) {
    val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
        .addFlags(PERM_RW or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION).sugerirCarpeta()
    try { startActivityForResult(call, i, "copiaAbierta") } catch (e: Exception) { call.resolve(JSObject().put("cancelado", true).put("error", e.message ?: "sin selector")) }
}
internal fun NexoBlePlugin.copiaAbiertaImpl(call: PluginCall?, result: ActivityResult) {
    if (call == null) return
    val uri = result.data?.data
    if (result.resultCode != Activity.RESULT_OK || uri == null) { call.resolve(JSObject().put("cancelado", true)); return }
    // la misma copia sigue siendo la del teléfono tras recuperar: permiso persistente de lectura y escritura (si el proveedor lo da)
    var escribible = true
    try { context.contentResolver.takePersistableUriPermission(uri, PERM_RW) } catch (e: Exception) {
        escribible = false
        try { context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (e2: Exception) {}
    }
    Thread {
        try { call.resolve(JSObject().put("uri", uri.toString()).put("contenido", copiaLee(uri)).put("escribible", escribible)) }
        catch (e: Exception) { call.resolve(JSObject().put("cancelado", true).put("error", e.message ?: "no se pudo leer")) }
    }.start()
}

// ── Google Block Store ─────────────────────────────────────────────────────────────────────────────────────────────────────────
private fun NexoBlePlugin.bsCliente(): BlockstoreClient? = try {
    val ctx = context
    if (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx) != ConnectionResult.SUCCESS) null else Blockstore.getClient(ctx)
} catch (e: Throwable) { null }

/** bsLeer(): { disponible, entradas: { nexbeat_…: base64 } } (sin Google: { disponible: false }) */
internal fun NexoBlePlugin.bsLeerImpl(call: PluginCall) {
    val c = bsCliente() ?: run { call.resolve(JSObject().put("disponible", false).put("error", "sin servicios de Google")); return }
    try {
        c.retrieveBytes(RetrieveBytesRequest.Builder().setRetrieveAll(true).build()).addOnCompleteListener { t ->
            if (!t.isSuccessful) { call.resolve(JSObject().put("disponible", false).put("error", t.exception?.message ?: "Block Store no contestó")); return@addOnCompleteListener }
            val out = JSObject()
            try { t.result?.blockstoreDataMap?.forEach { (k, v) -> if (k.startsWith(BS_PREFIJO)) out.put(k, Base64.encodeToString(v.bytes, Base64.NO_WRAP)) } } catch (e: Exception) {}
            call.resolve(JSObject().put("disponible", true).put("entradas", out))
        }
    } catch (e: Throwable) { call.resolve(JSObject().put("disponible", false).put("error", e.message ?: "Block Store no disponible")) }
}

/** bsGuardar({ entradas: { nombre: base64 }, borrar: [nombres] }): { ok, nube, guardadas } */
internal fun NexoBlePlugin.bsGuardarImpl(call: PluginCall) {
    val c = bsCliente() ?: run { call.resolve(JSObject().put("ok", false).put("disponible", false)); return }
    val ent = call.getObject("entradas") ?: run { call.reject("faltan entradas"); return }
    val lista = ArrayList<Pair<String, ByteArray>>()
    try {
        val it = ent.keys()
        while (it.hasNext()) {
            val k = it.next()
            if (!k.startsWith(BS_PREFIJO) || k.length > 40) continue
            val b = Base64.decode(ent.getString(k), Base64.DEFAULT)
            if (b.size > BS_ENTRADA_MAX) { call.reject("entrada $k de ${b.size} B (máx. $BS_ENTRADA_MAX)"); return }
            lista.add(Pair(k, b))
        }
    } catch (e: Exception) { call.reject("entradas mal formadas: ${e.message}"); return }
    val borrar = try { call.getArray("borrar")?.toList<String>()?.filter { it.startsWith(BS_PREFIJO) } ?: emptyList() } catch (e: Exception) { emptyList() }
    try {
        c.isEndToEndEncryptionAvailable().addOnCompleteListener { e2e ->
            val nube = e2e.isSuccessful && e2e.result == true
            fun fin(ok: Boolean, err: String?) {
                remLog(if (ok) "INFO" else "WARN", "COPIA", if (ok) "Block Store: ${lista.size} entradas" + (if (nube) " (nube cifrada de extremo a extremo)" else " (solo este teléfono)") else "Block Store no guardó: $err")
                call.resolve(JSObject().put("ok", ok).put("nube", nube).put("guardadas", lista.size).put("error", err))
            }
            fun siguiente(i: Int) {
                if (i >= lista.size) {
                    if (borrar.isEmpty()) { fin(true, null); return }
                    c.deleteBytes(DeleteBytesRequest.Builder().setKeys(borrar).build()).addOnCompleteListener { fin(true, null) }
                    return
                }
                val req = StoreBytesData.Builder().setKey(lista[i].first).setBytes(lista[i].second).setShouldBackupToCloud(nube).build()
                c.storeBytes(req).addOnCompleteListener { s -> if (s.isSuccessful) siguiente(i + 1) else fin(false, s.exception?.message ?: "storeBytes falló") }
            }
            siguiente(0)
        }
    } catch (e: Throwable) { call.resolve(JSObject().put("ok", false).put("error", e.message ?: "Block Store no disponible")) }
}

/** bsBorrar(): «Crear cuenta» sobre restos de otra cuenta (punto 6): se borra lo nuestro de Block Store */
internal fun NexoBlePlugin.bsBorrarImpl(call: PluginCall) {
    val c = bsCliente() ?: run { call.resolve(JSObject().put("ok", false).put("disponible", false)); return }
    try {
        c.deleteBytes(DeleteBytesRequest.Builder().setDeleteAll(true).build()).addOnCompleteListener { t ->
            remLog("INFO", "COPIA", "Block Store: restos de otra cuenta borrados (" + (if (t.isSuccessful) "hecho" else "falló") + ")")
            call.resolve(JSObject().put("ok", t.isSuccessful))
        }
    } catch (e: Throwable) { call.resolve(JSObject().put("ok", false).put("error", e.message)) }
}
