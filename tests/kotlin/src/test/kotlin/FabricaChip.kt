import com.nexo.ble.GwPrueba
import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/** Fabrica los certificados que da el chip, con una raíz propia y el mismo formato (KeyDescription). */
open class FabricaChip {
    protected val PIDE = "nxaaaaaaaa"; protected val PRESTA = "nxbbbbbbbb"
    protected val n = ByteArray(16) { it.toByte() }
    protected val AHORA = 1_798_000_000_000L // 2026-12
    protected val DIA = 86_400_000L

    // ----- DER -----
    protected fun largo(x: Int) = if (x < 128) byteArrayOf(x.toByte()) else if (x < 256) byteArrayOf(0x81.toByte(), x.toByte()) else byteArrayOf(0x82.toByte(), (x shr 8).toByte(), x.toByte())
    protected fun t(tag: Int, vararg v: ByteArray): ByteArray { val c = v.fold(ByteArray(0)) { a, b -> a + b }; return byteArrayOf(tag.toByte()) + largo(c.size) + c }
    protected fun seq(vararg v: ByteArray) = t(0x30, *v)
    protected fun set(vararg v: ByteArray) = t(0x31, *v)
    protected fun oct(b: ByteArray) = t(0x04, b)
    protected fun num(x: Long, tag: Int = 0x02) = t(tag, BigInteger.valueOf(x).toByteArray())
    /** Etiqueta de contexto de número alto, en varios bytes. */
    protected fun ctx(nro: Int, v: ByteArray) = byteArrayOf(0xBF.toByte(), (0x80 or (nro shr 7)).toByte(), (nro and 0x7f).toByte()) + largo(v.size) + v
    protected fun oid(s: String): ByteArray {
        val p = s.split(".").map { it.toInt() }; val o = ByteArrayOutputStream(); o.write(p[0] * 40 + p[1])
        p.drop(2).forEach { x -> var g = listOf(x and 0x7f); var r = x shr 7; while (r > 0) { g = listOf((r and 0x7f) or 0x80) + g; r = r shr 7 }; g.forEach { o.write(it) } }
        return t(0x06, o.toByteArray())
    }
    protected fun fecha(ms: Long) = t(0x18, java.text.SimpleDateFormat("yyyyMMddHHmmss'Z'").apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.format(java.util.Date(ms)).toByteArray())
    protected fun nombre(s: String) = seq(set(seq(oid("2.5.4.3"), t(0x0c, s.toByteArray()))))
    protected fun ec(): KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    protected fun rsa(): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()

    protected fun cert(de: KeyPair, firma: KeyPair, ext: ByteArray? = null, desde: Long = AHORA - DIA, hasta: Long = AHORA + DIA, serie: Long = 7): ByteArray {
        val esEc = firma.private.algorithm == "EC"
        val alg = if (esEc) seq(oid("1.2.840.10045.4.3.2")) else seq(oid("1.2.840.113549.1.1.11"), t(0x05))
        val v = arrayListOf(t(0xA0, num(2)), num(serie), alg, nombre("firma"), seq(fecha(desde), fecha(hasta)), nombre("de"), de.public.encoded)
        if (ext != null) v.add(t(0xA3, seq(seq(oid("1.3.6.1.4.1.11129.2.1.17"), oct(ext)))))
        val tbs = seq(*v.toTypedArray())
        val s = Signature.getInstance(if (esEc) "SHA256withECDSA" else "SHA256withRSA").run { initSign(firma.private); update(tbs); sign() }
        return seq(tbs, alg, t(0x03, byteArrayOf(0), s))
    }
    protected val H1 = ByteArray(32) { 1 }; protected val H2 = ByteArray(32) { 2 }
    protected fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
    protected val NUESTRAS = mapOf("com.nexo.app" to setOf(hex(H1)))
    protected fun appId(paquetes: List<String> = listOf("com.nexo.app"), huellas: List<ByteArray> = listOf(H1), version: Long = 3900) =
        ctx(709, oct(seq(set(*paquetes.map { seq(oct(it.toByteArray()), num(version)) }.toTypedArray()), set(*huellas.map { oct(it) }.toTypedArray()))))
    protected fun arranque(cerrado: Boolean = true, estado: Long = 0, conHuella: Boolean = true) =
        ctx(704, seq(*listOfNotNull(oct(ByteArray(32)), t(0x01, byteArrayOf(if (cerrado) -1 else 0)), num(estado, 0x0a), if (conHuella) oct(ByteArray(32)) else null).toTypedArray()))
    protected fun desc(reto: ByteArray = GwPrueba.reto(PIDE, PRESTA, n), nivel: Long = 1, nivelKm: Long = nivel, soft: ByteArray = appId(), chip: ByteArray = arranque()) =
        seq(num(100), num(nivel, 0x0a), num(100), num(nivelKm, 0x0a), oct(reto), oct(ByteArray(0)), seq(t(0xA1, set(num(2))), soft), seq(t(0xA2, num(3)), chip))

    protected val raiz = rsa(); protected val raizEc = ec(); protected val medio = ec(); protected val hoja = ec()
}
