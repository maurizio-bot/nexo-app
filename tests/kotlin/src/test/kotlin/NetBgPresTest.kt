import com.nexo.ble.NetBg
import com.nexo.ble.NetBgPres
import com.nexo.ble.Secp256k1
import org.json.JSONObject
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.test.*

/** F1 E3 (CONF n1–n8): lo puro del aviso de presencia nativo con la app oculta (el receptor JS está en tests/sim/presoculta.js). */
class NetBgPresTest {
    private val presK = ByteArray(32) { (it + 1).toByte() }
    private val cfg = NetBgPres.Cfg(presK, "SUBPUB", Base64.getEncoder().encodeToString(ByteArray(64) { 9 }), 1_000L, 1_000L + 6 * 86400000L)
    private val now = 123_456L * NetBgPres.WIN_MS + 5_000L

    @Test fun derAraw() {
        val g = KeyPairGenerator.getInstance("EC"); g.initialize(ECGenParameterSpec("secp256r1"))
        val kp = g.generateKeyPair()
        repeat(40) { // r o s cortos (con ceros a la izquierda) y largos (byte 0 delante) se dan en la práctica
            val s = Signature.getInstance("SHA256withECDSA"); s.initSign(kp.private); s.update(byteArrayOf(it.toByte()))
            val der = s.sign(); val raw = NetBgPres.derToRaw(der)
            assertNotNull(raw); assertEquals(64, raw.size)
            val r = BigInteger(1, raw.copyOfRange(0, 32)); val ss = BigInteger(1, raw.copyOfRange(32, 64))
            val seq = java.io.ByteArrayOutputStream()
            fun int(x: BigInteger) { val b = x.toByteArray(); seq.write(2); seq.write(b.size); seq.write(b) }
            val body = java.io.ByteArrayOutputStream(); seq.reset(); int(r); val rb = seq.toByteArray(); seq.reset(); int(ss); val sb = seq.toByteArray()
            body.write(rb); body.write(sb)
            val rebuilt = byteArrayOf(0x30, (body.size()).toByte()) + body.toByteArray()
            val v = Signature.getInstance("SHA256withECDSA"); v.initVerify(kp.public); v.update(byteArrayOf(it.toByte()))
            assertTrue(v.verify(rebuilt), "r‖s da la misma firma que el DER")
        }
        assertNull(NetBgPres.derToRaw(byteArrayOf(1, 2, 3)))
        assertNull(NetBgPres.derToRaw(ByteArray(8)))
    }

    @Test fun sobreComoLaApp() {
        var firmado: String? = null
        val ev = NetBgPres.arma(cfg, now, true, ByteArray(12) { 3 }) { m -> firmado = String(m, Charsets.UTF_8); ByteArray(64) { 5 } }!!
        val w = now / NetBgPres.WIN_MS
        val sk = NetBgPres.skVentana(presK, w)
        assertEquals(NetBgPres.KIND, ev.getInt("kind"))
        assertEquals(Secp256k1.hex(Secp256k1.xOnly(sk)), ev.getString("pubkey"), "firma el evento la llave de la ventana HMAC(presK,'pres|w')")
        assertEquals(now / 1000, ev.getLong("created_at"))
        val tags = ev.getJSONArray("tags")
        assertEquals("d", tags.getJSONArray(0).getString(0)); assertEquals("nx", tags.getJSONArray(0).getString(1))
        assertEquals((now / 1000 + NetBgPres.TTL_S).toString(), tags.getJSONArray(1).getString(1))
        val d = Base64.getDecoder().decode(ev.getString("content"))
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, SecretKeySpec(presK, "AES"), GCMParameterSpec(128, d, 0, 12)); c.updateAAD("NEXO-PRES|$w".toByteArray())
        val txt = String(c.doFinal(d, 12, d.size - 12), Charsets.UTF_8)
        val m = Regex(",\"is2\":\"([A-Za-z0-9+/]{80,90}={0,2})\"\\}$").find(txt)
        assertNotNull(m, "is2 al final, como lo espera _presSigOk")
        val pre = txt.substring(0, m.range.first) + "}"
        assertEquals("NEXO-PRES-ID-v1|$w|${ev.getString("pubkey")}|$pre", firmado, "la subllave firma el MISMO texto que «is»")
        val o = JSONObject(pre)
        assertEquals(0, o.getInt("v")); assertEquals(1, o.getInt("bg")); assertEquals(1, o.getInt("w")); assertEquals(now, o.getLong("t"))
        assertEquals("SUBPUB", o.getString("sub")); assertEquals(cfg.cert, o.getString("cert"))
        assertEquals(1_000L, o.getLong("desde")); assertEquals(cfg.hasta, o.getLong("hasta"))
        assertTrue(pre.startsWith("{\"t\":$now,\"v\":0,\"bg\":1,\"pv\":2,\"w\":1,\"sub\":"), "mismo orden de campos que el vector JS")
    }

    @Test fun sinFirmaNoSale() {
        assertNull(NetBgPres.arma(cfg, now, false, ByteArray(12)) { null })
        assertNull(NetBgPres.arma(cfg, now, false, ByteArray(12)) { ByteArray(63) }, "firma que no es r‖s de 64 bytes")
    }

    @Test fun cuandoToca() {
        val h = cfg.hasta
        assertTrue(NetBgPres.toca(true, cfg, 5_000_000L, 0L))
        assertFalse(NetBgPres.toca(false, cfg, 5_000_000L, 0L), "app visible: publica la app, no el nativo")
        assertFalse(NetBgPres.toca(true, null, 5_000_000L, 0L), "sin config (app muerta o sin certificar): sin aviso")
        assertFalse(NetBgPres.toca(true, cfg, 5_000_000L, 5_000_000L - 99_999L), "cada 100 s, no antes")
        assertTrue(NetBgPres.toca(true, cfg, 5_000_000L, 5_000_000L - NetBgPres.EVERY_MS))
        assertFalse(NetBgPres.toca(true, cfg, h, 0L), "cert vencido: no se publica")
    }

    @Test fun configRechazaLoQueNoVale() {
        val ks = object : NetBgPres.Keys { override fun subPub() = "MISUB"; override fun firmar(msg: ByteArray): ByteArray? = null }
        NetBgPres.keys = ks
        val k = Base64.getEncoder().encodeToString(presK); val cert = Base64.getEncoder().encodeToString(ByteArray(64))
        assertTrue(NetBgPres.config(k, "MISUB", cert, 1_000L, 2_000L, 500L))
        assertFalse(NetBgPres.config(k, "OTRA", cert, 1_000L, 2_000L, 500L), "cert de una subllave que no es la de este teléfono")
        assertFalse(NetBgPres.config(k, "MISUB", cert, 1_000L, 1_000L + 7 * 86400000L + 1, 500L), "plazo > 7 días")
        assertFalse(NetBgPres.config(k, "MISUB", cert, 1_000L, 400L, 500L), "ya vencido")
        assertFalse(NetBgPres.config(Base64.getEncoder().encodeToString(ByteArray(31)), "MISUB", cert, 1_000L, 2_000L, 500L), "presK ≠ 32 bytes")
    }

    // CAMBIOS r3 (validador 20-12): la config no se queda para siempre. La app la BORRA (otra cuenta, Fénix, sin identidad ni contactos)
    // y una config que no vale tampoco deja publicando la anterior (falla cerrada).
    @Test fun borrarYConfigInvalidaNoPublican() {
        val ks = object : NetBgPres.Keys { override fun subPub() = "MISUB"; override fun firmar(msg: ByteArray): ByteArray? = ByteArray(64) { 7 } }
        NetBgPres.keys = ks; NetBgPres.oculta = true
        val k = Base64.getEncoder().encodeToString(presK); val cert = Base64.getEncoder().encodeToString(ByteArray(64))
        val t0 = 1_000_000L; var n = 0  // ≥ EVERY_MS: con last=0 el primer tick ya toca (en la app now es epoch)
        assertTrue(NetBgPres.config(k, "MISUB", cert, 1_000L, t0 + 86400000L, t0))
        NetBgPres.tick(t0, false) { n++; true }
        assertEquals(1, n, "con config válida y app oculta, publica")
        NetBgPres.borrar()
        NetBgPres.tick(t0 + NetBgPres.EVERY_MS, false) { n++; true }
        assertEquals(1, n, "borrada: no publica")
        assertTrue(NetBgPres.config(k, "MISUB", cert, 1_000L, t0 + 86400000L, t0))
        assertFalse(NetBgPres.config(k, "OTRA", cert, 1_000L, t0 + 86400000L, t0))
        NetBgPres.tick(t0 + 2 * NetBgPres.EVERY_MS, false) { n++; true }
        assertEquals(1, n, "una config que no vale borra la anterior (no sigue con la vieja)")
        NetBgPres.oculta = false
    }

    // F-87 (dueño 23-12): abrir y cerrar varias veces en 30 s = un solo aviso. La app espera a los 30 s para decir «me voy»; el nativo, igual.
    @Test fun recienOcultaEspera30s() {
        NetBgPres.keys = object : NetBgPres.Keys { override fun subPub() = "MISUB"; override fun firmar(msg: ByteArray): ByteArray? = ByteArray(64) { 7 } }
        val k = Base64.getEncoder().encodeToString(presK); val cert = Base64.getEncoder().encodeToString(ByteArray(64))
        val t0 = System.currentTimeMillis(); var n = 0
        assertTrue(NetBgPres.config(k, "MISUB", cert, t0 - 1_000L, t0 + 86400000L, t0))
        NetBgPres.oculta = false; NetBgPres.oculta = true
        NetBgPres.tick(t0 + 10_000L, false) { n++; true }
        assertEquals(0, n, "recién oculta: aún no dice que se fue")
        NetBgPres.tick(t0 + 40_000L, false) { n++; true }
        assertEquals(1, n, "pasados los 30 s, sí")
        NetBgPres.oculta = false; NetBgPres.borrar()
    }

    // F-248: el aviso dice desde cuándo está detrás; sin saberlo, el texto de siempre
    @Test fun diceDesdeCuandoEstaDetras() {
        val c = NetBgPres.Cfg(ByteArray(32) { 1 }, "S", "C", 5L, 9L)
        assertEquals(7L, JSONObject(NetBgPres.cuerpo(c, 8L, true, 7L)).getLong("ido"))
        assertFalse(JSONObject(NetBgPres.cuerpo(c, 8L, true)).has("ido"))
    }
}
