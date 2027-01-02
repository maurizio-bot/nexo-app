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
    const val CLARO = 22528          // el evento entero queda por debajo de 32.768, lo que admite relay.primal.net (medido 2-01). Todos los mensajes miden lo mismo por dentro: largo (4) + texto + ceros
    private const val PUNTO = 65
    private const val PREGUNTA = 1 + 12 + CLARO + 16
    private const val RESPUESTA = 1 + PUNTO + 12 + CLARO + 16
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
    /** numero2 (dueño 2-01: que me encuentren por mis DOS números): solo en este teléfono; por fuera es un número más, y nada dice que sean de la misma persona. */
    private fun nombre(clase: String) = when (clase) { "correo" -> "NEXBEAT-CORREO"; "numero", "numero2" -> "NEXBEAT-NUMERO"; else -> throw IllegalArgumentException("clase") }
    /** La privada y la pública de la etiqueta. [base]: la del mes de [dia]. */
    fun etiqueta(clase: String, base: ByteArray, dia: String): Pair<ByteArray, ByteArray> {
        require(base.size == 32 && dia(dia) != null)
        val x = BigInteger(1, sha(b("${nombre(clase)}-TAG-v1|${Secp256k1.hex(base)}|$dia"))).mod(N_K1 - BigInteger.ONE) + BigInteger.ONE
        val sk = GwMarca.fijo(x); return Pair(sk, Secp256k1.xOnly(sk))
    }
    /** El despertador (dueño 2-01): el nombre, distinto cada mes, con que se apunta quien aparece y que toca quien busca. No dice el correo ni el número. */
    fun timbre(clase: String, base: ByteArray): String { require(base.size == 32); return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(sha(b("${nombre(clase)}-TIMBRE-v1|${Secp256k1.hex(base)}"))) }
    fun llave(clase: String, base: ByteArray): ByteArray { require(base.size == 32); return sha(b("${nombre(clase)}-ENC-v1|${Secp256k1.hex(base)}")) }

    // ----- la pregunta: llega a la etiqueta del día, cerrada con la llave de la clase y del mes -----
    class Pregunta(val rid: ByteArray, val ts: Long, val pkR: ByteArray, val buzR: ByteArray, val cert: List<ByteArray>, val reto: ByteArray, val futura: Boolean)
    /** Lo que mide el contenido de cualquier pregunta. */
    const val LARGO = (PREGUNTA + 2) / 3 * 4

    /** Y el de cualquier respuesta. */
    const val LARGO_R = (RESPUESTA + 2) / 3 * 4

    /** Desde qué milisegundo una pregunta de esa hora ya no la abre [abrePregunta], por vieja. */
    fun hasta(ts: Long): Long = (ts + TARDE_S + 1) * 1000

    /** null = no vale (no se dice por qué). [llave] = la del mes de [dia]. [futuras]: las que solo fallan por ser de más tarde que la hora de aquí se dan
     *  con [Pregunta.futura]: puede ser la de aquí la atrasada. */
    fun abrePregunta(contenido: String, llave: ByteArray, etiqueta: ByteArray, dia: String, ahoraMs: Long, futuras: Boolean = false): Pregunta? {
        if (contenido.length != LARGO || llave.size != 32 || etiqueta.size != 32) return null
        val n = dia(dia) ?: return null
        val x = de64(contenido)?.takeIf { it.size == PREGUNTA && it[0].toInt() == 1 } ?: return null
        val claro = try { aes(Cipher.DECRYPT_MODE, llave, x.copyOfRange(1, 13), lv("nexo-bq-1", etiqueta, dia), x.copyOfRange(13, x.size)) } catch (_: GeneralSecurityException) { return null }
        val t = desrellena(claro) ?: return null
        val (rid64, ts10, pk64, buz64, certs) = (TEXTO.matchEntire(String(t, Charsets.ISO_8859_1)) ?: return null).destructured
        if (certs.endsWith(",") || certs.contains("\"\"")) return null
        val rid = de64(rid64) ?: return null; val pkR = de64(pk64) ?: return null; val buzR = de64(buz64) ?: return null
        val cert = certs.split(',').map { de64(it.substring(1, it.length - 1)) ?: return null }
        if (GwMarca.publica(pkR) == null) return null
        val ts = ts10.toLong(); val s = Math.floorDiv(ahoraMs, 1000L)
        val futura = ts > s + PRONTO_S; if ((futura && !futuras) || ts < s - TARDE_S || Math.abs(ts / 86400 - n) > 1) return null
        return Pregunta(rid, ts, pkR, buzR, cert, retoPregunta(rid, ts, pkR, buzR, etiqueta, dia), futura)
    }

    /** La pregunta, cerrada por quien busca. [iv]: 12 bytes al azar y nuevos cada vez. null = no cabe. [llave] y [etiqueta]: las de [dia], que es el de [ts]. */
    fun cierraPregunta(rid: ByteArray, ts: Long, pkR: ByteArray, buzR: ByteArray, cert: List<ByteArray>, llave: ByteArray, etiqueta: ByteArray, dia: String, iv: ByteArray): String? {
        val n = requireNotNull(dia(dia)); require(rid.size == 16 && buzR.size == 32 && iv.size == 12 && llave.size == 32 && GwMarca.publica(pkR) != null && ts >= 0 && Math.abs(ts / 86400 - n) <= 1)
        val texto = b("{\"v\":1,\"rid\":\"${a64(rid)}\",\"ts\":$ts,\"pkR\":\"${a64(pkR)}\",\"buzR\":\"${a64(buzR)}\",\"cert\":[${certs(cert)}]}")
        return rellena(texto)?.let { a64(byteArrayOf(1) + iv + aes(Cipher.ENCRYPT_MODE, llave, iv, lv("nexo-bq-1", etiqueta, dia), it)) }
    }
    private fun certs(l: List<ByteArray>): String { require(l.size in 1..10 && l.all { it.isNotEmpty() }); return l.joinToString(",") { "\"" + a64(it) + "\"" } }
    private fun rellena(t: ByteArray): ByteArray? = if (t.size > CLARO - 4) null else ByteBuffer.allocate(CLARO).putInt(t.size).put(t).array()
    /** null si el largo no cuadra o lo que sobra no son ceros. */
    private fun desrellena(c: ByteArray): ByteArray? {
        val largo = ByteBuffer.wrap(c).int
        return if (c.size != CLARO || largo < 0 || largo > CLARO - 4 || (largo + 4 until CLARO).any { c[it].toInt() != 0 }) null else c.copyOfRange(4, 4 + largo)
    }
    /** Lo que se le pide firmar al chip de quien busca. */
    fun retoPregunta(rid: ByteArray, ts: Long, pkR: ByteArray, buzR: ByteArray, etiqueta: ByteArray, dia: String): ByteArray {
        require(etiqueta.size == 32 && rid.size == 16 && pkR.size == PUNTO && buzR.size == 32); return sha(lv("nexo-bq-1", etiqueta, dia, rid, ts, pkR, buzR))
    }

    // ----- la puerta del día y el boleto: salen del secreto, no hay que guardarlos -----
    /** skB y pb: el buzón (secp256k1). skP y pk: la llave (P-256). */
    class Puerta(val skB: ByteArray, val pb: ByteArray, val skP: ByteArray, val pk: ByteArray)

    private fun mira(secreto: ByteArray, clase: String, dia: String) = require(secreto.size == 32 && (clase == "correo" || clase == "numero" || clase == "numero2") && dia(dia) != null)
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

    private fun texto(r: Respuesta, cert: List<ByteArray>): ByteArray = b("{\"v\":1,\"rid\":\"${a64(r.rid)}\",\"nombre\":${comillas(r.nombre)},\"foto\":\"${a64(r.foto)}\",\"cm\":${comillas(r.cm)},\"nm\":${comillas(r.nm)}," +
        "\"pb\":\"${a64(r.pb)}\",\"pk\":\"${a64(r.pk)}\",\"bol\":\"${a64(r.bol)}\",\"cert\":[${certs(cert)}]}")
    private fun llaveR(rid: ByteArray, z: ByteArray, buzR: ByteArray, pkR: ByteArray, pkE: ByteArray) = hmac(hmac(sha(rid), z), lv("nexo-br-1", buzR, pkR, pkE) + 1) // HKDF-SHA256, un solo bloque

    /** null = no cabe (quien llama baja la foto o la quita). [e] (llave P-256) e [iv] (12 bytes): al azar y nuevos en cada mensaje. */
    fun cierraRespuesta(r: Respuesta, cert: List<ByteArray>, pkR: ByteArray, buzR: ByteArray, e: ByteArray, iv: ByteArray): String? {
        require(buzR.size == 32 && iv.size == 12)
        val destino = requireNotNull(GwMarca.publica(pkR))
        val claro = rellena(texto(r, cert)) ?: return null
        val pkE = publicaDe(e)
        val llave = llaveR(r.rid, ecdh(e, destino), buzR, pkR, pkE)
        return a64(byteArrayOf(1) + pkE + iv + aes(Cipher.ENCRYPT_MODE, llave, iv, lv("nexo-br-1", buzR, pkE), claro))
    }

    class Abierta(val r: Respuesta, val cert: List<ByteArray>, val reto: ByteArray)
    /** Quien busca abre lo que le llegó a su buzón. [skR], [buzR], [rid], [etiqueta]: los de SU pregunta. null = no vale. */
    fun abreRespuesta(contenido: String, rid: ByteArray, skR: ByteArray, buzR: ByteArray, etiqueta: ByteArray): Abierta? {
        if (contenido.length != LARGO_R || !vale(skR) || rid.size != 16 || buzR.size != 32 || etiqueta.size != 32) return null
        val x = de64(contenido)?.takeIf { it.size == RESPUESTA && it[0].toInt() == 1 } ?: return null
        val pkE = x.copyOfRange(1, 1 + PUNTO); val punto = GwMarca.publica(pkE) ?: return null; val pkR = publicaDe(skR); val iv = x.copyOfRange(1 + PUNTO, 13 + PUNTO)
        val claro = try { aes(Cipher.DECRYPT_MODE, llaveR(rid, ecdh(skR, punto), buzR, pkR, pkE), iv, lv("nexo-br-1", buzR, pkE), x.copyOfRange(13 + PUNTO, x.size)) } catch (_: GeneralSecurityException) { return null }
        val t = desrellena(claro) ?: return null; val s = String(t, Charsets.UTF_8); if (SafeJson.reject(s)) return null
        return try {
            val j = org.json.JSONObject(s); val c = j.getJSONArray("cert"); fun bin(k: String) = requireNotNull(de64(j.getString(k)))
            val r = Respuesta(bin("rid"), j.getString("nombre"), bin("foto"), j.getString("cm"), j.getString("nm"), bin("pb"), bin("pk"), bin("bol")); val cert = (0 until c.length()).map { requireNotNull(de64(c.getString(it))) }
            // Solo vale escrita como la escribe la otra parte, letra por letra: se vuelve a escribir y se compara
            if (r.rid.contentEquals(rid) && texto(r, cert).contentEquals(t)) Abierta(r, cert, reto(r, etiqueta, pkR, buzR)) else null
        } catch (_: org.json.JSONException) { null } catch (_: IllegalArgumentException) { null }
    }

    // ----- la solicitud (quien busca → la puerta) y la aceptación (quien es buscado → buzA): las firma la cuenta, que vive en la app; aquí se arman, se cierran y se abren -----
    /** El NEXO ID que sale de una llave: lo mismo que idDeLlave (busca_formato.js). */
    fun idDe(k: ByteArray): String { var v = BigInteger(1, sha(b("NEXO-ID-v1|${a64(k)}")).copyOf(6)).toLong(); val s = CharArray(8); for (i in 7 downTo 0) { s[i] = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"[(v % 36).toInt()]; v /= 36 }; return "NX" + String(s) }
    private fun cuenta(id: String, k: ByteArray) = require(GwMarca.publica(k) != null && id == idDe(k))
    /** [firma]: r‖s, 64 bytes, como la da la app. */
    fun firmaVale(firma: ByteArray, dato: ByteArray, k: ByteArray): Boolean = try {
        val n = firma.size == 64; fun e(d: Int) = BigInteger(1, firma.copyOfRange(d, d + 32)).toByteArray().let { byteArrayOf(2, it.size.toByte()) + it }
        n && (e(0) + e(32)).let { der -> Signature.getInstance("SHA256withECDSA").run { initVerify(GwMarca.publica(k)); update(dato); verify(byteArrayOf(0x30, der.size.toByte()) + der) } }
    } catch (_: GeneralSecurityException) { false }
    /** Ni de hace más de 3 días ni de dentro de más de 10 minutos. */
    private fun fresco(ts: Long, ahoraMs: Long): Boolean { val s = Math.floorDiv(ahoraMs, 1000L); return ts <= s + PRONTO_S && ts >= s - TARDE_S }

    /** [foto]: vacía si no hay. [pkA] y [buzA]: a dónde se contesta. */
    class Solicitud(val rid: ByteArray, val bol: ByteArray, val ts: Long, val id: String, val k: ByteArray, val nombre: String, val foto: ByteArray, val pkA: ByteArray, val buzA: ByteArray) {
        init { require(rid.size == 16 && bol.size == 16 && ts >= 0 && foto.size <= 8192 && buzA.size == 32 && GwMarca.publica(pkA) != null && cabe(nombre, 120)); cuenta(id, k) }
        /** Lo que firma la cuenta. Lleva la puerta: quien la recibe no puede reenviarla a otro. */
        fun firma(pb: ByteArray, pk: ByteArray): ByteArray = lv("nexo-bs-1", rid, bol, ts, pb, pk, id, k, pkA, buzA, sha(lv(nombre, foto)))
        fun texto(sg: ByteArray): String = "{\"v\":1,\"rid\":\"${a64(rid)}\",\"bol\":\"${a64(bol)}\",\"ts\":$ts,\"id\":\"$id\",\"k\":\"${a64(k)}\",\"nombre\":${comillas(nombre)},\"foto\":\"${a64(foto)}\",\"pkA\":\"${a64(pkA)}\",\"buzA\":\"${a64(buzA)}\",\"sg\":\"${a64(sg)}\"}"
    }
    /** [jwt]: '' si se buscó por número. [claroS]: el claro de la solicitud que se acepta, tal como llegó. */
    class Aceptacion(val ts: Long, val id: String, val k: ByteArray, val nombre: String, val jwt: String) {
        init { require(ts >= 0 && jwt.length <= 4096 && jwt.all { it.code < 128 && (it.isLetterOrDigit() || it in "_.-") } && cabe(nombre, 120)); cuenta(id, k) }
        fun firma(s: Solicitud, claroS: String): ByteArray = lv("nexo-ba-1", s.rid, s.bol, ts, s.pkA, s.buzA, id, k, nombre, sha(b(claroS)), sha(b(jwt)))
        fun texto(sg: ByteArray): String = "{\"v\":1,\"ts\":$ts,\"id\":\"$id\",\"k\":\"${a64(k)}\",\"nombre\":${comillas(nombre)},\"jwt\":\"$jwt\",\"sg\":\"${a64(sg)}\"}"
    }
    /** El claro de una solicitud, y su firma. Solo vale escrito letra por letra como lo escribe la otra parte. null = no vale. */
    fun leeSolicitud(claro: String): Pair<Solicitud, ByteArray>? = lee(claro) { j, bin -> val s = Solicitud(bin("rid"), bin("bol"), j.getLong("ts"), j.getString("id"), bin("k"), j.getString("nombre"), bin("foto"), bin("pkA"), bin("buzA")); val sg = bin("sg"); if (s.texto(sg) == claro) Pair(s, sg) else null }
    private fun <T> lee(claro: String, f: (org.json.JSONObject, (String) -> ByteArray) -> T?): T? = if (SafeJson.reject(claro)) null else try { val j = org.json.JSONObject(claro); f(j) { requireNotNull(de64(j.getString(it))) } } catch (_: org.json.JSONException) { null } catch (_: IllegalArgumentException) { null }

    private fun cierra(como: String, claro: String, sal: ByteArray, buz: ByteArray, pkD: ByteArray, e: ByteArray, iv: ByteArray): String? {
        require(buz.size == 32 && iv.size == 12); val d = requireNotNull(GwMarca.publica(pkD)); val c = rellena(b(claro)) ?: return null; val pkE = publicaDe(e)
        val llave = hmac(hmac(sal, ecdh(e, d)), lv(como, buz, pkD, pkE) + 1)
        return a64(byteArrayOf(1) + pkE + iv + aes(Cipher.ENCRYPT_MODE, llave, iv, lv(como, buz, pkE), c))
    }
    private fun abre(como: String, contenido: String, sal: ByteArray, buz: ByteArray, sk: ByteArray): String? {
        if (contenido.length != LARGO_R) return null; val x = de64(contenido)?.takeIf { it.size == RESPUESTA && it[0].toInt() == 1 } ?: return null
        val pkE = x.copyOfRange(1, 1 + PUNTO); val p = GwMarca.publica(pkE) ?: return null; val iv = x.copyOfRange(1 + PUNTO, 13 + PUNTO)
        val claro = try { aes(Cipher.DECRYPT_MODE, hmac(hmac(sal, ecdh(sk, p)), lv(como, buz, publicaDe(sk), pkE) + 1), iv, lv(como, buz, pkE), x.copyOfRange(13 + PUNTO, x.size)) } catch (_: GeneralSecurityException) { return null }
        return desrellena(claro)?.let { t -> String(t, Charsets.UTF_8).takeIf { b(it).contentEquals(t) } }
    }
    /** null = no cabe. [e] e [iv]: al azar y nuevos en cada mensaje. */
    fun cierraSolicitud(claro: String, pb: ByteArray, pk: ByteArray, e: ByteArray, iv: ByteArray): String? = cierra("nexo-bs-1", claro, sha(pb), pb, pk, e, iv)
    fun cierraAceptacion(claro: String, s: Solicitud, e: ByteArray, iv: ByteArray): String? = cierra("nexo-ba-1", claro, sha(s.rid), s.buzA, s.pkA, e, iv)
    /** La que llegó a la puerta de [clase] y [dia], y su claro. Falta que quien llama gaste el boleto. */
    fun abreSolicitud(contenido: String, secreto: ByteArray, clase: String, dia: String, ahoraMs: Long): Pair<Solicitud, String>? {
        if (contenido.length != LARGO_R) return null
        val u = puerta(secreto, clase, dia); val claro = abre("nexo-bs-1", contenido, sha(u.pb), u.pb, u.skP) ?: return null; val (s, sg) = leeSolicitud(claro) ?: return null
        return if (MessageDigest.isEqual(s.bol, boleto(secreto, clase, dia, s.rid)) && fresco(s.ts, ahoraMs) && firmaVale(sg, s.firma(u.pb, u.pk), s.k)) Pair(s, claro) else null
    }
    /** [claroS]: el de MI solicitud. El testigo de Google lo comprueba la app. */
    fun abreAceptacion(contenido: String, claroS: String, skA: ByteArray, ahoraMs: Long): Aceptacion? {
        val s = leeSolicitud(claroS)?.first ?: return null; val claro = abre("nexo-ba-1", contenido, sha(s.rid), s.buzA, skA) ?: return null
        return lee(claro) { j, bin -> val a = Aceptacion(j.getLong("ts"), j.getString("id"), bin("k"), j.getString("nombre"), j.getString("jwt")); val sg = bin("sg"); if (a.texto(sg) == claro && fresco(a.ts, ahoraMs) && firmaVale(sg, a.firma(s, claroS), a.k)) a else null }
    }
}
