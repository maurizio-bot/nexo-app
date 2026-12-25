package com.nexo.ble

import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream

/** Motivo corto (para el registro y la app) por el que una actualización de otro teléfono no sigue. */
class UpdError(val motivo: String, causa: Throwable? = null) : Exception(motivo, causa)

/**
 * F-109, parte 2: la actualización que YO pedí a un contacto. Una a la vez. El canal (Wi-Fi, Bluetooth o Wi-Fi Direct) solo se abre para ella si
 * la pedí a ese contacto y ya dijo, en su mensaje cifrado, cuánto mide y su hash. Vive en memoria: si la app muere se pide otra vez.
 * Los tiempos los pone quien llama, con un reloj que el usuario no puede mover.
 */
class UpdPedidos {
    data class Pedido(val de: String, val id: String, val hasta: Long, val size: Long = -1L, val sha: String? = null)
    @Volatile private var uno: Pedido? = null
    @Volatile private var abriendo: String? = null   // la que ya llegó entera y se está comprobando

    /** Pide a `de`: devuelve el id. Lo pedido antes, a quien fuera, deja de valer. */
    @Synchronized fun pedir(de: String, ahora: Long): String {
        require(de.isNotEmpty()) { "contacto requerido" }
        return (PREFIJO + BigFile.token()).also { uno = Pedido(de, it, ahora + VALE_MS); abriendo = null }
    }
    /** Lo que dijo el contacto al aceptar. Una sola vez: repetir lo mismo vale, cambiarlo no. */
    @Synchronized fun oferta(de: String, id: String, size: Long, sha: String, ahora: Long): Boolean {
        val p = vigente(de, id, ahora) ?: return false
        if (size !in 1..UpdateSpec.MAX_APK_BYTES || !HASH.matches(sha)) return false
        if (p.sha != null) return p.size == size && p.sha == sha.lowercase()
        uno = p.copy(size = size, sha = sha.lowercase()); return true
    }
    fun vigente(de: String, id: String, ahora: Long): Pedido? = uno?.takeIf { it.id == id && it.de == de && de.isNotEmpty() && ahora < it.hasta }
    fun actual(ahora: Long): Pedido? = uno?.takeIf { ahora < it.hasta }
    @Synchronized fun quitar(id: String) { if (uno?.id == id) uno = null; if (abriendo == id) abriendo = null }
    @Synchronized fun vaciar() { uno = null; abriendo = null }
    /** Llegó entera: se la queda quien la abre, una sola vez. Deja de valer para abrir canal. */
    @Synchronized fun tomar(de: String, id: String, ahora: Long): Pedido? {
        val p = vigente(de, id, ahora)?.takeIf { it.sha != null } ?: return null
        uno = null; abriendo = id; return p
    }
    /** ¿Aún se quiere la que se está abriendo? (no si se canceló o se pidió otra) */
    fun sigue(id: String): Boolean = abriendo == id

    /** null = se puede abrir el canal. Lo que no es una actualización no se mira aquí. */
    fun rechazoCanal(de: String, id: String, sha: String?, ahora: Long): String? {
        if (!esId(id)) return null
        val p = vigente(de, id, ahora) ?: return "no_pedida"
        return if (p.sha == null) "sin_oferta" else if (!p.sha.equals(sha, ignoreCase = true)) "hash" else null
    }
    /** Lo más que se escribe en disco para ese id: en una actualización, justo lo que dijo que mide. */
    fun tope(id: String, ahora: Long): Long =
        if (!esId(id)) BigFile.MAX_BYTES * 11 / 10 else actual(ahora)?.takeIf { it.id == id && it.size > 0 }?.let { BigFile.encLen(it.size) } ?: 0L

    companion object {
        const val PREFIJO = "upd-"
        const val VALE_MS = 24L * 3600 * 1000   // lo mismo que se guarda lo que llegó a medias (BigFile.PART_KEEP_MS)
        private val HASH = Regex("^[0-9a-fA-F]{64}$")
        fun esId(id: String) = id.startsWith(PREFIJO)
    }
}

/** F-109, parte 2: los archivos. Sale cifrada directamente desde la instalada (sin copia en claro); la que llega se descifra en upd/ con nombre propio. */
object UpdCaja {
    private const val NOMBRE = "nexo-cerca"      // la descarga de GitHub usa y borra «nexo-update*»: no se cruzan
    private const val MARGEN = 32L shl 20
    /** Común con la descarga de GitHub (PluginUpdate): poner o quitar archivos listos en upd/, de uno en uno. */
    val candado = Any()

    data class Hecho(val size: Long, val sha: String)

    /** Cifra `apk` (la instalada) en `enc` con el formato de los archivos grandes. */
    fun cifrar(apk: File, enc: File, key: ByteArray, id: String): Hecho {
        val total = apk.length()
        if (!apk.isFile || total <= 0L) throw UpdError("falta")
        if (total > UpdateSpec.MAX_APK_BYTES) throw UpdError("tamano")
        val w = BigWriter(enc, key, id)
        try {
            apk.inputStream().use { ins ->
                val buf = ByteArray(BigFile.REC_PLAIN.toInt())
                var hechos = 0L
                while (hechos < total) {
                    var n = 0; val quiero = minOf(buf.size.toLong(), total - hechos).toInt()
                    while (n < quiero) { val r = ins.read(buf, n, quiero - n); if (r < 0) throw UpdError("cambio"); n += r }
                    hechos += n
                    w.append(if (n == buf.size) buf else buf.copyOf(n), hechos == total)
                }
            }
            return Hecho(total, w.sha!!)
        } catch (e: Exception) { w.abort(); throw e as? UpdError ?: UpdError("cifrar", e) }
    }

    /** Lo recibido → APK lista para instalar. `rechazo` y `version` leen el ARCHIVO descifrado (UpdCercaLee). Si algo no cuadra no queda nada. */
    fun abrir(p: UpdPedidos.Pedido, enc: File, key: ByteArray, updDir: File, rechazo: (File) -> String?, version: (File) -> Long?, sigue: () -> Boolean = { true }): File = synchronized(candado) {
        if (!enc.isFile) throw UpdError("falta")
        val parte = File(updDir, "$NOMBRE.part")
        try {
            if (p.sha == null || BigFile.sha256Archivo(enc) != p.sha) throw UpdError("hash")
            if (enc.length() != BigFile.encLen(p.size)) throw UpdError("tamano")
            updDir.mkdirs()
            FileOutputStream(parte).use { f ->
                val n = try { BigReader.decrypt(enc, key, p.id, Tope(f, p.size)) } catch (e: UpdError) { throw e } catch (e: Exception) { throw UpdError("descifrar", e) }
                if (n != p.size) throw UpdError("tamano")
                f.fd.sync()
            }
            rechazo(parte)?.let { throw UpdError(it) }
            val v = version(parte) ?: throw UpdError("ilegible")
            if (!sigue()) throw UpdError("cancelada")
            propios(updDir).forEach { if (it != parte) it.delete() }
            val lista = File(updDir, "$NOMBRE-$v.apk")
            if (!parte.renameTo(lista)) throw UpdError("guardar")
            enc.delete()
            lista
        } catch (e: Exception) { parte.delete(); enc.delete(); throw e as? UpdError ?: UpdError("guardar", e) }
    }

    fun lista(updDir: File, version: Long): File? = File(updDir, "$NOMBRE-$version.apk").takeIf { it.isFile && it.length() > 0L }
    /** Versión de la que está lista (la más nueva), o null. */
    fun versionLista(updDir: File): Long? = propios(updDir).filter { it.length() > 0L }.mapNotNull { versionDe(it) }.maxOrNull()

    /** A las 24 h, o si ya está instalada esa versión o una mayor, se borra la recibida; y a las 24 h, lo cifrado de actualizaciones (recibido o para mandar). */
    fun barrer(updDir: File, bigDir: File, instalada: Long, ahora: Long = System.currentTimeMillis()): Unit = synchronized(candado) {
        val vieja = { f: File -> ahora - f.lastModified() > BigFile.PART_KEEP_MS }
        propios(updDir).forEach { f -> val v = versionDe(f); if (v == null || v <= instalada || vieja(f)) f.delete() }
        (bigDir.listFiles() ?: emptyArray()).forEach { f -> if (f.isFile && UpdPedidos.esId(f.name) && vieja(f)) f.delete() }
    }

    /** ¿Cabe? Lo cifrado, la APK descifrada y la copia que hace el instalador de Android. */
    fun cabe(size: Long, libre: Long): Boolean = libre >= BigFile.encLen(size) + 2 * size + MARGEN

    private fun propios(dir: File) = (dir.listFiles() ?: emptyArray()).filter { it.isFile && it.name.startsWith(NOMBRE) }
    private fun versionDe(f: File): Long? = Regex("^$NOMBRE-(\\d{1,18})\\.apk$").find(f.name)?.groupValues?.get(1)?.toLong()

    private class Tope(private val out: OutputStream, private val max: Long) : OutputStream() {
        private var n = 0L
        override fun write(b: Int) { suma(1); out.write(b) }
        override fun write(b: ByteArray, off: Int, len: Int) { suma(len); out.write(b, off, len) }
        private fun suma(k: Int) { n += k; if (n > max) throw UpdError("tamano") }
    }
}
