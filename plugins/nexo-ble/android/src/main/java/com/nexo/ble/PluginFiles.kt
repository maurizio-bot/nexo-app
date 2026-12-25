package com.nexo.ble

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.Settings
import android.util.Base64
import android.content.ContentValues
import android.media.MediaScannerConnection
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream

// Archivos recibidos (abrir, galería, miniatura de PDF) y archivos grandes (BigFile, red local y L2CAP).
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

// ===== Archivos recibidos: abrir con otra app y miniatura de PDF =====

// Nombre seguro para un archivo en la caché (llega del otro teléfono). I-S1/T-A1: la regla vive en OpenType (sin control ni
// RTL, tope 80 conservando la extensión), la misma que aplica la interfaz (store_flag.js).
private fun NexoBlePlugin.safeFileName(name: String?): String = OpenType.safeName(name)

// Tipo con el que se abre (OpenType.mimeFor con el MimeTypeMap de Android)
private fun openMime(name: String, claimed: String?): String =
    OpenType.mimeFor(name, claimed) { e -> android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(e) }

// Con la bandera de tienda (store:true, la manda file_card.js) una APK no se abre con el instalador: Google Play no lo admite.
private fun storeRefusesApk(call: PluginCall, mime: String): Boolean {
    if (mime != OpenType.APK || call.getBoolean("store", false) != true) return false
    call.resolve(JSObject().put("opened", false).put("reason", "store_apk"))
    return true
}

internal fun NexoBlePlugin.writeCacheFile(dirName: String, name: String, b64: String): File {
    val dir = File(activity.cacheDir, dirName)
    dir.mkdirs()
    // Los abiertos hace más de un día ya no hacen falta
    val old = System.currentTimeMillis() - 86400000L
    dir.listFiles()?.forEach { if (it.isFile && it.lastModified() < old) it.delete() }
    val file = File(dir, name)
    FileOutputStream(file).use { it.write(Base64.decode(b64, Base64.DEFAULT)) }
    return file
}

// Escribe el archivo en la caché y lo abre con la app que corresponda (lector de PDF, instalador
// de APK…) mediante el FileProvider de la app. Devuelve opened=false con reason si no se puede.
internal fun NexoBlePlugin.openFileImpl(call: PluginCall) {
    val b64 = call.getString("base64") ?: run { call.reject("base64 requerido"); return }
    val name = safeFileName(call.getString("name"))
    // I-S1/T-A1: «es APK» se decide aquí, sobre el nombre ya saneado; un tipo que no cuadra con la extensión (o html/svg) se
    // abre como octet-stream, y un tipo de APK sin «.apk» no llega al instalador.
    val mime = openMime(name, call.getString("mime"))
    if (storeRefusesApk(call, mime)) return
    try {
        val isApk = mime == OpenType.APK
        if (isApk && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.packageManager.canRequestPackageInstalls()) {
            // Android pide permitir a NEXO instalar apps (una sola vez)
            val s = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(s)
            call.resolve(JSObject().put("opened", false).put("reason", "install_permission"))
            return
        }
        val file = writeCacheFile("nexo_open", name, b64)
        launchView(file, OpenType.forContent(mime, fileHead(file))) // 04-12: el contenido real manda
        call.resolve(JSObject().put("opened", true))
    } catch (e: ActivityNotFoundException) {
        call.resolve(JSObject().put("opened", false).put("reason", "no_app"))
    } catch (e: Exception) {
        remLog("WARN", "FILE", "No se pudo abrir el archivo: ${e.message}")
        call.reject("Error abriendo archivo: ${e.message}")
    }
}

// Primeros bytes de un archivo (para OpenType.forContent); vacío si no se puede leer
private fun fileHead(f: File): ByteArray = try {
    f.inputStream().use { s -> val b = ByteArray(512); val n = s.read(b); if (n <= 0) ByteArray(0) else b.copyOf(n) }
} catch (e: Exception) { ByteArray(0) }

internal fun NexoBlePlugin.launchView(file: File, mime: String) {
    val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
    val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, mime)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    activity.startActivity(intent)
    remLog("INFO", "FILE", "Abriendo archivo ($mime, ${file.length()} bytes)")
}

// Ronda 2801 (pedido del dueño #92): guardar una foto/vídeo del chat en la GALERÍA del teléfono.
// API 29+ (lo normal): MediaStore con RELATIVE_PATH e IS_PENDING, sin pedir permiso (almacenamiento acotado).
// API 26-28: carpeta pública clásica + MediaScanner (usa WRITE_EXTERNAL_STORAGE, declarado hasta API 29).
// Devuelve { saved:true } o { saved:false, reason } (nunca lanza; la interfaz muestra un aviso claro).
internal fun NexoBlePlugin.saveToGalleryImpl(call: PluginCall) {
    val b64 = call.getString("base64") ?: run { call.reject("base64 requerido"); return }
    val reqName = safeFileName(call.getString("name"))
    var mime = call.getString("mime") ?: ""
    if (!mime.contains('/')) {
        mime = android.webkit.MimeTypeMap.getSingleton()
            .getMimeTypeFromExtension(reqName.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
    }
    val isVideo = mime.startsWith("video")
    val isImage = mime.startsWith("image")
    val name = if (reqName.contains('.')) reqName
        else reqName + "." + (android.webkit.MimeTypeMap.getSingleton().getExtensionFromMimeType(mime) ?: if (isVideo) "mp4" else "jpg")
    try {
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        val resolver = context.contentResolver
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val collection = when {
                isVideo -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                isImage -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                else -> MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            }
            val relDir = (when {
                isVideo -> Environment.DIRECTORY_MOVIES
                isImage -> Environment.DIRECTORY_PICTURES
                else -> Environment.DIRECTORY_DOWNLOADS
            }) + "/Nexbeat"
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, relDir)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = resolver.insert(collection, values)
                ?: run { call.resolve(JSObject().put("saved", false).put("reason", "no_uri")); return }
            resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: throw java.io.IOException("sin stream")
            val done = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
            resolver.update(uri, done, null, null)
            remLog("INFO", "FILE", "Guardado en galería ($mime, ${bytes.size} bytes)")
            call.resolve(JSObject().put("saved", true))
        } else {
            val baseDir = Environment.getExternalStoragePublicDirectory(when {
                isVideo -> Environment.DIRECTORY_MOVIES
                isImage -> Environment.DIRECTORY_PICTURES
                else -> Environment.DIRECTORY_DOWNLOADS
            })
            val dir = File(baseDir, "Nexbeat").also { it.mkdirs() }
            val outFile = File(dir, name)
            FileOutputStream(outFile).use { it.write(bytes) }
            MediaScannerConnection.scanFile(context, arrayOf(outFile.absolutePath), arrayOf(mime), null)
            remLog("INFO", "FILE", "Guardado en galería (legacy, ${bytes.size} bytes)")
            call.resolve(JSObject().put("saved", true))
        }
    } catch (e: SecurityException) {
        call.resolve(JSObject().put("saved", false).put("reason", "permiso"))
    } catch (e: Exception) {
        remLog("WARN", "FILE", "No se pudo guardar en galería: ${e.message}")
        call.resolve(JSObject().put("saved", false).put("reason", "error"))
    }
}

internal fun NexoBlePlugin.bigDir() = File(context.filesDir, "nexo_big").also { it.mkdirs() }
internal fun NexoBlePlugin.bigProgress(id: String, dir: String): BigNet.Progress {
    var last = 0L
    return BigNet.Progress { b, t ->
        if (dir == "in") updCercaCorta(id)   // F-109: cancelada a mitad → se corta
        val now = System.currentTimeMillis()
        if (now - last >= 400 || b >= t) { last = now; notifyListeners("onBigProgress", JSObject().put("id", id).put("dir", dir).put("bytes", b).put("total", t)) }
    }
}
internal fun NexoBlePlugin.bigDone(id: String, dir: String, error: String?, esperaH: Boolean = false) {
    if (error != null) remLog("WARN", "FILE_IO", "Archivo grande $id ($dir): $error")
    else remLog("INFO", "FILE_IO", "Archivo grande $id ($dir): " + if (esperaH) "todos los registros válidos, falta su h (incompleto)" else "completo")
    notifyListeners("onBigDone", JSObject().put("id", id).put("dir", dir).put("ok", error == null).put("error", error ?: "").put("esperaH", esperaH), true)
}

// ===== F13a-2 tubería (diseño v2 726c372, APR 06:20 + CONF 06:25 n1–n4) =====
// Emisor: el .enc se manda mientras se cifra (BigTail: solo registros enteros ya escritos). Receptor: todo lo de la tubería sale de la
// oferta E2E sellada que pasa la app (BigPipe), nunca de la cabecera en claro; sin h al final queda «incompleto» (.hpend) hasta bigSetH.
internal val bigTails = java.util.concurrent.ConcurrentHashMap<String, BigTail>()
// "emisor|id" → h llegado por la acción E2E 'bh': en disco (BigHs, frío F-7a #2), no solo en memoria
private val bigHLock = Any()
internal fun pipeMark(enc: File) = BigFin.marca(enc)

internal fun bigPipeOf(call: PluginCall, from: String, id: String, recv: File): BigPipe? {
    val p = call.getObject("pipe") ?: return null
    val pipe = BigPipe(BigFile.key(p.getString("key") ?: ""), p.getLong("len"), p.getLong("recs"), p.getString("run") ?: "") { BigHs(recv.parentFile).leer(from, id) }
    val part = File(recv.path + ".part")
    // Otra corrida (el emisor preparó de nuevo): lo que hay no sirve, se dice «tengo 0» para que no reanude encima
    val mismo = try { BigPipe.runFile(part).readText() == pipe.run } catch (e: Exception) { false }
    if (part.exists() && !mismo) BigPipe.borrar(part)
    return pipe
}

/** Tras recibir (trasRecibir) o al llegar el h: con h y .part entero → se instala; sin h → «incompleto» (esperaH); h distinto → borrado. */
internal fun NexoBlePlugin.bigTerminar(from: String, id: String, recv: File, trasRecibir: Boolean): Boolean {
    val part = File(recv.path + ".part"); val hs = BigHs(bigDir())
    val que = synchronized(bigHLock) {
        BigFin.decidir(BigPipe.esperaH(part), hs.leer(from, id), trasRecibir).also {
            if (it == BigFin.Fin.INSTALAR) hs.quitar(from, id)
            if (it == BigFin.Fin.ESPERA_H) bigDone(id, "in", null, esperaH = true) // con el candado: si llega el h ahora, su «completo» va después
        }
    }
    when (que) {
        BigFin.Fin.NADA, BigFin.Fin.ESPERA_H -> return false
        BigFin.Fin.PONER_H -> when (BigPipe.ponerFuera(bigHLock, part, recv, { hs.leer(from, id) }, { hs.quitar(from, id) })) { // F-7c (6): el SHA, sin el candado
            BigPipe.Pone.PUESTO -> {}
            BigPipe.Pone.DISTINTO -> { bigDone(id, "in", "h distinto: borrado"); return false }
            BigPipe.Pone.NADA -> return false
        }
        BigFin.Fin.INSTALAR -> {}
    }
    bigInstalar(from, id); bigDone(id, "in", null)
    return true
}

/**
 * Frío F-7a #3: al servir otra vez un archivo de tubería cuyo `.part` ya está entero esperando su h: si el h vino en la oferta (meta E2E,
 * `sha`) o ya estaba guardado, se pone aquí (se comprueba contra el .part; distinto = borrado) en vez de decir «falta h» para siempre.
 * Devuelve SEGUIR (servir como siempre), FALTA_H, o PONER_H tras lanzar la comprobación en otro hilo (`fin(instalado)` al acabar).
 */
internal fun NexoBlePlugin.bigServirPendiente(from: String, id: String, recv: File, sha: String?, fin: (BigFin.Puesto, String?) -> Unit): BigFin.Servir {
    val hs = BigHs(bigDir()); val h = sha ?: hs.leer(from, id)
    val r = BigFin.alServir(BigPipe.esperaH(File(recv.path + ".part")), h)
    if (r == BigFin.Servir.PONER_H) {
        if (sha != null) synchronized(bigHLock) { hs.poner(from, id, sha) }
        Thread {
            var err: String? = null
            val ok = try { bigTerminar(from, id, recv, false) } catch (e: Exception) { err = e.message ?: "error"; bigDone(id, "in", err); false }
            // F-7c (1): otra oferta a la vez pudo instalarlo ya (aquí no queda nada que poner): se mira el destino antes de decir «h distinto»
            val ex = if (ok || err != null) BigFile.EXISTE_NO else try { BigFile.revisarExistente(bigDir(), id, h) } catch (e: Exception) { BigFile.EXISTE_NO }
            fin(BigFin.trasPoner(ok, err, ex), err)
        }.start()
    }
    return r
}

internal fun NexoBlePlugin.bigSetHImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: ""); val from = BigFile.safeId(call.getString("from") ?: "")
    val h = call.getString("h")?.takeIf { Regex("^[0-9a-fA-F]{64}$").matches(it) }
    if (id.isEmpty() || h == null) { call.reject("id y h requeridos"); return }
    val recv = BigFile.recvFile(bigDir(), from, id)
    val ahora = synchronized(bigHLock) { BigHs(bigDir()).poner(from, id, h); BigPipe.esperaH(File(recv.path + ".part")) }
    call.resolve(JSObject().put("ok", true).put("ahora", ahora))
    if (ahora) Thread { try { bigTerminar(from, id, recv, false) } catch (e: Exception) { bigDone(id, "in", e.message ?: "error") } }.start()
}

// Emisor: la app pasa el archivo a trozos (base64) y aquí se cifra a disco con la clave del archivo
internal fun NexoBlePlugin.bigBeginImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    if (UpdPedidos.esId(id)) { call.reject("id de actualización", "UPD_NO"); return }   // F-109: solo por updCerca
    val key = try { BigFile.key(call.getString("key") ?: "") } catch (e: Exception) { call.reject("clave no válida"); return }
    if (id.isEmpty()) { call.reject("id requerido"); return }
    bigWriters.remove(id)?.abort(); bigTails.remove(id)
    // F13a-2: en tubería el largo del .enc se sabe antes de cifrar (encLen) y va sellado en la oferta; el envío lee solo lo ya escrito
    val size = (call.getDouble("size") ?: -1.0).toLong()
    val tail = if (call.getBoolean("pipe", false) != true) null
        else if (size < 0 || size > BigFile.MAX_BYTES) { call.reject("tamaño requerido", "BIG_SIZE"); return } else BigTail(BigFile.encLen(size))
    val enc = BigFile.encFile(bigDir(), id)
    try { if (tail != null) AtRestStore.replaceSynced(pipeMark(enc)) { it.write(byteArrayOf(1)) } else pipeMark(enc).delete() }
    catch (e: Exception) { call.reject("No se pudo preparar: ${e.message}", "BIG_WRITE"); return }
    if (tail != null) bigTails[id] = tail
    bigWriters[id] = BigWriter(enc, key, id, tail)
    call.resolve(JSObject().put("ok", true).apply { tail?.let { put("len", it.len).put("recs", BigFile.recs(size)) } })
}

internal fun NexoBlePlugin.bigAppendImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    val w = bigWriters[id] ?: run { call.reject("sin preparar", "BIG_NONE"); return }
    try {
        val last = call.getBoolean("last", false) == true
        w.append(Base64.decode(call.getString("data") ?: "", Base64.NO_WRAP), last)
        if (last) { bigWriters.remove(id); bigTails.remove(id); pipeMark(w.file).delete() }
        call.resolve(JSObject().put("bytes", w.plainBytes).put("enc", w.file.length()).apply { w.sha?.let { put("sha", it) } })
    } catch (e: Exception) {
        bigWriters.remove(id); bigTails.remove(id); w.abort()
        call.reject("No se pudo preparar: ${e.message}", "BIG_WRITE")
    }
}

internal fun NexoBlePlugin.bigStatusImpl(call: PluginCall) {
    val f = BigFile.encFile(bigDir(), call.getString("id") ?: "")
    call.resolve(JSObject().put("have", BigFin.tengo(f, bigWriters.containsKey(BigFile.safeId(call.getString("id") ?: "")))).put("bytes", if (f.exists()) f.length() else 0))
}

internal fun NexoBlePlugin.bigDeleteImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    bigWriters.remove(id)?.abort(); bigTails.remove(id)
    BigFile.encFile(bigDir(), id).delete(); pipeMark(BigFile.encFile(bigDir(), id)).delete()
    File(BigFile.encFile(bigDir(), id).path + ".part").delete()   // G: lo de un intento cortado, también
    // S10 CAMBIOS (revisora 05:08, punto 5): lo de un intento cortado ahora lleva el nombre nuevo (emisor+id): se borra también SOLO si llega «from» (sin él no se puede nombrar; hoy ningún JS llama a bigDelete: lo barre BigFile.barrer a 24 h)
    val from = BigFile.safeId(call.getString("from") ?: "")
    if (from.isNotEmpty()) { val rp = File(BigFile.recvFile(bigDir(), from, id).path + ".part"); BigPipe.borrar(rp); BigHs(bigDir()).quitar(from, id); BigFile.recvFile(bigDir(), from, id).delete() }
    BigFile.okFile(File(BigFile.encFile(bigDir(), id).path + ".part")).delete()   // Grande 15 E2: y cuánto de él estaba sincronizado
    call.resolve(JSObject().put("ok", true))
}

// Receptor por el mismo Wi-Fi: abre un puerto para esta transferencia (solo acepta id + token) y devuelve el puerto
// 3341 (diag. 24-11 21:52, 23,5 MB que volvía a empezar 8 veces): un archivo grande por el «mismo Wi-Fi» puede ir por la red del grupo de
// Wi-Fi Direct (192.168.49.x) que se montó para otro envío; al acabar ese envío se desmontaba el grupo y se cortaba el grande. Mientras haya
// uno grande por Wi-Fi local, el grupo no se desmonta (PluginWifiDirect.wdTearDown espera).
internal val BigLanBusy = Ocupados()   // 06-12 (auditoría, hallazgo 19): con aviso al quedar libre (WdDecide.kt)

internal fun NexoBlePlugin.bigServeImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    val token = call.getString("token") ?: ""
    if (id.isEmpty() || token.length < 16) { call.reject("id y token requeridos"); return }
    // S10 (P-29): emisor autenticado (lo pone el JS desde el enlace) y SHA-256 del .enc (de la meta E2E; null = build vieja)
    val from = BigFile.safeId(call.getString("from") ?: ""); val sha = call.getString("sha")?.takeIf { Regex("^[0-9a-fA-F]{64}$").matches(it) }
    // S10 CAMBIOS (revisora 05:08, punto 2): un .enc ya instalado cuya app murió antes de anotar 'got' NO es «ya existe» para siempre: con el
    // SHA del .enc esperado se comprueba; coincide → «ya lo tengo» (bigDone repara 'got' y avisa al emisor); no coincide → no se borra nada (S10 v1) y se rechaza
    updCercaNoCanal(from, id, sha)?.let { call.reject("actualización no pedida: $it", "UPD_NO"); return }   // F-109
    when (BigFile.revisarExistente(bigDir(), id, sha)) {
        BigFile.EXISTE_OK -> { bigDone(id, "in", null); call.resolve(JSObject().put("ya", true).put("have", 0)); return }
        BigFile.EXISTE_SIN_SHA, BigFile.EXISTE_DISTINTO -> { call.reject("ya existe", "BIG_EXISTS"); return }
    }
    val recv = BigFile.recvFile(bigDir(), from, id)
    try { BigFile.barrer(bigDir()) } catch (e: Exception) { }
    val pipe = try { bigPipeOf(call, from, id, recv) } catch (e: Exception) { call.reject("oferta de tubería no válida: ${e.message}", "BIG_PIPE"); return }
    // F13a-2: ya llegaron todos sus registros (válidos) y solo falta el h: no se abre canal; la app dice «falta h» y espera la acción 'bh'
    if (pipe != null) when (bigServirPendiente(from, id, recv, sha) { p, err -> when (p) { BigFin.Puesto.INSTALADO -> call.resolve(JSObject().put("ya", true).put("have", 0)); BigFin.Puesto.SHA -> call.reject("h distinto: borrado", "BIG_SHA"); BigFin.Puesto.ERROR -> call.reject(err ?: "error", "BIG_IO") } }) {
        BigFin.Servir.FALTA_H -> { call.resolve(JSObject().put("falta", "h").put("have", 0)); return }
        BigFin.Servir.PONER_H -> return
        BigFin.Servir.SEGUIR -> {}
    }
    try {
        val server = java.net.ServerSocket(0)
        server.soTimeout = 60000
        call.resolve(JSObject().put("port", server.localPort).put("have", BigFile.partHaveOf(recv)))   // G: para reanudar
        Thread {
            BigLanBusy.empieza()
            try { BigNet.serve(server, id, token, recv, bigTope(id), bigProgress(id, "in"), sha = sha, pipe = pipe)
                  if (pipe != null) bigTerminar(from, id, recv, true) else { bigInstalar(from, id); bigDone(id, "in", null) } }
            catch (e: Exception) { bigDone(id, "in", e.message ?: "error") }
            finally { try { server.close() } catch (e: Exception) {}; BigLanBusy.termina() }
        }.start()
    } catch (e: Exception) { call.reject("Puerto no disponible: ${e.message}", "BIG_SOCKET") }
}

// Emisor por el mismo Wi-Fi: a la dirección del contacto en la conexión Wi-Fi (LanHub) y al puerto que abrió
internal fun NexoBlePlugin.bigSendLanImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    val nx = (call.getString("nx") ?: "").lowercase()
    val port = call.getInt("port") ?: 0
    val token = call.getString("token") ?: ""
    val from = (call.getDouble("from") ?: 0.0).toLong()   // G: lo que el otro ya tiene
    val file = BigFile.encFile(bigDir(), id)
    val addr = lanHub?.address(nx) ?: run { call.reject("Sin Wi-Fi con $nx", "LAN_DOWN"); return }
    if (!file.exists() || port <= 0) { call.reject("Nada que enviar", "BIG_NONE"); return }
    Thread {
        BigLanBusy.empieza()
        val s = java.net.Socket()
        bigOutCancelled.remove(id); bigOutSocks[id] = s
        try {
            val entero = s.use {
                s.connect(java.net.InetSocketAddress(addr, port), 10000)
                s.soTimeout = 60000
                BigNet.send(s, id, token, file, bigProgress(id, "out"), from, bigTails[id])
            }
            bigDone(id, "out", null)
            call.resolve(JSObject().put("ok", true).put("bytes", file.length()).put("esperaH", !entero))   // F13a-2: false = le falta el h
        } catch (e: Exception) {
            val cancelled = bigOutCancelled.remove(id)
            bigDone(id, "out", if (cancelled) "cancelado" else e.message ?: "error")
            call.reject(if (cancelled) "Envío cancelado" else "Envío fallido: ${e.message}", if (cancelled) "BIG_CANCELLED" else "BIG_SEND")
        } finally { bigOutSocks.remove(id, s); BigLanBusy.termina() }
    }.start()
}

// ===== Archivos grandes por Bluetooth L2CAP (ronda 2758, plan del dueño punto 13) =====
// Canal de flujo directo sobre la conexión Bluetooth (Android 10+): sin GATT, sin trozos con confirmación ni
// base64; lo mismo que por el Wi-Fi (BigNet), con un canal L2CAP en vez de un puerto. Más lento que el Wi-Fi.
private fun NexoBlePlugin.l2Adapter(): android.bluetooth.BluetoothAdapter? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
    val ctx = appCtx ?: activity.applicationContext
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !isGranted(ctx, android.Manifest.permission.BLUETOOTH_CONNECT)) return null
    val a = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
    return if (a != null && a.isEnabled) a else null
}

internal fun NexoBlePlugin.l2InfoImpl(call: PluginCall) {
    call.resolve(JSObject().put("ok", l2Adapter() != null).put("sdk", Build.VERSION.SDK_INT).put("payload", true)) // payload (3288): también lo mediano
}

// Receptor: abre un canal L2CAP para esta transferencia (solo acepta id + token) y devuelve su número (PSM)
@android.annotation.SuppressLint("MissingPermission", "NewApi") // comprobados en l2Adapter()
internal fun NexoBlePlugin.bigServeL2Impl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    val token = call.getString("token") ?: ""
    if (id.isEmpty() || token.length < 16) { call.reject("id y token requeridos"); return }
    val from = BigFile.safeId(call.getString("from") ?: ""); val sha = call.getString("sha")?.takeIf { Regex("^[0-9a-fA-F]{64}$").matches(it) }
    // S10 CAMBIOS (revisora 05:08, punto 2): un .enc ya instalado cuya app murió antes de anotar 'got' NO es «ya existe» para siempre: con el
    // SHA del .enc esperado se comprueba; coincide → «ya lo tengo» (bigDone repara 'got' y avisa al emisor); no coincide → no se borra nada (S10 v1) y se rechaza
    updCercaNoCanal(from, id, sha)?.let { call.reject("actualización no pedida: $it", "UPD_NO"); return }   // F-109
    when (BigFile.revisarExistente(bigDir(), id, sha)) {
        BigFile.EXISTE_OK -> { bigDone(id, "in", null); call.resolve(JSObject().put("ya", true).put("have", 0)); return }
        BigFile.EXISTE_SIN_SHA, BigFile.EXISTE_DISTINTO -> { call.reject("ya existe", "BIG_EXISTS"); return }
    }
    val recv = BigFile.recvFile(bigDir(), from, id)
    try { BigFile.barrer(bigDir()) } catch (e: Exception) { }
    val pipe = try { bigPipeOf(call, from, id, recv) } catch (e: Exception) { call.reject("oferta de tubería no válida: ${e.message}", "BIG_PIPE"); return }
    // F13a-2: ya llegaron todos sus registros (válidos) y solo falta el h: no se abre canal; la app dice «falta h» y espera la acción 'bh'
    if (pipe != null) when (bigServirPendiente(from, id, recv, sha) { p, err -> when (p) { BigFin.Puesto.INSTALADO -> call.resolve(JSObject().put("ya", true).put("have", 0)); BigFin.Puesto.SHA -> call.reject("h distinto: borrado", "BIG_SHA"); BigFin.Puesto.ERROR -> call.reject(err ?: "error", "BIG_IO") } }) {
        BigFin.Servir.FALTA_H -> { call.resolve(JSObject().put("falta", "h").put("have", 0)); return }
        BigFin.Servir.PONER_H -> return
        BigFin.Servir.SEGUIR -> {}
    }
    val adapter = l2Adapter() ?: run { call.reject("L2CAP no disponible (Android 10+ y Bluetooth activo)", "L2_NONE"); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    try {
        val server = adapter.listenUsingInsecureL2capChannel()
        val psm = server.psm
        call.resolve(JSObject().put("psm", psm).put("have", BigFile.partHaveOf(recv)))   // G: para reanudar
        remLog("INFO", "FILE_IO", "[L2CAP] Esperando $id en el canal $psm")
        Thread {
            val until = System.currentTimeMillis() + 60000
            try {
                while (true) {
                    val left = until - System.currentTimeMillis()
                    if (left <= 0) throw Exception("Accept timed out")
                    val sock = server.accept(left.toInt())
                    // Auditoría 23-11 (T-L1): como BigNet.serve, una conexión ajena (basura, otra cabecera, callada) se descarta y se sigue
                    // esperando la buena. Antes su error salía del bucle y la espera moría; y una callada lo bloqueaba para siempre (un
                    // canal Bluetooth no tiene plazo propio): ahora tiene PayloadNet.HEADER_MS para empezar y 60 s sin avanzar después.
                    val pr = bigProgress(id, "in")
                    val lastAt = java.util.concurrent.atomic.AtomicLong(0L)   // 0 = aún sin la cabecera buena
                    val guard = object : Runnable { override fun run() {
                        if (System.currentTimeMillis() - lastAt.get() > 60000) { try { sock.close() } catch (e: Exception) {} } else mainHandler.postDelayed(this, 5000)
                    } }
                    val headGuard = Runnable { if (lastAt.get() == 0L) try { sock.close() } catch (e: Exception) {} }
                    mainHandler.postDelayed(headGuard, PayloadNet.HEADER_MS.toLong())
                    val ok = try {
                        BigNet.receive(sock.inputStream, sock.outputStream, id, token, recv, bigTope(id), sha = sha, pipe = pipe, progress = BigNet.Progress { done, total ->
                            if (lastAt.getAndSet(System.currentTimeMillis()) == 0L) { mainHandler.removeCallbacks(headGuard); mainHandler.postDelayed(guard, 5000) }
                            pr.on(done, total)
                        })
                    } catch (e: Exception) {
                        if (lastAt.get() != 0L) throw e   // ya era la buena (tenía el token) y se cortó: eso sí termina la espera
                        false
                    } finally { mainHandler.removeCallbacks(headGuard); mainHandler.removeCallbacks(guard); try { sock.close() } catch (e: Exception) {} }
                    if (ok) break
                }
                if (pipe != null) bigTerminar(from, id, recv, true) else { bigInstalar(from, id); bigDone(id, "in", null) }
            } catch (e: Exception) { bigDone(id, "in", "L2CAP: " + (e.message ?: "error")) }
            finally { try { server.close() } catch (e: Exception) {} }
        }.start()
    } catch (e: Exception) { call.reject("Canal L2CAP no disponible: ${e.message}", "L2_SOCKET") }
}

// Emisor: al teléfono de esa conexión Bluetooth, al canal que abrió
@android.annotation.SuppressLint("MissingPermission", "NewApi") // comprobados en l2Adapter()
// ===== 3288 (23-11, COLA 14): archivos MEDIANOS por el canal L2CAP =====
// Los grandes ya iban por aquí de disco a disco (bigServeL2 / bigSendL2). Lo mediano (una foto, una nota de voz, un PDF: lo que la
// app tiene en memoria, ya cifrado de punta a punta) iba en trozos por el enlace normal a ~17 KB/s. Mismo canal, mismo formato que
// la recepción por Wi-Fi Direct (cabecera { id, len } + contenido + un byte de «recibido»). Si algo falla, la app sigue en trozos.
internal const val L2_PAYLOAD_MAX = 4L * 1024 * 1024

internal fun NexoBlePlugin.l2PayloadHostImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    if (UpdPedidos.esId(id)) { call.reject("id de actualización", "UPD_NO"); return }   // F-109: solo por updCerca
    val expect = (call.getInt("size") ?: 0).toLong()
    // Auditoría 23-11 (T-L1): token de esta transferencia (lo pone la app y viaja en «la» por el enlace del contacto)
    val token = call.getString("token") ?: ""
    if (token.length < 16 || expect <= 0) { call.reject("token y tamaño requeridos", "L2_NONE"); return }
    val adapter = l2Adapter() ?: run { call.reject("L2CAP no disponible (Android 10+ y Bluetooth activo)", "L2_NONE"); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("L2CAP no disponible", "L2_NONE"); return }
    try {
        try { l2PayloadServer?.close() } catch (e: Exception) {}
        val server = adapter.listenUsingInsecureL2capChannel()
        l2PayloadServer = server
        l2PayloadFor = id
        val have = PayloadNet.Partials.have(id)   // M10d: lo que ya llegó de este archivo en un intento cortado
        call.resolve(JSObject().put("psm", server.psm).put("have", have))
        remLog("INFO", "FILE_IO", "[L2CAP] Esperando el archivo mediano $id en el canal ${server.psm}" + if (have > 0) " (ya tengo ${have / 1024} KB de un intento cortado)" else "")
        Thread {
            // T-L1: se aceptan conexiones hasta la buena (id + token + el tamaño anunciado); una ajena se cierra y se sigue esperando.
            // T-E1: el byte de «recibido» sale cuando la app confirma que lo descifró (l2PayloadCancel con ack), no al tener los bytes.
            try {
                val res = PayloadNet.serve({ left -> l2Conn(server.accept(left.coerceAtMost(Int.MAX_VALUE.toLong()).toInt())) }, 15000, id, token, expect, L2_PAYLOAD_MAX,
                    60000 + (expect / 20).toInt(), { buf, readMs ->
                        remLog("INFO", "FILE_IO", "[L2CAP] Recibido $id (${buf.size} bytes) en $readMs ms: la app lo descifra antes de confirmar")
                        notifyListeners("onL2PayloadReceived", JSObject().put("transferId", id).put("data", String(buf, Charsets.UTF_8)).put("bytes", buf.size).put("readMs", readMs), true)
                    }, resume = true)
                remLog(if (res.delivered) "INFO" else "WARN", "FILE_IO", "[L2CAP] $id " + (if (res.delivered) "confirmado" else "SIN confirmar (la app no lo pudo leer): quien envía sigue en trozos") +
                    (if (res.rejected > 0) " (${res.rejected} conexiones ajenas descartadas)" else ""))
            } catch (e: Exception) {
                remLog("WARN", "FILE_IO", "[L2CAP] Recepción fallida de $id: ${e.message}")
                notifyListeners("onL2PayloadReceived", JSObject().put("transferId", id).put("error", e.message ?: "error"), true)
            } finally {
                try { server.close() } catch (e: Exception) {}
                if (l2PayloadServer === server) { l2PayloadServer = null; l2PayloadFor = null }
            }
        }.start()
    } catch (e: Exception) { call.reject("Canal L2CAP no disponible: ${e.message}", "L2_SOCKET") }
}

// Un canal L2CAP aceptado como PayloadNet.Conn: un BluetoothSocket no tiene plazo de lectura propio, así que el plazo es un
// vigilante que cierra el canal (eso desbloquea la lectura con error)
private fun NexoBlePlugin.l2Conn(sock: android.bluetooth.BluetoothSocket): PayloadNet.Conn = object : PayloadNet.Conn {
    private var guard: Runnable? = null
    override val input: java.io.InputStream = java.io.BufferedInputStream(sock.inputStream)
    override val output: java.io.OutputStream = sock.outputStream
    override fun limit(ms: Int) {
        guard?.let { mainHandler.removeCallbacks(it) }
        val g = Runnable { try { sock.close() } catch (e: Exception) {} }
        guard = g
        mainHandler.postDelayed(g, ms.toLong())
    }
    override fun close() { guard?.let { mainHandler.removeCallbacks(it) }; try { sock.close() } catch (e: Exception) {} }
}

internal fun NexoBlePlugin.l2PayloadSendImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val raw = call.getString("deviceId") ?: ""
    val psm = call.getInt("psm") ?: 0
    val data = call.getString("data") ?: ""
    val token = call.getString("token") ?: ""   // T-L1: el que puso quien recibe (en «la»)
    val from = maxOf(0, call.getInt("from") ?: 0)   // M10d: quien recibe ya tiene esto (dicho en «la»): se manda solo el resto
    val adapter = l2Adapter() ?: run { call.reject("L2CAP no disponible", "L2_NONE"); return }
    if (psm <= 0 || data.isEmpty() || token.length < 16) { call.reject("Nada que enviar", "L2_NONE"); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("L2CAP no disponible", "L2_NONE"); return }
    val mac = normalizeMac(raw)
    val device = gattClients[mac]?.device ?: serverConnectedDevices[mac] ?: scannedDevices[mac]
        ?: formatMacForAndroid(raw)?.let { try { adapter.getRemoteDevice(it.uppercase()) } catch (e: Exception) { null } }
        ?: run { call.reject("Dirección no válida: $raw", "INVALID_MAC"); return }
    Thread {
        var s: android.bluetooth.BluetoothSocket? = null
        var connected = false   // M10d: cortado YA mandando (L2_CUT: la app reintenta desde lo que llegó) o sin abrir (L2_SEND)
        // Abrir el canal puede colgarse si el otro ya no está: a los 10 s se corta (cerrar el canal desde otro hilo lo desbloquea)
        val guard = Runnable { try { s?.close() } catch (e: Exception) {} }
        try {
            val t0 = System.currentTimeMillis()
            val bytes = data.toByteArray(Charsets.UTF_8)
            s = device.createInsecureL2capChannel(psm)
            mainHandler.postDelayed(guard, 10000)
            s.connect()
            mainHandler.removeCallbacks(guard)
            connected = true
            val connectMs = System.currentTimeMillis() - t0
            // contenido a 20 KB/s como mínimo + lo que el otro tarda en descifrarlo antes de confirmar (T-E1)
            mainHandler.postDelayed(guard, 15000L + PayloadNet.ACK_WAIT_MS + bytes.size / 20)
            val out = java.io.DataOutputStream(java.io.BufferedOutputStream(s.outputStream))
            val off = if (from in 1 until bytes.size) from else 0
            out.writeUTF(PayloadNet.headerJson(id, token, bytes.size, off))
            out.write(bytes, off, bytes.size - off)
            out.flush()
            if (s.inputStream.read() != 1) throw Exception("sin confirmación")
            val ms = System.currentTimeMillis() - t0
            remLog("INFO", "FILE_IO", "[L2CAP] $id: ${bytes.size / 1024} KB en $ms ms (abrir el canal $connectMs ms)" + if (off > 0) " — reanudado: solo faltaban ${(bytes.size - off) / 1024} KB" else "")
            call.resolve(JSObject().put("ok", true).put("bytes", bytes.size).put("sent", bytes.size - off).put("ms", ms).put("connectMs", connectMs))
        } catch (e: Exception) {
            remLog("WARN", "FILE_IO", "[L2CAP] Envío fallido de $id" + (if (connected) " (ya mandando)" else "") + ": ${e.message}")
            call.reject("Envío fallido: ${e.message}", if (connected) "L2_CUT" else "L2_SEND")
        } finally {
            mainHandler.removeCallbacks(guard)
            try { s?.close() } catch (e: Exception) {}
        }
    }.start()
}

// Quien iba a mandar se rindió: se cierra el canal que lo esperaba (la espera termina con error y avisa a la app)
// T-E1: con `ack` (1 / 0) no cancela: es la app diciendo si pudo descifrar lo recibido (manda o no el byte de «recibido»)
internal fun NexoBlePlugin.l2PayloadCancelImpl(call: PluginCall) {
    val id = call.getString("transferId") ?: run { call.reject("transferId requerido"); return }
    val ack = call.getInt("ack")
    if (ack == 0 || ack == 1) { call.resolve(JSObject().put("acked", PayloadNet.ack(id, ack == 1))); return }
    val server = l2PayloadServer
    if (server == null || l2PayloadFor != id) { call.resolve(JSObject().put("cancelled", false)); return }
    try { server.close() } catch (e: Exception) {}
    call.resolve(JSObject().put("cancelled", true))
}

internal fun NexoBlePlugin.bigSendL2Impl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    val raw = call.getString("deviceId") ?: ""
    val psm = call.getInt("psm") ?: 0
    val token = call.getString("token") ?: ""
    val from = (call.getDouble("from") ?: 0.0).toLong()   // G: lo que el otro ya tiene
    val file = BigFile.encFile(bigDir(), id)
    val adapter = l2Adapter() ?: run { call.reject("L2CAP no disponible", "L2_NONE"); return }
    if (!file.exists() || psm <= 0) { call.reject("Nada que enviar", "BIG_NONE"); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val mac = normalizeMac(raw)
    val device = gattClients[mac]?.device ?: serverConnectedDevices[mac] ?: scannedDevices[mac]
        ?: formatMacForAndroid(raw)?.let { try { adapter.getRemoteDevice(it.uppercase()) } catch (e: Exception) { null } }
        ?: run { call.reject("Dirección no válida: $raw", "INVALID_MAC"); return }
    Thread {
        var sock: android.bluetooth.BluetoothSocket? = null
        try {
            val t0 = System.currentTimeMillis()
            val entero = device.createInsecureL2capChannel(psm).also { sock = it; bigOutCancelled.remove(id); bigOutSocks[id] = it }.use { s ->
                s.connect()
                remLog("INFO", "FILE_IO", "[L2CAP] Canal abierto con $mac en ${System.currentTimeMillis() - t0} ms" + if (from > 0) " (el otro ya tiene ${from / 1024} KB: solo el resto)" else "")
                BigNet.send(s.inputStream, s.outputStream, id, token, file, bigProgress(id, "out"), from, bigTails[id])
            }
            val ms = System.currentTimeMillis() - t0
            remLog("INFO", "FILE_IO", "[L2CAP] $id: ${file.length() / 1024} KB en ${ms / 1000} s (${if (ms > 0) file.length() / ms else 0} KB/s)")
            bigDone(id, "out", null)
            call.resolve(JSObject().put("ok", true).put("bytes", file.length()).put("ms", ms).put("esperaH", !entero))
        } catch (e: Exception) {
            val cancelled = bigOutCancelled.remove(id)
            bigDone(id, "out", if (cancelled) "L2CAP: cancelado (pasa al Wi-Fi)" else "L2CAP: " + (e.message ?: "error"))
            call.reject(if (cancelled) "Envío cancelado" else "Envío fallido: ${e.message}", if (cancelled) "BIG_CANCELLED" else "BIG_SEND")
        } finally { sock?.let { bigOutSocks.remove(id, it) } }
    }.start()
}

// G (11-12, CI #3303): el envío grande en curso de ese id (Wi-Fi o L2CAP) se corta: la app lo pasa al Wi-Fi que volvió y sigue desde lo
// que el otro ya tiene. Cerrar el socket desde otro hilo desbloquea la escritura con error; el hilo del envío lo dice como BIG_CANCELLED.
internal val bigOutSocks = java.util.concurrent.ConcurrentHashMap<String, java.io.Closeable>()
internal val bigOutCancelled: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()
internal fun NexoBlePlugin.bigCancelImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    val s = bigOutSocks[id] ?: run { call.resolve(JSObject().put("cancelled", false)); return }
    bigOutCancelled.add(id)
    try { s.close() } catch (e: Exception) {}
    remLog("INFO", "FILE_IO", "Archivo grande $id: envío cortado para pasarlo a un camino más rápido")
    call.resolve(JSObject().put("cancelled", true))
}

// Abrir: se descifra a la caché y se abre como cualquier archivo (instalador de APK, lector de PDF…)
internal fun NexoBlePlugin.bigOpenImpl(call: PluginCall) {
    val id = BigFile.safeId(call.getString("id") ?: "")
    if (UpdPedidos.esId(id)) { call.reject("id de actualización", "UPD_NO"); return }   // F-109: solo por updCerca
    val name = safeFileName(call.getString("name"))
    val mime = openMime(name, call.getString("mime"))   // I-S1/T-A1: igual que openFileImpl
    if (storeRefusesApk(call, mime)) return
    val enc = BigFile.encFile(bigDir(), id)
    if (!enc.exists()) { call.resolve(JSObject().put("opened", false).put("reason", "missing")); return }
    val key = try { BigFile.key(call.getString("key") ?: "") } catch (e: Exception) { call.reject("clave no válida"); return }
    val isApk = mime == OpenType.APK
    if (isApk && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
        activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        call.resolve(JSObject().put("opened", false).put("reason", "install_permission")); return
    }
    Thread {
        try {
            val dir = File(activity.cacheDir, "nexo_open").also { it.mkdirs() }
            val old = System.currentTimeMillis() - 86400000L
            dir.listFiles()?.forEach { if (it.isFile && it.lastModified() < old) it.delete() }
            val out = File(dir, name)
            FileOutputStream(out).use { BigReader.decrypt(enc, key, id, it, (call.getDouble("len") ?: -1.0).toLong()) }   // F13a-2: largo sellado si fue por tubería
            mainHandler.post {
                try { launchView(out, OpenType.forContent(mime, fileHead(out))); call.resolve(JSObject().put("opened", true)) } // 04-12: el contenido real manda
                catch (e: ActivityNotFoundException) { call.resolve(JSObject().put("opened", false).put("reason", "no_app")) }
                catch (e: Exception) { call.reject("Error abriendo archivo: ${e.message}") }
            }
        } catch (e: Exception) {
            remLog("WARN", "FILE_IO", "Archivo grande $id no se pudo abrir: ${e.message}")
            call.reject("No se pudo abrir: ${e.message}", "BIG_OPEN")
        }
    }.start()
}

// Primera página de un PDF como JPEG (base64) con el lector de PDF de Android, y número de páginas
internal fun NexoBlePlugin.pdfThumbnailImpl(call: PluginCall) {
    val b64 = call.getString("base64") ?: run { call.reject("base64 requerido"); return }
    val width = (call.getInt("width") ?: 320).coerceIn(64, 1024)
    var tmp: File? = null
    var pfd: ParcelFileDescriptor? = null
    var renderer: PdfRenderer? = null
    try {
        tmp = writeCacheFile("nexo_pdf", "thumb_" + System.nanoTime() + ".pdf", b64)
        pfd = ParcelFileDescriptor.open(tmp, ParcelFileDescriptor.MODE_READ_ONLY)
        renderer = PdfRenderer(pfd)
        val pages = renderer.pageCount
        if (pages < 1) { call.reject("PDF sin páginas"); return }
        val page = renderer.openPage(0)
        val h = (width.toFloat() * page.height / page.width.coerceAtLeast(1)).toInt().coerceIn(1, width * 2)
        val bmp = Bitmap.createBitmap(width, h, Bitmap.Config.ARGB_8888)
        bmp.eraseColor(Color.WHITE)
        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        page.close()
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 70, out)
        bmp.recycle()
        call.resolve(JSObject().put("thumb", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)).put("pages", pages))
    } catch (e: Exception) {
        call.reject("PDF no legible: ${e.message}")
    } finally {
        try { renderer?.close() } catch (e: Exception) {}
        try { pfd?.close() } catch (e: Exception) {}
        tmp?.delete()
    }
}
