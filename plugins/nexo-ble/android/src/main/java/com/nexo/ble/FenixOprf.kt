package com.nexo.ble

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import android.annotation.TargetApi
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.nexo.ble.NexoBlePlugin.Companion.TAG
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import javax.crypto.KeyAgreement

// Seguridad 07-12 (aprobado por el dueño; src/fenix/fenix_oprf.js, docs/FENIX.md «PIN con el guardián»): con 1 solo guardián, el PIN
// de Fénix pasa por una llave EC P-256 que NO sale del Keystore de ESTE teléfono (el guardián), una por cada cuenta que custodia.
//  - fxOprfInfo → { disponible } (PURPOSE_AGREE_KEY existe desde Android 12; antes no hay OPRF y la app sigue con Argon2id solo).
//  - fxOprfLlave({ alias }) → { pub (hex sin comprimir), sb } crea la llave si no existe: StrongBox si lo hay y la acepta; si no, TEE.
//  - fxOprfEvaluar({ alias, punto }) → { x }: ECDH(llave, B) = la x de k·B (es lo único que da KeyAgreement). B lo comprueba el JS
//    (en la curva y no el neutro) y aquí otra vez (ECPublicKeySpec + KeyFactory rechazan un punto fuera de la curva).
//  - fxOprfBorrar({ alias }).
// La cuenta de intentos la lleva el JS en su almacén cifrado en reposo (saveToFile → AtRestStore). La privada nunca se devuelve.
private const val KS = "AndroidKeyStore"
private val ALIAS_OK = Regex("^nexo_fx_oprf_nx[0-9a-z]{8}$")

private fun hex(b: ByteArray): String = b.joinToString("") { "%02x".format(it) }
private fun unhex(s: String): ByteArray = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
private fun fijo32(v: BigInteger): ByteArray { val b = v.toByteArray(); return if (b.size == 32) b else if (b.size > 32) b.copyOfRange(b.size - 32, b.size) else ByteArray(32 - b.size) + b }
private fun ks(): KeyStore = KeyStore.getInstance(KS).apply { load(null) }

@TargetApi(31)
private fun crear(alias: String, strongBox: Boolean) {
    val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_AGREE_KEY)
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
    if (strongBox) spec.setIsStrongBoxBacked(true)
    KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, KS).apply { initialize(spec.build()) }.generateKeyPair()
}

private fun evaluar(alias: String, punto: String): ByteArray {
    val k = ks()
    val priv = k.getKey(alias, null) as? PrivateKey ?: throw IllegalStateException("sin llave")
    val params = (k.getCertificate(alias).publicKey as ECPublicKey).params
    val raw = unhex(punto)
    require(raw.size == 65 && raw[0] == 4.toByte()) { "punto no válido" }
    val pub = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(BigInteger(1, raw.copyOfRange(1, 33)), BigInteger(1, raw.copyOfRange(33, 65))), params))
    return KeyAgreement.getInstance("ECDH", KS).run { init(priv); doPhase(pub, true); generateSecret() }
}

internal fun NexoBlePlugin.fxOprfInfoImpl(call: PluginCall) {
    call.resolve(JSObject().put("disponible", Build.VERSION.SDK_INT >= 31).put("sb", Build.VERSION.SDK_INT >= 28 && context.packageManager.hasSystemFeature("android.hardware.strongbox_keystore")))
}

internal fun NexoBlePlugin.fxOprfLlaveImpl(call: PluginCall) {
    val alias = call.getString("alias") ?: ""
    if (!ALIAS_OK.matches(alias)) { call.reject("alias no válido"); return }
    if (Build.VERSION.SDK_INT < 31) { call.reject("Android < 12: sin PURPOSE_AGREE_KEY"); return }
    Thread { llaveCrearOLeer(call, alias) }.start()
}

@TargetApi(31)
private fun NexoBlePlugin.llaveCrearOLeer(call: PluginCall, alias: String) {
        try {
            var sb = false
            if (!ks().containsAlias(alias)) {
                val hay = Build.VERSION.SDK_INT >= 28 && context.packageManager.hasSystemFeature("android.hardware.strongbox_keystore")
                sb = hay && try { crear(alias, true); evaluarPrueba(alias); true } catch (e: Exception) {
                    Log.w(TAG, "[FENIX] OPRF: StrongBox no aceptó la llave (${e.javaClass.simpleName}); uso el TEE")
                    try { ks().deleteEntry(alias) } catch (_: Exception) {}
                    false
                }
                if (!sb) { crear(alias, false); evaluarPrueba(alias) }
                Log.i(TAG, "[FENIX] OPRF: llave nueva para $alias (${if (sb) "StrongBox" else "TEE"})")
            }
            val pub = ks().getCertificate(alias).publicKey as ECPublicKey
            val w = pub.w
            call.resolve(JSObject().put("pub", "04" + hex(fijo32(w.affineX)) + hex(fijo32(w.affineY))).put("sb", sb))
        } catch (e: Exception) {
            Log.w(TAG, "[FENIX] OPRF: no se pudo crear la llave: ${e.message}")
            call.reject("no se pudo crear la llave: ${e.message}")
        }
}

// Una evaluación de prueba con el punto generador tras crearla (si el chip no hace ECDH con esa llave, se sabe ya y se usa el TEE)
private fun evaluarPrueba(alias: String) {
    val g = (ks().getCertificate(alias).publicKey as ECPublicKey).params.generator
    if (evaluar(alias, "04" + hex(fijo32(g.affineX)) + hex(fijo32(g.affineY))).size != 32) throw IllegalStateException("ECDH sin 32 bytes")
}

internal fun NexoBlePlugin.fxOprfEvaluarImpl(call: PluginCall) {
    val alias = call.getString("alias") ?: ""
    val punto = call.getString("punto") ?: ""
    if (!ALIAS_OK.matches(alias) || !Regex("^04[0-9a-f]{128}$").matches(punto)) { call.reject("datos no válidos"); return }
    if (Build.VERSION.SDK_INT < 31) { call.reject("Android < 12"); return }
    Thread {
        try { call.resolve(JSObject().put("x", hex(evaluar(alias, punto)))) }
        catch (e: Exception) { Log.w(TAG, "[FENIX] OPRF: no evaluó: ${e.message}"); call.reject("no evaluó: ${e.message}") }
    }.start()
}

internal fun NexoBlePlugin.fxOprfBorrarImpl(call: PluginCall) {
    val alias = call.getString("alias") ?: ""
    if (!ALIAS_OK.matches(alias)) { call.reject("alias no válido"); return }
    try { val k = ks(); if (k.containsAlias(alias)) k.deleteEntry(alias); call.resolve(JSObject().put("ok", true)) }
    catch (e: Exception) { call.reject("no se pudo borrar: ${e.message}") }
}
