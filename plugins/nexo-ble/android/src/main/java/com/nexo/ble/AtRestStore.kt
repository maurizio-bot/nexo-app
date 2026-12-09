package com.nexo.ble

import java.io.File
import java.io.IOException
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Cifrado en reposo de los archivos de la app (seguridad fase 3). Sin dependencias de Android: se prueba en
 * JVM (tests/kotlin). La clave la da quien lo usa (NexoBlePlugin: clave de datos envuelta por una del Android
 * Keystore, no extraíble).
 *
 * Formato: "NXE1" + iv (12 bytes) + AES-256-GCM(contenido UTF-8). Lo que no empieza por "NXE1" es un archivo
 * antiguo en claro: se lee tal cual y migrateAll() lo cifra (comprobando que se descifra igual antes de
 * sustituirlo). Escrituras atómicas (archivo temporal + renombrar) y un cerrojo por archivo para leer, escribir
 * y migrar (una migración no pisa un guardado, y un archivo grande no hace esperar a los demás). Sin clave no
 * se sobrescribe nunca un archivo cifrado.
 */
class AtRestStore(private val dir: File, private val keyProvider: () -> SecretKey?) {
    companion object {
        val MAGIC = byteArrayOf(0x4E, 0x58, 0x45, 0x31) // "NXE1"
        private const val IV_LEN = 12
        private const val TAG_BITS = 128
        private val rnd = SecureRandom()

        /** Diag. nx126df3f4 (09-12, Honor 3248): archivos «nexo_» que el Kotlin lee y escribe DIRECTO (no por esta clase): van en claro.
         *  migrateAll() cifraba nexo_netbg_forapp.jsonl y NetForApp.drain(), que lo lee como texto, no hallaba líneas y lo BORRABA: el
         *  mensaje recibido con la app cerrada (✓✓ ya dada) se perdía. Es la lista que usa el plugin como `skip` (una sola, compartida). */
        val NATIVE_PLAIN: Set<String> = setOf("nexo_native_log.txt", "nexo_netbg_forapp.jsonl", "nexo_bg_inbox.jsonl", "nexo_last_crash.txt")
        /** Descifra el contenido de un archivo «NXE1» (lo pone el plugin con la clave del Keystore; null = sin clave ahora). */
        @Volatile var plainReader: ((ByteArray) -> ByteArray?)? = null

        /** Deja [f] en claro antes de leerlo o escribirle. Si quedó cifrado (una build anterior lo migró), se aparta a «f.nxe» (NUNCA se
         *  borra) y, en cuanto haya clave, se descifra y se pone DELANTE de lo que haya llegado después. */
        fun ensurePlain(f: File) {
            try {
                val aside = File(f.path + ".nxe")
                if (f.exists() && fileHeadEncrypted(f)) {
                    if (!aside.exists()) { if (!f.renameTo(aside)) return }
                    else {   // ya había uno apartado: este solo se puede abrir con clave
                        val plain = try { plainReader?.invoke(f.readBytes()) } catch (e: Throwable) { null } ?: return
                        val tmp = File(f.path + ".nxtmp"); tmp.writeBytes(plain); if (!tmp.renameTo(f)) { tmp.delete(); return }
                    }
                }
                if (!aside.exists()) return
                val old = try { plainReader?.invoke(aside.readBytes()) } catch (e: Throwable) { null } ?: return
                val rest = if (f.exists()) f.readBytes() else ByteArray(0)
                val glue = if (old.isNotEmpty() && old[old.size - 1] != '\n'.code.toByte()) byteArrayOf('\n'.code.toByte()) else ByteArray(0)
                val tmp = File(f.path + ".nxtmp")
                tmp.writeBytes(old + glue + rest)
                if (tmp.renameTo(f)) aside.delete() else tmp.delete()
            } catch (e: Throwable) { }
        }

        private fun fileHeadEncrypted(f: File): Boolean {
            if (f.length() < MAGIC.size + IV_LEN) return false
            val head = ByteArray(MAGIC.size + IV_LEN)
            f.inputStream().use { var n = 0; while (n < head.size) { val r = it.read(head, n, head.size - n); if (r < 0) break; n += r } }
            return isEncrypted(head)
        }

        fun isEncrypted(b: ByteArray): Boolean =
            b.size >= MAGIC.size + IV_LEN && b[0] == MAGIC[0] && b[1] == MAGIC[1] && b[2] == MAGIC[2] && b[3] == MAGIC[3]

        fun encrypt(key: SecretKey, plain: ByteArray): ByteArray {
            val iv = ByteArray(IV_LEN).also { rnd.nextBytes(it) }
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            c.updateAAD(MAGIC)
            val ct = c.doFinal(plain)
            val out = ByteArray(MAGIC.size + IV_LEN + ct.size)
            System.arraycopy(MAGIC, 0, out, 0, MAGIC.size)
            System.arraycopy(iv, 0, out, MAGIC.size, IV_LEN)
            System.arraycopy(ct, 0, out, MAGIC.size + IV_LEN, ct.size)
            return out
        }

        fun decrypt(key: SecretKey, data: ByteArray): ByteArray {
            if (!isEncrypted(data)) throw IOException("no es un archivo cifrado")
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, data, MAGIC.size, IV_LEN))
            c.updateAAD(MAGIC)
            return c.doFinal(data, MAGIC.size + IV_LEN, data.size - MAGIC.size - IV_LEN)
        }
    }

    // Un cerrojo por archivo: guardar las claves antes de un envío no espera a que se lea, guarde o migre un vídeo
    private val locks = java.util.concurrent.ConcurrentHashMap<String, Any>()
    private fun lockFor(f: File): Any = locks.computeIfAbsent(f.canonicalPath) { Any() }
    /** Archivos que el código nativo lee directamente (no pasan por aquí): se dejan en claro. */
    var skip: Set<String> = emptySet()
    /** Qué archivos en claro migra migrateAll() (solo los de la carpeta, no subcarpetas). Por defecto, todos. */
    var migrateOnly: (String) -> Boolean = { true }
    /** Seguridad 07-12: true = el cifrado en reposo ya se activó en este teléfono (existe la clave de datos). Entonces, sin clave (Keystore
     *  que falla), lo que no está en `skip` NO se escribe en claro: lanza IOException (la app lo trata como fallo de escritura y
     *  reintenta; los mensajes siguen en memoria). Falso solo en la primera instalación antes de crear la clave (o un teléfono cuyo
     *  Keystore nunca funcionó): ahí se escribe en claro como antes y migrateAll() lo cifra en cuanto haya clave. */
    var mustEncrypt: () -> Boolean = { false }
    /** Se llama (con el nombre del archivo) cada vez que se niega una escritura por falta de clave: para avisar a la app. */
    var onRefused: (String) -> Unit = {}
    /** Para medir (pruebas): bytes leídos del disco. */
    var onRead: (Long) -> Unit = {}

    private fun file(name: String): File {
        val f = File(dir, name)
        // Solo dentro del directorio de la app
        if (!f.canonicalPath.startsWith(dir.canonicalPath + File.separator)) throw IOException("ruta no válida")
        return f
    }

    private fun writeAtomic(f: File, bytes: ByteArray) {
        f.parentFile?.mkdirs()
        val tmp = File(f.parentFile, f.name + ".nxtmp")
        tmp.writeBytes(bytes)
        replace(tmp, f)
    }

    private fun replace(tmp: File, f: File) {
        // Reemplazo ATÓMICO: en POSIX/Android rename(2) sustituye el destino de una sola vez. Clave de la auditoría:
        // NUNCA se borra el original — en el peor caso no se instala el nuevo (y se lanza), pero el anterior queda
        // intacto. (Antes: f.delete() antes de confirmar el 2.º rename podía, con el disco lleno o un error de E/S,
        // dejar el archivo SIN original Y SIN nuevo.)
        try {
            java.nio.file.Files.move(tmp.toPath(), f.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE)
            return
        } catch (e: Throwable) {
            // Algún sistema de archivos sin ATOMIC_MOVE: rename simple (también atómico dentro del mismo dir en POSIX)
            if (tmp.renameTo(f)) return
            tmp.delete()
            throw IOException("no se pudo guardar ${f.name} (original conservado)")
        }
    }

    private fun headIsEncrypted(f: File): Boolean {
        if (!f.exists() || f.length() < MAGIC.size + IV_LEN) return false
        val head = ByteArray(MAGIC.size + IV_LEN)
        var n = 0
        f.inputStream().use { while (n < head.size) { val r = it.read(head, n, head.size - n); if (r < 0) break; n += r } }
        onRead(n.toLong())
        return isEncrypted(head)
    }

    /** Guarda texto (cifrado si hay clave). */
    fun write(name: String, text: String) {
        val f = file(name)
        val key = keyProvider()
        synchronized(lockFor(f)) {
            if (key == null || name in skip) {
                if (key == null && headIsEncrypted(f)) { refused(name); throw IOException("cifrado no disponible: no se sobrescribe $name") }
                if (key == null && name !in skip && mustEncrypt()) { refused(name); throw IOException("cifrado no disponible: no se guarda $name en claro") }
                writeAtomic(f, text.toByteArray(Charsets.UTF_8))
            } else {
                writeAtomic(f, encrypt(key, text.toByteArray(Charsets.UTF_8)))
            }
        }
    }

    private fun refused(name: String) { try { onRefused(name) } catch (e: Throwable) { } }

    /** Lee texto (null si no existe). Un archivo cifrado sin clave, o manipulado, lanza IOException. */
    fun read(name: String): String? {
        val f = file(name)
        val b = synchronized(lockFor(f)) {
            if (!f.exists()) return null
            f.readBytes()
        }
        onRead(b.size.toLong())
        if (!isEncrypted(b)) return String(b, Charsets.UTF_8)
        val key = keyProvider() ?: throw IOException("cifrado no disponible")
        return try { String(decrypt(key, b), Charsets.UTF_8) } catch (e: Exception) { throw IOException("no se pudo descifrar $name: ${e.message}") }
    }

    fun delete(name: String): Boolean { val f = file(name); return synchronized(lockFor(f)) { f.delete() } }

    /**
     * Cifra los archivos que aún están en claro. Devuelve cuántos. Se llama en cada arranque: de los ya cifrados
     * solo lee la cabecera. Los grandes se cifran por trozos (sin cargarlos enteros en memoria) y se comprueban
     * (descifrado = original) antes de sustituirlos. Un archivo que falle se salta (queda en claro y legible).
     */
    fun migrateAll(): Int {
        val key = keyProvider() ?: return 0
        var n = 0
        (dir.listFiles() ?: emptyArray()).filter { it.isFile && !it.name.endsWith(".nxtmp") && it.name !in skip && migrateOnly(it.name) }.forEach { f ->
            try {
                synchronized(lockFor(f)) {
                    if (!f.exists()) return@synchronized
                    if (headIsEncrypted(f)) return@synchronized
                    val tmp = File(f.parentFile, f.name + ".nxtmp")
                    val hash = encryptFile(key, f, tmp)
                    if (!hash.contentEquals(decryptedHash(key, tmp))) { tmp.delete(); throw IOException("comprobación fallida en ${f.name}") }
                    replace(tmp, f)
                    n++
                }
            } catch (t: Throwable) {
                // Sin memoria, disco lleno…: se queda en claro (se lee igual) y se intenta en el próximo arranque
                File(f.parentFile, f.name + ".nxtmp").delete()
            }
        }
        return n
    }

    private fun sha256() = java.security.MessageDigest.getInstance("SHA-256")

    // Cifra src en dst por trozos de 64 KB. Devuelve el SHA-256 del original.
    private fun encryptFile(key: SecretKey, src: File, dst: File): ByteArray {
        val iv = ByteArray(IV_LEN).also { rnd.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        c.updateAAD(MAGIC)
        val md = sha256()
        val buf = ByteArray(65536)
        src.inputStream().use { inp ->
            dst.outputStream().use { out ->
                out.write(MAGIC); out.write(iv)
                while (true) {
                    val r = inp.read(buf); if (r < 0) break
                    onRead(r.toLong())
                    md.update(buf, 0, r)
                    c.update(buf, 0, r)?.let { out.write(it) }
                }
                out.write(c.doFinal())
            }
        }
        return md.digest()
    }

    // SHA-256 de lo que se obtiene al descifrar el archivo (GCM comprueba la etiqueta al final)
    private fun decryptedHash(key: SecretKey, f: File): ByteArray {
        val head = ByteArray(MAGIC.size + IV_LEN)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        val md = sha256()
        val buf = ByteArray(65536)
        f.inputStream().use { inp ->
            var n = 0
            while (n < head.size) { val r = inp.read(head, n, head.size - n); if (r < 0) throw IOException("corto"); n += r }
            if (!isEncrypted(head)) throw IOException("no cifrado")
            c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, head, MAGIC.size, IV_LEN))
            c.updateAAD(MAGIC)
            while (true) {
                val r = inp.read(buf); if (r < 0) break
                c.update(buf, 0, r)?.let { md.update(it) }
            }
            md.update(c.doFinal())
        }
        return md.digest()
    }
}
