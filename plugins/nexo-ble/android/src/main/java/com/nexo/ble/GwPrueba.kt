package com.nexo.ble

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.PublicKey
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F-150: comprobante de app oficial. Quien presta internet pone 50 KB al día a quien no le ha ayudado, porque el código es público y el recorte
 * de quien pide se puede quitar. Al CONTACTO que prueba, con el chip de su teléfono (Android Key Attestation), que corre la app oficial en un
 * Android sin modificar no se los pone: ya lo limita su propia app. Quien no lo prueba sigue igual: nunca se le cierra nada.
 *
 * Quien presta manda un reto ('ct'); quien pide crea una llave atada a él y manda los certificados que da el chip ('cp'). Los dos van con la
 * clave de la pareja: los certificados pueden distinguir a un teléfono y a un desconocido no se le dice nada. Pura, sin Android (GwPruebaTest).
 * No cubre llaves de fábrica filtradas ni una cuenta que, ya comprobada, se pase a una app modificada (hasta DIAS).
 */
object GwPrueba {
    const val DIAS = 30             // lo que vale un comprobante
    const val PIDE_DESDE = 25_600   // se pide cuando ya lleva esto del día: no a quien solo manda un texto
    const val ESPERA = "espera"     // sin terminar de mirar: se gastó el tope
    /** Lo único que puede cambiar mirando a otra hora: las fechas de los certificados de encima. */
    const val VENCIDA = "vencida"
    const val RETO_MS = 180_000L
    private const val MAX_CERTS = 6 // los que caben en un comprobante de internet prestado
    private const val MAX_CADENA = 10 // F-165/F-166: el formato de buscar deja hasta 10
    private const val MAX = 24_576
    private const val EXT = "1.3.6.1.4.1.11129.2.1.17"

    /** Mis paquetes y la huella con la que nació la firma de cada uno (Android da esa aunque luego se cambie de llave). La de Google Play
     *  (com.nexbeat.app) se añade cuando exista: hasta entonces, quien la tenga sigue con sus 50 KB. */
    val OFICIALES: Map<String, Set<String>> = mapOf("com.nexo.app" to setOf("23d86688113a859cfe6cc135a5c9678806167e1305fae8077e4c4d671c9f865e"))

    // Las raíces de Google (android.googleapis.com/attestation/root, 25-12-2026): la RSA de siempre y la EC «Key Attestation CA1». La tercera es
    // para llaves de otra clase (ML-DSA), que aquí no se usan.
    private const val RAIZ_RSA = "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAr7bHgiuxpwHsK7Qui8xUFmOr75gvMsd/dTEDDJdSSxtf6An7xyqpRR90PL2abxM1dEqlXnf2tqw1Ne4Xwl5jlRfdnJLmN0pTy/4lj4/7tv0Sk3iiKkypnEUtR6WfMgH0QZfKHM1+di+y9TFRtv6y//0rb+T+W8a9nsNL/ggjnar86461qO0rOs2cXjp3kOG1FEJ5MVmFmBGtnrKpa73XpXyTqRxB/M0n1n/W9nGqC4FSYa04T6N5RIZGBN2z2MT5IKGbFlbC8UrW0DxW7AYImQQcHtGl/m00QLVWutHQoVJYnFPlXTcHYvASLu+RhhsbDmxMgJJ0mcDpvsC4PjvB+TxywElgS70vE0XmLD+OJtvsBslHZvPBKCOdT0MS+tgSOIfga+z1Z1g7+DVagf7quvmag8jfPioyKvxnK/EgsTUVi2ghzq8wm27ud/mIM7AY2qEORR8Go3TVB4HzWQgpZrt3i5MIlCaY504LzSRiigHCzAPlHws+W0rB5N+er5/2pJKnfBSDiCiFAVtCLOZ7gLiMm0jhO2B6tUXHI/+MRPjy02i59lINMRRev56GKtcd9qO/0kUJWdZTdA2XoS82ixPvZtXQpUpuL12ab+9EaDK8Z4RHJYYfCT3Q5vNAXaiWQ+8PTWm2QgBR/bkwSWc+NpUFgNPN9PvQi8WEg5UmAGMCAwEAAQ=="
    private const val RAIZ_EC = "MHYwEAYHKoZIzj0CAQYFK4EEACIDYgAEI9ojcU7fPlsFCjxy6IRqzgeOoK0b+YsV9FPQywiyw8EQRTkJ9u3qwfnI4DGoSLlBqClTXJfgfCcZvs60FikNMHnu4fkRzObfgDkU2KNXezT9/RQ+XvNslxPHrHCowhGr"
    val RAICES: List<PublicKey> by lazy { listOf("RSA" to RAIZ_RSA, "EC" to RAIZ_EC).map { (a, k) -> KeyFactory.getInstance(a).generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(k))) } }

    fun reto(pide: String, presta: String, n: ByteArray): ByteArray =
        MessageDigest.getInstance("SHA-256").digest("nexo-gw-app-v1|${pide.lowercase()}|${presta.lowercase()}|${hex(n)}".toByteArray(Charsets.UTF_8))
    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    // ----- el sello, con la clave de la pareja -----
    private val azar = java.security.SecureRandom()
    private fun llave(k: ByteArray): SecretKeySpec {
        val m = Mac.getInstance("HmacSHA256"); m.init(SecretKeySpec(k, "HmacSHA256"))
        return SecretKeySpec(m.doFinal("nexo-gw-app-v1".toByteArray(Charsets.UTF_8)), "AES")
    }
    private fun ata(op: String, de: String, para: String) = "gw-app|$op|${de.lowercase()}|${para.lowercase()}".toByteArray(Charsets.UTF_8)
    /** Relleno hasta un múltiplo fijo: el tamaño no dice qué teléfono es. */
    fun sella(k: ByteArray, op: String, de: String, para: String, dato: ByteArray): String {
        val bloque = if (op == "ct") 64 else 4096; val n = dato.size + 4
        val claro = ByteArray((n + bloque - 1) / bloque * bloque); for (i in 0..3) claro[i] = (dato.size shr (24 - 8 * i)).toByte(); dato.copyInto(claro, 4)
        val iv = ByteArray(12).also { azar.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, llave(k), GCMParameterSpec(128, iv)); c.updateAAD(ata(op, de, para))
        return Base64.getEncoder().encodeToString(iv + c.doFinal(claro))
    }
    fun abre(k: ByteArray, op: String, de: String, para: String, sellado: String): ByteArray? {
        if (sellado.length > MAX / 3 * 4 + 6000) return null
        return try {
            val b = Base64.getDecoder().decode(sellado); if (b.size < 33) return null
            val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, llave(k), GCMParameterSpec(128, b, 0, 12)); c.updateAAD(ata(op, de, para))
            val claro = c.doFinal(b, 12, b.size - 12); var n = 0; for (i in 0..3) n = (n shl 8) or (claro[i].toInt() and 0xff)
            if (n < 0 || n > claro.size - 4) null else claro.copyOfRange(4, 4 + n)
        } catch (_: Exception) { null }
    }
    /** El número del reto y los certificados, cada uno con su largo. */
    fun empaca(n: ByteArray, certs: List<ByteArray>): ByteArray {
        val o = ByteArrayOutputStream(); o.write(n); certs.forEach { o.write(it.size shr 8); o.write(it.size); o.write(it) }; return o.toByteArray()
    }
    fun desempaca(b: ByteArray): Pair<ByteArray, List<ByteArray>>? {
        if (b.size < 16 || b.size > MAX) return null
        val l = ArrayList<ByteArray>(); var i = 16
        while (i < b.size) {
            if (i + 2 > b.size || l.size >= MAX_CERTS) return null
            val n = ((b[i].toInt() and 0xff) shl 8) or (b[i + 1].toInt() and 0xff); i += 2
            if (n == 0 || i + n > b.size) return null
            l.add(b.copyOfRange(i, i + n)); i += n
        }
        return Pair(b.copyOf(16), l)
    }

    // ----- comprobar -----
    /** "" = es la app oficial en un teléfono sin modificar, y contesta a este reto; si no, por qué no (para el registro).
     *  [revocadas]: las de [leeRevocadas]; null = no se mira (internet prestado). [minima]: la versión de la app más vieja que vale.
     *  Primero lo que se ve sin comprobar firmas; luego las firmas, desde la raíz. [tope]: se pregunta una vez y al final, con todo bueno; false = [ESPERA]. PORQUÉ ahí: los certificados
     *  de encima son públicos, y con ellos pegados a una hoja falsa se gastaba lo que se puede comprobar por hora. */
    fun comprueba(cadena: List<ByteArray>, reto: ByteArray, ahora: Long, raices: List<PublicKey> = RAICES, oficiales: Map<String, Set<String>> = OFICIALES, revocadas: Set<String>? = null, minima: Long = 0, tope: (() -> Boolean)? = null): String {
        if (cadena.size !in 2..MAX_CADENA) return "cadena de ${cadena.size}"
        return try {
            val f = CertificateFactory.getInstance("X.509"); val c = cadena.map { f.generateCertificate(ByteArrayInputStream(it)) as X509Certificate }
            // Lo que dice el chip, solo en el primero: quien tenga una llave buena podría firmar con ella otra que diga lo que quiera
            if ((1 until c.size).any { c[it].getExtensionValue(EXT) != null }) return "lo firma otra llave"
            // La lista mezcla números en hexadecimal y en decimal (hoy, la mitad): se miran los dos
            if (revocadas != null && c.any { it.serialNumber.toString(16) in revocadas || it.serialNumber.toString() in revocadas }) return "revocada"
            val x = Der.lee(c[0].getExtensionValue(EXT) ?: return "sin lo que dice el chip")
            dice(x.bytes(4), reto, oficiales, minima).let { if (it.isNotEmpty()) return it }
            // Hasta aquí nada está comprobado: solo sirve para decir que no sin gastar. Las firmas, desde la raíz
            val esRaiz = raices.firstOrNull { it.encoded.contentEquals(c.last().publicKey.encoded) }
            val raiz = esRaiz ?: raices.firstOrNull { r -> try { c.last().verify(r); true } catch (_: Exception) { false } } ?: return "raíz desconocida"
            for (i in c.size - 2 downTo 0) c[i].verify(c[i + 1].publicKey)
            // Fechas: con la raíz RSA hay cadenas vencidas que Google da por buenas; con la nueva, sí. La del primero la pone la app
            if (raiz.algorithm != "RSA" && (1 until c.size).any { ahora < c[it].notBefore.time - DIA_MS || ahora > c[it].notAfter.time + DIA_MS }) return VENCIDA
            if (tope?.invoke() == false) ESPERA else ""
        } catch (e: Exception) { "no se puede leer: ${e.javaClass.simpleName}" }
    }

    /** KeyDescription: versión, nivel, versión, nivel, reto, id, lo que dice el programa y lo que dice el chip. */
    internal fun dice(ext: ByteArray, reto: ByteArray, oficiales: Map<String, Set<String>>, minima: Long = 0): String {
        try {
            val d = Der.lee(ext).hijos(16); if (d.size < 8) return "incompleto"
            if (d[1].entero(10) !in 1..2 || d[3].entero(10) !in 1..2) return "sin chip seguro"
            if (!MessageDigest.isEqual(d[4].bytes(4), reto)) return "otro reto"
            val arranque = d[7].hijos(16).filter { it.etiqueta == CTX + 704 }.let { if (it.size != 1) return "sin arranque" else it[0].dentro().hijos(16) }
            if (arranque.size < 3 || !arranque[1].si()) return "teléfono abierto"
            if (arranque[2].entero(10) != 0) return "Android sin verificar"
            val app = d[6].hijos(16).filter { it.etiqueta == CTX + 709 }.let { if (it.size != 1) return "sin app" else Der.lee(it[0].dentro().bytes(4)).hijos(16) }
            if (app.size < 2) return "sin app"
            val mia = app[0].hijos(17).let { if (it.size != 1) return "varias apps" else it[0].hijos(16) }
            val paquete = String(mia[0].bytes(4), Charsets.UTF_8)
            val huella = app[1].hijos(17).let { if (it.size != 1) return "varias firmas" else hex(it[0].bytes(4)) }
            if (huella !in (oficiales[paquete] ?: return "otra app")) return "otra firma"
            return if (minima > 0 && mia[1].numero() < minima) "versión vieja" else ""
        } catch (e: Exception) { return "no se puede leer: ${e.javaClass.simpleName}" }
    }

    /**
     * La lista de llaves de fábrica retiradas que publica Google (android.googleapis.com/attestation/status): sus números de serie, en hexadecimal o en decimal, sin
     * ceros delante. Las suspendidas cuentan igual. null = no es esa lista: vacía o rota no puede pasar por «ninguna retirada».
     */
    fun leeRevocadas(json: String): Set<String>? = try {
        val e = org.json.JSONObject(json).getJSONObject("entries"); val s = HashSet<String>()
        for (k in e.keys()) { if (!SERIE.matches(k) || e.getJSONObject(k).getString("status").isEmpty()) continue; s.add(k.lowercase().trimStart('0').ifEmpty { "0" }) }
        s.takeIf { it.isNotEmpty() }
    } catch (_: Exception) { null } catch (_: StackOverflowError) { null }
    private val SERIE = Regex("[0-9a-fA-F]{1,64}")

    private const val DIA_MS = 86_400_000L
    private const val CTX = 1 shl 28 // etiquetas de contexto ([704], [709])

    /** Lo justo de DER: etiquetas de varios bytes y largos de hasta 3. Lo que no cuadra, excepción. */
    private class Der(val etiqueta: Int, private val b: ByteArray, private val ini: Int, private val fin: Int) {
        private fun es(t: Int) { if (etiqueta != t) throw IllegalArgumentException("etiqueta") }
        fun bytes(t: Int): ByteArray { es(t); return b.copyOfRange(ini, fin) }
        fun entero(t: Int): Int { es(t); if (fin - ini != 1) throw IllegalArgumentException("entero"); return b[ini].toInt() }
        fun numero(): Long { es(2); if (fin - ini !in 1..8) throw IllegalArgumentException("número"); return java.math.BigInteger(b.copyOfRange(ini, fin)).toLong() }
        fun si(): Boolean { es(1); return fin - ini == 1 && b[ini].toInt() != 0 }
        fun hijos(t: Int): List<Der> { es(t); val l = ArrayList<Der>(); var i = ini; while (i < fin) { val d = uno(b, i, fin); l.add(d); i = d.fin; if (l.size > 200) throw IllegalArgumentException("largo") }; return l }
        /** Lo que envuelve una etiqueta de contexto. */
        fun dentro(): Der = uno(b, ini, fin).also { if (it.fin != fin) throw IllegalArgumentException("sobra") }
        companion object {
            fun lee(b: ByteArray): Der = uno(b, 0, b.size).also { if (it.fin != b.size) throw IllegalArgumentException("sobra") }
            // SEQUENCE = 16, SET = 17; las de contexto, CTX + número
            private fun uno(b: ByteArray, desde: Int, tope: Int): Der {
                var i = desde; fun sig(): Int { if (i >= tope) throw IllegalArgumentException("corto"); return b[i++].toInt() and 0xff }
                val p = sig(); var n = p and 0x1f
                if (n == 0x1f) { n = 0; var x: Int; var v = 0; do { x = sig(); n = (n shl 7) or (x and 0x7f); if (++v > 3) throw IllegalArgumentException("etiqueta") } while (x and 0x80 != 0) }
                var l = sig()
                if (l >= 0x80) { val c = l and 0x7f; if (c !in 1..3) throw IllegalArgumentException("largo"); l = 0; repeat(c) { l = (l shl 8) or sig() } }
                if (l > tope - i) throw IllegalArgumentException("largo")
                return Der(when (p and 0xc0) { 0 -> n; 0x80 -> CTX + n; else -> -1 }, b, i, i + l)
            }
        }
    }

    // ----- cuándo -----
    /** Los retos que he mandado. PORQUÉ uno para todo el proceso: el puente de la app y los del nativo se turnan, y la respuesta puede llegar al
     *  otro. Se gasta con la primera respuesta que lleva SU número: una basura o una vieja repetida no lo gasta. [ms] = reloj que no se mueve. */
    class Retos {
        private val m = LinkedHashMap<String, Pair<ByteArray, Long>>()
        @Synchronized fun nuevo(de: String, ms: Long): ByteArray {
            val n = ByteArray(16).also { azar.nextBytes(it) }; m.remove(de); m[de] = Pair(n, ms); while (m.size > 50) m.remove(m.keys.first()); return n
        }
        @Synchronized fun gasta(de: String, n: ByteArray, ms: Long): Boolean {
            val (x, at) = m[de] ?: return false; if (!MessageDigest.isEqual(x, n)) return false
            m.remove(de); return ms - at in 0..RETO_MS
        }
        @Synchronized fun hay(de: String, ms: Long): Boolean = m[de]?.let { ms - it.second in 0..RETO_MS } == true
        @Synchronized fun olvida() = m.clear()
    }
    val retos = Retos()

    /** Una vez cada tanto con cada contacto y tantas al día entre todos. */
    class Freno(private val cadaMs: Long, private val alDia: Int) {
        private val veces = ArrayDeque<Pair<String, Long>>()
        @Synchronized fun deja(a: String, ms: Long): Boolean {
            while (veces.isNotEmpty() && ms - veces.first().second >= DIA_MS) veces.removeFirst()
            if (veces.size >= alDia || veces.any { it.first == a && ms - it.second < cadaMs }) return false
            veces.addLast(Pair(a, ms)); return true
        }
    }
    val freno = Freno(50 * 60_000L, 10)   // quien pide: crear una llave cuesta
    val pedidos = Freno(3_600_000L, 200)  // quien presta: algo más, para no llegar antes de tiempo al freno del otro
}
