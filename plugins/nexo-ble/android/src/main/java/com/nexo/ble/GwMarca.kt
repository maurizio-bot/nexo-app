package com.nexo.ble

import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECFieldFp
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F-192: internet prestado reconoce al mismo teléfono sin saber quién es. PORQUÉ: los topes de quien está de paso iban por conexión, y reconectar
 * los ponía a cero. Cada pareja de teléfonos tiene una marca que dura el día: con otro teléfono, u otro día, es otra, y no dice de quién es.
 *
 * Quien pide manda en 'q' una llave de un uso ('e'); quien presta contesta en 'a' con la suya y, sellado, T ('t'): su propia marca de hoy, que a
 * quien pide le sirve para repartir. Quien pide devuelve, sellada, la marca de la pareja ('m'). La semilla del teléfono nunca sale de él.
 * Sirve para llevar la cuenta, no para saber quién es. Pura, sin Android (GwMarcaTest; vector tests/vectores/gw_marca.json).
 */
object GwMarca {
    private const val TAM = 16
    private const val PUNTO = 65              // 04 | x | y
    private const val CLARO = TAM + 4         // marca | día
    private const val SELLADO = 12 + CLARO + 16
    private const val ENLACES = 100
    private const val OFRECE = "a"; private const val RESPONDE = "m"

    private fun hmac(k: ByteArray, vararg partes: ByteArray): ByteArray { val m = Mac.getInstance("HmacSHA256"); m.init(SecretKeySpec(k, "HmacSHA256")); partes.forEach { m.update(it) }; return m.doFinal() }
    private fun b(s: String) = s.toByteArray(Charsets.UTF_8)
    private fun num(n: Int) = ByteBuffer.allocate(4).putInt(n).array()
    private fun hex(x: ByteArray) = x.joinToString("") { "%02x".format(it) }
    private fun a64(x: ByteArray) = Base64.getEncoder().encodeToString(x)
    private fun de64(s: String, n: Int): ByteArray? = if (s.length != (n + 2) / 3 * 4) null else try { Base64.getDecoder().decode(s).takeIf { it.size == n } } catch (_: IllegalArgumentException) { null }

    /** La semilla de este teléfono. Sin ANDROID_ID no hay marca (null). */
    fun semilla(androidId: String): ByteArray? = if (androidId.isBlank()) null else hmac(b(androidId), b("nexo-marca-v1"))
    /** Lo que quien presta enseña ese día. */
    fun t(k: ByteArray, dia: Int): ByteArray = hmac(k, b("t"), num(dia)).copyOf(TAM)
    /** La marca de quien pide con ese T. */
    fun marca(k: ByteArray, t: ByteArray, dia: Int): ByteArray = hmac(k, b("m"), t, num(dia)).copyOf(TAM)

    // ----- las llaves de un uso -----
    private val azar = java.security.SecureRandom()
    internal val P256: ECParameterSpec by lazy { AlgorithmParameters.getInstance("EC").run { init(ECGenParameterSpec("secp256r1")); getParameterSpec(ECParameterSpec::class.java) } }
    private class Llave { val par: KeyPair = KeyPairGenerator.getInstance("EC").run { initialize(ECGenParameterSpec("secp256r1"), azar); generateKeyPair() }; val pub: ByteArray = punto(par.public as ECPublicKey) }
    internal fun fijo(n: BigInteger): ByteArray { val x = n.toByteArray(); val o = ByteArray(32); val l = minOf(32, x.size); x.copyInto(o, 32 - l, x.size - l); return o }
    private fun punto(p: ECPublicKey) = byteArrayOf(4) + fijo(p.w.affineX) + fijo(p.w.affineY)
    /** El punto se comprueba aquí: no todos los Android rechazan uno de fuera de la curva, y con él se sacaría la llave. */
    internal fun publica(x: ByteArray): ECPublicKey? {
        if (x.size != PUNTO || x[0].toInt() != 4) return null
        val c = P256.curve; val p = (c.field as ECFieldFp).p; val u = BigInteger(1, x.copyOfRange(1, 33)); val v = BigInteger(1, x.copyOfRange(33, 65))
        if (u >= p || v >= p || v.multiply(v).mod(p) != u.multiply(u).add(c.a).multiply(u).add(c.b).mod(p)) return null
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(u, v), P256)) as ECPublicKey
    }

    // ----- el sello: la operación (y con ella quién habla) y las dos llaves van atadas y dentro de la clave -----
    private fun ata(op: String, ePide: ByteArray, ePresta: ByteArray) = b("nexo-gw-marca-v1|$op|") + ePide + ePresta
    private fun acuerdo(mia: Llave, suya: ByteArray): ByteArray? {
        if (suya.contentEquals(mia.pub)) return null
        val p = publica(suya) ?: return null
        return KeyAgreement.getInstance("ECDH").run { init(mia.par.private); doPhase(p, true); generateSecret() }
    }
    private fun cifra(modo: Int, z: ByteArray, atado: ByteArray, iv: ByteArray) =
        Cipher.getInstance("AES/GCM/NoPadding").apply { init(modo, SecretKeySpec(hmac(z, atado), "AES"), GCMParameterSpec(128, iv)); updateAAD(atado) }
    private fun sella(z: ByteArray, atado: ByteArray, dato: ByteArray, dia: Int): String {
        val iv = ByteArray(12).also { azar.nextBytes(it) }
        return a64(iv + cifra(Cipher.ENCRYPT_MODE, z, atado, iv).doFinal(dato + num(dia)))
    }
    private fun abre(z: ByteArray, atado: ByteArray, sellado: String): Pair<ByteArray, Int>? {
        val x = de64(sellado, SELLADO) ?: return null
        val c = try { cifra(Cipher.DECRYPT_MODE, z, atado, x.copyOf(12)).doFinal(x, 12, x.size - 12) } catch (_: java.security.GeneralSecurityException) { return null }
        return if (c.size != CLARO) null else Pair(c.copyOf(TAM), ByteBuffer.wrap(c, TAM, 4).int)
    }

    /** Lo que va en 'a'. */
    class Oferta(val e: String, val t: String)
    /** quien = T en hex, para saber cuánto se le ha pedido hoy; d = lo que va en 'm'. */
    class Respuesta(val quien: String, val d: String)

    /**
     * Los saludos a medias. PORQUÉ uno para todo el proceso: el puente de la app y el nativo se turnan, y cada mensaje puede llegar a uno distinto.
     * Por enlace y papel, una llave que dura lo que el enlace; quien llama avisa al cerrarse ([olvida]).
     */
    class Saludos {
        private class Presta(val mia: Llave) { var ePide = ByteArray(0); var z = ByteArray(0); var marca = ""; var dia = 0 }
        private val pide = LinkedHashMap<String, Llave>()
        private val presta = LinkedHashMap<String, Presta>()
        private fun <V> LinkedHashMap<String, V>.pon(k: String, v: V): V { remove(k); put(k, v); while (size > ENLACES) remove(keys.first()); return v }

        private fun limpio(enlace: String) = enlace.lowercase().filter { it != ':' && it != '-' } // la app y el nativo escriben distinto la misma dirección

        /** Quien pide: su llave para ese enlace, la misma mientras dure. */
        @Synchronized fun pregunta(enlace: String): String = a64((pide[limpio(enlace)] ?: Llave()).let { pide.pon(limpio(enlace), it) }.pub)

        /** Quien presta: qué contesta a una pregunta con llave. null = sin marca (no se le dice nada). */
        @Synchronized fun ofrece(k: ByteArray?, enlace: String, e: String, dia: Int): Oferta? {
            if (k == null) return null
            val suya = de64(e, PUNTO) ?: return null
            val s = presta[limpio(enlace)] ?: Presta(Llave())
            if (!s.ePide.contentEquals(suya)) { val z = acuerdo(s.mia, suya) ?: return null; s.z = z; s.ePide = suya }
            presta.pon(limpio(enlace), s)
            return Oferta(a64(s.mia.pub), sella(s.z, ata(OFRECE, s.ePide, s.mia.pub), t(k, dia), dia))
        }

        /**
         * Quien pide: la oferta trae T. null = no vale o es de otro día. [otro]: el día de al lado, solo cerca de la medianoche, por si los relojes no van
         * iguales. PORQUÉ no siempre: quien enseñara la T de mañana tendría hoy la marca de mañana, y me reconocería de un día a otro.
         */
        @Synchronized fun responde(k: ByteArray?, enlace: String, e: String, t: String, hoy: Int, otro: Int = hoy): Respuesta? {
            if (k == null) return null
            val mia = pide[limpio(enlace)] ?: return null; val suya = de64(e, PUNTO) ?: return null; val z = acuerdo(mia, suya) ?: return null
            val (suT, dia) = abre(z, ata(OFRECE, mia.pub, suya), t) ?: return null
            if (dia != hoy && dia != otro) return null
            return Respuesta(hex(suT), sella(z, ata(RESPONDE, mia.pub, suya), marca(k, suT, dia), dia))
        }

        /** Quien presta: la marca de quien está en ese enlace. */
        @Synchronized fun recibe(enlace: String, d: String, hoy: Int): Boolean {
            val s = presta[limpio(enlace)] ?: return false
            val (m, dia) = abre(s.z, ata(RESPONDE, s.ePide, s.mia.pub), d) ?: return false
            if (dia != hoy) return false
            if (s.dia == hoy && s.marca.isNotEmpty()) return s.marca == hex(m) // una por enlace y día: otra sería estrenar cuenta sin reconectar
            s.marca = hex(m); s.dia = dia; return true
        }

        /** Quien presta: la marca de hoy de ese enlace, o null si no la dio. */
        @Synchronized fun marca(enlace: String, hoy: Int): String? = presta[limpio(enlace)]?.takeIf { it.marca.isNotEmpty() && it.dia == hoy }?.marca

        @Synchronized fun olvida(enlace: String) { pide.remove(limpio(enlace)); presta.remove(limpio(enlace)) }
    }
    val saludos = Saludos()
}
