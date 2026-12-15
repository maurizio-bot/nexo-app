package com.nexo.ble

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.json.JSONObject

/**
 * Archivos grandes (ronda 2756, pedido del dueño: un APK de 24 MB no salía). Como Signal/WhatsApp: el archivo nunca
 * está entero en la memoria de la app. La app lo lee a trozos y aquí se cifra a disco con una clave al azar propia del
 * archivo (la clave viaja en el mensaje, cifrado de extremo a extremo); el archivo cifrado va de teléfono a teléfono por
 * un socket (mismo Wi-Fi o Wi-Fi Direct) leyendo y escribiendo en disco; al abrirlo se descifra a un archivo temporal.
 * Formato del cifrado: registros [largo int32][último 0/1][iv 12][AES-GCM(trozo)], con datos asociados
 * "nexo-big|<id>|<n.º de registro>|<último>": no se pueden quitar, reordenar ni cortar registros sin que se note.
 * Sin dependencias de Android: se prueba en JVM (tests/kotlin, BigFileTest).
 */
object BigFile {
    const val MAX_BYTES = 1L shl 30            // 1 GB de archivo
    const val MAX_RECORD = (2 shl 20) + 64     // un trozo cifrado (la app manda de 512 KB)
    private val rnd = SecureRandom()

    fun safeId(id: String) = id.filter { it.isLetterOrDigit() || it == '_' || it == '-' }.take(64)
    fun encFile(dir: File, id: String) = File(dir, safeId(id) + ".enc")
    /** S10 (P-29, CONFIRMADO p3): el nombre sale del emisor (NEXO ID de la sesión autenticada) y del id: dos emisores con el mismo id ya
     *  no comparten .enc/.part (uno no puede pisar ni reanudar el archivo de otro) y el nombre no deja ver el id ni el emisor. */
    fun encFile(dir: File, from: String, id: String) = File(dir, hex(java.security.MessageDigest.getInstance("SHA-256").digest("$from|$id".toByteArray(Charsets.UTF_8))) + ".enc")
    fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
    // G (11-12): lo que llegó de un intento cortado (BigNet.receive lo deja en .part) sirve para reanudar 24 h; más viejo se borra
    const val PART_KEEP_MS = 24L * 3600 * 1000
    // Grande 15 E2 (15_i2_hermanos §3): el `.part` se sincroniza por tramos y `<part>.ok` guarda cuánto quedó SINCRONIZADO. Tras un corte
    // de luz el largo del archivo puede traer basura que nunca llegó al disco: se reanuda solo desde lo sincronizado. Un `.part` de una
    // build anterior (sin `.ok`) cuenta entero, como antes.
    const val SYNC_EVERY = 4L shl 20
    fun okFile(part: File) = File(part.path + ".ok")
    internal fun marcarOk(part: File, n: Long) = AtRestStore.replaceSynced(okFile(part)) { it.write(n.toString().toByteArray(Charsets.UTF_8)) }
    /** S10 (P-29, p3): lo que se RECIBE se escribe (y se reanuda) con el nombre del emisor autenticado + id; al terminar pasa al nombre
     *  por id (el que abren bigOpen/bigStatus) solo si no existe ya (nunca pisa un archivo propio ni uno recibido). Sin emisor (build vieja
     *  del JS): como antes. */
    fun recvFile(dir: File, from: String, id: String) = if (from.isEmpty()) encFile(dir, id) else encFile(dir, from, id)
    // S10 CAMBIOS (revisora 05:08, punto 2): ¿el .enc por id ya instalado es el esperado? (la app pudo morir entre instalar() y anotar 'got')
    const val EXISTE_NO = 0        // no existe → recibir
    const val EXISTE_OK = 1        // existe y su SHA-256 coincide con el esperado → «ya lo tengo»
    const val EXISTE_SIN_SHA = 2   // existe y no hay SHA con que comprobarlo (build vieja): se rechaza como antes
    // S10 v1 (validador 06:50): existe con OTRO SHA = el .enc por id es mío (sale, PluginFiles bigBegin) o de otro emisor: NUNCA se borra
    // (quien conoce el id lo plantaría con cualquier SHA); se rechaza como «ya existe» y lo mío sigue intacto
    const val EXISTE_DISTINTO = 3
    fun sha256Archivo(f: File): String {
        val md = java.security.MessageDigest.getInstance("SHA-256"); val buf = ByteArray(64 * 1024)
        f.inputStream().use { i -> while (true) { val n = i.read(buf); if (n < 0) break; md.update(buf, 0, n) } }
        return hex(md.digest())
    }
    fun revisarExistente(dir: File, id: String, sha: String?): Int {
        val f = encFile(dir, id)
        if (!f.exists()) return EXISTE_NO
        if (sha == null) return EXISTE_SIN_SHA
        if (sha256Archivo(f).equals(sha, ignoreCase = true)) return EXISTE_OK
        return EXISTE_DISTINTO
    }
    fun instalar(dir: File, from: String, id: String) {
        if (from.isEmpty()) return
        val src = encFile(dir, from, id); val dst = encFile(dir, id)
        if (!src.exists()) return
        if (dst.exists()) { src.delete(); throw IllegalStateException("ya existe un archivo con ese id") }
        AtRestStore.moveSynced(src, dst)
    }
    /** S10 (c3 de la revisora): barrido de trozos a medias de nadie (también los de nombre viejo, safeId(id), que ya no se reanudan):
     *  solo pasadas 24 h (PART_KEEP_MS), nunca al instante, para no cortar una bajada en curso al actualizar. */
    fun barrer(dir: File, now: Long = System.currentTimeMillis()): Int {
        var n = 0
        (dir.listFiles() ?: emptyArray()).forEach { f ->
            if (f.isFile && (f.name.endsWith(".part") || f.name.endsWith(".part.ok")) && now - f.lastModified() > PART_KEEP_MS && f.delete()) n++
        }
        return n
    }
    fun partHave(dir: File, id: String, now: Long = System.currentTimeMillis()): Long = partHaveOf(encFile(dir, id), now)
    fun partHaveOf(enc: File, now: Long = System.currentTimeMillis()): Long {
        val f = File(enc.path + ".part")
        if (!f.exists()) { okFile(f).delete(); return 0L }
        if (now - f.lastModified() > PART_KEEP_MS) { f.delete(); okFile(f).delete(); return 0L }
        val ok = try { okFile(f).takeIf { it.exists() }?.readText()?.trim()?.toLong() } catch (e: Exception) { 0L }
        return if (ok == null) f.length() else minOf(f.length(), maxOf(0L, ok))
    }
    fun key(hex: String): ByteArray {
        require(hex.length == 64 && hex.all { it in '0'..'9' || it in 'a'..'f' }) { "clave no válida" }
        return ByteArray(32) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    }
    fun token(): String { val b = ByteArray(16); rnd.nextBytes(b); return b.joinToString("") { "%02x".format(it) } }
    internal fun ad(id: String, n: Int, last: Boolean) = "nexo-big|$id|$n|${if (last) 1 else 0}".toByteArray(Charsets.UTF_8)
    internal fun gcm(mode: Int, key: ByteArray, iv: ByteArray, ad: ByteArray): Cipher =
        Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv)); updateAAD(ad) }
    internal fun randomIv(): ByteArray { val b = ByteArray(12); rnd.nextBytes(b); return b }
}

class BigWriter(val file: File, private val key: ByteArray, private val id: String) {
    // S10 (P-29): el SHA-256 de TODO el .enc se calcula al escribirlo (sin releer): va DENTRO de la meta E2E (big.h)
    private val md = java.security.MessageDigest.getInstance("SHA-256")
    private val out = DataOutputStream(java.security.DigestOutputStream(FileOutputStream(file), md).buffered(1 shl 16))
    var sha: String? = null; private set
    private var n = 0
    var plainBytes = 0L; private set
    var closed = false; private set

    fun append(plain: ByteArray, last: Boolean) {
        check(!closed) { "ya terminado" }
        plainBytes += plain.size
        require(plainBytes <= BigFile.MAX_BYTES) { "archivo demasiado grande" }
        val iv = BigFile.randomIv()
        val ct = BigFile.gcm(Cipher.ENCRYPT_MODE, key, iv, BigFile.ad(id, n, last)).doFinal(plain)
        out.writeInt(1 + iv.size + ct.size); out.writeByte(if (last) 1 else 0); out.write(iv); out.write(ct)
        n++
        if (last) { out.close(); closed = true; sha = BigFile.hex(md.digest()) }
    }

    fun abort() { try { out.close() } catch (e: Exception) {}; closed = true; file.delete() }
}

object BigReader {
    // Descifra a out; devuelve los bytes del archivo. Error si falta algo, sobra algo o se tocó.
    fun decrypt(file: File, key: ByteArray, id: String, out: OutputStream): Long {
        var total = 0L
        DataInputStream(FileInputStream(file).buffered(1 shl 16)).use { input ->
            var n = 0
            while (true) {
                val len = try { input.readInt() } catch (e: java.io.EOFException) { throw Exception("archivo incompleto") }
                if (len < 1 + 12 + 16 || len > BigFile.MAX_RECORD) throw Exception("registro no válido")
                val last = input.readByte().toInt() == 1
                val iv = ByteArray(12).also { input.readFully(it) }
                val ct = ByteArray(len - 13).also { input.readFully(it) }
                val plain = try { BigFile.gcm(Cipher.DECRYPT_MODE, key, iv, BigFile.ad(id, n, last)).doFinal(ct) } catch (e: Exception) { throw Exception("archivo dañado o clave incorrecta") }
                out.write(plain); total += plain.size; n++
                if (last) { if (input.read() != -1) throw Exception("datos de más"); return total }
            }
        }
    }
}

// Paso de un archivo cifrado de teléfono a teléfono: cabecera {id, token, len}, el archivo y un byte de confirmación
object BigNet {
    fun interface Progress { fun on(bytes: Long, total: Long) }

    fun send(sock: Socket, id: String, token: String, file: File, progress: Progress? = null, from: Long = 0L) =
        send(sock.getInputStream(), sock.getOutputStream(), id, token, file, progress, from)

    // Ronda 2758: con flujos, para el socket del Wi-Fi y para el canal L2CAP del Bluetooth (BluetoothSocket)
    // G (11-12): from = lo que el otro ya tiene de un intento cortado (lo dijo en «ga»): se manda solo el resto. Un receptor anterior
    // no lee «from» y espera el archivo entero: por eso solo se manda from > 0 cuando el otro lo pidió (dijo «have»).
    fun send(rawIn: InputStream, rawOut: OutputStream, id: String, token: String, file: File, progress: Progress? = null, from: Long = 0L) {
        val total = file.length()
        val off = if (from in 1 until total) from else 0L
        val out = DataOutputStream(rawOut.buffered(1 shl 16))
        val head = JSONObject().put("big", 1).put("id", id).put("token", token).put("len", total)
        if (off > 0) head.put("from", off)
        out.writeUTF(head.toString())
        val buf = ByteArray(1 shl 16)
        var sent = off
        FileInputStream(file).use { input ->
            var skip = off
            while (skip > 0) { val k = input.skip(skip); if (k <= 0) throw Exception("no se pudo saltar a $off"); skip -= k }
            while (true) {
                val r = input.read(buf); if (r < 0) break
                out.write(buf, 0, r); sent += r
                progress?.on(sent, total)
            }
        }
        out.flush()
        if (rawIn.read() != 1) throw Exception("sin confirmación")
    }

    // Lee una conexión: si la cabecera no es la esperada (id/token) devuelve false sin escribir nada
    fun receive(sock: Socket, id: String, token: String, dest: File, maxLen: Long, progress: Progress? = null, beforeAck: (() -> Unit)? = null, sha: String? = null): Boolean =
        receive(sock.getInputStream(), sock.getOutputStream(), id, token, dest, maxLen, progress, beforeAck, sha)

    // beforeAck (ronda 2759, pasar la cuenta): se hace antes de confirmar; si falla, no se confirma (el emisor no borra nada)
    // S10 (P-29, CONFIRMADO p2): `sha` = SHA-256 (hex) de TODO el .enc, que vino DENTRO de la oferta cifrada de extremo a extremo con el
    // emisor (un puente o relé no lo pone ni lo cambia). No coincide → ni 'got' ni archivo: se borra lo guardado y se pide de 0. null =
    // oferta de una build vieja (sin `h`): como antes (c2 de la revisora).
    fun receive(rawIn: InputStream, rawOut: OutputStream, id: String, token: String, dest: File, maxLen: Long, progress: Progress? = null, beforeAck: (() -> Unit)? = null, sha: String? = null): Boolean {
        val input = DataInputStream(rawIn.buffered(1 shl 16))
        val h = JSONObject(input.readUTF())
        if (h.optInt("big") != 1 || h.optString("id") != id || h.optString("token") != token) return false
        val len = h.optLong("len")
        if (len <= 0 || len > maxLen) throw Exception("tamaño no válido")
        val tmp = File(dest.path + ".part")
        val buf = ByteArray(1 shl 16)
        // G (11-12): «from» = quien envía sigue desde ahí (lo que dijimos tener). Más de lo guardado = no es la buena (se descarta).
        val from = h.optLong("from", 0L)
        if (from < 0 || from >= len || (from > 0 && (!tmp.exists() || tmp.length() < from))) return false
        if (from > 0) java.io.RandomAccessFile(tmp, "rw").use { it.setLength(from) }
        // Cond. 9 de la revisora (7d9cebd): el `.ok` dice ya cuánto vale lo que hay ANTES de escribir nada (0 si se empieza de nuevo,
        // `from` si se reanuda); si no, un corte antes del primer sync daba por sincronizados bytes nuevos con el `.ok` del intento viejo
        BigFile.marcarOk(tmp, from)
        var got = from
        val md = if (sha != null) java.security.MessageDigest.getInstance("SHA-256") else null
        if (md != null && from > 0) tmp.inputStream().use { inp -> val b = ByteArray(1 shl 16); var left = from
            while (left > 0) { val r = inp.read(b, 0, minOf(b.size.toLong(), left).toInt()); if (r < 0) break; md.update(b, 0, r); left -= r } }
        // Auditoría 23-11 (T-D1): el trozo a medias no se queda para siempre: G (11-12) lo guarda para reanudar, pero solo 24 h
        // (BigFile.partHave lo borra pasado eso) y uno por archivo (mismo nombre); hoy ningún JS llama a bigDelete: lo viejo lo barre BigFile.barrer (24 h).
        // Grande 15 E2: sync cada SYNC_EVERY, al cortarse y al terminar (con `.ok` = lo sincronizado); luego mover (nunca copiar encima)
        var synced = from
        fun sincronizar(out: FileOutputStream) { AtRestStore.syncOpen(out, tmp.name); BigFile.marcarOk(tmp, got); synced = got }
        try {
            FileOutputStream(tmp, from > 0).use { out ->
                try {
                    while (got < len) {
                        val r = input.read(buf, 0, minOf(buf.size.toLong(), len - got).toInt())
                        if (r < 0) throw Exception("conexión cortada (${got} de ${len} bytes)")
                        out.write(buf, 0, r); md?.update(buf, 0, r); got += r
                        progress?.on(got, len)
                        if (got - synced >= BigFile.SYNC_EVERY) sincronizar(out)
                    }
                } catch (e: Exception) { if (got > synced) try { sincronizar(out) } catch (e2: Throwable) { }; throw e }
                sincronizar(out)
            }
        } catch (e: Exception) { if (got == 0L) { tmp.delete(); BigFile.okFile(tmp).delete() }; throw e }
        if (md != null && !BigFile.hex(md.digest()).equals(sha, ignoreCase = true)) {
            tmp.delete(); BigFile.okFile(tmp).delete()
            return false
        }
        AtRestStore.moveSynced(tmp, dest)
        BigFile.okFile(tmp).delete()
        beforeAck?.invoke()
        rawOut.apply { write(1); flush() }
        return true
    }

    // Servidor de una sola recepción: acepta hasta que llega la buena. Auditoría (ronda 2774): cada conexión se atiende
    // por separado y, si da error (otra persona de la misma red manda basura, una cabecera ajena o no manda nada hasta
    // que vence soTimeoutMs), se descarta y se sigue esperando la del contacto. Antes una sola conexión ajena lanzaba la
    // excepción fuera de serve y la espera del archivo moría: el archivo legítimo nunca llegaba.
    fun serve(server: ServerSocket, id: String, token: String, dest: File, maxLen: Long, progress: Progress? = null, soTimeoutMs: Int = 30000, sha: String? = null, beforeAck: (() -> Unit)? = null) {
        while (true) {
            val s = server.accept()
            val done = try {
                s.soTimeout = soTimeoutMs
                receive(s, id, token, dest, maxLen, progress, beforeAck, sha)
            } catch (e: Exception) {
                false
            } finally {
                try { s.close() } catch (e: Exception) {}
            }
            if (done) return
        }
    }
}
