import com.nexo.ble.*
import kotlin.test.*

/** F-165/F-166: el lado de quien busca, contra el de quien es buscado. El chip, el disco y los relés son de mentira; sin azar ni reloj. */
class BuscaMiaTest {
    private val D = 86_400_000L; private val T = 1_800_000_000_000L + 3_600_000L; private val base = ByteArray(32) { 7 }; private val DIA = BuscaPide.utc(T)
    private fun h(ms: Long = T) = BuscaHora(20_000 + Math.floorDiv(ms - T, D).toInt(), ms, ms - T + 1_000, 1)
    private val certs = listOf(ByteArray(40) { 3 }); private var n = 0; private val f = HashMap<String, String>(); private var topes = ""; private var sale = BuscaRecibe.Salida.SI
    private val publicado = ArrayList<Triple<String, String, String>>(); private var retiradas: Set<String>? = emptySet(); private var chip = true; private var valeA: Long? = null; private var cerrado = false; private var retoVisto = ""
    private val tel = object : BuscaMia.Telefono {
        override fun certifica(reto: ByteArray) = if (chip) { retoVisto = Secp256k1.hex(reto); certs } else null
        override fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean): String {
            if (!cert[0].contentEquals(certs[0]) || (valeA != null && Math.abs(cuando - valeA!!) > D)) return "no"; retoVisto = Secp256k1.hex(reto); return if (tope()) "" else GwPrueba.ESPERA }
        override fun retiradas() = this@BuscaMiaTest.retiradas
        override fun azar(n: Int): ByteArray { this@BuscaMiaTest.n++; return ByteArray(n) { (this@BuscaMiaTest.n * 31 + it).toByte() } }
        override fun guarda(rid: ByteArray, t: String): Boolean { if (cerrado) return false; f[Secp256k1.hex(rid)] = t; return true }
        override fun lee(rid: ByteArray): String? { if (cerrado) throw java.io.IOException("sin llave"); return f[Secp256k1.hex(rid)] }
        override fun publica(clase: String, buzon: ByteArray, contenido: String): BuscaRecibe.Salida { publicado.add(Triple(clase, Secp256k1.hex(buzon), contenido)); return sale }
    }
    private fun pide() = BuscaPide({ topes }, { t -> topes = t; true })
    private fun mia() = BuscaMia(tel, pide())
    /** Quien es buscado abre la pregunta publicada y contesta. */
    private fun pregunta() = assertNotNull(BuscaFormato.abrePregunta(publicado.last().third, BuscaFormato.llave("correo", base), BuscaFormato.etiqueta("correo", base, DIA).second, DIA, T))
    private fun contesta(cert: List<ByteArray> = certs, iv: Int = 1): String { val p = pregunta(); val s = ByteArray(32) { 9 }; val u = BuscaFormato.puerta(s, "correo", DIA)
        return assertNotNull(BuscaFormato.cierraRespuesta(BuscaFormato.Respuesta(p.rid, "Ana", ByteArray(0), "a…@x", "", u.pb, u.pk, BuscaFormato.boleto(s, "correo", DIA, p.rid)), cert, p.pkR, p.buzR, ByteArray(32) { 5 }, ByteArray(12) { iv.toByte() })) }
    private fun busca() = mia().busca("correo", base, h()).also { assertEquals(BuscaPide.NUEVA, it.como) }.rid!!

    @Test fun `M1 la pregunta que se publica la abre quien es buscado, y su respuesta vuelve`() {
        val rid = busca(); val reto = retoVisto; assertTrue(mia().publica(h())); val (clase, et, _) = publicado.single(); assertEquals("correo", clase); assertEquals(Secp256k1.hex(BuscaFormato.etiqueta("correo", base, DIA).second), et)
        val p = pregunta(); assertContentEquals(rid, p.rid); assertEquals(reto, Secp256k1.hex(p.reto), "lo que firmó el chip")
        val b = mia().buzones(h()).single(); assertContentEquals(p.buzR, b.pub); assertEquals("correo", b.clase); assertContentEquals(b.pub, Secp256k1.xOnly(b.sk))
        val x = mia().llega(rid, contesta(), h(T + D)); assertEquals(BuscaMia.ENCONTRADA, x.como); assertEquals("Ana", x.r!!.nombre)
    }
    @Test fun `M2 se publica hasta que un rele la acepta, y despues no se repite`() {
        busca(); sale = BuscaRecibe.Salida.SIN_OK; assertFalse(mia().publica(h())); sale = BuscaRecibe.Salida.NO; assertFalse(mia().publica(h())); sale = BuscaRecibe.Salida.SI; assertTrue(mia().publica(h())); assertTrue(mia().publica(h())); assertEquals(3, publicado.size)
        assertEquals(1, publicado.map { it.third }.toSet().size, "siempre la misma")
    }
    @Test fun `M3 sin chip o sin disco no cuenta y no se publica nada`() {
        chip = false; assertEquals(BuscaPide.NO_PUDO, mia().busca("correo", base, h()).como); chip = true; cerrado = true; assertEquals(BuscaPide.NO_PUDO, mia().busca("correo", base, h()).como); cerrado = false; assertTrue(mia().publica(h())); assertTrue(publicado.isEmpty())
        busca(); cerrado = true; assertFalse(mia().publica(h()), "ahora no se puede leer: queda"); cerrado = false; assertTrue(mia().publica(h())); assertEquals(1, publicado.size)
    }
    @Test fun `M4 lo que no vale se tira y lo que no se puede mirar se deja para luego`() {
        val rid = busca(); mia().publica(h()); val c = contesta()
        assertEquals(BuscaMia.FUERA, mia().llega(rid, contesta(listOf(ByteArray(40))), h()).como, "otro chip"); assertEquals(BuscaMia.FUERA, mia().llega(ByteArray(16), c, h()).como); assertEquals(BuscaMia.FUERA, mia().llega(rid, "x", h()).como)
        retiradas = null; assertEquals(BuscaMia.LUEGO, mia().llega(rid, c, h()).como); retiradas = emptySet(); cerrado = true; assertEquals(BuscaMia.LUEGO, mia().llega(rid, c, h()).como); cerrado = false
        for (i in 2..21) assertEquals(BuscaMia.ENCONTRADA, mia().llega(rid, contesta(iv = i), h()).como, "$i"); assertEquals(BuscaMia.FUERA, mia().llega(rid, c, h()).como, "20 por búsqueda")
    }
    @Test fun `M5 los certificados se miran a la hora en que se pudo contestar`() {
        val rid = busca(); mia().publica(h()); valeA = T + 2 * D; assertEquals(BuscaMia.ENCONTRADA, mia().llega(rid, contesta(), h(T + 6 * D)).como); valeA = T - 9 * D; assertEquals(BuscaMia.FUERA, mia().llega(rid, contesta(iv = 2), h(T + 6 * D)).como, "antes de preguntar, no")
    }
    @Test fun `M6 cancelada o pasada no se escucha`() {
        val rid = busca(); mia().publica(h()); val c = contesta(); assertTrue(mia().buzones(h(T + 11 * D)).isEmpty()); assertEquals(1, mia().buzones(h()).size)
        pide().cancela(rid, h()); assertTrue(mia().buzones(h()).isEmpty()); assertEquals(BuscaMia.FUERA, mia().llega(rid, c, h()).como)
    }
}
