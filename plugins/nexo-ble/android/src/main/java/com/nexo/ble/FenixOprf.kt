package com.nexo.ble

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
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
//  - fxOprfLlave({ alias, usos }) → { pub (hex sin comprimir), sb, lim } crea la llave si no existe: StrongBox si lo hay y la acepta;
//    si no, TEE. P-24: con setMaxUsageCount(usos) (API 31, la misma que PURPOSE_AGREE_KEY): el contador de intentos del JS vive en un
//    archivo que quien escribe los archivos puede reponer; los usos los cuenta KeyMint y no se reponen. lim = KeyInfo dice que tiene
//    límite; si no lo tiene, la llave se borra y lim = false (el JS no da el alta); nueva = la acababa de crear (este KeyMint no aplica
//    el límite: el JS deja de pedirla un tiempo) o era de antes de P-24 (la próxima alta ya la crea con límite).
//  - fxOprfEvaluar({ alias, punto }) → { x }: ECDH(llave, B) = la x de k·B (es lo único que da KeyAgreement). B lo comprueba el JS
//    (en la curva y no el neutro) y aquí otra vez (ECPublicKeySpec + KeyFactory rechazan un punto fuera de la curva). Una llave sin
//    límite de usos no se evalúa (segunda red de P-24): se borra y se rechaza.
//  - fxOprfBorrar({ alias }).
// 14-12 (revisora): si StrongBox rechaza la llave de verdad (con usos) aunque aceptara la de prueba, se crea en el TEE
// (FenixOprfNivel.crearConRespaldo) y el registro dice el nivel que quedó (KeyInfo.securityLevel; isInsideSecureHardware antes de API 31);
// los fallos de la llave se rechazan con el código "LLAVE" (FenixOprfNivel.esFalloLlave) para que el JS la quite sin leer el texto.
// La cuenta de intentos la lleva el JS en su almacén cifrado en reposo (saveToFile → AtRestStore); el tope de verdad, los usos de la
// llave en KeyMint. La privada nunca se devuelve.
private const val KS = "AndroidKeyStore"
private val ALIAS_OK = Regex("^nexo_fx_oprf_nx[0-9a-z]{8}(_[pq])?$")

private fun hex(b: ByteArray): String = b.joinToString("") { "%02x".format(it) }
private fun unhex(s: String): ByteArray = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
private fun fijo32(v: BigInteger): ByteArray { val b = v.toByteArray(); return if (b.size == 32) b else if (b.size > 32) b.copyOfRange(b.size - 32, b.size) else ByteArray(32 - b.size) + b }
private fun ks(): KeyStore = KeyStore.getInstance(KS).apply { load(null) }

// usos = 0: sin límite (solo la llave temporal de la prueba, que se borra al momento)
@TargetApi(31)
private fun crear(alias: String, strongBox: Boolean, usos: Int) {
    val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_AGREE_KEY)
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
    if (strongBox) spec.setIsStrongBoxBacked(true)
    if (Build.VERSION.SDK_INT >= 31 && usos > 0) spec.setMaxUsageCount(usos)
    KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, KS).apply { initialize(spec.build()) }.generateKeyPair()
}

// Usos que quedan según KeyMint (KeyInfo, API 31): KeyProperties.UNRESTRICTED_USAGE_COUNT (-1) = sin límite
@TargetApi(31)
private fun usosQuedan(alias: String): Int {
    val priv = ks().getKey(alias, null) as? PrivateKey ?: throw FenixOprfNivel.LlaveMala("sin llave")
    return KeyFactory.getInstance(priv.algorithm, KS).getKeySpec(priv, KeyInfo::class.java).remainingUsageCount
}

// Dónde quedó de verdad la llave (lo que dice KeyMint, no lo que se pidió)
private fun nivel(alias: String): String {
    return try {
        val priv = ks().getKey(alias, null) as? PrivateKey ?: return "?"
        val info = KeyFactory.getInstance(priv.algorithm, KS).getKeySpec(priv, KeyInfo::class.java)
        if (Build.VERSION.SDK_INT >= 31) when (info.securityLevel) {
            KeyProperties.SECURITY_LEVEL_STRONGBOX -> "StrongBox"
            KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "TEE"
            KeyProperties.SECURITY_LEVEL_SOFTWARE -> "software"
            else -> "desconocido (${info.securityLevel})"
        } else @Suppress("DEPRECATION") (if (info.isInsideSecureHardware) "hardware seguro" else "software")
    } catch (e: Exception) { "?" }
}

private fun evaluar(alias: String, punto: String): ByteArray {
    val k = ks()
    val priv = k.getKey(alias, null) as? PrivateKey ?: throw FenixOprfNivel.LlaveMala("sin llave")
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
    // el JS pide FX_OPRF_MAX + 1 (el alta del dueño gasta 1); fuera de un rango sensato, no se crea
    val usos = call.getInt("usos") ?: 0
    if (usos !in 2..100) { call.reject("usos no válidos"); return }
    // 14-12 (revisora): soloLeer = cuántos usos le quedan en el chip, sin crearla si no está (rotación en persona, fenix_oprf `_opPing`)
    if (call.getBoolean("soloLeer", false) == true) {
        Thread {
            try { call.resolve(if (!ks().containsAlias(alias)) JSObject().put("existe", false) else JSObject().put("existe", true).put("quedan", usosQuedan(alias))) }
            catch (e: Exception) { call.reject("no se pudo leer la llave: ${e.message}") }
        }.start()
        return
    }
    Thread { llaveCrearOLeer(call, alias, usos) }.start()
}

@TargetApi(31)
private fun NexoBlePlugin.llaveCrearOLeer(call: PluginCall, alias: String, usos: Int) {
        try {
            var sb = false
            val nueva = !ks().containsAlias(alias)
            if (nueva) {
                // La prueba de ECDH NO puede gastar un uso de la llave de verdad: se hace con un alias temporal que se borra antes
                val tmp = alias + "_prueba"
                val hay = Build.VERSION.SDK_INT >= 28 && context.packageManager.hasSystemFeature("android.hardware.strongbox_keystore")
                sb = hay && try { crear(tmp, true, 0); evaluarPrueba(tmp); true } catch (e: Exception) {
                    Log.w(TAG, "[FENIX] OPRF: StrongBox no aceptó la llave (${e.javaClass.simpleName}); uso el TEE")
                    false
                } finally { try { ks().deleteEntry(tmp) } catch (_: Exception) {} }
                if (!sb) { try { crear(tmp, false, 0); evaluarPrueba(tmp) } finally { try { ks().deleteEntry(tmp) } catch (_: Exception) {} } }
                sb = FenixOprfNivel.crearConRespaldo(sb, { s -> crear(alias, s, usos) }, { ks().deleteEntry(alias) }, { Log.w(TAG, "[FENIX] OPRF: $it") })
                Log.i(TAG, "[FENIX] OPRF: llave nueva para $alias (nivel: ${nivel(alias)}, $usos usos)")
            }
            // Se comprueba lo que de verdad quedó en KeyMint, no lo que se pidió: sin límite (o con más usos de los pedidos) no vale
            // 14-12 (revisora): StrongBox que la creó SIN límite → se rehace en el TEE (solo si es nueva: una vieja no se toca aquí)
            val (sb2, q) = if (nueva) FenixOprfNivel.limiteConRespaldo(sb, usos, { usosQuedan(alias) }, { s -> crear(alias, s, usos) }, { ks().deleteEntry(alias) }, { Log.w(TAG, "[FENIX] OPRF: $it") })
                else Pair(sb, usosQuedan(alias))
            sb = sb2
            val lim = q in 1..usos
            if (!lim) {
                Log.w(TAG, "[FENIX] OPRF: la llave $alias no tiene el límite de usos (quedan $q); la borro")
                try { ks().deleteEntry(alias) } catch (_: Exception) {}
                call.resolve(JSObject().put("sb", sb).put("lim", false).put("nueva", nueva))
                return
            }
            val pub = ks().getCertificate(alias).publicKey as ECPublicKey
            val w = pub.w
            call.resolve(JSObject().put("pub", "04" + hex(fijo32(w.affineX)) + hex(fijo32(w.affineY))).put("sb", sb).put("lim", true).put("quedan", q))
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
        try {
            if (Build.VERSION.SDK_INT >= 31 && usosQuedan(alias) < 0) {
                try { ks().deleteEntry(alias) } catch (_: Exception) {}
                throw FenixOprfNivel.LlaveMala("llave sin límite de usos")
            }
            call.resolve(JSObject().put("x", hex(evaluar(alias, punto))))
        }
        catch (e: Exception) {
            val txt = "no evaluó: ${e.javaClass.simpleName}: ${e.message}"
            Log.w(TAG, "[FENIX] OPRF: $txt")
            call.reject(txt, if (FenixOprfNivel.esFalloLlave(e)) FenixOprfNivel.COD_LLAVE else FenixOprfNivel.COD_OTRO)
        }
    }.start()
}

internal fun NexoBlePlugin.fxOprfBorrarImpl(call: PluginCall) {
    val alias = call.getString("alias") ?: ""
    if (!ALIAS_OK.matches(alias)) { call.reject("alias no válido"); return }
    try { val k = ks(); if (k.containsAlias(alias)) k.deleteEntry(alias); call.resolve(JSObject().put("ok", true)) }
    catch (e: Exception) { call.reject("no se pudo borrar: ${e.message}") }
}

/** SEG-M2: tiempo desde que arrancó el teléfono (dormido incluido) y qué arranque es. Cambiar la fecha no lo mueve (src/fenix/fenix_plazo.js). */
internal fun NexoBlePlugin.fxTiempoImpl(call: PluginCall) {
    val arranque = android.provider.Settings.Global.getInt(context.contentResolver, android.provider.Settings.Global.BOOT_COUNT, -1)
    call.resolve(JSObject().put("ms", android.os.SystemClock.elapsedRealtime()).put("arranque", arranque))
}
