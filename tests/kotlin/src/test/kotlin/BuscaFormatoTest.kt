import com.nexo.ble.BuscaFormato
import org.json.JSONObject
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.test.*

/** F-165/F-166, pieza 3: el nativo abre la pregunta y cierra la respuesta igual que src/core/busca_formato.js (los mismos ejemplos). Sin reloj ni azar. */
class BuscaFormatoTest {
    private val v = JSONObject(java.io.File("../vectores/busca_formato.json").readText())
    private val q = v.getJSONObject("pregunta"); private val p = v.getJSONObject("puerta")
    private fun un(s: String) = Base64.getDecoder().decode(s)
    private fun a64(x: ByteArray) = Base64.getEncoder().encodeToString(x)
    private fun JSONObject.b(k: String) = un(getString(k))
    private fun resumen(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
    private val m = JSONObject(q.getString("claro")); private val ts = m.getLong("ts")

    /** Cierra un texto cualquiera con la llave buena: así se prueba lo que se mira dentro. */
    private fun cierra(texto: ByteArray, dia: String = q.getString("dia"), toca: (ByteArray) -> Unit = {}, version: Byte = 1): String {
        val claro = ByteBuffer.allocate(24576).putInt(texto.size).put(texto).array().also(toca)
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(q.b("llave"), "AES"), GCMParameterSpec(128, q.b("iv"))); updateAAD(BuscaFormato.lv("nexo-bq-1", q.b("etiqueta"), dia)) }
        return a64(byteArrayOf(version) + q.b("iv") + c.doFinal(claro))
    }
    private val buena = cierra(q.getString("claro").toByteArray())
    private fun abre(c: String, llave: ByteArray = q.b("llave"), etiqueta: ByteArray = q.b("etiqueta"), dia: String = q.getString("dia"), ahora: Long = ts * 1000) = BuscaFormato.abrePregunta(c, llave, etiqueta, dia, ahora)

    @Test fun losCamposVanConSuLargo() {
        val x = v.getJSONObject("lv"); val c = x.getJSONArray("campos")
        assertEquals(x.getString("sale"), a64(BuscaFormato.lv(c.getString(0), c.getString(1), c.getString(2), c.getLong(3))))
    }

    @Test fun abreLaPreguntaDeLosEjemplos() {
        assertEquals(q.getString("cerrado"), resumen(buena), "la misma que cierra la app")
        val r = assertNotNull(abre(buena))
        assertEquals(m.getString("rid"), a64(r.rid)); assertEquals(ts, r.ts); assertEquals(m.getString("pkR"), a64(r.pkR)); assertEquals(m.getString("buzR"), a64(r.buzR))
        assertEquals(m.getJSONArray("cert").toList(), r.cert.map { a64(it) }); assertEquals(q.getString("reto"), a64(r.reto))
        val diez = q.getString("claro").replace(Regex("\"cert\":.*"), "\"cert\":[" + List(10) { "\"AAAA\"" }.joinToString(",") + "]}")
        assertEquals(10, assertNotNull(abre(cierra(diez.toByteArray()))).cert.size)
    }

    @Test fun loQueNoEstaEscritoDeLaUnicaManeraNoSeAbre() {
        val no = q.getJSONArray("no"); assertTrue(no.length() > 25)
        for (i in 0 until no.length()) assertNull(abre(cierra(no.getJSONArray(i).getString(1).toByteArray())), no.getJSONArray(i).getString(0))
        val c = q.getString("claro")
        for ((que, x) in listOf("coma al final" to c.replace("]}", ",]}"), "sin coma" to c.replace("\",\"", "\"\""), "ñ" to c.replace("}", "ñ}"), "hora enorme" to c.replace("$ts", "9".repeat(30)))) assertNull(abre(cierra(x.toByteArray())), que)
    }

    @Test fun conAlgoCambiadoNoSeAbre() {
        for (i in listOf(0, 1, 13, 20000, 24604)) assertNull(abre(a64(un(buena).also { it[i] = (it[i].toInt() xor 1).toByte() })), "byte $i")
        assertNull(abre(cierra(q.getString("claro").toByteArray(), version = 2)), "otra versión")
        assertNull(abre(buena, llave = q.b("etiqueta"))); assertNull(abre(buena, etiqueta = q.b("llave"))); assertNull(abre(buena, llave = ByteArray(5)))
        for (d in listOf("2026-12-30", "2026-02-30", "", "2026-12-29\n", "+2026-12-29")) assertNull(abre(buena, dia = d), d)
        for (x in listOf("", "AAAA", buena.dropLast(4), buena + "AAAA", " " + buena.dropLast(1), "\n" + buena.dropLast(1), "*".repeat(buena.length), "ñ".repeat(buena.length))) assertNull(abre(x))
        val t = q.getString("claro").toByteArray()
        for (toca in listOf<(ByteArray) -> Unit>({ it[24575] = 1 }, { it[t.size + 4] = 1 }, { it[0] = 0x7f }, { it[0] = -1 }, { it[2] = 0x7f })) assertNull(abre(cierra(t, toca = toca)))
    }

    @Test fun laHoraYElDia() {
        val h = q.getJSONArray("horas")
        for (i in 0 until h.length()) { val ms = h.getJSONArray(i).getLong(0); assertEquals(h.getJSONArray(i).getBoolean(1), abre(buena, ahora = ts * 1000 + ms) != null, "$ms ms") }
        for ((d, vale) in listOf("2026-12-27" to false, "2026-12-28" to true, "2026-12-30" to true, "2026-12-31" to false)) assertEquals(vale, abre(cierra(q.getString("claro").toByteArray(), d), dia = d) != null, d)
    }

    @Test fun laPuertaYElBoletoSonLosDeLosEjemplos() {
        for (x in listOf(p, v.getJSONObject("puertaNumero"))) {
            val clase = x.getString("clase"); val u = BuscaFormato.puerta(x.b("secreto"), clase, x.getString("dia"))
            assertEquals(listOf("skB", "pb", "skP", "pk").map { x.getString(it) }, listOf(u.skB, u.pb, u.skP, u.pk).map { a64(it) }, clase)
            assertEquals(x.getString("boleto"), a64(BuscaFormato.boleto(x.b("secreto"), clase, x.getString("dia"), x.b("rid"))))
        }
        for ((c, d) in listOf("otra" to p.getString("dia"), "correo" to "2026-02-30")) { assertFails { BuscaFormato.puerta(p.b("secreto"), c, d) }; assertFails { BuscaFormato.boleto(p.b("secreto"), c, d, p.b("rid")) } }
    }

    @Test fun laLlavePublicaSaleConSuMitadBuena() { // las dos y posibles: con varias privadas salen las dos
        val signos = (1..24).map { i ->
            val sk = MessageDigest.getInstance("SHA-256").digest("llave $i".toByteArray()); val pk = BuscaFormato.publicaDe(sk)
            assertContentEquals(pk, BuscaFormato.publicaDe(sk)); assertNotNull(com.nexo.ble.GwMarca.publica(pk)); pk[64].toInt() and 1
        }
        assertEquals(setOf(0, 1), signos.toSet())
    }

    private fun respuesta(claro: String, nombre: String? = null, foto: ByteArray? = null, nm: String? = null, cm: String? = null) = JSONObject(claro).let {
        BuscaFormato.Respuesta(it.b("rid"), nombre ?: it.getString("nombre"), foto ?: it.b("foto"), cm ?: it.getString("cm"), nm ?: it.getString("nm"), it.b("pb"), it.b("pk"), it.b("bol"))
    }
    private val pkR = m.b("pkR"); private val buzR = m.b("buzR")

    @Test fun cierraLasRespuestasDeLosEjemplos() {
        for (k in listOf("respuesta", "respuestaNumero")) {
            val x = v.getJSONObject(k); val r = respuesta(x.getString("claro")); val cert = JSONObject(x.getString("claro")).getJSONArray("cert").map { un(it as String) }
            assertEquals(x.getString("reto"), a64(BuscaFormato.reto(r, q.b("etiqueta"), pkR, buzR)), k)
            assertEquals(x.getString("cerrado"), resumen(assertNotNull(BuscaFormato.cierraRespuesta(r, cert, pkR, buzR, x.b("e"), x.b("iv")))), k)
        }
    }

    @Test fun losTextosSeEscribenComoEnLaApp() = assertEquals("\"a\\\"\\\\/\\b\\f\\n\\r\\t\\u0000\\u001f\u007f\u2028ñ🦤\"", BuscaFormato.comillas("a\"\\/\b\u000c\n\r\t\u0000\u001f\u007f\u2028ñ🦤"))

    @Test fun losTopes() {
        val x = v.getJSONObject("respuesta"); val c = x.getString("claro")
        respuesta(c, nombre = "ñ".repeat(60), foto = ByteArray(8192), nm = "1".repeat(64), cm = "a".repeat(320))
        for (f in listOf<() -> Any>({ respuesta(c, nombre = "a".repeat(121)) }, { respuesta(c, nombre = "a\ud83e") }, { respuesta(c, nombre = "\udda4a") }, { respuesta(c, nombre = "\ud83ea") }, { respuesta(c, foto = ByteArray(8193)) }, { respuesta(c, nm = "1".repeat(65)) }, { respuesta(c, cm = "a".repeat(321)) })) assertFails { f() }
        val r = respuesta(c); fun va(cert: List<ByteArray>, pk: ByteArray = pkR, e: ByteArray = x.b("e")) = BuscaFormato.cierraRespuesta(r, cert, pk, buzR, e, x.b("iv"))
        assertNull(va(listOf(ByteArray(18300))), "no cabe"); assertNotNull(va(List(10) { ByteArray(1000) }))
        assertFails { va(emptyList()) }; assertFails { va(List(11) { ByteArray(1) }) }; assertFails { va(listOf(ByteArray(0))) }
        assertFails { va(listOf(ByteArray(1)), pk = pkR.copyOf().also { it[64] = (it[64].toInt() xor 1).toByte() }) }; assertFails { va(listOf(ByteArray(1)), e = ByteArray(32)) }; assertFails { va(listOf(ByteArray(1)), e = ByteArray(32) { -1 }) }
    }

    @Test fun elTopeAlCerrarEsExacto() {
        val x = v.getJSONObject("respuesta"); val c = x.getString("claro")
        // Lo que mide sin el nombre y con un certificado vacío; de ahí a [largo], letras del nombre (0 a 3) y un certificado de grupos de 4
        val fijo = c.substringBefore("\"cert\":").toByteArray().size - BuscaFormato.comillas(JSONObject(c).getString("nombre")).toByteArray().size + "\"\"\"cert\":[\"\"]}".length
        fun va(largo: Int) = BuscaFormato.cierraRespuesta(respuesta(c, nombre = "a".repeat((largo - fijo) % 4)), listOf(ByteArray((largo - fijo) / 4 * 3)), pkR, buzR, x.b("e"), x.b("iv"))
        assertNotNull(va(24572), "justo"); assertNotNull(va(24571)); assertNull(va(24573), "uno de más")
    }

    @Test fun conMedidasQueNoSonNoSeCierra() {
        val x = v.getJSONObject("respuesta"); val c = x.getString("claro"); val r = respuesta(c); val et = q.b("etiqueta"); val e = x.b("e")
        for (n in listOf(0, 11, 13, 16)) assertFails("iv de $n") { BuscaFormato.cierraRespuesta(r, listOf(ByteArray(1)), pkR, buzR, e, ByteArray(n)) }
        for (n in listOf(31, 33)) assertFails("buzón de $n") { BuscaFormato.cierraRespuesta(r, listOf(ByteArray(1)), pkR, ByteArray(n), e, x.b("iv")) }
        fun con(pk: ByteArray) = BuscaFormato.Respuesta(r.rid, r.nombre, r.foto, r.cm, r.nm, r.pb, pk, r.bol)
        con(r.pk); assertFails("fuera de la curva") { con(r.pk.copyOf().also { it[64] = (it[64].toInt() xor 1).toByte() }) }; assertFails { con(r.pk.copyOf(64)) }; assertFails { con(byteArrayOf(2) + r.pk.copyOfRange(1, 65)) }
        BuscaFormato.reto(r, et, pkR, buzR)
        for (f in listOf<() -> Any>({ BuscaFormato.reto(r, et.copyOf(31), pkR, buzR) }, { BuscaFormato.reto(r, et, pkR.copyOf(64), buzR) }, { BuscaFormato.reto(r, et, pkR, buzR.copyOf(33)) })) assertFails { f() }
    }

    // ----- quien busca -----
    private fun preg(dia: String = q.getString("dia"), t: Long = ts, cert: List<ByteArray> = m.getJSONArray("cert").map { un(it as String) }, iv: ByteArray = q.b("iv")) =
        BuscaFormato.cierraPregunta(m.b("rid"), t, m.b("pkR"), m.b("buzR"), cert, q.b("llave"), q.b("etiqueta"), dia, iv)
    @Test fun quienBuscaCierraLaMismaPreguntaQueLosEjemplos() {
        assertEquals(q.getString("cerrado"), resumen(assertNotNull(preg()))); assertEquals(q.getString("reto"), a64(BuscaFormato.retoPregunta(m.b("rid"), ts, m.b("pkR"), m.b("buzR"), q.b("etiqueta"), q.getString("dia"))))
        assertNull(preg(cert = listOf(ByteArray(18300))), "no cabe"); assertNotNull(abre(assertNotNull(preg(cert = List(10) { ByteArray(1000) }))))
        for (f in listOf<() -> Any?>({ preg(cert = emptyList()) }, { preg(cert = List(11) { ByteArray(1) }) }, { preg(iv = ByteArray(11)) }, { preg(dia = "2026-02-30") }, { preg(t = ts + 2 * 86400) })) assertFails { f() }
    }

    private fun abreR(c: String, x: JSONObject = v.getJSONObject("respuesta"), rid: ByteArray = m.b("rid"), sk: ByteArray = x.b("skR"), buz: ByteArray = buzR, et: ByteArray = q.b("etiqueta")) = BuscaFormato.abreRespuesta(c, rid, sk, buz, et)
    private fun certs(claro: String) = JSONObject(claro).getJSONArray("cert").map { un(it as String) }
    @Test fun quienBuscaAbreLaRespuestaDeLosEjemplos() {
        for (k in listOf("respuesta", "respuestaNumero")) {
            val x = v.getJSONObject(k); val claro = x.getString("claro"); val c = assertNotNull(BuscaFormato.cierraRespuesta(respuesta(claro), certs(claro), pkR, buzR, x.b("e"), x.b("iv"))); assertEquals(x.getString("cerrado"), resumen(c))
            val a = assertNotNull(abreR(c, x), k); val j = JSONObject(claro); assertEquals(x.getString("reto"), a64(a.reto)); assertEquals(j.getString("nombre"), a.r.nombre); assertEquals(j.getString("cm"), a.r.cm); assertEquals(j.getString("nm"), a.r.nm)
            assertEquals(j.getString("foto"), a64(a.r.foto)); assertEquals(j.getString("pb"), a64(a.r.pb)); assertEquals(j.getString("pk"), a64(a.r.pk)); assertEquals(j.getString("bol"), a64(a.r.bol)); assertEquals(certs(claro).map { a64(it) }, a.cert.map { a64(it) })
        }
    }
    /** Cierra un texto cualquiera como respuesta, con las llaves buenas. */
    private fun cierraR(t: ByteArray): String {
        val x = v.getJSONObject("respuesta"); val pkE = BuscaFormato.publicaDe(x.b("e")); val f = java.security.KeyFactory.getInstance("EC")
        val z = javax.crypto.KeyAgreement.getInstance("ECDH").run { init(f.generatePrivate(java.security.spec.ECPrivateKeySpec(java.math.BigInteger(1, x.b("e")), com.nexo.ble.GwMarca.P256))); doPhase(com.nexo.ble.GwMarca.publica(pkR)!!, true); generateSecret() }
        fun mac(k: ByteArray, d: ByteArray) = javax.crypto.Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(k, "HmacSHA256")); doFinal(d) }
        val k = mac(mac(MessageDigest.getInstance("SHA-256").digest(m.b("rid")), z), BuscaFormato.lv("nexo-br-1", buzR, pkR, pkE) + 1)
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(k, "AES"), GCMParameterSpec(128, x.b("iv"))); updateAAD(BuscaFormato.lv("nexo-br-1", buzR, pkE)) }
        return a64(byteArrayOf(1) + pkE + x.b("iv") + c.doFinal(ByteBuffer.allocate(24576).putInt(t.size).put(t).array()))
    }
    @Test fun laRespuestaTocadaODeOtraBusquedaNoSeAbre() {
        val t = v.getJSONObject("respuesta").getString("claro"); val c = cierraR(t.toByteArray()); assertNotNull(abreR(c)); val otro = ByteArray(32) { 7 }
        for (i in listOf(0, 1, 40, 66, 78, 20000, 24669)) assertNull(abreR(a64(un(c).also { it[i] = (it[i].toInt() xor 1).toByte() })), "byte $i")
        assertNull(abreR(c, rid = ByteArray(16)), "otra búsqueda"); assertNull(abreR(c, sk = otro)); assertNull(abreR(c, buz = otro)); assertNull(abreR(c, sk = ByteArray(32)), "llave que no vale")
        assertNotEquals(a64(abreR(c)!!.reto), a64(abreR(c, et = otro)!!.reto), "el reto ata la etiqueta")
        for (x in listOf("", "AAAA", c.dropLast(4), c + "AAAA", "*".repeat(c.length))) assertNull(abreR(x))
        val pb = JSONObject(t).getString("pb"); val pk = JSONObject(t).getString("pk"); val rid = JSONObject(t).getString("rid")
        for ((que, y) in listOf("espacio" to t.replace("{\"v\"", "{ \"v\""), "versión" to t.replace("\"v\":1", "\"v\":2"), "versión con decimales" to t.replace("\"v\":1", "\"v\":1.0"), "campo de más" to t.dropLast(1) + ",\"x\":1}", "repetido" to t.replace("{\"v\":1", "{\"v\":1,\"v\":1"), "sin certificados" to t.replace(Regex("\"cert\":.*"), "\"cert\":[]}"),
            "once certificados" to t.replace(Regex("\"cert\":.*"), "\"cert\":[" + List(11) { "\"AAAA\"" }.joinToString(",") + "]}"), "certificado vacío" to t.replace(Regex("\"cert\":.*"), "\"cert\":[\"\"]}"), "buzón corto" to t.replace(pb, "AAAA"), "llave fuera de la curva" to t.replace(pk, a64(un(pk).also { it[64] = (it[64].toInt() xor 1).toByte() })),
            "otra rid dentro" to t.replace(rid, a64(ByteArray(16))), "nombre largo" to t.replace(Regex("\"nombre\":\"[^\"]*\""), "\"nombre\":\"" + "a".repeat(121) + "\""), "nombre que no es texto" to t.replace(Regex("\"nombre\":\"[^\"]*\""), "\"nombre\":5"), "nada" to "", "lista" to "[]", "muy hondo" to "[".repeat(5000))) { assertNotEquals(t, y, que); assertNull(abreR(cierraR(y.toByteArray())), que) }
    }
}
