import com.nexo.ble.GwPrueba
import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import kotlin.test.*

/** F-150: comprobante de app oficial. La cadena se fabrica aquí con una raíz propia y el mismo formato que da el chip (KeyDescription). */
class GwPruebaTest {
    private val PIDE = "nxaaaaaaaa"; private val PRESTA = "nxbbbbbbbb"
    private val n = ByteArray(16) { it.toByte() }
    private val AHORA = 1_798_000_000_000L // 2026-12
    private val DIA = 86_400_000L

    // ----- DER -----
    private fun largo(x: Int) = if (x < 128) byteArrayOf(x.toByte()) else if (x < 256) byteArrayOf(0x81.toByte(), x.toByte()) else byteArrayOf(0x82.toByte(), (x shr 8).toByte(), x.toByte())
    private fun t(tag: Int, vararg v: ByteArray): ByteArray { val c = v.fold(ByteArray(0)) { a, b -> a + b }; return byteArrayOf(tag.toByte()) + largo(c.size) + c }
    private fun seq(vararg v: ByteArray) = t(0x30, *v)
    private fun set(vararg v: ByteArray) = t(0x31, *v)
    private fun oct(b: ByteArray) = t(0x04, b)
    private fun num(x: Long, tag: Int = 0x02) = t(tag, BigInteger.valueOf(x).toByteArray())
    /** Etiqueta de contexto de número alto, en varios bytes. */
    private fun ctx(nro: Int, v: ByteArray) = byteArrayOf(0xBF.toByte(), (0x80 or (nro shr 7)).toByte(), (nro and 0x7f).toByte()) + largo(v.size) + v
    private fun oid(s: String): ByteArray {
        val p = s.split(".").map { it.toInt() }; val o = ByteArrayOutputStream(); o.write(p[0] * 40 + p[1])
        p.drop(2).forEach { x -> var g = listOf(x and 0x7f); var r = x shr 7; while (r > 0) { g = listOf((r and 0x7f) or 0x80) + g; r = r shr 7 }; g.forEach { o.write(it) } }
        return t(0x06, o.toByteArray())
    }
    private fun fecha(ms: Long) = t(0x18, java.text.SimpleDateFormat("yyyyMMddHHmmss'Z'").apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.format(java.util.Date(ms)).toByteArray())
    private fun nombre(s: String) = seq(set(seq(oid("2.5.4.3"), t(0x0c, s.toByteArray()))))
    private fun ec(): KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    private fun rsa(): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()

    private fun cert(de: KeyPair, firma: KeyPair, ext: ByteArray? = null, desde: Long = AHORA - DIA, hasta: Long = AHORA + DIA, serie: Long = 7): ByteArray {
        val esEc = firma.private.algorithm == "EC"
        val alg = if (esEc) seq(oid("1.2.840.10045.4.3.2")) else seq(oid("1.2.840.113549.1.1.11"), t(0x05))
        val v = arrayListOf(t(0xA0, num(2)), num(serie), alg, nombre("firma"), seq(fecha(desde), fecha(hasta)), nombre("de"), de.public.encoded)
        if (ext != null) v.add(t(0xA3, seq(seq(oid("1.3.6.1.4.1.11129.2.1.17"), oct(ext)))))
        val tbs = seq(*v.toTypedArray())
        val s = Signature.getInstance(if (esEc) "SHA256withECDSA" else "SHA256withRSA").run { initSign(firma.private); update(tbs); sign() }
        return seq(tbs, alg, t(0x03, byteArrayOf(0), s))
    }
    private val H1 = ByteArray(32) { 1 }; private val H2 = ByteArray(32) { 2 }
    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
    private val NUESTRAS = mapOf("com.nexo.app" to setOf(hex(H1)))
    private fun appId(paquetes: List<String> = listOf("com.nexo.app"), huellas: List<ByteArray> = listOf(H1), version: Long = 3900) =
        ctx(709, oct(seq(set(*paquetes.map { seq(oct(it.toByteArray()), num(version)) }.toTypedArray()), set(*huellas.map { oct(it) }.toTypedArray()))))
    private fun arranque(cerrado: Boolean = true, estado: Long = 0, conHuella: Boolean = true) =
        ctx(704, seq(*listOfNotNull(oct(ByteArray(32)), t(0x01, byteArrayOf(if (cerrado) -1 else 0)), num(estado, 0x0a), if (conHuella) oct(ByteArray(32)) else null).toTypedArray()))
    private fun desc(reto: ByteArray = GwPrueba.reto(PIDE, PRESTA, n), nivel: Long = 1, nivelKm: Long = nivel, soft: ByteArray = appId(), chip: ByteArray = arranque()) =
        seq(num(100), num(nivel, 0x0a), num(100), num(nivelKm, 0x0a), oct(reto), oct(ByteArray(0)), seq(t(0xA1, set(num(2))), soft), seq(t(0xA2, num(3)), chip))

    private val raiz = rsa(); private val raizEc = ec(); private val medio = ec(); private val hoja = ec()
    private fun mira(c: List<ByteArray>, reto: ByteArray = GwPrueba.reto(PIDE, PRESTA, n), ahora: Long = AHORA) =
        GwPrueba.comprueba(c, reto, ahora, listOf(raiz.public, raizEc.public), NUESTRAS)
    private fun cadena(ext: ByteArray? = desc()) = listOf(cert(hoja, medio, ext), cert(medio, raiz), cert(raiz, raiz))

    @Test fun laBuenaPasaConLaRaizOSinElla() {
        assertEquals("", mira(cadena())); assertEquals("", mira(cadena().dropLast(1)))
        assertEquals("", mira(cadena(desc(chip = arranque(conHuella = false)))), "sin la huella del arranque (los más antiguos)")
        assertEquals("", mira(cadena(desc(nivel = 2))), "StrongBox"); assertEquals("", mira(cadena(desc(nivel = 2, nivelKm = 1))))
    }

    @Test fun otraAppNoPasa() {
        for (x in listOf(appId(huellas = listOf(H2)), appId(huellas = listOf(H1, H2)), appId(huellas = emptyList()), appId(listOf("com.otra")), appId(listOf("com.nexo.app", "com.otra")), appId(listOf("UnknownPackage")), ByteArray(0)))
            assertNotEquals("", mira(cadena(desc(soft = x))))
    }

    @Test fun elRetoEsDeEstaPreguntaYDeEstaPareja() {
        assertNotEquals("", mira(cadena(), GwPrueba.reto(PIDE, PRESTA, ByteArray(16)))); assertNotEquals("", mira(cadena(), GwPrueba.reto("nxcccccccc", PRESTA, n))); assertNotEquals("", mira(cadena(), GwPrueba.reto(PIDE, "nxcccccccc", n)))
    }

    @Test fun telefonoAbiertoOModificadoNoPasa() {
        for (x in listOf(desc(chip = arranque(cerrado = false)), desc(chip = arranque(estado = 1)), desc(chip = arranque(estado = 2)), desc(chip = ByteArray(0)), desc(nivel = 0), desc(nivel = 1, nivelKm = 0), desc(nivel = 3),
            // lo del chip, dicho por el programa, no vale
            desc(soft = appId() + arranque(), chip = ByteArray(0)))) assertNotEquals("", mira(cadena(x)))
    }

    @Test fun laCadenaTieneQueSerDeGoogle() {
        val otra = rsa(); assertNotEquals("", mira(listOf(cert(hoja, medio, desc()), cert(medio, otra), cert(otra, otra))), "raíz desconocida")
        assertNotEquals("", mira(listOf(cert(hoja, medio, desc()), cert(ec(), raiz), cert(raiz, raiz))), "un eslabón que no firmó")
        assertNotEquals("", mira(listOf(cert(raiz, raiz, desc()), cert(raiz, raiz)).map { it.copyOf().also { b -> b[b.size - 1] = (b[b.size - 1] + 1).toByte() } }), "firma tocada")
        assertNotEquals("", mira(listOf(cert(raiz, raiz)))); assertNotEquals("", mira(emptyList())); assertNotEquals("", mira(listOf(ByteArray(50), ByteArray(50)))); assertNotEquals("", mira(cadena(null)), "sin lo que dice el chip")
    }

    // Quien tiene una llave buena de su teléfono firma con ella otra que dice lo que quiera
    @Test fun unaLlaveBuenaNoFirmaOtra() {
        val mala = ec(); assertNotEquals("", mira(listOf(cert(mala, hoja, desc()), cert(hoja, medio, desc(ByteArray(32))), cert(medio, raiz), cert(raiz, raiz))))
        assertNotEquals("", mira(listOf(cert(mala, hoja), cert(hoja, medio, desc()), cert(medio, raiz))))
    }

    @Test fun lasFechasSoloEnLasDeLaRaizNueva() {
        val v = AHORA - 400 * DIA
        assertEquals("", mira(listOf(cert(hoja, medio, desc(), 0, 1000), cert(medio, raiz, null, v, v + DIA), cert(raiz, raiz, null, v, v + DIA))), "de antes de 2021: vencidas y buenas")
        assertEquals("", mira(listOf(cert(hoja, medio, desc(), 0, 1000), cert(medio, raizEc), cert(raizEc, raizEc))), "la primera, nunca se mira")
        assertNotEquals("", mira(listOf(cert(hoja, medio, desc()), cert(medio, raizEc, null, v, v + DIA), cert(raizEc, raizEc))))
        assertEquals("", mira(listOf(cert(hoja, medio, desc()), cert(medio, raizEc, null, AHORA + DIA / 2, AHORA + 9 * DIA), cert(raizEc, raizEc))), "un día de margen")
    }

    @Test fun lasRaicesDeGoogleSeLeen() { assertEquals(listOf("RSA", "EC"), GwPrueba.RAICES.map { it.algorithm }); assertTrue(GwPrueba.OFICIALES.getValue("com.nexo.app").all { Regex("[0-9a-f]{64}").matches(it) }) }

    @Test fun derRotoNoRevienta() { val b = desc(); for (i in b.indices) for (x in listOf(0, 0x7f, 0xff)) { val c = b.copyOf(); c[i] = x.toByte(); GwPrueba.dice(c, ByteArray(32), NUESTRAS) }; for (i in 0 until b.size) assertNotEquals("", GwPrueba.dice(b.copyOf(i), ByteArray(32), NUESTRAS)) }

    // ----- sello -----
    private val k = ByteArray(32) { 9 }
    @Test fun elSelloEsDeEsaParejaYEseSentido() {
        val s = GwPrueba.sella(k, "ct", PRESTA, PIDE, n); assertContentEquals(n, GwPrueba.abre(k, "ct", PRESTA, PIDE, s))
        assertNull(GwPrueba.abre(k, "cp", PRESTA, PIDE, s)); assertNull(GwPrueba.abre(k, "ct", PIDE, PRESTA, s)); assertNull(GwPrueba.abre(ByteArray(32), "ct", PRESTA, PIDE, s)); assertNull(GwPrueba.abre(k, "ct", PRESTA, PIDE, "x")); assertNull(GwPrueba.abre(k, "ct", PRESTA, PIDE, "A".repeat(100_000)))
        assertNotEquals(s, GwPrueba.sella(k, "ct", PRESTA, PIDE, n)); assertEquals(s.length, GwPrueba.sella(k, "ct", PRESTA, PIDE, ByteArray(3)).length, "el tamaño no dice nada")
    }
    @Test fun laCadenaVaYVuelve() {
        val c = cadena(); val (m, l) = GwPrueba.desempaca(GwPrueba.empaca(n, c))!!; assertContentEquals(n, m); assertEquals(c.map { hex(it) }, l.map { hex(it) })
        assertNull(GwPrueba.desempaca(ByteArray(3))); assertNull(GwPrueba.desempaca(n + byteArrayOf(0x7f, 0x7f, 1))); assertNull(GwPrueba.desempaca(GwPrueba.empaca(n, List(7) { ByteArray(10) })), "más de 6")
    }

    // ----- cuándo se pide y se contesta -----
    @Test fun elRetoSeGastaSoloConLaSuya() {
        val r = GwPrueba.Retos(); val a = r.nuevo(PIDE, 1_000L); assertEquals(16, a.size)
        assertTrue(r.hay(PIDE, 2_000L)); assertFalse(r.hay(PRESTA, 2_000L)); assertFalse(r.gasta(PIDE, ByteArray(16), 2_000L), "una respuesta vieja repetida no lo gasta"); assertFalse(r.gasta(PRESTA, a, 2_000L)); assertTrue(r.gasta(PIDE, a, 3_000L)); assertFalse(r.gasta(PIDE, a, 3_100L), "una vez"); assertFalse(r.hay(PIDE, 3_100L))
        val b = r.nuevo(PIDE, 10_000L); assertFalse(b.contentEquals(a)); assertFalse(r.gasta(PIDE, b, 10_001L + GwPrueba.RETO_MS), "caducado"); val c = r.nuevo(PIDE, 20_000L); r.olvida(); assertFalse(r.gasta(PIDE, c, 20_001L))
    }
    @Test fun noSeCreanLlavesSinParar() {
        val f = GwPrueba.Freno(3_000_000L, 10); assertTrue(f.deja(PIDE, 0L)); assertFalse(f.deja(PIDE, 2_999_000L)); assertTrue(f.deja(PIDE, 3_000_000L))
        val g = GwPrueba.Freno(3_000_000L, 10); assertEquals(10, (0 until 40).count { g.deja("nxzzzzzz" + (10 + it), it * 1000L) }); assertTrue(g.deja("nxotrootro", 86_500_000L + 9_000L))
    }

    // F-165/F-166, pieza 4: para buscar a alguien se miran además las retiradas y la versión
    private fun serie(c: ByteArray) = (java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(c.inputStream()) as java.security.cert.X509Certificate).serialNumber.toString(16)
    private fun buscar(c: List<ByteArray>, revocadas: Set<String>?, minima: Long = 0) = GwPrueba.comprueba(c, GwPrueba.reto(PIDE, PRESTA, n), AHORA, listOf(raiz.public, raizEc.public), NUESTRAS, revocadas, minima)

    @Test fun unaRetiradaEnCualquierPuestoNoPasa() {
        val c = listOf(cert(hoja, medio, desc(), serie = 1), cert(medio, raiz, serie = 0x1a2b3c4d5e), cert(raiz, raiz, serie = 0x7fL))
        assertEquals("", buscar(c, setOf("abcdef0123"))); assertEquals("", buscar(c, null), "internet prestado no la mira")
        for (x in c) assertEquals("revocada", buscar(c, setOf("abcdef0123", serie(x))))
        assertEquals("", mira(c), "lo de antes, igual")
        // Más de la mitad de la lista de Google trae el número en decimal: una de verdad (26-12-2026)
        val d = listOf(c[0], cert(medio, raiz, serie = 6681152659205225093L), c[2])
        assertEquals("revocada", buscar(d, GwPrueba.leeRevocadas("""{"entries":{"6681152659205225093":{"status":"REVOKED"}}}""")))
    }
    @Test fun laListaDeGoogleSeLee() {
        assertEquals(setOf("2c8cdddfd5e03bfc", "c8966fcb2fbb0d7a", "1f"), GwPrueba.leeRevocadas("""{"entries":{"2c8cdddfd5e03bfc":{"status":"REVOKED","expires":"2020-11-13","reason":"KEY_COMPROMISE"},"C8966FCB2FBB0D7A":{"status":"SUSPENDED","reason":"SOFTWARE_FLAW"},"001f":{"status":"REVOKED"},"no es":{"status":"REVOKED"}}}"""))
        for (x in listOf("", "{}", "[]", "<html>", """{"entries":{}}""", """{"entries":[]}""", """{"entries":{"1f":"REVOKED"}}""", """{"entries":{"1f":{}}}""", """{"entries":{"1f":{"status":"REVOKED"}}""", "{\"a\":" + "[".repeat(200_000))) assertNull(GwPrueba.leeRevocadas(x), x.take(40))
    }
    @Test fun unaVersionViejaNoPasa() {
        val v = 3900L
        for ((min, sale) in listOf(0L to "", v - 1 to "", v to "", v + 1 to "versión vieja", 5_000_000_000L to "versión vieja")) assertEquals(sale, buscar(cadena(), null, min), "$min")
    }

    // F-165/F-166: lo que falla antes de la primera firma buena no gasta del tope; se mira desde la raíz
    private fun gastos(c: List<ByteArray>, deja: Boolean = true, revocadas: Set<String>? = null): Pair<String, Int> {
        var v = 0; val r = GwPrueba.comprueba(c, GwPrueba.reto(PIDE, PRESTA, n), AHORA, listOf(raiz.public, raizEc.public), NUESTRAS, revocadas, tope = { v++; deja }); return r to v
    }
    @Test fun soloGastaDelTopeLoQueFirmoLaRaiz() {
        val otra = rsa(); val b = cadena()
        for (c in listOf(b, b.dropLast(1), listOf(cert(hoja, medio, desc()), cert(medio, raizEc), cert(raizEc, raizEc)), listOf(cert(hoja, raiz, desc()), cert(raiz, raiz)))) assertEquals("" to 1, gastos(c))
        for ((que, c) in listOf("otra raíz" to listOf(cert(hoja, medio, desc()), cert(medio, otra), cert(otra, otra)), "la raíz buena, pegada" to listOf(cert(hoja, medio, desc()), cert(medio, otra), cert(raiz, raiz)),
            "sin la raíz" to listOf(cert(hoja, medio, desc()), cert(medio, otra)), "basura" to listOf(ByteArray(50), ByteArray(50)), "una" to b.take(1), "un eslabón ilegible" to listOf(ByteArray(50), b[1], b[2]))) {
            val (por, v) = gastos(c); assertNotEquals("", por, que); assertEquals(0, v, que)
        }
        for ((que, c) in listOf("la hoja no la firmó el medio" to listOf(cert(hoja, ec(), desc()), b[1], b[2]))) { val (por, v) = gastos(c); assertNotEquals("", por, que); assertEquals(1, v, que) }
        // Lo que se ve sin comprobar firmas se mira antes: tampoco gasta
        assertEquals("otro reto" to 0, gastos(cadena(desc(ByteArray(32))))); assertEquals(0, gastos(cadena(null)).second); assertEquals("teléfono abierto" to 0, gastos(cadena(desc(chip = arranque(cerrado = false)))))
        assertEquals("revocada" to 0, gastos(listOf(b[0], cert(medio, raiz, serie = 0xabcd), b[2]), revocadas = setOf("abcd")))
    }
    @Test fun conElTopeGastadoEsperaYNoSigue() {
        assertEquals(GwPrueba.ESPERA to 1, gastos(cadena(), deja = false))
    }
    @Test fun laVersionDeMasDeCuatroBytesSeLee() {
        val v = 5_000_000_000L; val c = cadena(desc(soft = appId(version = v)))
        for ((min, sale) in listOf(v to "", v + 1 to "versión vieja")) assertEquals(sale, buscar(c, null, min), "$min")
    }
}
