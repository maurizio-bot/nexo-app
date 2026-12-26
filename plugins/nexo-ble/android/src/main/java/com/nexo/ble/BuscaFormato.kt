package com.nexo.ble

import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import java.time.LocalDate
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F-165/F-166, pieza 3: lo que hace el nativo con la app cerrada cuando alguien busca a esta persona: abrir la pregunta, y cerrar la respuesta con la
 * puerta y el boleto del día. Gemelo de src/core/busca_formato.js: los dos se prueban con tests/vectores/busca_formato.json (BuscaFormatoTest).
 * Pura, sin Android: el azar, la hora y las llaves entran por parámetro. Topes, repetidas y comprobar los certificados son de quien llama.
 */
object BuscaFormato {
    const val CLARO = 24576          // todos los mensajes miden lo mismo por dentro: largo (4) + texto + ceros
    private const val PUNTO = 65
    private const val PREGUNTA = 1 + 12 + CLARO + 16
    private const val TARDE_S = 3 * 86400L; private const val PRONTO_S = 600L
    private val N_K1 = BigInteger("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141", 16) // orden de secp256k1 (los buzones)
    private val b64 = "[A-Za-z0-9+/]"
    // El texto de una pregunta solo vale escrito así, letra por letra: por eso no hace falta (ni conviene) un lector de JSON
    private val TEXTO = Regex("\\{\"v\":1,\"rid\":\"($b64{22}==)\",\"ts\":(0|[1-9][0-9]{0,14}),\"pkR\":\"($b64{87}=)\",\"buzR\":\"($b64{43}=)\",\"cert\":\\[((?:\"$b64+={0,2}\",?){1,10})]\\}")
    private val DIA = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")

    private fun b(s: String) = s.toByteArray(Charsets.UTF_8)
    private fun a64(x: ByteArray): String = Base64.getEncoder().encodeToString(x)
    /** base64 canónico: volver a codificar da lo mismo. */
    private fun de64(s: String): ByteArray? = try { Base64.getDecoder().decode(s).takeIf { a64(it) == s } } catch (_: IllegalArgumentException) { null }
    private fun sha(x: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(x)
    private fun hmac(k: ByteArray, x: ByteArray): ByteArray = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(x) }
    private fun aes(modo: Int, k: ByteArray, iv: ByteArray, atado: ByteArray, x: ByteArray): ByteArray =
        Cipher.getInstance("AES/GCM/NoPadding").run { init(modo, SecretKeySpec(k, "AES"), GCMParameterSpec(128, iv)); updateAAD(atado); doFinal(x) }
    /** El día, en días desde 1970; null si no existe. */
    private fun dia(s: String): Long? = if (!DIA.matches(s)) null else try { LocalDate.parse(s).toEpochDay() } catch (_: java.time.DateTimeException) { null }

    /** De cada campo, su largo en 4 bytes y sus bytes. Texto en UTF-8; los números, sus cifras. */
    fun lv(vararg campos: Any): ByteArray {
        val l = campos.map { when (it) { is ByteArray -> it; is String -> b(it); is Int, is Long -> b(it.toString()); else -> throw IllegalArgumentException("campo") } }
        return ByteBuffer.allocate(l.sumOf { it.size + 4 }).apply { l.forEach { putInt(it.size); put(it) } }.array()
    }

    // ----- la etiqueta del día y la llave: lo mismo que src/core/busca_datos.js -----
    private fun nombre(clase: String) = when (clase) { "correo" -> "NEXBEAT-CORREO"; "numero" -> "NEXBEAT-NUMERO"; else -> throw IllegalArgumentException("clase") }
    /** La privada y la pública de la etiqueta. [base]: la del mes de [dia]. */
    fun etiqueta(clase: String, base: ByteArray, dia: String): Pair<ByteArray, ByteArray> {
        require(base.size == 32 && dia(dia) != null)
        val x = BigInteger(1, sha(b("${nombre(clase)}-TAG-v1|${Secp256k1.hex(base)}|$dia"))).mod(N_K1 - BigInteger.ONE) + BigInteger.ONE
        val sk = GwMarca.fijo(x); return Pair(sk, Secp256k1.xOnly(sk))
    }
    fun llave(clase: String, base: ByteArray): ByteArray { require(base.size == 32); return sha(b("${nombre(clase)}-ENC-v1|${Secp256k1.hex(base)}")) }

    // ----- la pregunta: llega a la etiqueta del día, cerrada con la llave de la clase y del mes -----
    class Pregunta(val rid: ByteArray, val ts: Long, val pkR: ByteArray, val buzR: ByteArray, val cert: List<ByteArray>, val reto: ByteArray, val futura: Boolean)
    /** Lo que mide el contenido de cualquier pregunta. */
    const val LARGO = (PREGUNTA + 2) / 3 * 4

    /** Desde qué milisegundo una pregunta de esa hora ya no la abre [abrePregunta], por vieja. */
    fun hasta(ts: Long): Long = (ts + TARDE_S + 1) * 1000

    /** null = no vale (no se dice por qué). [llave] = la del mes de [dia]. [futuras]: las que solo fallan por ser de más tarde que la hora de aquí se dan
     *  con [Pregunta.futura]: puede ser la de aquí la atrasada. */
    fun abrePregunta(contenido: String, llave: ByteArray, etiqueta: ByteArray, dia: String, ahoraMs: Long, futuras: Boolean = false): Pregunta? {
        if (contenido.length != LARGO || llave.size != 32 || etiqueta.size != 32) return null
        val n = dia(dia) ?: return null
        val x = de64(contenido)?.takeIf { it.size == PREGUNTA && it[0].toInt() == 1 } ?: return null
        val claro = try { aes(Cipher.DECRYPT_MODE, llave, x.copyOfRange(1, 13), lv("nexo-bq-1", etiqueta, dia), x.copyOfRange(13, x.size)) } catch (_: GeneralSecurityException) { return null }
        val largo = ByteBuffer.wrap(claro).int
        if (claro.size != CLARO || largo < 0 || largo > CLARO - 4 || (largo + 4 until CLARO).any { claro[it].toInt() != 0 }) return null
        val (rid64, ts10, pk64, buz64, certs) = (TEXTO.matchEntire(String(claro, 4, largo, Charsets.ISO_8859_1)) ?: return null).destructured
        if (certs.endsWith(",") || certs.contains("\"\"")) return null
        val rid = de64(rid64) ?: return null; val pkR = de64(pk64) ?: return null; val buzR = de64(buz64) ?: return null
        val cert = certs.split(',').map { de64(it.substring(1, it.length - 1)) ?: return null }
        if (GwMarca.publica(pkR) == null) return null
        val ts = ts10.toLong(); val s = Math.floorDiv(ahoraMs, 1000L)
        val futura = ts > s + PRONTO_S; if ((futura && !futuras) || ts < s - TARDE_S || Math.abs(ts / 86400 - n) > 1) return null
        return Pregunta(rid, ts, pkR, buzR, cert, sha(lv("nexo-bq-1", etiqueta, dia, rid, ts, pkR, buzR)), futura)
    }

    // ----- la puerta del día y el boleto: salen del secreto, no hay que guardarlos -----
    /** skB y pb: el buzón (secp256k1). skP y pk: la llave (P-256). */
    class Puerta(val skB: ByteArray, val pb: ByteArray, val skP: ByteArray, val pk: ByteArray)

    private fun mira(secreto: ByteArray, clase: String, dia: String) = require(secreto.size == 32 && (clase == "correo" || clase == "numero") && dia(dia) != null)
    private fun escalar(secreto: ByteArray, para: String, clase: String, dia: String, orden: BigInteger): ByteArray {
        var n = 0
        while (true) { val h = hmac(secreto, lv("nexo-puerta-1", para, clase, dia, n++)); val x = BigInteger(1, h); if (x.signum() > 0 && x < orden) return h }
    }
    fun puerta(secreto: ByteArray, clase: String, dia: String): Puerta {
        mira(secreto, clase, dia)
        val skB = escalar(secreto, "buz", clase, dia, N_K1); val skP = escalar(secreto, "llave", clase, dia, GwMarca.P256.order)
        return Puerta(skB, Secp256k1.xOnly(skB), skP, publicaDe(skP))
    }
    fun boleto(secreto: ByteArray, clase: String, dia: String, rid: ByteArray): ByteArray {
        mira(secreto, clase, dia); require(rid.size == 16)
        return hmac(secreto, lv("nexo-boleto-1", clase, dia, rid)).copyOf(16)
    }

    /** Dónde empieza ese día la hora de este teléfono (BuscaContesta.toma): de 0 a 1 h. PORQUÉ cambia cada día: con una respuesta se podría deducir. */
    fun fase(secreto: ByteArray, dia: String): Long { require(secreto.size == 32); return Math.floorMod(ByteBuffer.wrap(hmac(secreto, lv("nexo-fase-1", dia))).long, 3_600_000L) }

    /** ¿Sirve como privada de P-256? */
    fun vale(sk: ByteArray): Boolean = sk.size == 32 && BigInteger(1, sk).let { it.signum() > 0 && it < GwMarca.P256.order }
    private fun privada(sk: ByteArray): java.security.PrivateKey {
        require(vale(sk)); val d = BigInteger(1, sk)
        return KeyFactory.getInstance("EC").generatePrivate(ECPrivateKeySpec(d, GwMarca.P256))
    }
    private fun ecdh(sk: ByteArray, pk: java.security.PublicKey): ByteArray = KeyAgreement.getInstance("ECDH").run { init(privada(sk)); doPhase(pk, true); generateSecret() }
    /**
     * La llave pública de una privada. Java no la da: x sale de un acuerdo con el punto base, y de las dos y posibles vale la que comprueba una firma
     * de esa privada. PORQUÉ así y no multiplicando aquí con BigInteger: todo lo que toca la privada lo hace el cifrado del sistema.
     */
    internal fun publicaDe(sk: ByteArray): ByteArray {
        val c = GwMarca.P256; val p = (c.curve.field as java.security.spec.ECFieldFp).p; val f = KeyFactory.getInstance("EC")
        val x = BigInteger(1, ecdh(sk, f.generatePublic(ECPublicKeySpec(c.generator, c))))
        val y = (x.multiply(x).add(c.curve.a).multiply(x).add(c.curve.b)).mod(p).modPow(p.add(BigInteger.ONE).shiftRight(2), p)
        val firma = Signature.getInstance("SHA256withECDSA").run { initSign(privada(sk)); update(sk.size.toByte()); sign() }
        val buena = listOf(y, p.subtract(y)).first { v ->
            Signature.getInstance("SHA256withECDSA").run { initVerify(f.generatePublic(ECPublicKeySpec(ECPoint(x, v), c)) as ECPublicKey); update(sk.size.toByte()); verify(firma) }
        }
        return byteArrayOf(4) + GwMarca.fijo(x) + GwMarca.fijo(buena)
    }

    // ----- la respuesta: va al buzón de quien busca, cerrada a su llave -----
    /** [cm] y [nm]: el correo y el número a medias; lo apagado, "". [foto]: vacía si no hay. */
    class Respuesta(val rid: ByteArray, val nombre: String, val foto: ByteArray, val cm: String, val nm: String, val pb: ByteArray, val pk: ByteArray, val bol: ByteArray) {
        init {
            require(rid.size == 16 && foto.size <= 8192 && pb.size == 32 && bol.size == 16 && GwMarca.publica(pk) != null)
            require(cabe(nombre, 120) && cabe(cm, 320) && cabe(nm, 64))
        }
    }
    /** Hasta [max] bytes y sin medias letras. */
    private fun cabe(s: String, max: Int): Boolean {
        var i = 0
        while (i < s.length) { val c = s[i++]; if (c.isLowSurrogate()) return false; if (c.isHighSurrogate() && (i == s.length || !s[i++].isLowSurrogate())) return false }
        return b(s).size <= max
    }
    /** El texto cortado a [max] bytes, en un carácter entero y sin medias letras: así siempre [cabe]. */
    fun corta(s: String, max: Int): String {
        val o = StringBuilder(); var i = 0; var n = 0
        while (i < s.length) {
            val c = s.codePointAt(i); i += Character.charCount(c); if (c in 0xd800..0xdfff) continue
            n += if (c < 0x80) 1 else if (c < 0x800) 2 else if (c < 0x10000) 3 else 4; if (n > max) break; o.appendCodePoint(c)
        }
        return o.toString()
    }
    /** Un texto como lo escribe JSON.stringify: la otra parte solo acepta esa forma. */
    internal fun comillas(s: String): String = buildString {
        append('"')
        for (c in s) when (c) {
            '"' -> append("\\\""); '\\' -> append("\\\\"); '\b' -> append("\\b"); '\u000c' -> append("\\f"); '\n' -> append("\\n"); '\r' -> append("\\r"); '\t' -> append("\\t")
            else -> if (c < ' ') append("\\u00").append("0123456789abcdef"[c.code shr 4]).append("0123456789abcdef"[c.code and 15]) else append(c)
        }
        append('"')
    }

    /** Lo que se le pide firmar al chip: ata los certificados a esta pregunta y a todo lo que se enseña. [etiqueta]: la de la pregunta. */
    fun reto(r: Respuesta, etiqueta: ByteArray, pkR: ByteArray, buzR: ByteArray): ByteArray {
        require(etiqueta.size == 32 && pkR.size == PUNTO && buzR.size == 32)
        return sha(lv("nexo-br-1", etiqueta, r.rid, pkR, buzR, r.pb, r.pk, r.bol, sha(lv(r.nombre, r.foto, r.cm, r.nm))))
    }

    /** null = no cabe (quien llama baja la foto o la quita). [e] (llave P-256) e [iv] (12 bytes): al azar y nuevos en cada mensaje. */
    fun cierraRespuesta(r: Respuesta, cert: List<ByteArray>, pkR: ByteArray, buzR: ByteArray, e: ByteArray, iv: ByteArray): String? {
        require(cert.size in 1..10 && cert.all { it.isNotEmpty() } && buzR.size == 32 && iv.size == 12)
        val destino = requireNotNull(GwMarca.publica(pkR))
        val texto = b("{\"v\":1,\"rid\":\"${a64(r.rid)}\",\"nombre\":${comillas(r.nombre)},\"foto\":\"${a64(r.foto)}\",\"cm\":${comillas(r.cm)},\"nm\":${comillas(r.nm)},\"pb\":\"${a64(r.pb)}\",\"pk\":\"${a64(r.pk)}\"," +
            "\"bol\":\"${a64(r.bol)}\",\"cert\":[${cert.joinToString(",") { "\"" + a64(it) + "\"" }}]}")
        if (texto.size > CLARO - 4) return null
        val claro = ByteBuffer.allocate(CLARO).putInt(texto.size).put(texto).array()
        val pkE = publicaDe(e)
        val llave = hmac(hmac(sha(r.rid), ecdh(e, destino)), lv("nexo-br-1", buzR, pkR, pkE) + 1) // HKDF-SHA256, un solo bloque
        return a64(byteArrayOf(1) + pkE + iv + aes(Cipher.ENCRYPT_MODE, llave, iv, lv("nexo-br-1", buzR, pkE), claro))
    }
}
