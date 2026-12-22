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
                        val tmp = tmpFor(f); writeSyncedFile(tmp, plain); if (!tmp.renameTo(f)) { tmp.delete(); return }
                    }
                }
                if (!aside.exists()) return
                val old = try { plainReader?.invoke(aside.readBytes()) } catch (e: Throwable) { null } ?: return
                val rest = if (f.exists()) f.readBytes() else ByteArray(0)
                val glue = if (old.isNotEmpty() && old[old.size - 1] != '\n'.code.toByte()) byteArrayOf('\n'.code.toByte()) else ByteArray(0)
                val tmp = tmpFor(f)
                writeSyncedFile(tmp, old + glue + rest)
                if (tmp.renameTo(f)) aside.delete() else tmp.delete()
            } catch (e: Throwable) { }
        }

        /** P7·S-4 a (A37, 21-12): ¿hay datos cifrados en reposo en esta carpeta (manifiesto o un archivo NXE)? PORQUÉ: «activado» salía
         *  solo de la preferencia «dek», que quien escribe los archivos de la app (copia, adb, root) también borra: con el Keystore lanzando
         *  se leía un claro plantado y get(create) hacía una DEK nueva encima de lo cifrado (todo lo viejo, perdido en silencio). */
        fun hayCifrado(dir: File): Boolean = try {
            File(dir, AtRestManifiesto.NOMBRE).exists() || File(dir, AtRestManifiesto.BAK).exists() ||
                (dir.listFiles() ?: emptyArray()).any { f -> f.isFile && f.name.startsWith("nexo_") && try { magiaNxe(f) } catch (e: Throwable) { false } }
        } catch (e: Throwable) { true }
        // la magia «NXE1»/«NXE2» basta (un NXE3 lleva la cabecera NXE2; fileHeadEncrypted lee 16 bytes y un NXE3 pide 25)
        private fun magiaNxe(f: File): Boolean { if (f.length() < 4) return false
            val h = ByteArray(4); f.inputStream().use { var n = 0; while (n < 4) { val r = it.read(h, n, 4 - n); if (r < 0) break; n += r } }
            return h.contentEquals(MAGIC) || h.contentEquals(MAGIC2) }
        /** Cifrado activado aquí: la preferencia «dek» O datos cifrados en disco (una vez visto, se queda: solo pasa de 0 a 1). */
        private val vistoCifrado = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
        /** Revisión en frío V-2 (h1): una carpeta apartada tras «Empezar de nuevo» también es «activado» (en disco, vale para todos los
         *  procesos y tras reiniciar): si la DEK nueva no se crea, o quien escribe no tiene clave, se falla cerrado y nada va en claro. */
        fun activado(prefDek: Boolean, dir: File): Boolean = prefDek || dir.absolutePath in vistoCifrado || (hayCifrado(dir) || hayApartado(dir)).also { if (it) vistoCifrado.add(dir.absolutePath) }
        fun hayApartado(dir: File): Boolean = (dir.listFiles() ?: emptyArray()).any { it.isDirectory && it.name.startsWith("at_rest_perdido_") }
        /** Frío 2 (h6): borrar la cuenta quita también lo apartado (datos viejos y la DEK envuelta vieja). */
        fun borrarApartados(dir: File) { (dir.listFiles() ?: emptyArray()).filter { it.isDirectory && it.name.startsWith("at_rest_perdido_") }.forEach { try { it.deleteRecursively() } catch (e: Throwable) { } }; vistoCifrado.remove(dir.absolutePath) }
        /** Frío 2 (h5): la pref «wrap» se puede plantar; solo vale el alias propio o el de un «Empezar de nuevo» (base_<dígitos>). */
        fun aliasEnvolturaValido(a: String, base: String): Boolean = a == base || (a.startsWith(base + "_") && a.length > base.length + 1 && a.substring(base.length + 1).all { it in '0'..'9' })
        /** Solo pruebas: lo que vería otro proceso (o la app tras reiniciar), sin lo visto en memoria. */
        fun olvidarVisto(dir: File) { vistoCifrado.remove(dir.absolutePath) }
        /** P7·S-4 a (v2 validador, (2) revisora): el Keystore que lanza de forma TRANSITORIA (ocupado, servicio reiniciándose) se reintenta
         *  3 veces con espera corta (≤ 2 s en total) antes de fallar cerrado; una llave invalidada para siempre no se reintenta. */
        val ESPERAS_KS = longArrayOf(250, 750)
        fun esPermanente(e: Throwable): Boolean { var c: Throwable? = e; var n = 0
            while (c != null && n++ < 8) { val k = c.javaClass.simpleName; if (k == "KeyPermanentlyInvalidatedException" || k == "UnrecoverableKeyException") return true; c = c.cause }
            return false }
        fun <T> reintentar(esperas: LongArray = ESPERAS_KS, f: () -> T): T {
            var i = 0
            while (true) {
                try { return f() } catch (e: Throwable) {
                    if (esPermanente(e) || i >= esperas.size) throw e
                    try { Thread.sleep(esperas[i]) } catch (ie: InterruptedException) { Thread.currentThread().interrupt(); throw e }
                    i++
                }
            }
        }
        /** Sin la preferencia «dek»: solo se crea una DEK nueva si no hay nada cifrado (si no, «DEK perdida»: se avisa, no se pisa). */
        fun puedeCrearDek(dir: File): Boolean = !hayCifrado(dir)
        /** P7·S-4 a2 (v1): «Empezar de nuevo» tras «DEK perdida», solo por elección del usuario. Lo de la bóveda (manifiesto, su respaldo
         *  y TODOS los nexo_*: cifrados y cualquier claro plantado) se APARTA a filesDir/at_rest_perdido_<ts>/ (no se borra: lo viejo queda
         *  ilegible sin su DEK, pero no se destruye); después ya no hay cifrado a la vista y se puede crear una DEK nueva. */
        fun apartarCifrado(dir: File, ts: Long): File {
            val dest = File(dir, "at_rest_perdido_$ts"); dest.mkdirs()
            (dir.listFiles() ?: emptyArray()).filter { f -> f.isFile && (f.name.startsWith("nexo_") || f.name == AtRestManifiesto.NOMBRE || f.name == AtRestManifiesto.BAK) }
                .forEach { f -> val to = File(dest, f.name); if (!f.renameTo(to)) { f.copyTo(to, overwrite = true); f.delete() } }
            vistoCifrado.add(dir.absolutePath) // h1: sigue exigiendo cifrado (puedeCrearDek mira solo hayCifrado: la DEK nueva se crea)
            return dest
        }

        private fun fileHeadEncrypted(f: File): Boolean {
            if (f.length() < MAGIC.size + IV_LEN) return false
            val head = ByteArray(MAGIC.size + IV_LEN)
            f.inputStream().use { var n = 0; while (n < head.size) { val r = it.read(head, n, head.size - n); if (r < 0) break; n += r } }
            return isEncrypted(head)
        }

        /** ¿Cifrado (NXE1 de builds anteriores o NXE2)? */
        fun isEncrypted(b: ByteArray): Boolean = isV1(b) || isV2(b) || isV3(b)
        fun isV1(b: ByteArray): Boolean =
            b.size >= MAGIC.size + IV_LEN && b[0] == MAGIC[0] && b[1] == MAGIC[1] && b[2] == MAGIC[2] && b[3] == MAGIC[3]
        private fun magia2(b: ByteArray): Boolean = b.size >= 5 && b[0] == MAGIC2[0] && b[1] == MAGIC2[1] && b[2] == MAGIC2[2] && b[3] == MAGIC2[3]
        fun isV2(b: ByteArray): Boolean = b.size >= V2_HEAD && magia2(b) && (b[4].toInt() and V3_BIT) == 0
        /** S4: NXE3 = cabecera «NXE2» con el bit alto del kid puesto + época u64 + iv + GCM(AAD «NXE3|nombre|kid|época»). PORQUÉ la
         *  misma magia (condición c, r2 punto 6): una build vieja ve «NXE2» con un kid que no conoce y lo NIEGA
         *  (cond6KidDesconocidoSeRechaza: falla cerrado, ni lo lee ni lo migra ni lo «bendice» como claro). */
        fun isV3(b: ByteArray): Boolean = b.size >= V3_HEAD && magia2(b) && (b[4].toInt() and V3_BIT) != 0

        // ===== S5 (prueba 3341: E-4 + P-26): formato NXE2 =====
        // Etapa a (dueño 13-12 16:36, «Opción 2»): se LEE NXE2 y se sigue escribiendo NXE1, para que cualquier vuelta atrás tras la
        // etapa b (escribir NXE2) caiga en una build que lo lee.
        // "NXE2" + kid(1) + iv(12) + AES-256-GCM(subclave, AAD = "NXE2|nombre|kid"). PORQUÉ: con AAD = MAGIC un cifrado se podía
        // poner en lugar de otro (contactos ↔ grupos) y la app lo abría; el nombre en los datos asociados lo ata a su archivo (Jetpack
        // EncryptedFile/Tink hacen igual). Subclave HKDF-SHA256 (RFC 5869) por categoría: la clave de datos nunca cifra directo. kid
        // deja lista la rotación (una llave nueva = kid nuevo, los archivos viejos se siguen abriendo con la suya).
        val MAGIC2 = byteArrayOf(0x4E, 0x58, 0x45, 0x32) // "NXE2"
        const val KID: Byte = 1
        private const val V2_HEAD = 4 + 1 + 12
        private const val V3_BIT = 0x80
        private const val V3_HEAD = 4 + 1 + 8 + 12
        private val SALT = "nexo-at-rest-v2".toByteArray(Charsets.UTF_8)

        /** Categoría por el prefijo del nombre (sin nombres ni contenido: también es lo que cuenta el diagnóstico). */
        fun categoria(name: String): String = when {
            name.startsWith("nexo_e2e_") || name.startsWith("nexo_ratchet") || name.startsWith("nexo_tor_key") ||
                name.startsWith("nexo_identity") || name.startsWith("nexo_security") || name.startsWith("nexo_fenix") -> "claves"
            name.startsWith("nexo_vault_contacts") || name.startsWith("nexo_pins") || name.startsWith("nexo_req") -> "contactos"
            name.startsWith("nexo_groups") || name.startsWith("nexo_grp") -> "grupos"
            name.startsWith("nexo_netbg_") || name.startsWith("nexo_gw_") || name.startsWith("nexo_wp_") -> "red"
            name.startsWith("nexo_vault") || name.startsWith("nexo_att_") || name.startsWith("nexo_pend") || name.startsWith("nexo_big") -> "mensajes"
            else -> "otros"
        }

        private fun hmac(k: ByteArray, d: ByteArray): ByteArray =
            javax.crypto.Mac.getInstance("HmacSHA256").run { init(javax.crypto.spec.SecretKeySpec(k, "HmacSHA256")); doFinal(d) }

        /** HKDF-SHA256 (RFC 5869), 32 bytes: extraer con la sal fija y expandir con «nexo-at-rest-v2|categoría». */
        fun subKey(dek: SecretKey, cat: String): SecretKey {
            val prk = hmac(SALT, dek.encoded)
            return javax.crypto.spec.SecretKeySpec(hmac(prk, "nexo-at-rest-v2|$cat".toByteArray(Charsets.UTF_8) + byteArrayOf(1)), "AES")
        }

        /** V-2b: qué número de clave escribe [k] y qué clave abre el número [kid] (una SecretKey sola es la 1, como siempre). */
        fun kidDe(k: SecretKey): Int = (k as? Llavero)?.kid ?: KID.toInt()
        fun llave(k: SecretKey, kid: Int): SecretKey = (if (k is Llavero) k.de(kid) else k.takeIf { kid == KID.toInt() }) ?: throw LlaveDesconocida(kid)
        class LlaveDesconocida(kid: Int) : IOException("llave $kid desconocida")

        private fun aad2(name: String, kid: Byte) = "NXE2|$name|${kid.toInt() and 0xff}".toByteArray(Charsets.UTF_8)

        /** S5 (CAMBIOS del validador 24d8fb7): la ÚNICA forma de armar el almacén fuera de las pruebas. Antes cada proceso (plugin,
         *  NetBgHome, BleSinApp, ConciertoNative) lo armaba a mano y solo el plugin llevaba la marca «cerrado»: los demás leían un claro
         *  plantado. Aquí van igual para todos la clave, la marca, `skip` (lo que el nativo lee y escribe en claro) y mustEncrypt. En
         *  Android: AtRestKey.store(ctx). AtRestFabricaTest falla si aparece `AtRestStore(` fuera de este archivo. */
        fun forApp(dir: File, book: Book, mustEncrypt: () -> Boolean, keyProvider: () -> SecretKey?): AtRestStore =
            AtRestStore(dir, keyProvider).also { it.skip = NATIVE_PLAIN; it.migrateOnly = { n -> n.startsWith("nexo_") }; it.mustEncrypt = mustEncrypt; it.book = book }

        /** Temporal ÚNICO por escritura: NetBgHome/BleSinApp abren su AtRestStore en OTRO proceso (otro cerrojo) y con un solo
         *  «nombre.nxtmp» uno truncaba el temporal del otro a mitad (13 de 60 escrituras fallaban en AtRestE4Test). */
        fun tmpFor(f: File): File = File(f.parentFile, f.name + "." + java.lang.Long.toHexString(rnd.nextLong() and 0xffffffffL).padStart(8, '0') + ".nxtmp")
        private val TMP_UNICO = Regex("""\.[0-9a-f]{8}\.nxtmp$""")
        /** Archivo al que pertenece un temporal («a.json.nxtmp» de builds anteriores o «a.json.<8 hex>.nxtmp»); null si no lo es. */
        fun tmpBase(name: String): String? = when {
            TMP_UNICO.containsMatchIn(name) -> name.replace(TMP_UNICO, "")
            name.endsWith(".nxtmp") -> name.removeSuffix(".nxtmp")
            else -> null
        }
        /** I2 (diseño 15): escribir y fd.sync() ANTES de renombrar (Android AtomicFile / Jetpack DataStore). */
        fun writeSyncedFile(f: File, bytes: ByteArray) { java.io.FileOutputStream(f).use { out -> out.write(bytes); out.flush(); out.fd.sync() } }

        /** S5 Eb: lo que escribe esta etapa (APROBADO 22:12 + CONFIRMADO 21:55): NXE2 + kid + iv + GCM(subclave por categoría, AAD). */
        fun encryptV2(dek: SecretKey, name: String, plain: ByteArray): ByteArray {
            val iv = ByteArray(IV_LEN).also { rnd.nextBytes(it) }
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, subKey(dek, categoria(name)), GCMParameterSpec(TAG_BITS, iv))
            c.updateAAD(aad2(name, KID))
            val ct = c.doFinal(plain)
            val out = ByteArray(V2_HEAD + ct.size)
            System.arraycopy(MAGIC2, 0, out, 0, 4); out[4] = KID
            System.arraycopy(iv, 0, out, 5, IV_LEN)
            System.arraycopy(ct, 0, out, V2_HEAD, ct.size)
            return out
        }
        /** S5 Eb (e2 del validador): un NXE1 que no abre en CUARENTENA_TRAS arranques seguidos se aparta (renombrado, nunca borrado)
         *  con este sufijo: así no deja la marca v2 (y con ella la bajada a NXE1) abierta para siempre. */
        const val CUARENTENA = ".nxcuarentena"
        const val CUARENTENA_TRAS = 3
        /** Cuenta de intentos fallidos por archivo (en claro: solo nombres; no empieza por «nexo_», no se migra). */
        const val INTENTOS = ".nxreposo_intentos"
        /** CAMBIOS del validador 23:20 (KCV, como el id de clave de Tink o el KCV de los HSM): prueba de que la clave actual es la que
         *  abrió los NXE1 de este teléfono. Solo un NXE1 que abre prueba la clave (un NXE2 o un claro cifrado los escribe cualquier clave). */
        const val KCV = ".nxreposo_kcv"
        fun kcv(key: SecretKey): String = hmac(key.encoded, "nexo-at-rest-kcv".toByteArray(Charsets.UTF_8)).copyOf(8).joinToString("") { "%02x".format(it) }

        private fun aad3(name: String, kid: Int, e: Long) = "NXE3|$name|$kid|$e".toByteArray(Charsets.UTF_8)
        fun epocaDe(b: ByteArray): Long = java.nio.ByteBuffer.wrap(b, 5, 8).long
        /** S4: la época va en la cabecera Y en el AAD: cambiarla rompe el tag; un NXE3 viejo abre pero con su época vieja (veredicto). */
        fun encryptV3(dek: SecretKey, name: String, plain: ByteArray, epoca: Long): ByteArray {
            val iv = ByteArray(IV_LEN).also { rnd.nextBytes(it) }
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, subKey(dek, categoria(name)), GCMParameterSpec(TAG_BITS, iv))
            val kid = kidDe(dek)
            c.updateAAD(aad3(name, kid, epoca))
            val ct = c.doFinal(plain)
            val out = ByteArray(V3_HEAD + ct.size)
            System.arraycopy(MAGIC2, 0, out, 0, 4); out[4] = (kid or V3_BIT).toByte()
            java.nio.ByteBuffer.wrap(out, 5, 8).putLong(epoca)
            System.arraycopy(iv, 0, out, 13, IV_LEN)
            System.arraycopy(ct, 0, out, V3_HEAD, ct.size)
            return out
        }
        fun decryptV3(dek: SecretKey, name: String, data: ByteArray): ByteArray {
            if (!isV3(data)) throw IOException("no es NXE3")
            val kid = data[4].toInt() and 0x7f; val k = llave(dek, kid)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, subKey(k, categoria(name)), GCMParameterSpec(TAG_BITS, data, 13, IV_LEN))
            c.updateAAD(aad3(name, kid, epocaDe(data)))
            return c.doFinal(data, V3_HEAD, data.size - V3_HEAD)
        }

        fun decryptV2(dek: SecretKey, name: String, data: ByteArray): ByteArray {
            if (!isV2(data)) throw IOException("no es NXE2")
            val kid = data[4]
            if (kid != KID) throw IOException("llave $kid desconocida")
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, subKey(llave(dek, KID.toInt()), categoria(name)), GCMParameterSpec(TAG_BITS, data, 5, IV_LEN))
            c.updateAAD(aad2(name, kid))
            return c.doFinal(data, V2_HEAD, data.size - V2_HEAD)
        }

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

        /** NXE1 (builds anteriores; también la autoprueba de AtRestKey y lo apartado por ensurePlain). */
        fun decrypt(key: SecretKey, data: ByteArray): ByteArray {
            if (!isV1(data)) throw IOException("no es un archivo cifrado")
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, llave(key, KID.toInt()), GCMParameterSpec(TAG_BITS, data, MAGIC.size, IV_LEN))
            c.updateAAD(MAGIC)
            return c.doFinal(data, MAGIC.size + IV_LEN, data.size - MAGIC.size - IV_LEN)
        }

        // Grande 15 E1 (docs/diseños_grandes/15_i2_hermanos.md; cond. 4–5 del validador 13-12 22:45): lo de 15 para los archivos que NO
        // pasan por esta clase (NetForApp, NetChunkSpool…). Android AtomicFile / Jetpack DataStore / SQLite «Atomic Commit».
        /** Gancho de prueba: «write:», «sync:», «move:», «syncdir:» + nombre del destino; puede lanzar para simular el fallo. */
        @Volatile var ioHook: ((String) -> Unit)? = null
        private val fileLocks = java.util.concurrent.ConcurrentHashMap<String, Any>()
        /** UN cerrojo por ARCHIVO (ruta canónica) para todo el proceso: dos objetos sobre el mismo archivo no se pisan (cond. 5). */
        fun fileLock(f: File): Any = fileLocks.computeIfAbsent(try { f.canonicalPath } catch (e: IOException) { f.absolutePath }) { Any() }
        /** La carpeta no deja fsync (algún sistema): se anota una vez para el diagnóstico y se sigue. */
        @Volatile var dirSyncFallo: String? = null
        /** temporal único → escribir → fd.sync() → mover (ATOMIC_MOVE) → fsync de la carpeta. Si falla, borra el temporal y LANZA: nunca
         *  escribe encima del original (ni «plan B»). Nunca en el hilo principal (cond. 3 de la revisora).
         *  [medir]=false (CAMBIOS 287656a) para el propio registro y el informe de fallos: medir avisa por onSync = remLog, que re-entra en
         *  NativeLog con su cerrojo y, en un crash del hilo principal, notifica antes de cerrar (app congelada) y ensucia `principal=`. */
        fun replaceSynced(f: File, medir: Boolean = true, write: (java.io.OutputStream) -> Unit) {
            f.parentFile?.mkdirs()
            val tmp = tmpFor(f); val n = f.name
            val t0 = System.nanoTime()
            try {
                java.io.FileOutputStream(tmp).use { out ->
                    ioHook?.invoke("write:$n"); write(out); out.flush()
                    ioHook?.invoke("sync:$n"); out.fd.sync()
                }
                moverSinSync(tmp, f)
            } catch (e: Throwable) { tmp.delete(); throw e }
            syncDir(f.parentFile)
            if (medir) medirSync((System.nanoTime() - t0) / 1_000_000)
        }
        private fun moverSinSync(tmp: File, f: File) {
            ioHook?.invoke("move:${f.name}")
            try { java.nio.file.Files.move(tmp.toPath(), f.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE) }
            catch (e: java.nio.file.AtomicMoveNotSupportedException) { if (!tmp.renameTo(f)) throw IOException("no se pudo guardar ${f.name} (original conservado)") }
        }
        /** Grande 15 E2 (BigNet `.part`): mueve un temporal YA sincronizado por quien lo escribió → fsync de la carpeta. Si no se puede,
         *  LANZA y el temporal queda (sirve para reanudar); nunca copia encima del destino. */
        fun moveSynced(tmp: File, f: File) { moverSinSync(tmp, f); syncDir(f.parentFile) }
        /** Grande 15 E2 (`.part` por tramos): flush → fd.sync() de un archivo que se sigue escribiendo; se mide como los demás. */
        fun syncOpen(out: java.io.FileOutputStream, nombre: String) {
            val t0 = System.nanoTime()
            out.flush(); ioHook?.invoke("sync:$nombre"); out.fd.sync()
            medirSync((System.nanoTime() - t0) / 1_000_000)
        }
        /** Grande 15 E2 (cond. 7 del validador 96514a1): añadir al final y fd.sync() ANTES de volver: con ese «guardado» sale la ✓✓;
         *  un corte de luz justo después ya no pierde un mensaje dado por entregado. Si algo falla, LANZA (quien llama devuelve false). */
        fun appendSynced(f: File, bytes: ByteArray) {
            f.parentFile?.mkdirs()
            val n = f.name; val t0 = System.nanoTime()
            java.io.FileOutputStream(f, true).use { out ->
                ioHook?.invoke("write:$n"); out.write(bytes); out.flush()
                ioHook?.invoke("sync:$n"); out.fd.sync()
            }
            medirSync((System.nanoTime() - t0) / 1_000_000)
        }
        /** Cond. 8 de la revisora (7e693ae): trozos del spool dañados (sin cabecera válida o crc distinto) que se descartan al arrancar
         *  o al drenar; antes se borraban en silencio. Se vuelven a pedir: no se pierde nada ya entregado. */
        val danados = java.util.concurrent.atomic.AtomicInteger()
        /** Cond. 3 de la revisora: el hilo principal (lo pone el plugin al cargar). Un sync en él se cuenta y se avisa. */
        @Volatile var hiloPrincipal: Thread? = null
        /** El plugin lo dirige a su registro: sync en el hilo principal, sync lento nuevo (máximo duplicado, ≥ 50 ms). */
        @Volatile var onSync: (String) -> Unit = {}
        private val syncN = java.util.concurrent.atomic.AtomicInteger()
        private val syncTotal = java.util.concurrent.atomic.AtomicLong()
        private val syncMax = java.util.concurrent.atomic.AtomicLong()
        private val syncPrincipal = java.util.concurrent.atomic.AtomicInteger()
        @Volatile private var syncAvisado = 25L
        private fun medirSync(ms: Long) {
            syncN.incrementAndGet(); syncTotal.addAndGet(ms); syncMax.accumulateAndGet(ms) { a, b -> maxOf(a, b) }
            val principal = Thread.currentThread() === hiloPrincipal
            if (principal) syncPrincipal.incrementAndGet()
            if (principal || ms >= 2 * syncAvisado) { if (ms >= 2 * syncAvisado) syncAvisado = ms; onSync(syncLinea()) }
        }
        /** Línea del diagnóstico: «REPOSO t=n max=Xms total=Yms principal=N trimFallos=M danados=D [dir=Causa]». Si sube, juntar escrituras, nunca
         *  quitar el sync (diseño 15 §3). */
        fun syncLinea(): String = "REPOSO t=${syncN.get()} max=${syncMax.get()}ms total=${syncTotal.get()}ms principal=${syncPrincipal.get()}" +
            " trimFallos=${NetForApp.trimFallos} danados=${danados.get()}" + AtRestManifiesto.anclaLinea() + (dirSyncFallo?.let { " dir=$it" } ?: "")
        /** fsync de la carpeta tras renombrar (sin él, tras un corte de luz el renombrado puede no quedar). */
        fun syncDir(d: File?) {
            if (d == null) return
            ioHook?.invoke("syncdir:${d.name}")
            try { java.nio.channels.FileChannel.open(d.toPath(), java.nio.file.StandardOpenOption.READ).use { it.force(true) } }
            catch (e: Throwable) { if (dirSyncFallo == null) dirSyncFallo = e.javaClass.simpleName }
        }
    }

    // Un cerrojo por archivo (el mismo para todo el proceso, cond. 5 de 15): guardar las claves antes de un envío no espera a que se lea,
    // guarde o migre un vídeo, y NetForApp/NetChunkSpool comparten el de su archivo
    private fun lockFor(f: File): Any = fileLock(f)
    /** Archivos que el código nativo lee directamente (no pasan por aquí): se dejan en claro. */
    var skip: Set<String> = emptySet()
    /** Qué archivos en claro migra migrate() (solo los de la carpeta, no subcarpetas). Por defecto, todos. */
    var migrateOnly: (String) -> Boolean = { true }
    /** Seguridad 07-12: true = el cifrado en reposo ya se activó en este teléfono (existe la clave de datos). Entonces, sin clave (Keystore
     *  que falla), lo que no está en `skip` NO se escribe en claro: lanza IOException (la app lo trata como fallo de escritura y
     *  reintenta; los mensajes siguen en memoria). Falso solo en la primera instalación antes de crear la clave (o un teléfono cuyo
     *  Keystore nunca funcionó): ahí se escribe en claro (con aviso, onPlain) y migrate() lo cifra en cuanto haya clave. */
    var mustEncrypt: () -> Boolean = { false }
    /** Se llama (con el nombre del archivo) cada vez que se niega una escritura por falta de clave: para avisar a la app. */
    var onRefused: (String) -> Unit = {}
    /** S5/P-27: se guardó en claro por no haber clave (nunca la hubo): para avisar y contarlo (nada se pierde en silencio). */
    var onPlain: (String) -> Unit = {}
    /** S5/I2: un cifrado que no abre (manipulado, de otro archivo o llave desconocida): «dañado», distinto de «en claro»; nunca se borra. */
    var onDamaged: (String) -> Unit = {}
    private val faltaNoSeAvisada = java.util.concurrent.atomic.AtomicBoolean(false) // S5 resto c1
    /** Para medir (pruebas): bytes leídos del disco. */
    var onRead: (Long) -> Unit = {}
    /** Registro (pruebas): «sync:nombre» y «move:nombre», en el orden en que pasan. */
    var trace: (String) -> Unit = {}
    /** S5 Eb: bytes libres en la carpeta (pruebas lo cambian). Sin el doble del archivo + margen, no se migra (se queda NXE1 legible). */
    var libre: () -> Long = { dir.usableSpace }

    /** S5/E-4 (condición 5, APROBACIONES 13-12 16:45): la marca «cerrado» = ya no queda nada en claro, desde ahora un claro es
     *  plantado. Va FUERA de los archivos y de las preferencias (en la app, un alias del AndroidKeyStore: AtRestKey.book), porque quien
     *  escribe los archivos (respaldo, adb) también escribe las preferencias. Solo pasa de 0 a 1; la quita borrar la cuenta.
     *  PORQUÉ sin contador por archivo: el mismo atacante escribe las preferencias, y otro proceso (NetBgHome) vería un contador
     *  viejo y daría por mala una versión buena; volver un archivo ENTERO a una versión vieja queda como residual aceptado (dueño 16:36). */
    /** S5 Eb: la marca «v2» (mismo sitio que «cerrado»: en la app, otro alias del AndroidKeyStore) = ya no queda ningún NXE1; desde
     *  ahí un NXE1 es una vuelta atrás plantada (anti-bajada): ni se lee ni se migra. Solo pasa de 0 a 1. */
    /** S4: «v3» (todo NXE3 y en el manifiesto; desde ahí un NXE2 es plantado) y el ANCLA = la G del manifiesto guardada fuera del
     *  disco (en la app, un alias del Keystore `nexo_at_rest_g_<G>`; ancla() lanza si el Keystore no responde: falla cerrado). */
    interface Book { fun closed(): Boolean; fun setClosed(); fun v2(): Boolean = false; fun setV2() {}
        fun v3(): Boolean = false; fun setV3() {}
        /** Anclas vivas (normalmente una; dos solo en la caída entre crear la nueva y borrar la vieja). soltarAnclas deja solo [vivo]. */
        fun anclas(): List<Long> = emptyList(); fun setAncla(g: Long) {}; fun soltarAnclas(vivo: Long) {} }
    class MemBook : Book {
        @Volatile private var v = false; @Volatile private var w = false; @Volatile private var x = false
        val anclas = java.util.concurrent.ConcurrentSkipListSet<Long>()
        override fun closed() = v; override fun setClosed() { v = true }
        override fun v2() = w; override fun setV2() { w = true }
        override fun v3() = x; override fun setV3() { x = true }
        override fun anclas() = anclas.toList(); override fun setAncla(g: Long) { anclas.add(g) }
        override fun soltarAnclas(vivo: Long) { anclas.removeIf { it != vivo } }
    }
    var book: Book = MemBook()
    /** S4: épocas por archivo, lápidas y contadores autenticados (AtRestManifiesto). */
    val manifiesto = AtRestManifiesto(dir, { book }, keyProvider)
    /** S4 r2 punto 1: ancla en onPause/onStop. */
    fun anclar() = manifiesto.anclar()
    private fun critico(name: String) = categoria(name) == "claves"

    /** Resultado de migrate() (I2, diseño 15): nada se traga. enClaro por categoría, sin nombres ni contenido. */
    class Resultado(val cifrados: Int, val enClaro: Map<String, Int>, val causas: List<String>, val huerfanos: Int, val cerrado: Boolean,
                    val v2: Boolean = false, val nxe1: Int = 0, val cuarentena: Int = 0, val v3: Boolean = false, val nxe2: Int = 0,
                    val nxe3: Int = 0, val manifiesto: String = "") {
        /** Línea del diagnóstico. */
        fun linea(): String = "REPOSO cifrados=$cifrados claro=${enClaro.values.sum()}" +
            (if (enClaro.isEmpty()) "" else " " + enClaro.entries.joinToString(",") { "${it.key}:${it.value}" }) +
            " huerfanos=$huerfanos cerrado=${if (cerrado) 1 else 0} v2=${if (v2) 1 else 0} nxe1=$nxe1 cuarentena=$cuarentena v3=${if (v3) 1 else 0} nxe2=$nxe2 nxe3=$nxe3 mf=$manifiesto" + (if (causas.isEmpty()) "" else " causa=" + causas.distinct().take(3).joinToString(";"))
    }

    private fun file(name: String): File {
        val f = File(dir, name)
        // Solo dentro del directorio de la app
        if (!f.canonicalPath.startsWith(dir.canonicalPath + File.separator)) throw IOException("ruta no válida")
        return f
    }

    private fun writeAtomic(f: File, bytes: ByteArray) {
        f.parentFile?.mkdirs()
        val tmp = tmpFor(f)
        try { writeSyncedFile(tmp, bytes) } catch (e: Throwable) { tmp.delete(); throw e }
        trace("sync:" + f.name)
        replace(tmp, f)
    }

    private fun replace(tmp: File, f: File) {
        // Reemplazo ATÓMICO: en POSIX/Android rename(2) sustituye el destino de una sola vez. Clave de la auditoría:
        // NUNCA se borra el original — en el peor caso no se instala el nuevo (y se lanza), pero el anterior queda
        // intacto. (Antes: f.delete() antes de confirmar el 2.º rename podía, con el disco lleno o un error de E/S,
        // dejar el archivo SIN original Y SIN nuevo.)
        try {
            java.nio.file.Files.move(tmp.toPath(), f.toPath(), java.nio.file.StandardCopyOption.ATOMIC_MOVE)
            trace("move:" + f.name)
            return
        } catch (e: Throwable) {
            // Algún sistema de archivos sin ATOMIC_MOVE: rename simple (también atómico dentro del mismo dir en POSIX)
            if (tmp.renameTo(f)) { trace("move:" + f.name); return }
            tmp.delete()
            throw IOException("no se pudo guardar ${f.name} (original conservado)")
        }
    }

    private fun readHead(f: File): ByteArray {
        if (!f.exists()) return ByteArray(0)
        val head = ByteArray(V3_HEAD)
        var n = 0
        f.inputStream().use { while (n < head.size) { val r = it.read(head, n, head.size - n); if (r < 0) break; n += r } }
        onRead(n.toLong())
        return head.copyOf(n)
    }

    private fun headIsEncrypted(f: File): Boolean = isEncrypted(readHead(f))

    /** Guarda texto (cifrado si hay clave; etapa b: NXE2). */
    fun write(name: String, text: String) {
        val f = file(name)
        val key = keyProvider()
        synchronized(lockFor(f)) {
            if (key == null || name in skip) {
                if (key == null && headIsEncrypted(f)) { refused(name); throw IOException("cifrado no disponible: no se sobrescribe $name") }
                if (key == null && name !in skip && mustEncrypt()) { refused(name); throw IOException("cifrado no disponible: no se guarda $name en claro") }
                writeAtomic(f, text.toByteArray(Charsets.UTF_8))
                if (key == null && name !in skip) try { onPlain(name) } catch (e: Throwable) { }
            } else {
                val plano = text.toByteArray(Charsets.UTF_8)
                manifiesto.escribir(name, critico(name)) { e -> writeAtomic(f, encryptV3(claveYa(), name, plano, e)) } // V-2b: la clave, dentro del cerrojo
            }
        }
    }

    private fun refused(name: String) { try { onRefused(name) } catch (e: Throwable) { } }

    /** Lee texto (null si no existe). Lanza IOException si: está cifrado y no hay clave; no abre (manipulado, de otro archivo: NXE2
     *  lleva el nombre en los datos asociados; llave desconocida); está en claro con la marca «cerrado» (E-4), salvo `skip`. */
    fun read(name: String): String? = leer(name, true)
    private fun leer(name: String, reintento: Boolean): String? {
        val f = file(name)
        val b = synchronized(lockFor(f)) {
            if (!f.exists()) {
                // S4 r2 punto 5: el manifiesto lo da por vivo y falta = borrado selectivo, distinto de «vacío» (el legítimo deja lápida)
                // S5 resto: si no se sabe (manifiesto ilegible/vuelto atrás) y ya hubo NXE3 (v3; si la marca no se lee, se da por puesta),
                // falta también es REPOSO_FALTA + aviso: falla cerrado y visible, nunca «vacío». Sin v3 (vieja o primera vez), como antes.
                val viv = if (name in skip || keyProvider() == null) AtRestManifiesto.Vivo.NO else manifiesto.vivo(name)
                if (viv == AtRestManifiesto.Vivo.SI) { try { onDamaged(name) } catch (x: Throwable) { }; throw IOException("REPOSO_FALTA $name") }
                if (viv == AtRestManifiesto.Vivo.NO_SE && try { book.v3() } catch (e: Throwable) { true }) { // aviso UNA vez por arranque, no por archivo (c1); cada lectura sigue fallando cerrado
                    if (!faltaNoSeAvisada.getAndSet(true)) { try { onDamaged(name) } catch (x: Throwable) { } }
                    throw IOException("REPOSO_FALTA $name")
                }
                return null
            }
            f.readBytes()
        }
        onRead(b.size.toLong())
        if (!isEncrypted(b)) {
            if (name !in skip && try { book.closed() } catch (e: Throwable) { true }) throw IOException("$name está en claro con el cifrado cerrado: no se lee")
            return String(b, Charsets.UTF_8)
        }
        if (isV1(b) && name !in skip && try { book.v2() } catch (e: Throwable) { true }) throw IOException("$name en NXE1 con la marca v2: vuelta atrás, no se lee")
        // S4: NXE2 plantado con la marca v3, o encima de un NXE3 que el manifiesto conoce = vuelta atrás (no se lee)
        if (isV2(b) && name !in skip && (try { book.v3() } catch (e: Throwable) { true } || (manifiesto.epoca(name) ?: 0L) != 0L)) {
            try { onDamaged(name) } catch (x: Throwable) { }; throw IOException("$name en NXE2 con la marca v3 o en el manifiesto: vuelta atrás, no se lee") }
        val key = keyProvider() ?: throw IOException("cifrado no disponible")
        val texto = try { String(if (isV3(b)) decryptV3(key, name, b) else if (isV2(b)) decryptV2(key, name, b) else decrypt(key, b), Charsets.UTF_8) }
        catch (e: LlaveDesconocida) {
            // V-2b: el cambio de clave acabó entre leer el archivo y pedir la clave: en disco ya está con la nueva
            if (reintento && !synchronized(lockFor(f)) { if (f.exists()) f.readBytes() else ByteArray(0) }.contentEquals(b)) return leer(name, false)
            try { onDamaged(name) } catch (x: Throwable) { }; throw IOException("no se pudo descifrar $name: ${e.message}") }
        catch (e: Exception) { try { onDamaged(name) } catch (x: Throwable) { }; throw IOException("no se pudo descifrar $name: ${e.message}") }
        if (isV3(b)) {
            // S4: época menor que la del manifiesto = archivo viejo copiado encima («manipulado», como un tag malo); +1 = caída a medias
            val e = epocaDe(b)
            when (manifiesto.veredicto(name, e)) {
                AtRestManifiesto.Veredicto.VALE -> {}
                AtRestManifiesto.Veredicto.REPARAR -> manifiesto.reparar(name, e)
                AtRestManifiesto.Veredicto.VIEJO -> {
                    // CAMBIOS 1 (revisora 12:27): otro proceso pudo escribir archivo y manifiesto entre nuestra lectura y la vista.
                    // Una sola relectura (archivo + vista nueva) antes de darlo por manipulado.
                    if (!reintento) { try { onDamaged(name) } catch (x: Throwable) { }; throw IOException("no se pudo descifrar $name: época $e vieja (rollback)") }
                    manifiesto.olvidar()
                    val b2 = synchronized(lockFor(f)) { if (f.exists()) f.readBytes() else ByteArray(0) }
                    if (!b2.contentEquals(b) && isV3(b2)) return leer(name, false)
                    if (manifiesto.veredicto(name, e) == AtRestManifiesto.Veredicto.VIEJO) {
                        try { onDamaged(name) } catch (x: Throwable) { }; throw IOException("no se pudo descifrar $name: época $e vieja (rollback)") }
                }
            }
        }
        return texto
    }

    /** S4 r2 punto 5: con clave, el borrado deja una lápida en el manifiesto (antes de borrar). */
    fun delete(name: String): Boolean {
        val f = file(name)
        return synchronized(lockFor(f)) {
            // CAMBIOS 2 (revisora 12:27): sin clave no hay lápida posible (el manifiesto va cifrado): un cifrado no se borra (como write)
            if (name !in skip && keyProvider() == null && headIsEncrypted(f)) { refused(name); throw IOException("cifrado no disponible: no se borra $name") }
            if (name !in skip && keyProvider() != null && (manifiesto.epoca(name) ?: 0L) > 0L) manifiesto.borrar(name) { f.delete() } else f.delete()
        }
    }

    /** Compatibilidad: cuántos se cifraron ahora. */
    fun migrateAll(): Int = migrate().cifrados

    /**
     * Al arrancar. (1) Borra los temporales huérfanos de una caída (pueden ir en claro): solo los de esta clase con más de 60 s (uno
     * reciente puede ser de otro proceso a mitad) y nunca los de la escucha sin la app (`nexo_netbg_*`, otro proceso). (2) Con clave,
     * cifra lo que está en claro mientras no haya marca «cerrado»; con la marca, un claro es plantado: se cuenta y se deja (ni se
     * cifra, que sería «bendecirlo», ni se borra; read() no lo abre). (3) Si no queda ningún claro, pone la marca. Los grandes se
     * cifran por trozos y se comprueban (descifrado = original) antes de sustituirlos; un fallo se cuenta (no se traga).
     */
    fun migrate(): Resultado {
        val enClaro = HashMap<String, Int>(); val causas = ArrayList<String>()
        var n = 0; var huerfanos = 0
        val all = dir.listFiles() ?: emptyArray()
        val ahora = System.currentTimeMillis()
        all.forEach { t ->
            val base = tmpBase(t.name) ?: return@forEach
            if (!t.isFile || base in skip || !migrateOnly(base) || base.startsWith("nexo_netbg_") || ahora - t.lastModified() < 60_000L) return@forEach
            try { synchronized(lockFor(File(dir, base))) { if (t.delete()) huerfanos++ } } catch (e: Throwable) { }
        }
        val key = keyProvider() ?: return Resultado(0, emptyMap(), listOf("sin clave"), huerfanos, book.closed(), try { book.v2() } catch (e: Throwable) { false })
        val cerrado = try { book.closed() } catch (e: Throwable) { true }
        val v2 = try { book.v2() } catch (e: Throwable) { true }
        val v3 = try { book.v3() } catch (e: Throwable) { true } // S4: falla cerrado (Keystore que lanza: ni se sube a NXE3 ni se ponen marcas)
        val subir = ArrayList<File>(); var nxe2 = 0
        val intentos = leerIntentos(); var intentosCambio = false
        var nxe1 = 0; var cuarentena = 0
        val malos = ArrayList<File>()
        var v1Abrio = false
        all.filter { it.isFile && tmpBase(it.name) == null && it.name !in skip && migrateOnly(it.name) && !it.name.endsWith(CUARENTENA) && it.name != INTENTOS && it.name != KCV && !it.name.startsWith(AtRestManifiesto.NOMBRE) }.forEach { f ->
            val cat = categoria(f.name)
            try {
                synchronized(lockFor(f)) {
                    if (!f.exists()) return@synchronized
                    val head = readHead(f)
                    // S4 r2 punto 6: NXE2 → NXE3 (abajo, críticos primero). Con v3, o si el manifiesto ya conoce el nombre, es plantado
                    if (isV2(head)) { if (v3 || (manifiesto.epoca(f.name) ?: 0L) != 0L) { nxe2++; causas.add("NXE2 plantado") } else subir.add(f); return@synchronized }
                    val esV1 = isV1(head)
                    if (!esV1 && isEncrypted(head)) return@synchronized
                    if (!esV1 && cerrado) { enClaro[cat] = (enClaro[cat] ?: 0) + 1; causas.add("claro con el cifrado cerrado"); return@synchronized }
                    // S5 Eb: con la marca v2 un NXE1 es plantado: se cuenta y se deja (pasarlo a NXE2 sería «bendecirlo»; read() no lo abre)
                    if (esV1 && v2) { nxe1++; causas.add("NXE1 con la marca v2"); return@synchronized }
                    // S5 Eb (revisora): sin el doble del archivo + 1 MB libre no se empieza; se queda como está (legible) y se reintenta
                    if (libre() < f.length() * 2 + (1L shl 20)) { if (esV1) nxe1++ else enClaro[cat] = (enClaro[cat] ?: 0) + 1; causas.add("sin espacio"); return@synchronized }
                    val tmp = tmpFor(f)
                    try {
                        val hash = try { transcode(key, f, tmp, esV1) } catch (e: javax.crypto.AEADBadTagException) {
                            // e2: un NXE1 que no abre (corrupto o plantado): se decide al final de la vuelta (CAMBIOS 2 de la revisora 22:40)
                            malos.add(f); nxe1++; causas.add("NXE1 no abre")
                            return@synchronized
                        }
                        if (!hash.contentEquals(decryptedHash(key, tmp, f.name))) throw IOException("comprobación fallida")
                        trace("sync:" + f.name)
                        replace(tmp, f)
                        // e1 (validador): fsync del DIRECTORIO tras el rename (si no, un corte de luz puede dejar el nombre viejo)
                        syncDir(dir); trace("syncdir")
                        if (intentos.remove(f.name) != null) intentosCambio = true
                        if (esV1) v1Abrio = true
                        n++
                    } finally { tmp.delete() }
                }
            } catch (t: Throwable) {
                // Sin memoria, disco lleno…: se queda como estaba (se lee igual), se cuenta y se intenta en el próximo arranque
                if (isV1(try { readHead(f) } catch (e: Throwable) { ByteArray(0) })) nxe1++ else enClaro[cat] = (enClaro[cat] ?: 0) + 1
                causas.add(t.javaClass.simpleName + (t.message?.let { ": " + it.take(40) } ?: ""))
            }
        }
        // e2 + CAMBIOS 2 (revisora 22:40): el intento solo cuenta si la clave está PROBADA en esta vuelta (otro archivo abrió con ella:
        // migrado ahora o un NXE2 que abre). Con una clave rotada/equivocada no abre nada: no se cuenta ni se aparta nada, y como esos
        // NXE1 siguen pendientes tampoco se pone la marca v2. Tras CUARENTENA_TRAS arranques con la clave probada, a cuarentena.
        if (malos.isNotEmpty()) {
            val claveOk = v1Abrio || leerKcv() == kcv(key)
            if (!claveOk) causas.add("la clave no abre ningún archivo: no se cuenta")
            else malos.forEach { f ->
                try {
                    synchronized(lockFor(f)) {
                        val k = (intentos[f.name] ?: 0) + 1; intentosCambio = true
                        if (k < CUARENTENA_TRAS) { intentos[f.name] = k; return@synchronized }
                        val q = File(dir, f.name + "." + System.currentTimeMillis().toString(16) + CUARENTENA)
                        if (!f.renameTo(q)) throw IOException("cuarentena: no se pudo apartar")
                        syncDir(dir); intentos.remove(f.name); cuarentena++; nxe1--
                        try { onDamaged(f.name) } catch (x: Throwable) { }
                    }
                } catch (t: Throwable) { causas.add("cuarentena: " + (t.message ?: "")) }
            }
        }
        // S4: NXE2 → NXE3, archivo por archivo (cada uno con su manifiesto). Un fallo lo deja NXE2 (legible) y sin la marca v3.
        var nxe3 = 0
        subir.sortedBy { if (critico(it.name)) 0 else 1 }.forEach { f ->
            try {
                synchronized(lockFor(f)) {
                    if (!f.exists()) return@synchronized
                    val b = f.readBytes()
                    if (!isV2(b)) return@synchronized
                    val plano = decryptV2(key, f.name, b)
                    manifiesto.escribir(f.name, critico(f.name)) { e -> writeAtomic(f, encryptV3(claveYa(), f.name, plano, e)) }
                    nxe3++
                }
            } catch (t: Throwable) { nxe2++; causas.add("NXE3: " + t.javaClass.simpleName + (t.message?.let { ": " + it.take(40) } ?: "")) }
        }
        if (v1Abrio && leerKcv() == null) guardarKcv(kcv(key))
        if (intentosCambio) guardarIntentos(intentos)
        if (!cerrado && enClaro.isEmpty()) try { book.setClosed() } catch (e: Throwable) { causas.add("marca: no se pudo poner") }
        val cerradoYa = try { book.closed() } catch (e: Throwable) { false }
        // S5 Eb: la marca v2 solo con todo cerrado y 0 NXE1 pendientes (los de cuarentena ya no cuentan)
        if (!v2 && cerradoYa && enClaro.isEmpty() && nxe1 == 0) try { book.setV2() } catch (e: Throwable) { causas.add("marca v2: no se pudo poner") }
        val v2Ya = try { book.v2() } catch (e: Throwable) { false }
        val mf = manifiesto.estado()
        if (mf == AtRestManifiesto.Estado.ROLLBACK || mf == AtRestManifiesto.Estado.INCOMPLETO) {
            causas.add("manifiesto " + mf.name.lowercase()); try { onDamaged(AtRestManifiesto.NOMBRE) } catch (x: Throwable) { } // aviso «Datos protegidos incompletos»
        }
        // S4 r2 punto 6: la marca v3 solo cuando el manifiesto cubre todo (0 claro, 0 NXE1, 0 NXE2) y el manifiesto vale
        // (n == 0 y v2 desde el principio: lo que esta vuelta pasó de NXE1 a NXE2 aún no es NXE3; sube en la siguiente)
        if (!v3 && v2 && v2Ya && n == 0 && cerradoYa && enClaro.isEmpty() && nxe1 == 0 && nxe2 == 0 && mf == AtRestManifiesto.Estado.OK) try { book.setV3() } catch (e: Throwable) { causas.add("marca v3: no se pudo poner") }
        return Resultado(n, enClaro, causas, huerfanos, cerradoYa, v2Ya, nxe1, cuarentena, try { book.v3() } catch (e: Throwable) { false }, nxe2, nxe3, mf.name.lowercase())
    }

    private fun claveYa(): SecretKey = keyProvider() ?: throw IOException("cifrado no disponible")

    // ===== V-2b: cambio de la clave de datos (AtRestRotacion) =====
    private fun kidDeCabeza(h: ByteArray): Int = if (isV3(h)) h[4].toInt() and 0x7f else -1
    fun kidVigente(): Int = kidDe(claveYa())
    internal fun conLasDos(): Boolean = (claveYa() as? Llavero)?.aMedias == true
    internal fun algunoCon(kid: Int): Boolean = (dir.listFiles() ?: throw IOException("carpeta ilegible")).any { it.isFile && kidDeCabeza(readHead(it)) == kid }
    private fun conMagia(f: File): Boolean { val h = readHead(f); return h.size >= 4 && (h.copyOf(4).contentEquals(MAGIC) || h.copyOf(4).contentEquals(MAGIC2)) }
    /** TODO lo cifrado que hay en el disco (no lo que dice el manifiesto), con cualquier nombre y en subcarpetas: también temporales, .nxe y
     *  cuarentena, que si no abren impiden quitar la clave vieja. Fuera solo el manifiesto (se comprueba aparte) y lo apartado por «Empezar de
     *  nuevo» (va con su propia clave, que se conserva). Primero, las claves. */
    internal fun cifrados(visto: AtRestRotacion.Visto? = null): List<String> {
        if (dir.listFiles() == null) throw IOException("carpeta ilegible")
        return dir.walkTopDown().onEnter { it == dir || !it.name.startsWith("at_rest_perdido_") }.onFail { _, e -> throw e }
            .filter { it.isFile && !(it.parentFile == dir && (it.name == AtRestManifiesto.NOMBRE || it.name == AtRestManifiesto.BAK)) }
            .filter { f -> try { visto?.huellas?.get(nombreDe(f)).let { h -> h != null && h == huella(f) } || conMagia(f) } catch (e: IOException) { if (f.exists()) throw e else false } }
            .map { nombreDe(it) }.sortedBy { if (critico(it)) 0 else 1 }.toList()
    }
    private fun nombreDe(f: File) = f.relativeTo(dir).path
    /** ¿Se puede empezar? null = sí; si no, por qué. */
    internal fun listaParaCambio(): String? = if (!book.v3()) "sin marca v3" else if (manifiesto.estado() != AtRestManifiesto.Estado.OK) "manifiesto" else null
    /** Pasa [name] a la clave vigente. true = se volvió a escribir; false = ya iba con ella o ya no está. Lo nuevo se comprueba ANTES de poner.
     *  Todo dentro del cerrojo del manifiesto: quien borra la cuenta también lo toma y no puede colarse entre leer y escribir. */
    internal fun recifrar(name: String): Boolean {
        val f = file(name)
        return synchronized(lockFor(f)) {
            if (!f.exists() || kidDeCabeza(readHead(f)) == kidDe(claveYa())) return@synchronized false
            if (tmpBase(name) != null) { // abandonado (nadie tarda un día en escribir) y con la clave vieja: nunca llegó a ser el archivo
                abrirV3(claveYa(), f); if (System.currentTimeMillis() - f.lastModified() > AtRestCaja.DIA && f.delete()) return@synchronized false
                throw IOException("temporal")
            }
            if (manifiesto.acabarBorrado(name) { val b = f.readBytes(); decryptV3(claveYa(), name, b); epocaDe(b) }) return@synchronized false
            if (libre() < f.length() * 2 + (1L shl 20)) throw IOException("sin espacio")
            var hecho = false
            manifiesto.escribir(name, critico(name), { f.exists() }) { e ->
                val k = claveYa(); val plano = abrirV3(k, f); val b = encryptV3(k, name, plano, e)
                if (!decryptV3((k as? Llavero)?.sola() ?: k, name, b).contentEquals(plano)) throw IOException("comprobación fallida")
                writeAtomic(f, b); syncDir(f.parentFile); hecho = true
            }
            hecho
        }
    }
    private fun abrirV3(k: SecretKey, f: File): ByteArray {
        val name = nombreDe(f); val b = f.readBytes()
        tmpBase(name)?.let { return decryptV3(k, if (it.startsWith(AtRestManifiesto.NOMBRE)) AtRestManifiesto.NOMBRE else it, b) } // una escritura sin acabar: no manda sobre nada, basta con saber qué es
        val p = decryptV3(k, name, b)
        if (manifiesto.veredicto(name, epocaDe(b)) == AtRestManifiesto.Veredicto.VIEJO) throw IOException("época vieja")
        return p
    }
    /** El manifiesto (las dos copias) y la prueba de la clave (KCV), con la vigente. */
    internal fun manifiestoConLaVigente() = guardarKcv(kcv(claveYa()))
    internal fun conEscriturasParadas(f: () -> Unit) = manifiesto.parado(f)
    private fun huella(f: File): String = java.nio.file.Files.readAttributes(f.toPath(), java.nio.file.attribute.BasicFileAttributes::class.java).let { "${it.fileKey()}:${it.lastModifiedTime()}:${it.size()}" }
    /** Abre todo SOLO con la clave vigente (lanza si algo no abre). Con [antes], lo que no cambió desde entonces no se vuelve a abrir. */
    internal fun comprobarTodo(antes: AtRestRotacion.Visto?, cada: () -> Unit): AtRestRotacion.Visto {
        val k0 = claveYa(); val k = (k0 as? Llavero)?.sola() ?: k0; val kid = kidDe(k); val m = HashMap<String, String>()
        if (antes != null && antes.kid != kid) throw IOException("otra clave")
        for (n in cifrados(antes)) {
            cada()
            // Sin el cerrojo del archivo: con las escrituras paradas, quien escribe lo tiene y espera al del manifiesto (se bloquearían). Cada
            // archivo se cambia por renombrado: si cambia entre la huella y la lectura, la huella ya no coincide y se vuelve a abrir.
            val f = file(n); var intento = 0
            while (f.exists()) {
                try {
                    val h = huella(f)
                    if (antes == null || antes.huellas[n] != h) abrirV3(k, f)
                    m[n] = h; break
                } catch (e: Exception) { if (++intento >= 3) { if (f.exists()) throw e else break }; Thread.sleep(20L * intento) } // lo estaban escribiendo o borrando
            }
        }
        manifiesto.comprobar(k)
        return AtRestRotacion.Visto(kid, m)
    }

    private fun leerKcv(): String? = manifiesto.kcv() ?: leerKcvArchivo()
    private fun leerKcvArchivo(): String? = try { File(dir, KCV).takeIf { it.exists() }?.readText(Charsets.UTF_8)?.trim()?.takeIf { it.length == 16 } } catch (e: Throwable) { null }
    private fun guardarKcv(v: String) {
        try { manifiesto.guardarContadores(null, v) } catch (e: Throwable) { }
        try { writeAtomic(File(dir, KCV), v.toByteArray(Charsets.UTF_8)) } catch (e: Throwable) { }
    }

    private fun leerIntentos(): MutableMap<String, Int> {
        val m = HashMap<String, Int>()
        try {
            val f = File(dir, INTENTOS)
            if (f.exists()) { val o = org.json.JSONObject(f.readText(Charsets.UTF_8))
            o.keys().forEach { k -> m[k] = o.optInt(k, 0) } }
        } catch (e: Throwable) { }
        // S4 r2 punto 3: el manifiesto (autenticado) manda; borrar el archivo ya no vuelve la cuenta a 0. P7·S-4 a: con el manifiesto
        // bien, SOLO manda él (el archivo en claro no puede subir la cuenta y adelantar la cuarentena); el claro es respaldo sin manifiesto
        if (manifiesto.estado() == AtRestManifiesto.Estado.OK) { m.clear(); m.putAll(manifiesto.intentos()); return m }
        manifiesto.intentos().forEach { (k, v) -> if (v > (m[k] ?: 0)) m[k] = v }
        return m
    }
    private fun guardarIntentos(m: Map<String, Int>) {
        try { manifiesto.guardarContadores(m, null) } catch (e: Throwable) { } // r2 punto 7: escritura anclada
        try {
            val f = File(dir, INTENTOS)
            if (m.isEmpty()) { f.delete(); return }
            val o = org.json.JSONObject(); m.forEach { (k, v) -> o.put(k, v) }
            writeAtomic(f, o.toString().toByteArray(Charsets.UTF_8))
        } catch (e: Throwable) { }
    }

    private fun sha256() = java.security.MessageDigest.getInstance("SHA-256")

    // Pasa src (en claro, o NXE1 si fromV1) a dst en NXE2 por trozos de 64 KB, con fd.sync() al final. Devuelve el SHA-256 del contenido.
    // Un solo GCM sobre todo el archivo (e3: no hay trozos con su propia etiqueta que se puedan quitar o reordenar).
    private fun transcode(key: SecretKey, src: File, dst: File, fromV1: Boolean): ByteArray {
        val iv = ByteArray(IV_LEN).also { rnd.nextBytes(it) }
        val enc = Cipher.getInstance("AES/GCM/NoPadding")
        enc.init(Cipher.ENCRYPT_MODE, subKey(llave(key, KID.toInt()), categoria(src.name)), GCMParameterSpec(TAG_BITS, iv))
        enc.updateAAD(aad2(src.name, KID))
        val md = sha256()
        val buf = ByteArray(65536)
        src.inputStream().use { inp ->
            var dec: Cipher? = null
            if (fromV1) {
                val head = ByteArray(MAGIC.size + IV_LEN); var k = 0
                while (k < head.size) { val r = inp.read(head, k, head.size - k); if (r < 0) throw IOException("corto"); k += r }
                if (!isV1(head)) throw IOException("no es NXE1")
                dec = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, llave(key, KID.toInt()), GCMParameterSpec(TAG_BITS, head, MAGIC.size, IV_LEN)); updateAAD(MAGIC) }
            }
            java.io.FileOutputStream(dst).use { out ->
                out.write(MAGIC2); out.write(byteArrayOf(KID)); out.write(iv)
                fun plano(p: ByteArray?) { if (p != null && p.isNotEmpty()) { md.update(p); enc.update(p)?.let { out.write(it) } } }
                while (true) {
                    val r = inp.read(buf); if (r < 0) break
                    onRead(r.toLong())
                    if (dec != null) plano(dec.update(buf, 0, r)) else plano(buf.copyOf(r))
                }
                if (dec != null) plano(dec.doFinal())
                out.write(enc.doFinal())
                out.flush(); out.fd.sync()
            }
        }
        return md.digest()
    }

    // SHA-256 de lo que se obtiene al descifrar el archivo NXE2 (GCM comprueba la etiqueta al final)
    private fun decryptedHash(key: SecretKey, f: File, name: String): ByteArray {
        val head = ByteArray(V2_HEAD)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        val md = sha256()
        val buf = ByteArray(65536)
        f.inputStream().use { inp ->
            var n = 0
            while (n < head.size) { val r = inp.read(head, n, head.size - n); if (r < 0) throw IOException("corto"); n += r }
            if (!isV2(head) || head[4] != KID) throw IOException("no es NXE2")
            c.init(Cipher.DECRYPT_MODE, subKey(llave(key, KID.toInt()), categoria(name)), GCMParameterSpec(TAG_BITS, head, 5, IV_LEN))
            c.updateAAD(aad2(name, KID))
            while (true) {
                val r = inp.read(buf); if (r < 0) break
                c.update(buf, 0, r)?.let { md.update(it) }
            }
            md.update(c.doFinal())
        }
        return md.digest()
    }
}
