import com.nexo.ble.*
import java.security.*
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import kotlin.test.*

/** F-165/F-166: la solicitud y la aceptación entre dos teléfonos: uno busca, el otro es buscado. Relés, disco y app, de mentira; las firmas, de verdad. */
class BuscaTratoTest {
    private val D = 86_400_000L; private val T = 1_800_000_000_000L + 3_600_000L; private val secreto = ByteArray(32) { 9 }
    private fun h(ms: Long = T) = BuscaHora(20_000 + Math.floorDiv(ms - T, D).toInt(), ms, ms - T + 1_000, 1)
    private fun un(s: String) = Base64.getDecoder().decode(s)
    /** La cuenta, como la tiene la app. */
    private class Cuenta { val par = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        private fun f(n: java.math.BigInteger) = n.toByteArray().let { x -> ByteArray(maxOf(0, 32 - x.size)) + x.takeLast(32).toByteArray() }
        val k = (par.public as ECPublicKey).w.let { byteArrayOf(4) + f(it.affineX) + f(it.affineY) }; val id = BuscaFormato.idDe(k)
        fun firma(d: ByteArray): ByteArray = Signature.getInstance("SHA256withECDSAinP1363Format").run { initSign(par.private); update(d); sign() } }
    private class Rele { val l = ArrayList<Pair<String, String>>(); var van = setOf("wss://a"); var hay = true }
    private inner class Tel(val r: Rele, var n: Int) : BuscaTrato.Telefono {
        val f = LinkedHashMap<String, String>(); var cerrado = false; var muere = false; val avisos = ArrayList<String>(); var jwt: String? = "a.b.c"; val hastas = ArrayList<Long>(); val por = ArrayList<String>()
        override fun azar(n: Int): ByteArray { this.n++; return ByteArray(n) { (this.n * 31 + it).toByte() } }
        override fun secreto() = this@BuscaTratoTest.secreto
        override fun guardaTrato(id: String, t: String): Boolean { if (cerrado) return false; f[id] = t; return true }
        var leyo = 0; override fun trato(id: String): String? { leyo++; if (cerrado) throw java.io.IOException("sin llave"); return f[id] }
        override fun tiraTrato(id: String) { f.remove(id) }
        override fun tratos() = f.keys.toList()
        override fun testigo(k: ByteArray) = jwt; var suyo: Boolean? = true; var miro = 0; override fun esSuyo(jwt: String, k: ByteArray, correo: String): Boolean? { miro++; assertEquals("beto@x", correo); assertEquals("a.b.c", jwt); return suyo }
        override fun publicaTrato(mia: Boolean, clase: String, buzon: ByteArray, contenido: String, ya: Set<String>, hasta: Long): Set<String>? { if (!r.hay) return null; por.add("$mia $clase"); hastas.add(hasta); if ((r.van - ya).isNotEmpty()) r.l.add(Pair(Secp256k1.hex(buzon), contenido)); return r.van - ya }
        override fun avisa(acepta: Boolean, id: String, nombre: String) { if (muere) throw Error("murió"); avisos.add("$acepta $id $nombre") }
        /** El proceso muere: queda solo el disco. */
        fun nueva() = BuscaTrato(this)
    }
    private val r = Rele(); private val a = Tel(r, 0); private val b = Tel(r, 100); private val ana = Cuenta(); private val beto = Cuenta(); private val rid = ByteArray(16) { 4 }; private val DIA = BuscaPide.utc(T)
    private fun hallada(clase: String = "numero", n: Int = 1) = BuscaFormato.puerta(secreto, clase, DIA).let { BuscaMia.Hallada(n, T, "Beto", ByteArray(0), "", "", it.pb, it.pk, BuscaFormato.boleto(secreto, clase, DIA, rid)) }
    private fun pide(clase: String = "numero", t: BuscaHora = h()): String { val x = a.nueva(); val f = assertNotNull(x.manda(rid, clase, "beto@x", hallada(clase), ana.k, "Ana", ByteArray(5) { 1 }, t)); assertTrue(x.firma(f.ref, ana.firma(f.dato))); a.nueva().publica(t); return f.ref }
    private fun acepta(t: BuscaHora) { val x = b.nueva(); val f = assertNotNull(x.acepta(ana.k, beto.k, "Beto", t)); assertTrue(x.firma(f.ref, beto.firma(f.dato))); b.nueva().publica(t) }

    @Test fun `T1 pide, el otro acepta y los dos se tienen, muriendo el proceso entre paso y paso`() {
        for (clase in listOf("numero", "correo")) {
            r.l.clear(); a.f.clear(); b.f.clear(); a.avisos.clear(); b.avisos.clear(); a.por.clear(); b.por.clear(); val ref = pide(clase); assertTrue(a.nueva().enviada(rid, 1)); assertEquals("true $clase", a.por.single())
            val (buz, c) = r.l.single(); assertEquals(Secp256k1.hex(hallada(clase).pb), buz); assertTrue(b.nueva().solicitud(c, clase, DIA, h(T + D)))
            assertEquals("false ${ana.id} Ana", b.avisos.single()); val s = b.nueva().llegadas(h(T + D)).single(); assertFalse(s.acepta); assertEquals(ana.id, s.id); assertContentEquals(ana.k, s.k); assertEquals(clase, s.clase); assertEquals(5, s.foto.size)
            assertTrue(b.nueva().recogido(s.ref)); assertTrue(b.nueva().llegadas(h(T + D)).isEmpty()); acepta(h(T + 2 * D)); assertEquals("false $clase", b.por.single())
            val z = a.nueva().buzones(h(T + 2 * D)).single(); assertEquals(ref, z.que); assertEquals(clase, z.clase); assertEquals(r.l.last().first, Secp256k1.hex(z.pub)); assertContentEquals(z.pub, Secp256k1.xOnly(z.sk))
            assertTrue(a.nueva().aceptacion(ref, r.l.last().second, h(T + 3 * D))); assertEquals("true ${beto.id} Beto", a.avisos.single())
            val y = a.nueva().llegadas(h(T + 3 * D)).single(); assertTrue(y.acepta); assertEquals(beto.id, y.id); assertContentEquals(beto.k, y.k); assertEquals("beto@x", y.valor); assertEquals(if (clase == "correo") "a.b.c" else "", y.jwt)
            assertTrue(a.nueva().recogido(ref)); assertTrue(a.nueva().llegadas(h(T + 3 * D)).isEmpty()); assertTrue(a.nueva().buzones(h(T + 3 * D)).isEmpty()); assertTrue(a.nueva().enviada(rid, 1)); assertFalse(a.f.values.any { "a.b.c" in it || "skA" in it })
        }
    }
    @Test fun `T2 un boleto vale una vez, y otra puerta, otra firma o vieja no entran`() {
        pide(); val c = r.l.single().second
        assertTrue(b.nueva().solicitud(c, "correo", DIA, h())); assertTrue(b.nueva().solicitud(c, "numero", BuscaPide.utc(T - D), h())); assertTrue(b.nueva().solicitud(c, "numero", DIA, h(T + 3 * D + 2_000))); assertTrue(b.f.isEmpty())
        b.cerrado = true; assertFalse(b.nueva().solicitud(c, "numero", DIA, h()), "sin disco, volver a pedirla"); assertTrue(b.avisos.isEmpty()); b.cerrado = false
        repeat(2) { assertTrue(b.nueva().solicitud(c, "numero", DIA, h())) }; assertEquals(1, b.avisos.size); for (d in 4..5) b.nueva().limpia(h(T + d * D)); assertFalse(b.f.values.single().contains("claro")); assertEquals("solicitud", assertFailsWith<BuscaTrato.Falta> { b.nueva().acepta(ana.k, beto.k, "Beto", h(T + 4 * D)) }.que)
        for (d in 10..11) b.nueva().limpia(h(T + d * D)); assertTrue(b.f.isEmpty())
    }
    @Test fun `T3 sin la firma de la cuenta no sale nada, y una aceptacion de otra solicitud no vale`() {
        val x = a.nueva(); val f = assertNotNull(x.manda(rid, "numero", "v", hallada(), ana.k, "Ana", ByteArray(0), h())); assertFalse(x.firma(f.ref, beto.firma(f.dato))); assertFalse(x.firma(f.ref, ByteArray(3))); x.publica(h()); assertTrue(r.l.isEmpty() && a.f.isEmpty())
        assertTrue(x.firma(f.ref, ana.firma(f.dato))); assertNull(x.manda(rid, "numero", "v", hallada(), ana.k, "Ana", ByteArray(0), h()), "una sola"); x.publica(h()); b.nueva().solicitud(r.l.single().second, "numero", DIA, h()); acepta(h()); val si = r.l.last().second
        a.f.clear(); val otra = pide(); assertTrue(a.nueva().aceptacion(otra, si, h())); assertTrue(a.avisos.isEmpty() && a.nueva().llegadas(h()).isEmpty())
    }
    @Test fun `T4 se manda hasta que un rele la tiene, espaciado, y caduca a los 3 dias`() {
        r.hay = false; val ref = pide(); assertTrue(r.l.isEmpty()); r.hay = true; r.van = emptySet(); val x = a.nueva(); x.publica(h()); x.publica(h(T + 30_000)); assertEquals(1, a.por.size); x.publica(h(T + 61_000)); assertEquals(2, a.por.size)
        r.van = setOf("wss://a"); x.publica(h(T + D)); assertEquals(1, r.l.size); assertEquals(setOf((T + 3 * D) / 1000), a.hastas.toSet()); a.por.clear(); a.nueva().publica(h(T + 3 * D)); assertTrue(a.por.isEmpty())
        a.nueva().limpia(h(T + 8 * D)); assertEquals(listOf(ref), a.nueva().buzones(h(T + 8 * D)).map { it.que }); for (d in 9..10) a.nueva().limpia(h(T + d * D)); assertTrue(a.f.isEmpty())
    }
    @Test fun `T5 por correo sin el testigo de Google no se acepta y la solicitud sigue`() {
        pide("correo"); b.nueva().solicitud(r.l.single().second, "correo", DIA, h()); b.jwt = null; assertEquals("testigo", assertFailsWith<BuscaTrato.Falta> { b.nueva().acepta(ana.k, beto.k, "Beto", h()) }.que); b.jwt = "a.b.c"; assertNotNull(b.nueva().acepta(ana.k, beto.k, "Beto", h()))
    }
    @Test fun `T6 los mismos ejemplos que la app`() {
        val v = org.json.JSONObject(java.io.File("../vectores/busca_formato.json").readText()); val p = v.getJSONObject("puerta"); val s = v.getJSONObject("solicitud"); val x = v.getJSONObject("aceptacion")
        fun res(t: String) = MessageDigest.getInstance("SHA-256").digest(t.toByteArray()).joinToString("") { "%02x".format(it) }
        val claro = s.getString("claro"); val (o, sg) = assertNotNull(BuscaFormato.leeSolicitud(claro)); val pb = un(p.getString("pb")); val pk = un(p.getString("pk"))
        assertEquals(s.getString("firmado"), Base64.getEncoder().encodeToString(o.firma(pb, pk))); assertTrue(BuscaFormato.firmaVale(sg, o.firma(pb, pk), o.k))
        val c = assertNotNull(BuscaFormato.cierraSolicitud(claro, pb, pk, un(s.getString("e")), un(s.getString("iv")))); assertEquals(s.getString("cerrado"), res(c))
        assertEquals(claro, BuscaFormato.abreSolicitud(c, un(p.getString("secreto")), p.getString("clase"), p.getString("dia"), o.ts * 1000)?.second)
        val z = assertNotNull(BuscaFormato.cierraAceptacion(x.getString("claro"), o, un(x.getString("e")), un(x.getString("iv")))); assertEquals(x.getString("cerrado"), res(z))
        val y = assertNotNull(BuscaFormato.abreAceptacion(z, claro, un(s.getString("skA")), org.json.JSONObject(x.getString("claro")).getLong("ts") * 1000)); assertEquals(x.getString("firmado"), Base64.getEncoder().encodeToString(y.firma(o, claro)))
    }
    private fun acepto(clase: String): String { val ref = pide(clase); b.nueva().solicitud(r.l.last().second, clase, DIA, h()); acepta(h()); return ref }
    @Test fun `T7 por correo no se avisa de que acepto hasta que Google dice que es suyo`() {
        val ref = acepto("correo"); a.suyo = null; assertTrue(a.nueva().aceptacion(ref, r.l.last().second, h())); assertTrue(a.avisos.isEmpty()); val x = a.nueva(); a.miro = 0
        repeat(120) { x.avisos(h(T + it * 60_000L)) }; assertTrue(a.miro in 3..10, "cada vez más espaciado: ${a.miro}"); assertTrue(a.avisos.isEmpty()); a.suyo = true; repeat(2) { a.nueva().avisos(h(T + D)) }; assertEquals(listOf("true ${beto.id} Beto"), a.avisos)
        a.avisos.clear(); a.f.clear(); b.f.clear(); val otra = acepto("correo"); a.suyo = false; a.nueva().aceptacion(otra, r.l.last().second, h()); a.suyo = true; a.nueva().avisos(h(T + D)); assertTrue(a.avisos.isEmpty(), "ya dijo que no"); assertTrue(a.nueva().llegadas(h()).single().acepta, "la app lo cuenta")
        a.f.clear(); b.f.clear(); val num = acepto("numero"); a.miro = 0; a.nueva().aceptacion(num, r.l.last().second, h()); assertEquals(1, a.avisos.size); assertEquals(0, a.miro)
    }
    @Test fun `T8 un salto de la hora no tira nada, y lo caducado de verdad se va tras 24 horas encendido`() {
        val H = 3_600_000L
        fun en(dias: Int, el: Long, boot: Int = 1) = BuscaHora(20_000 + dias, T + dias * D, el, boot)
        val ref = pide(); b.nueva().solicitud(r.l.last().second, "numero", DIA, h()); val x = listOf(a.nueva(), b.nueva())
        for (dias in listOf(30, -30)) { x.forEach { it.limpia(en(dias, 1 * H)); it.limpia(en(dias, 24 * H)) }; x.forEach { it.limpia(en(0, 25 * H)) }; assertEquals(listOf(ref), a.nueva().buzones(h()).map { it.que }); assertEquals(1, b.nueva().llegadas(h()).size) }
        x.forEach { it.limpia(en(30, 26 * H)); it.limpia(en(30, 40 * H)); it.limpia(en(30, 9 * H, 2)) }; assertTrue(a.f.size == 1 && b.f.size == 1, "23 horas, con un reinicio en medio"); assertEquals(1, b.nueva().llegadas(h()).size)
        x.forEach { it.limpia(en(30, 11 * H, 2)) }; assertTrue(a.f.isEmpty() && b.f.isEmpty())
    }
    @Test fun `T9 lo que no tiene nada por salir no se abre cada minuto`() {
        val ref = acepto("numero"); a.nueva().aceptacion(ref, r.l.last().second, h()); a.f[ref] = a.f[ref]!!; val x = b.nueva(); val y = a.nueva(); val t = h(T + 60_000)
        for (z in listOf(x, y)) { z.publica(t); z.porSalir(t); z.avisos(t) }; a.leyo = 0; b.leyo = 0; repeat(50) { val m = h(T + 120_000 + it * 60_000L); for (z in listOf(x, y)) { z.publica(m); z.porSalir(m); z.avisos(m) } }; assertEquals(0, a.leyo + b.leyo)
        y.recogido(ref); a.f.clear(); r.van = emptySet(); pide(); val n = a.nueva(); n.porSalir(t); r.van = setOf("wss://a"); r.l.clear(); n.publica(t); assertEquals(1, r.l.size, "y lo que sí, sale")
    }
    @Test fun `T10 si muere entre guardar y avisar, avisa al volver, una vez`() {
        val ref = pide(); b.muere = true; assertFailsWith<Error> { b.nueva().solicitud(r.l.last().second, "numero", DIA, h()) }; b.muere = false; repeat(2) { b.nueva().avisos(h()) }; assertEquals(listOf("false ${ana.id} Ana"), b.avisos)
        acepta(h()); a.muere = true; assertFailsWith<Error> { a.nueva().aceptacion(ref, r.l.last().second, h()) }; a.muere = false; repeat(2) { a.nueva().avisos(h()) }; assertEquals(listOf("true ${beto.id} Beto"), a.avisos)
        a.f.clear(); b.f.clear(); a.avisos.clear(); val otra = pide(); b.nueva().solicitud(r.l.last().second, "numero", DIA, h()); acepta(h()); a.muere = true; assertFailsWith<Error> { a.nueva().aceptacion(otra, r.l.last().second, h()) }; a.muere = false; a.nueva().recogido(otra); a.nueva().avisos(h()); assertTrue(a.avisos.isEmpty(), "la app ya lo vio")
    }
}
