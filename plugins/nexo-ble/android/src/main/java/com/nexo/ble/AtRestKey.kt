package com.nexo.ble

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// Seguridad fase 3: la clave de datos (AES-256) del cifrado en reposo (AtRestStore), aleatoria y guardada envuelta (AES-GCM) con una
// clave del Android Keystore que no sale del chip. Sin requisito de huella: los mensajes deben poder guardarse con la app bloqueada o en
// segundo plano.
// 3192 (#87, dueño 17-11 «Ok» a guardar cifrada la configuración): movida TAL CUAL desde NexoBlePlugin.atRestDataKey (mismo alias, mismas
// preferencias, misma autoprueba) para que la escucha de internet SIN la app (NetBgHome: servicio o toque FCM en un proceso nuevo, sin
// plugin) lea con la MISMA clave lo que guardó la app. Una por proceso y con un solo cerrojo: el plugin y el servicio nunca crean dos
// claves a la vez (dos claves distintas = archivos que ya no se descifran).
object AtRestKey {
    private const val ALIAS = "nexo_at_rest_wrap_v1"
    private const val PREFS = "nexo_at_rest"
    @Volatile private var cached: SecretKey? = null
    /** La clave ya abierta, si la hay (V-2b: quien la use la pide cada vez; guardarse una copia sería seguir con la vieja tras cambiarla). */
    fun enMemoria(): SecretKey? = cached
    /** V-2b: lo que en las preferencias va con la clave (número, fecha, cambio en curso); una clave nueva empieza sin ello. */
    private val DE_LA_CLAVE = listOf("kid", "dek_ts", "dek_n", "kid_n", "wrap_n", "wrap_v")

    private fun caja(ctx: Context) = AtRestCaja(object : AtRestCaja.Prefs {
        private val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        override fun leer(k: String): String? = p.getString(k, null)
        override fun guardar(cambios: Map<String, String?>) {
            val e = p.edit(); cambios.forEach { (k, v) -> if (v == null) e.remove(k) else e.putString(k, v) }
            if (!e.commit()) throw java.io.IOException("no se pudo guardar la clave")
        }
    }, object : AtRestCaja.Chip {
        private fun ks() = AtRestStore.reintentar { KeyStore.getInstance("AndroidKeyStore").apply { load(null) } }
        private fun llave(a: String) = AtRestStore.reintentar { ks().getKey(a, null) as? SecretKey } ?: throw java.io.IOException("falta la llave del Keystore")
        override fun hay(alias: String): Boolean = AtRestStore.reintentar { ks().containsAlias(alias) }
        override fun crear(alias: String) { crearEnvoltura(alias) }
        override fun envolver(alias: String, dek: ByteArray): String = envolver(llave(alias), dek)
        override fun abrir(alias: String, blob: String): ByteArray = abrir(llave(alias), blob)
        override fun borrar(alias: String) = ks().deleteEntry(alias)
    }, ctx.filesDir, ALIAS, this)

    private fun crearEnvoltura(alias: String): SecretKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
        init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build())
        generateKey()
    }
    private fun envolver(wrap: SecretKey, k: ByteArray): String { val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, wrap)
        return Base64.encodeToString(c.iv + c.doFinal(k), Base64.NO_WRAP) }
    private fun abrir(wrap: SecretKey, s: String): ByteArray { val blob = Base64.decode(s, Base64.NO_WRAP); val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, wrap, GCMParameterSpec(128, blob, 0, 12)); return c.doFinal(blob, 12, blob.size - 12) }

    /** V-2b: cambio de la clave de datos (AtRestRotacion), para la app al arrancar. */
    fun rotacion(ctx: Context, st: AtRestStore) = AtRestRotacion(st, { caja(ctx) }, { synchronized(this) { cached = null; get(ctx, create = false) } })

    /** Seguridad 07-12: ¿se activó ya el cifrado en reposo en este teléfono (existe la clave de datos guardada)? Entonces un fallo de la
     *  clave NO puede acabar en archivos en claro (AtRestStore.mustEncrypt). Solo lee preferencias: barato. */
    fun everEnabled(ctx: Context): Boolean = AtRestStore.activado(try { ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).contains("dek") } catch (e: Throwable) { true }, ctx.filesDir)

    private const val CLOSED_ALIAS = "nexo_at_rest_closed_v1"
    /** S5/E-4 (condición 5): la marca «cerrado» (AtRestStore.Book) = un alias propio del AndroidKeyStore. PORQUÉ: quien escribe los
     *  archivos de la app (respaldo, adb) también escribe las preferencias; el Keystore no se escribe así, y containsAlias responde
     *  igual en todos los procesos (la app, NetBgHome, BleSinApp). La clave no se usa para nada: su existencia es la marca. */
    private const val V2_ALIAS = "nexo_at_rest_v2_v1"
    private const val V3_ALIAS = "nexo_at_rest_v3_v1"
    private const val ANCLA_PREF = "nexo_at_rest_g_"
    /** S4: última causa de una marca que lanzó (sale en el diagnóstico del cifrado en reposo). */
    @Volatile var causaMarca: String? = null
    private fun causa(m: String, e: Throwable) { causaMarca = "$m: ${e.javaClass.simpleName}" }
    private fun soltar(si: (Long) -> Boolean) {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        ks.aliases().toList().forEach { a -> if (a.startsWith(ANCLA_PREF)) a.removePrefix(ANCLA_PREF).toLongOrNull()?.let { if (si(it)) ks.deleteEntry(a) } }
    }
    private fun marca(alias: String) = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
        init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(128).build())
        generateKey()
    }
    fun book(ctx: Context): AtRestStore.Book = object : AtRestStore.Book {
        // S5 Eb: la marca «v2» (0 NXE1; desde ahí un NXE1 es una vuelta atrás) va igual que «cerrado»: un alias propio del Keystore
        @Volatile private var seenV2 = false
        // S4 r2 (2): marcas FAIL-CLOSED. Si el Keystore lanza, la marca cuenta como puesta (antes catch→false quitaba la prohibición
        // del claro y la anti-bajada) y se anota la causa. «cerrado» solo si el cifrado ya se activó aquí (everEnabled): un teléfono cuyo
        // Keystore nunca funcionó guarda en claro y debe poder leerlo (que el mensaje llegue); con la DEK creada, la DEK tampoco abre.
        override fun v2(): Boolean = seenV2 || try { AtRestStore.reintentar { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.containsAlias(V2_ALIAS) }.also { seenV2 = it } } catch (e: Throwable) { causa("v2", e); true }
        override fun setV2() { marca(V2_ALIAS) }
        @Volatile private var seen = false // solo pasa de 0 a 1: vista una vez, no se vuelve a preguntar al Keystore en cada lectura
        override fun closed(): Boolean = seen || try { AtRestStore.reintentar { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.containsAlias(CLOSED_ALIAS) }.also { seen = it } } catch (e: Throwable) { causa("cerrado", e); everEnabled(ctx) }
        @Volatile private var seenV3 = false
        override fun v3(): Boolean = seenV3 || try { AtRestStore.reintentar { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.containsAlias(V3_ALIAS) }.also { seenV3 = it } } catch (e: Throwable) { causa("v3", e); true }
        override fun setV3() { marca(V3_ALIAS) }
        // S4 r2 (1): ancla = la G del manifiesto en un alias `nexo_at_rest_g_<G>` (uno vivo; lanza si el Keystore no responde)
        override fun anclas(): List<Long> = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.aliases().toList()
            .mapNotNull { if (it.startsWith(ANCLA_PREF)) it.removePrefix(ANCLA_PREF).toLongOrNull() else null }
        override fun setAncla(g: Long) { marca(ANCLA_PREF + g) }
        override fun soltarAnclas(vivo: Long) { soltar { it != vivo } }
        override fun setClosed() {
            KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
                init(KeyGenParameterSpec.Builder(CLOSED_ALIAS, KeyProperties.PURPOSE_ENCRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(128).build())
                generateKey()
            }
        }
    }

    /** S5: el almacén cifrado de CUALQUIER proceso (app, escucha sin la app, BLE sin la app, concierto): misma clave, marca, skip y
     *  mustEncrypt (AtRestStore.forApp). Sin la app la clave no se crea (create = false). */
    fun store(ctx: Context, keyProvider: () -> javax.crypto.SecretKey? = { try { get(ctx, create = false) } catch (e: Throwable) { null } }): AtRestStore =
        AtRestStore.forApp(ctx.filesDir, book(ctx), { everEnabled(ctx) }, keyProvider)

    /** Seguridad 07-12 (borrado de cuenta): fuera la clave de datos (preferencias nexo_at_rest), la del Keystore que la envuelve y la copia
     *  en memoria. Lo siguiente que se guarde crea una clave nueva (los archivos de la cuenta ya se borraron: nada queda sin poder leerse). */
    /** P7·S-4 a2 (v1 validador, FOCO 0): «Empezar de nuevo» tras «DEK perdida», SOLO por elección del usuario. Aparta lo viejo
     *  (AtRestStore.apartarCifrado: no se borra), quita la DEK guardada y las anclas del manifiesto viejo (el apartado ya no manda).
     *  NO toca las marcas cerrado/v2/v3: un claro plantado nunca se lee. La siguiente escritura crea una DEK nueva (puedeCrearDek ya es true).
     *  Revisión en frío V-2: (h3) la pérdida se comprueba AQUÍ, bajo el mismo candado que get: si la clave está en memoria o vuelve a
     *  abrirse (fallo pasajero ya pasado), no se aparta nada; (h2) la DEK envuelta vieja va a la carpeta apartada (dek_vieja) y su llave de
     *  envoltura NO se borra: la nueva usa otro alias (pref «wrap»), así lo apartado se puede abrir si la pérdida fue pasajera.
     *  Devuelve la carpeta donde quedó lo viejo. */
    @Synchronized
    fun empezarDeNuevo(ctx: Context, ts: Long): java.io.File {
        if (cached != null) throw Exception("no hay DEK perdida: la clave está abierta")
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val stored = prefs.getString("dek", null)
        if (stored == null) {
            if (AtRestStore.puedeCrearDek(ctx.filesDir)) throw Exception("no hay DEK perdida: no hay datos cifrados")
        } else {
            val perdida = try { get(ctx, false); false } catch (e: Throwable) { if (e.message?.startsWith("DEK perdida") == true) true else throw e }
            if (!perdida) throw Exception("no hay DEK perdida: la clave volvió a abrirse")
        }
        val viejo = prefs.getString("wrap", ALIAS) ?: ALIAS
        val dest = AtRestStore.apartarCifrado(ctx.filesDir, ts)
        // V-2b: con un cambio de clave a medias, también la nueva y su llave
        java.io.File(dest, "dek_vieja").writeText((stored ?: "") + "\n" + viejo + (prefs.getString("dek_n", null)?.let { "\n" + it + "\n" + prefs.getString("wrap_n", "") } ?: ""))
        cached = null
        if (!prefs.edit().remove("dek").also { e -> DE_LA_CLAVE.forEach { e.remove(it) } }.putString("wrap", ALIAS + "_" + ts).commit()) throw Exception("no se pudo guardar la clave")
        try { soltar { true } } catch (e: Throwable) { }
        return dest
    }

    @Synchronized
    fun forget(ctx: Context) {
        cached = null
        try { ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().commit() } catch (e: Throwable) { }
        try { ctx.deleteSharedPreferences(PREFS) } catch (e: Throwable) { }
        // h2: todas las llaves de envoltura (la de siempre y las de cada «Empezar de nuevo»: ALIAS_<ts>)
        try { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.let { ks -> ks.aliases().toList().forEach { a -> if (a == ALIAS || a.startsWith(ALIAS + "_")) ks.deleteEntry(a) } } } catch (e: Throwable) { }
        try { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(CLOSED_ALIAS) } catch (e: Throwable) { } // S5: cuenta nueva = sin marca
        try { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(V2_ALIAS) } catch (e: Throwable) { } // S5: cuenta nueva = sin marca
        // S4: cuenta nueva = sin v3, sin ancla y sin manifiesto (los archivos de la cuenta ya se borraron con AccountMove.wipe)
        try { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(V3_ALIAS) } catch (e: Throwable) { }
        try { soltar { true } } catch (e: Throwable) { }
        AtRestStore.borrarApartados(ctx.filesDir) // frío 2 (h6): lo apartado es de la cuenta borrada
        for (n in listOf(AtRestManifiesto.NOMBRE, AtRestManifiesto.BAK)) try { java.io.File(ctx.filesDir, n).delete() } catch (e: Throwable) { }
    }

    /**
     * La clave de datos. create = true (la app): la crea si aún no existe. create = false (sin la app): solo usa una que ya existe;
     * si no hay, null (en ese teléfono el cifrado en reposo no está activo: los archivos se leen en claro, como en la app).
     * Lanza si el Keystore falla o la autoprueba no pasa (quien llama lo apunta).
     */
    @Synchronized
    fun get(ctx: Context, create: Boolean): SecretKey? {
        cached?.let { return it }
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val stored = prefs.getString("dek", null)
        var alias = prefs.getString("wrap", ALIAS) ?: ALIAS // h2: tras «Empezar de nuevo», la envoltura nueva tiene otro alias
        // frío 2 (h5): un alias plantado nunca se usa (generar encima pisaría otra llave del Keystore): falla cerrado sin crear nada
        if (!AtRestStore.aliasEnvolturaValido(alias, ALIAS)) throw Exception("alias de envoltura no válido")
        if (stored == null && !create) return null
        val ks = AtRestStore.reintentar { KeyStore.getInstance("AndroidKeyStore").apply { load(null) } }
        // frío 2 (h7): sin «dek» y con lo apartado, la DEK nueva no se envuelve con la llave vieja (la de lo apartado se conserva),
        // aunque «Empezar de nuevo» se quedara a medias antes de guardar el alias nuevo
        if (stored == null && create && AtRestStore.hayApartado(ctx.filesDir) && AtRestStore.puedeCrearDek(ctx.filesDir) && ks.containsAlias(alias)) {
            alias = ALIAS + "_" + System.currentTimeMillis()
            if (!prefs.edit().putString("wrap", alias).commit()) throw Exception("no se pudo guardar la clave")
        }
        // P7·S-4 a: falta la preferencia pero sigue la llave de envoltura (forget la borra; quien escribe los archivos de la app no puede)
        // y hay datos cifrados en disco = DEK perdida: no se crea otra encima (se perdería todo en silencio); falla cerrado y se avisa
        // P7·S-4 a2 (revisora, nota a1): también sin la llave de envoltura (se perdieron las dos a la vez): lo cifrado ya no se puede abrir y
        // antes se creaba otra DEK en silencio; ahora es «DEK perdida» igual y el usuario elige (el aviso lo dice)
        if (stored == null && !AtRestStore.puedeCrearDek(ctx.filesDir)) throw Exception("DEK perdida: hay datos cifrados y falta la clave guardada")
        // v2: una llave de envoltura invalidada para siempre (huella/PIN del teléfono cambiado, Keystore borrado) = DEK perdida, sin reintento
        val wrap = (try { AtRestStore.reintentar { ks.getKey(alias, null) as? SecretKey } } catch (e: Throwable) {
            if (AtRestStore.esPermanente(e)) throw Exception("DEK perdida: la llave del Keystore ya no sirve (${e.javaClass.simpleName})", e) else throw e }) ?: run {
            // V-2b: hay clave guardada y falta su llave (p. ej. una copia de antes de cambiarla): crear otra con el mismo nombre no la abre
            if (stored != null) throw Exception("DEK perdida: falta la llave del Keystore")
            if (!create) return null
            crearEnvoltura(alias)
        }
        val dek: ByteArray = if (stored == null) {
            val k = ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }
            if (!prefs.edit().also { e -> DE_LA_CLAVE.forEach { e.remove(it) } }.putString("dek", envolver(wrap, k)).putString("dek_ts", System.currentTimeMillis().toString()).commit()) throw Exception("no se pudo guardar la clave")
            k
        } else abrir(wrap, stored)
        val key = caja(ctx).llavero(dek) // V-2b: con su número y, a mitad de un cambio de clave, la nueva y la anterior
        // Autoprueba antes de usarla
        val probe = "nexo-at-rest-probe".toByteArray()
        if (!AtRestStore.decrypt(key.vigente, AtRestStore.encrypt(key.vigente, probe)).contentEquals(probe)) throw Exception("autoprueba fallida")
        cached = key
        return key
    }
}
