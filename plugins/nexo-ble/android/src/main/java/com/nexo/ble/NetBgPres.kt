package com.nexo.ble

import org.json.JSONObject
import java.math.BigInteger
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F1 E3 (diseño docs/diseños_grandes/F1_oir_al_otro.md «E3», APR revisora 9a8e719 + CONF n1–n8): con la app OCULTA el aviso de presencia
 * por internet (kind 30078, cada 100 s) lo publica ESTE nativo (NetBg vive en el servicio en primer plano). Antes nadie lo publicaba con la
 * app oculta y a los 300 s el par nos daba por «no oído» por NET aunque NetBg siguiera entregando.
 *
 * Firma: el nativo NO tiene la llave de identidad (no se exporta: superficie de la llave raíz). Usa una SUBLLAVE P-256 de presencia
 * que nace y vive en Android Keystore (alias nexo_pres, no exportable) y que la IDENTIDAD certificó una vez desde la app:
 *   cert = identidad sobre "nexo-pres-sub|v1|<nx>|<sub>|<desde>|<hasta>"   (≤ 7 días; la app lo renueva al abrir)
 *   is2  = subllave sobre "NEXO-PRES-ID-v1|<w>|<pubVentana>|<cuerpo sin is2>" (el MISMO texto que firma «is» en net_pres.js)
 * El sobre es el mismo de la app (AES-GCM con la presK, AAD "NEXO-PRES|<w>", evento firmado con la llave de ventana HMAC(presK,"pres|<w>")),
 * pero con cuerpo v:0, bg:1 (su receptor solo da por viva a quien avisa así, nunca «a la vista»). Robo de la subllave = solo falsificar
 * «presencia» hasta `hasta` (ni mensajes ni identidad). presK solo vive en memoria (nunca a disco ni a registros). App muerta = sin aviso.
 */
object NetBgPres {
    const val ALIAS = "nexo_pres"
    const val KIND = 30078
    const val EVERY_MS = 100_000L
    const val WIN_MS = 6 * 3600000L
    const val TTL_S = 20 * 60L
    const val CERT_MAX_MS = 7 * 86400000L
    const val SIG_TAG = "NEXO-PRES-ID-v1|"
    const val AAD = "NEXO-PRES|"

    class Cfg(val presK: ByteArray, val sub: String, val cert: String, val desde: Long, val hasta: Long)

    /** La app está oculta (lo pone NexoBlePlugin donde ya pone appInBackground). */
    @Volatile var oculta = false
        set(v) { if (v && !field) { desde = System.currentTimeMillis(); last = 0L }; field = v } // al irse cuenta de cero: a los 30 s lo dice
    @Volatile private var desde = 0L
    /** F-87 (dueño 23-12): abrir y cerrar varias veces en 30 s = un solo aviso; recién oculta, el «me voy» del nativo espera lo mismo que el de la app. */
    const val JUNTA_MS = 30_000L
    fun reciente(now: Long, desde: Long): Boolean = now - desde in 0 until JUNTA_MS
    @Volatile private var cfg: Cfg? = null
    @Volatile private var last = 0L

    // ---------- puro (probado en JVM, sin Android) ----------

    /** Llave de la ventana w: _scalar(HMAC-SHA256(presK, "pres|w")) como net_pres.js (_signer). */
    fun skVentana(presK: ByteArray, w: Long): ByteArray {
        val mac = Mac.getInstance("HmacSHA256"); mac.init(SecretKeySpec(presK, "HmacSHA256"))
        val h = mac.doFinal("pres|$w".toByteArray(Charsets.UTF_8))
        return Secp256k1.b32(BigInteger(1, h).mod(Secp256k1.N.subtract(BigInteger.ONE)).add(BigInteger.ONE))
    }

    /** Cuerpo exacto (mismo orden de campos que el vector de tests/sim/presoculta.js; el receptor firma/verifica este texto). */
    // F-248: ido = desde cuándo está detrás: con él, el que lo lee sabe que repetirlo no es irse otra vez
    fun cuerpo(c: Cfg, now: Long, wifi: Boolean, ido: Long = 0L): String =
        "{\"t\":$now,\"v\":0,\"bg\":1,\"pv\":2,\"w\":${if (wifi) 1 else 0},\"sub\":${NetBg.q(c.sub)},\"cert\":${NetBg.q(c.cert)},\"desde\":${c.desde},\"hasta\":${c.hasta}${if (ido > 0L) ",\"ido\":$ido" else ""}}"

    /** DER (SEQUENCE{INTEGER r, INTEGER s}, lo que da Keystore) → r‖s de 64 bytes (lo que verifica noble p256 en la app). null si no es DER válido. */
    fun derToRaw(der: ByteArray): ByteArray? {
        try {
            var i = 0
            if (der.size < 8 || der[i++] != 0x30.toByte()) return null
            var len = der[i++].toInt() and 0xff
            if (len == 0x81) len = der[i++].toInt() and 0xff else if (len > 0x81) return null
            if (len != der.size - i) return null
            val out = ByteArray(64)
            for (k in 0..1) {
                if (der[i++] != 0x02.toByte()) return null
                var n = der[i++].toInt() and 0xff
                if (n < 1 || n > 33 || i + n > der.size) return null
                var from = i; i += n
                while (n > 32 && der[from] == 0.toByte()) { from++; n-- }
                if (n > 32) return null
                System.arraycopy(der, from, out, k * 32 + (32 - n), n)
            }
            return if (i == der.size) out else null
        } catch (e: Exception) { return null }
    }

    /** El evento del aviso; `firmar` firma con la subllave (en producción Keystore) y devuelve r‖s de 64 bytes. null = no se pudo firmar. */
    fun arma(c: Cfg, now: Long, wifi: Boolean, iv: ByteArray, ido: Long = 0L, firmar: (ByteArray) -> ByteArray?): JSONObject? {
        val w = now / WIN_MS
        val sk = skVentana(c.presK, w)
        val pub = Secp256k1.hex(Secp256k1.xOnly(sk))
        val pre = cuerpo(c, now, wifi, ido)
        val sig = firmar("$SIG_TAG$w|$pub|$pre".toByteArray(Charsets.UTF_8)) ?: return null
        if (sig.size != 64) return null
        val txt = pre.dropLast(1) + ",\"is2\":\"" + Base64.getEncoder().encodeToString(sig) + "\"}"
        val ci = Cipher.getInstance("AES/GCM/NoPadding")
        ci.init(Cipher.ENCRYPT_MODE, SecretKeySpec(c.presK, "AES"), GCMParameterSpec(128, iv))
        ci.updateAAD("$AAD$w".toByteArray(Charsets.UTF_8))
        val ct = ci.doFinal(txt.toByteArray(Charsets.UTF_8))
        val content = Base64.getEncoder().encodeToString(iv + ct)
        return NetBg.event(sk, KIND, listOf(listOf("d", "nx"), listOf("expiration", (now / 1000 + TTL_S).toString())), content, now / 1000)
    }

    /** ¿toca publicar? app oculta, config vigente (cert no vencido) y pasaron 100 s. */
    fun toca(oculta: Boolean, c: Cfg?, now: Long, last: Long): Boolean = oculta && c != null && now < c.hasta && now - last >= EVERY_MS

    // ---------- con Android ----------

    /** Lo que pone Android (NetBgPresKs; en las pruebas JVM, uno falso): la subllave de este teléfono y su firma. */
    interface Keys { fun subPub(): String?; fun firmar(msg: ByteArray): ByteArray? }
    @Volatile var keys: Keys? = null

    /** La app (sesión viva) entrega lo certificado. false = no vale (presK ≠ 32 bytes, sub no es la de este teléfono, plazo > 7 días o vencido). */
    fun config(presKb64: String, sub: String, cert: String, desde: Long, hasta: Long, now: Long = System.currentTimeMillis()): Boolean {
        val k = try { Base64.getDecoder().decode(presKb64) } catch (e: Exception) { return false }
        // CAMBIOS r3: una config que no vale BORRA la anterior (falla cerrada: no se sigue publicando con lo de antes)
        if (k.size != 32 || sub != keys?.subPub() || cert.length !in 80..90 || desde <= 0 || hasta <= now || hasta - desde > CERT_MAX_MS) { borrar(); return false }
        cfg = Cfg(k, sub, cert, desde, hasta); last = 0L
        return true
    }

    /** CAMBIOS r3: la app la borra (sin identidad o sin contactos, otra cuenta, Fénix): sin config no hay aviso. */
    fun borrar() { cfg = null; last = 0L }

    /** Lo llama el repaso de NetBg (cada ≤ 5 s). `publicar` sube el evento a los relés abiertos; false si no hubo relé libre (reintenta en 20 s). */
    fun tick(now: Long, wifi: Boolean, publicar: (JSONObject) -> Boolean) {
        val c = cfg
        if (!toca(oculta, c, now, last) || reciente(now, desde)) return
        val iv = ByteArray(12); SecureRandom().nextBytes(iv)
        val ev = try { arma(c!!, now, wifi, iv, desde, { m -> keys?.firmar(m) }) } catch (e: Throwable) { null } ?: run { last = now; return }
        last = if (publicar(ev)) now else now - EVERY_MS + 20_000L
    }
}
