package com.nexo.ble

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64

// F-222: lo de Android de NetBgFicha (contestar quién soy con la app detrás o cerrada): su archivo, cifrado como los demás de la cuenta, y su clave, en el
// almacén del sistema (no se puede sacar). La app la autoriza y le da mi nombre, mi foto y los pedazos (src/ui/busca_gente.js).
internal object NetBgFichaHome {
    fun prepara(ctx: Context) {
        if (NetBgFicha.tel != null) return
        val app = ctx.applicationContext ?: ctx
        NetBgFicha.tel = object : NetBgFicha.Tel {
            private fun plugin() = NexoBlePlugin.live ?: NexoBlePlugin.orphan
            private fun almacen() = plugin()?.atRest() ?: AtRestKey.store(app)
            override fun lee(): String? = almacen().read(NetBgFicha.FILE)
            override fun guarda(t: String): Boolean { if (plugin()?.moveFrozen == true || AtRestKey.get(app, create = false) == null) return false; almacen().write(NetBgFicha.FILE, t); return true }
            private fun ks() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            override fun pub(): String? = try {
                val k = ks()
                if (!k.containsAlias(NetBgFicha.ALIAS)) KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").run {
                    initialize(KeyGenParameterSpec.Builder(NetBgFicha.ALIAS, KeyProperties.PURPOSE_SIGN).setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_SHA256).build()); generateKeyPair() }
                val w = (k.getCertificate(NetBgFicha.ALIAS).publicKey as ECPublicKey).w
                Base64.getEncoder().encodeToString(byteArrayOf(4) + GwMarca.fijo(w.affineX) + GwMarca.fijo(w.affineY))
            } catch (e: Throwable) { null }
            override fun firma(d: ByteArray): ByteArray? = try {
                Signature.getInstance("SHA256withECDSA").run { initSign(ks().getKey(NetBgFicha.ALIAS, null) as java.security.PrivateKey); update(d); NetBgPres.derToRaw(sign()) }
            } catch (e: Throwable) { null }
        }
    }
    /** La cuenta sale de este teléfono: su clave también. */
    fun olvida() { NetBgFicha.olvida(); try { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(NetBgFicha.ALIAS) } catch (e: Throwable) { } }
}

/** que:'llave' → { rk }; que:'pon', … y que:'encola', … → { ok }. */
internal fun NexoBlePlugin.fichaImpl(call: PluginCall) {
    val app = appCtx ?: context
    Thread({
        val r = JSObject()
        try { NetBgFichaHome.prepara(app); when (call.getString("que")) {
            "llave" -> r.put("rk", NetBgFicha.llave() ?: ""); "encola" -> r.put("ok", NetBgFicha.encola(call.data, System.currentTimeMillis())); else -> r.put("ok", NetBgFicha.pon(call.data)) } } catch (e: Throwable) { r.put("ok", false) }
        call.resolve(r)
    }, "nexo-ficha").start()
}
