package com.nexo.ble

import android.annotation.TargetApi
import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.nexo.ble.NexoBlePlugin.Companion.TAG
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec

// Fénix Entorno fase 2 (07-12, «terminar Fénix», punto 1; src/fenix/fenix_entorno.js): la llave con la que el teléfono de siempre
// dice «no soy yo» (veto) o «sí, soy yo» vive en el Keystore y SOLO firma tras huella/cara/PIN del sistema, en cada firma (por uso,
// con CryptoObject). Así «con desbloqueo» deja de ser algo que declara la app: quien tenga las privadas viejas de la app no la tiene.
//  - feVetoLlave() → { pub (base64 del punto sin comprimir, 65 bytes) } o { none: true } sin bloqueo de pantalla. Android 11+.
//  - feVetoFirmar({ text, title, soloHuella?, cerrar? }) → { ok, sig (base64 r||s, lo que verifica WebCrypto) } |
//    { ok: false, reason, none?, renew?, pub?, huella? }. soloHuella (el «sí»): sin código de pantalla y solo con huellas que ya estaban
//    (FenixHuella.kt); si no, huella = 'sin' | 'espera' | 'falla' y no se pide nada.
// Si el bloqueo de pantalla se quitó, Android invalida la llave para siempre: se crea otra (renew) y la app la anuncia de nuevo
// (los contactos solo la aceptan tras 48 h anunciándose). La privada nunca sale del Keystore.
private const val VK_ALIAS = "nexo_fe_veto"
private const val VK_TESTIGO = "nexo_fe_huella" // solo local: no firma nada que salga del teléfono
private const val VK_KS = "AndroidKeyStore"
private const val VK_AUTH = BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL
private const val VK_SOLO_HUELLA = BiometricManager.Authenticators.BIOMETRIC_STRONG

private fun vkStore(): KeyStore = KeyStore.getInstance(VK_KS).apply { load(null) }
private fun vk32(v: BigInteger): ByteArray { val b = v.toByteArray(); return if (b.size == 32) b else if (b.size > 32) b.copyOfRange(b.size - 32, b.size) else ByteArray(32 - b.size) + b }

private fun NexoBlePlugin.vkSeguro(): Boolean = (context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isDeviceSecure == true

@TargetApi(30)
private fun vkCrear() {
    val spec = KeyGenParameterSpec.Builder(VK_ALIAS, KeyProperties.PURPOSE_SIGN)
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
        .setDigests(KeyProperties.DIGEST_SHA256)
        .setUserAuthenticationRequired(true)
        .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
        .setInvalidatedByBiometricEnrollment(false) // añadir una huella no la invalida (el PIN sigue valiendo)
        .build()
    KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, VK_KS).apply { initialize(spec) }.generateKeyPair()
}

@TargetApi(30)
private object VkTestigo : HuellaTestigo {
    override fun existe() = vkStore().containsAlias(VK_TESTIGO)
    override fun sirve(): Boolean = try {
        Signature.getInstance("SHA256withECDSA").initSign(vkStore().getKey(VK_TESTIGO, null) as PrivateKey); true
    } catch (e: KeyPermanentlyInvalidatedException) { false }
    override fun borrar() { vkStore().deleteEntry(VK_TESTIGO) }
    override fun crear() {
        val spec = KeyGenParameterSpec.Builder(VK_TESTIGO, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
            .setInvalidatedByBiometricEnrollment(true)
            .build()
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, VK_KS).apply { initialize(spec) }.generateKeyPair()
    }
}

// Se mira al arrancar (feVetoLlave) y al confirmar: sin temporizadores
@Synchronized
private fun NexoBlePlugin.vkHuella(): HuellaEstado {
    val hay = BiometricManager.from(context).canAuthenticate(VK_SOLO_HUELLA) == BiometricManager.BIOMETRIC_SUCCESS
    val p = context.getSharedPreferences("nexo_fe_huella", Context.MODE_PRIVATE)
    fun lee(q: String) = if (p.contains(q + "lleva")) HuellaCuenta(p.getInt(q + "encendido", -1), p.getLong(q + "visto", 0L), p.getLong(q + "lleva", 0L)) else null
    fun pon(q: String, h: HuellaCuenta, tira: Boolean) {
        val e = p.edit().putInt(q + "encendido", h.encendido).putLong(q + "visto", h.visto).putLong(q + "lleva", h.lleva)
        if (tira) e.remove("sin_lleva")
        check(e.commit()) { "no se guardó" }
    }
    val encendido = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1); val ahora = SystemClock.elapsedRealtime()
    if (!hay) return huellaFalta(lee(""), lee("sin_"), encendido, ahora) { pon("sin_", it, false) }
    return huellaRevisa(hay, VkTestigo, lee(""), encendido, ahora) { pon("", it, true) }
}
// Lo que le falta a la espera, para decirlo en días
private fun NexoBlePlugin.vkFalta(h: HuellaEstado): Long {
    val q = when (h) { HuellaEstado.ESPERA -> ""; HuellaEstado.QUITADA -> "sin_"; else -> return 0L }
    return (HUELLA_ESPERA_MS - context.getSharedPreferences("nexo_fe_huella", Context.MODE_PRIVATE).getLong(q + "lleva", 0L)).coerceAtLeast(0L)
}

/**
 * Pasar la cuenta (dueño 27-12): movePermiso({ title, cerrar }) pide la huella y deja un permiso de un uso para moveSend. Solo la huella que ya
 * estaba; la nueva espera 3 días, y quitarla también. Con un teléfono que nunca la tuvo (o Android < 11, donde no se puede saber si es nueva), el
 * bloqueo de pantalla y además un contacto de confianza (PasoContacto.kt). → { ok, contacto? } | { ok: false, none?, huella?: 'espera' | 'quitada' | 'falla', falta? (ms), reason?, code? }
 */
internal val permisoPasar = PermisoUnaVez()
internal fun NexoBlePlugin.movePermisoImpl(call: PluginCall) {
    val act = activity as? FragmentActivity ?: run { call.resolve(JSObject().put("ok", false).put("reason", "sin actividad")); return }
    if (!vkSeguro()) { call.resolve(JSObject().put("ok", false).put("none", true)); return }
    val puede = Build.VERSION.SDK_INT >= 30; val h = if (puede) vkHuella() else HuellaEstado.SIN
    if (h != HuellaEstado.LISTA && h != HuellaEstado.SIN) { call.resolve(JSObject().put("ok", false).put("huella", h.name.lowercase()).put("falta", vkFalta(h))); return }
    val solo = h == HuellaEstado.LISTA
    val con = if (solo) VK_SOLO_HUELLA else if (puede) VK_AUTH else BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
    act.runOnUiThread {
        try {
            val prompt = BiometricPrompt(act, ContextCompat.getMainExecutor(context), object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val bien = !solo || vkHuella() == HuellaEstado.LISTA // entretanto no cambiaron las huellas
                    if (solo && bien) permisoPasar.da(SystemClock.elapsedRealtime()) else if (!solo) pasoContacto.pinBien(SystemClock.elapsedRealtime())
                    call.resolve(JSObject().put("ok", bien).put("contacto", !solo))
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    call.resolve(JSObject().put("ok", false).put("reason", errString.toString()).put("code", errorCode))
                }
            })
            prompt.authenticate(BiometricPrompt.PromptInfo.Builder().setTitle(call.getString("title") ?: "Nexbeat").setAllowedAuthenticators(con)
                .apply { if (solo) setNegativeButtonText(call.getString("cerrar") ?: "Cerrar") }.build())
        } catch (e: Exception) { call.resolve(JSObject().put("ok", false).put("reason", e.message ?: "error")) }
    }
}

private fun vkPub(): String {
    val w = (vkStore().getCertificate(VK_ALIAS).publicKey as ECPublicKey).w
    return Base64.encodeToString(byteArrayOf(4) + vk32(w.affineX) + vk32(w.affineY), Base64.NO_WRAP)
}

// Firma ECDSA en DER (SEQUENCE { INTEGER r, INTEGER s }) → r||s de 32+32 bytes (formato IEEE P1363 de WebCrypto)
internal fun vkDerARaw(der: ByteArray): ByteArray {
    require(der.size >= 8 && der[0] == 0x30.toByte()) { "firma DER no válida" }
    var i = if (der[1].toInt() and 0x80 != 0) 2 + (der[1].toInt() and 0x7f) else 2
    fun entero(): BigInteger {
        require(der[i] == 0x02.toByte()) { "firma DER sin entero" }
        val n = der[i + 1].toInt() and 0xff
        val v = BigInteger(1, der.copyOfRange(i + 2, i + 2 + n)); i += 2 + n; return v
    }
    val r = entero(); val s = entero()
    return vk32(r) + vk32(s)
}

internal fun NexoBlePlugin.feVetoLlaveImpl(call: PluginCall) {
    if (Build.VERSION.SDK_INT < 30) { call.reject("Android < 11: sin llave del veto por uso"); return }
    Thread {
        try {
            if (!vkSeguro()) { call.resolve(JSObject().put("none", true)); return@Thread }
            if (!vkStore().containsAlias(VK_ALIAS)) { vkCrear(); Log.i(TAG, "[FENIX-E] Llave del veto creada en el Keystore") }
            vkHuella()
            call.resolve(JSObject().put("pub", vkPub()))
        } catch (e: Exception) {
            Log.w(TAG, "[FENIX-E] Llave del veto: ${e.javaClass.simpleName} ${e.message}")
            call.reject("sin llave del veto: ${e.message}")
        }
    }.start()
}

internal fun NexoBlePlugin.feVetoFirmarImpl(call: PluginCall) {
    val text = call.getString("text") ?: ""
    val title = call.getString("title") ?: "Nexbeat"
    if (Build.VERSION.SDK_INT < 30) { call.reject("Android < 11"); return }
    if (text.isEmpty() || text.length > 4000) { call.reject("texto no válido"); return }
    val act = activity as? FragmentActivity ?: run { call.resolve(JSObject().put("ok", false).put("reason", "sin actividad")); return }
    if (!vkSeguro()) { call.resolve(JSObject().put("ok", false).put("none", true).put("reason", "sin bloqueo de pantalla")); return }
    val solo = call.getBoolean("soloHuella", false) == true
    if (solo) {
        val h = vkHuella()
        if (h != HuellaEstado.LISTA) { call.resolve(JSObject().put("ok", false).put("huella", h.name.lowercase()).put("reason", "huella: ${h.name}")); return }
    }
    val sig = Signature.getInstance("SHA256withECDSA")
    try {
        if (!vkStore().containsAlias(VK_ALIAS)) vkCrear()
        sig.initSign(vkStore().getKey(VK_ALIAS, null) as PrivateKey)
    } catch (e: KeyPermanentlyInvalidatedException) {
        // Se quitó (o cambió) el bloqueo de pantalla: esta llave ya no sirve; otra nueva, que la app anuncia otra vez
        try { vkStore().deleteEntry(VK_ALIAS); vkCrear(); call.resolve(JSObject().put("ok", false).put("renew", true).put("pub", vkPub()).put("reason", "llave invalidada")) }
        catch (e2: Exception) { call.resolve(JSObject().put("ok", false).put("reason", "llave invalidada: ${e2.message}")) }
        return
    } catch (e: Exception) {
        Log.w(TAG, "[FENIX-E] Llave del veto no usable: ${e.javaClass.simpleName} ${e.message}")
        call.resolve(JSObject().put("ok", false).put("reason", e.message ?: "error")); return
    }
    act.runOnUiThread {
        try {
            val prompt = BiometricPrompt(act, ContextCompat.getMainExecutor(context), object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    try {
                        val s = result.cryptoObject?.signature ?: throw IllegalStateException("sin firma del sistema")
                        if (solo && !VkTestigo.sirve()) throw IllegalStateException("las huellas cambiaron")
                        s.update(text.toByteArray(Charsets.UTF_8))
                        call.resolve(JSObject().put("ok", true).put("sig", Base64.encodeToString(vkDerARaw(s.sign()), Base64.NO_WRAP)))
                    } catch (e: Exception) { call.resolve(JSObject().put("ok", false).put("reason", e.message ?: "error")) }
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    call.resolve(JSObject().put("ok", false).put("reason", errString.toString()).put("code", errorCode))
                }
            })
            val info = BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(if (solo) VK_SOLO_HUELLA else VK_AUTH)
                .apply { if (solo) setNegativeButtonText(call.getString("cerrar") ?: "Cerrar") }.build()
            prompt.authenticate(info, BiometricPrompt.CryptoObject(sig))
        } catch (e: Exception) {
            call.resolve(JSObject().put("ok", false).put("reason", e.message ?: "error"))
        }
    }
}
