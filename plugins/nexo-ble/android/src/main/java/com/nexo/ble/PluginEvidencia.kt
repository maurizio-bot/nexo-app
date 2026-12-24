package com.nexo.ble

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.nexo.ble.NexoBlePlugin.Companion.ackKeys
import com.nexo.ble.NexoBlePlugin.Companion.ackTag
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64

// F-91 (evidencia de un bloqueado). evidCaja: lo que se guardó sin la app (EvidCaja) y, con {guardado:n}, quitar lo que la app ya tiene.
// evidFirma: el sello de una entrada con una clave P-256 propia de este teléfono (Keystore, no exportable; solo firma esto).
internal const val EVID_ALIAS = "nexo_evid"
private val EVID_H = Regex("^[0-9a-f]{64}$")

// Lo que llega con la app dormida o cerrada: si es de un bloqueado con evidencia, se guarda aparte. No contesta ni avisa.
internal fun NexoBlePlugin.evidLlega(deviceId: String, json: String) {
    if (!MutedChats.hayEvid()) return
    val dir = (appCtx ?: return).filesDir
    EvidCaja.de(dir).llega(deviceId, json, nexoAdvertisingId ?: return, { SelloMarcas.de(it) }, { nx, f -> ackKeys[nx]?.let { k -> ackTag(k, f) } })
}

internal fun NexoBlePlugin.evidCajaImpl(call: PluginCall) {
    try {
        val c = EvidCaja.de((appCtx ?: context).filesDir)
        val n = call.data.optInt("guardado", 0)
        if (n > 0) { c.guardado(n); call.resolve(JSObject().put("ok", true)) } else call.resolve(JSObject(c.json().toString()))
    } catch (e: Exception) { call.reject("evidencia: ${e.javaClass.simpleName}") }
}

internal fun NexoBlePlugin.evidFirmaImpl(call: PluginCall) {
    val h = call.getString("h") ?: ""
    if (!EVID_H.matches(h)) { call.reject("huella no válida"); return }
    try {
        val ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null)
        synchronized(EVID_H) {
            if (!ks.containsAlias(EVID_ALIAS)) {
                val g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
                g.initialize(KeyGenParameterSpec.Builder(EVID_ALIAS, KeyProperties.PURPOSE_SIGN).setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_SHA256).build())
                g.generateKeyPair()
            }
        }
        val s = Signature.getInstance("SHA256withECDSA")
        s.initSign(ks.getKey(EVID_ALIAS, null) as PrivateKey); s.update("nexo-evid|$h".toByteArray(Charsets.UTF_8))
        val sig = NetBgPres.derToRaw(s.sign()) ?: throw IllegalStateException("firma")
        val p = (ks.getCertificate(EVID_ALIAS).publicKey as ECPublicKey).w
        fun b32(x: BigInteger): ByteArray { val b = x.toByteArray(); val n = minOf(32, b.size); return ByteArray(32).also { System.arraycopy(b, b.size - n, it, 32 - n, n) } }
        val e = Base64.getEncoder()
        call.resolve(JSObject().put("sig", e.encodeToString(sig)).put("pub", e.encodeToString(byteArrayOf(4) + b32(p.affineX) + b32(p.affineY))))
    } catch (e: Throwable) { call.reject("sin firma: ${e.javaClass.simpleName}") }
}
