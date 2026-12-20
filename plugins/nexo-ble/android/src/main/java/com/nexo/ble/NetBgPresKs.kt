package com.nexo.ble

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64

/** F1 E3: la subllave de presencia en Android Keystore (alias nexo_pres, P-256, no exportable). La lógica pura está en NetBgPres. */
object NetBgPresKs : NetBgPres.Keys {
    /** Pública sin comprimir (0x04‖x‖y) en base64; crea la llave si falta. */
    override fun subPub(): String? = try {
        val ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null)
        if (!ks.containsAlias(NetBgPres.ALIAS)) {
            val g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
            g.initialize(KeyGenParameterSpec.Builder(NetBgPres.ALIAS, KeyProperties.PURPOSE_SIGN).setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_SHA256).build())
            g.generateKeyPair()
        }
        val p = (ks.getCertificate(NetBgPres.ALIAS).publicKey as ECPublicKey).w
        fun b32(x: BigInteger): ByteArray { val b = x.toByteArray(); val n = minOf(32, b.size); return ByteArray(32).also { System.arraycopy(b, b.size - n, it, 32 - n, n) } }
        Base64.getEncoder().encodeToString(byteArrayOf(4) + b32(p.affineX) + b32(p.affineY))
    } catch (e: Throwable) { null }

    /** ECDSA-SHA256 con la subllave → r‖s de 64 bytes (null si falla). */
    override fun firmar(msg: ByteArray): ByteArray? = try {
        val ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null)
        val s = Signature.getInstance("SHA256withECDSA")
        s.initSign(ks.getKey(NetBgPres.ALIAS, null) as java.security.PrivateKey); s.update(msg)
        NetBgPres.derToRaw(s.sign())
    } catch (e: Throwable) { null }
}
