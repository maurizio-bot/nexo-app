import com.nexo.ble.*
import kotlin.test.*

/** F-165/F-166: el lado de quien busca, contra el de quien es buscado. El chip, el disco y los relés son de mentira; sin azar ni reloj. */
class BuscaMiaTest {
    private val D = 86_400_000L; private val T = 1_800_000_000_000L + 3_600_000L; private val base = ByteArray(32) { 7 }; private val DIA = BuscaPide.utc(T); private val MES = DIA.substring(0, 7)
    private fun h(ms: Long = T) = BuscaHora(20_000 + Math.floorDiv(ms - T, D).toInt(), ms, ms - T + 1_000, 1)
    private val certs = listOf(ByteArray(40) { 3 }); private var n = 0; private val f = HashMap<String, String>(); private var topes = ""; private var sale = BuscaRecibe.Salida.SI
    private val publicado = ArrayList<Triple<String, String, String>>(); private var retiradas: Set<String>? = emptySet(); private var chip = true; private var valeA: Long? = null; private var cerrado = false; private var retoVisto = ""
    private var topesVan = true; private var miradas = 0; private val rotas = HashSet<String>(); private var halladasVan = true; private val reles = setOf("wss://a", "wss://b"); private var tercos = emptySet<String>(); private val hastas = ArrayList<Long>()
    private val tel = object : BuscaMia.Telefono {
        override fun certifica(reto: ByteArray) = if (chip) { retoVisto = Secp256k1.hex(reto); certs } else null
        override fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean): String {
            miradas++; if (!cert[0].contentEquals(certs[0])) return "no"; if (valeA != null && Math.abs(cuando - valeA!!) > D) return GwPrueba.VENCIDA; retoVisto = Secp256k1.hex(reto); return if (tope()) "" else GwPrueba.ESPERA }
        override fun retiradas() = this@BuscaMiaTest.retiradas
        override fun azar(n: Int): ByteArray { this@BuscaMiaTest.n++; return ByteArray(n) { (this@BuscaMiaTest.n * 31 + it).toByte() } }
        override fun guarda(rid: ByteArray, t: String): Boolean { if (cerrado) return false; f[Secp256k1.hex(rid)] = t; return true }
        override fun lee(rid: ByteArray): String? { if (cerrado || Secp256k1.hex(rid) in rotas) throw java.io.IOException("sin llave"); return f[Secp256k1.hex(rid)] }
        override fun guardaHalladas(rid: ByteArray, t: String): Boolean { if (cerrado || !halladasVan) return false; f["h" + Secp256k1.hex(rid)] = t; return true }
        override fun halladas(rid: ByteArray): String? { if (cerrado) throw java.io.IOException("sin llave"); return f["h" + Secp256k1.hex(rid)] }
        override fun publica(clase: String, buzon: ByteArray, contenido: String, ya: Set<String>, hasta: Long): Set<String>? {
            val van = reles - ya; if (van.isEmpty()) return emptySet(); publicado.add(Triple(clase, Secp256k1.hex(buzon), contenido)); hastas.add(hasta)
            return when (sale) { BuscaRecibe.Salida.SI -> van.minus(tercos); BuscaRecibe.Salida.SIN_OK -> emptySet(); BuscaRecibe.Salida.NO -> null } }
    }
    private fun pide() = BuscaPide({ topes }, { t -> if (topesVan) topes = t; topesVan })
    private fun mia() = BuscaMia(tel, pide())
    /** Quien es buscado abre la pregunta publicada y contesta. */
    private fun pregunta() = assertNotNull(BuscaFormato.abrePregunta(publicado.last().third, BuscaFormato.llave("correo", base), BuscaFormato.etiqueta("correo", base, DIA).second, DIA, T))
    private fun contesta(cert: List<ByteArray> = certs, iv: Int = 1, quien: String = "Ana", dia: String = DIA): String { val p = pregunta(); val s = ByteArray(32) { 9 }; val u = BuscaFormato.puerta(s, "correo", dia)
        return assertNotNull(BuscaFormato.cierraRespuesta(BuscaFormato.Respuesta(p.rid, quien, ByteArray(0), "a…@x", "", u.pb, u.pk, BuscaFormato.boleto(s, "correo", DIA, p.rid)), cert, p.pkR, p.buzR, ByteArray(32) { 5 }, ByteArray(12) { iv.toByte() })) }
    private fun busca() = mia().busca("correo", base, MES, "ana@x", h()).also { assertEquals(BuscaPide.NUEVA, it.como) }.rid!!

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
        chip = false; assertEquals(BuscaPide.NO_PUDO, mia().busca("correo", base, MES, "ana@x", h()).como); chip = true; cerrado = true; assertEquals(BuscaPide.NO_PUDO, mia().busca("correo", base, MES, "ana@x", h(T + 3_000)).como); cerrado = false; assertTrue(mia().publica(h())); assertTrue(publicado.isEmpty())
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
        pide().cancela(rid, h()); assertTrue(mia().buzones(h()).isEmpty()); assertEquals(BuscaMia.LUEGO, mia().llega(rid, c, h()).como, "cancelada: si vuelve a buscarla, vale")
    }
    @Test fun `M7 la pregunta se repite cada dia, aunque un rele ya la tuviera, hasta los 3 dias`() {
        busca(); mia().publica(h()); mia().publica(h()); assertEquals(1, publicado.size, "el mismo día, una"); mia().publica(h(T + D)); assertEquals(2, publicado.size, "al día siguiente, otra vez"); mia().publica(h(T + 3 * D)); assertEquals(2, publicado.size, "pasada, no")
        assertEquals(1, publicado.map { it.third }.toSet().size, "siempre la misma")
    }
    @Test fun `M8 si no se puede apuntar el tope, la respuesta buena se deja para luego`() {
        val rid = busca(); mia().publica(h()); val c = contesta(); topesVan = false; assertEquals(BuscaMia.LUEGO, mia().llega(rid, c, h()).como); topesVan = true; assertEquals(BuscaMia.ENCONTRADA, mia().llega(rid, c, h()).como)
    }
    @Test fun `M9 una busqueda danada no deja sordas a las demas`() {
        val a = busca(); val b = mia().busca("numero", base, MES, "ana@x", h(T + 5_000)).rid!!; rotas.add(Secp256k1.hex(a)); assertContentEquals(b, mia().buzones(h(T + 5_000)).single().rid)
    }
    @Test fun `M10 lo que no vale se mira una vez, no a cada hora ni otra vez al repetirse`() {
        val rid = busca(); mia().publica(h()); val mala = contesta(listOf(ByteArray(40))); val m = mia(); miradas = 0
        assertEquals(BuscaMia.FUERA, m.llega(rid, mala, h(T + 6 * D)).como); assertEquals(1, miradas); assertEquals(BuscaMia.FUERA, m.llega(rid, mala, h(T + 6 * D)).como); assertEquals(1, miradas)
    }
    @Test fun `M11 a quien encontro se guarda, la misma cuenta una, cinco como mucho y tres dias`() {
        val rid = busca(); mia().publica(h()); halladasVan = false; val c = contesta(); assertEquals(BuscaMia.LUEGO, mia().llega(rid, c, h()).como, "encontrada y sin guardar, no"); halladasVan = true
        assertEquals(BuscaMia.ENCONTRADA, mia().llega(rid, c, h()).como); assertEquals(BuscaMia.ENCONTRADA, mia().llega(rid, contesta(iv = 2), h()).como)
        val a = mia().lista(h()).single(); assertContentEquals(rid, a.rid); assertEquals("correo" to "ana@x", a.clase to a.valor); val x = a.hay.single(); assertEquals(listOf<Any>(1, "Ana", "a…@x"), listOf<Any>(x.n, x.nombre, x.cm)); assertEquals(16, x.bol.size); assertEquals(65, x.pk.size)
        assertEquals(BuscaMia.ENCONTRADA, mia().llega(rid, contesta(iv = 3, dia = BuscaPide.utc(T + D)), h(T + D)).como, "otra puerta, otra persona"); assertEquals(listOf(1, 2), mia().lista(h(T + D)).single().hay.map { it.n })
        for (i in 3..5) assertEquals(BuscaMia.ENCONTRADA, mia().llega(rid, contesta(iv = 10 + i, quien = "Otra$i"), h(T + D)).como); assertEquals(BuscaMia.FUERA, mia().llega(rid, contesta(iv = 20, quien = "Sexta"), h(T + D)).como)
        assertEquals(4, mia().lista(h(T + 3 * D)).single().hay.size, "a los 3 días ya no se le puede escribir")
        mia().cancela(rid, h()); assertTrue(mia().lista(h()).isEmpty()); assertEquals(BuscaPide.YA, mia().busca("correo", base, MES, "ana@x", h()).como); assertEquals("Ana", mia().lista(h()).single().hay.first().nombre, "cancelar no la borra")
    }
    @Test fun `M12 la base de otro mes no se usa`() { assertEquals(BuscaPide.OTRO_MES, mia().busca("correo", base, "2001-01", "ana@x", h()).como); assertTrue(f.isEmpty()) }
    @Test fun `M13 con las llaves danadas se hace otra pregunta, y si solo no se pueden leer, no`() {
        val a = busca(); val k = Secp256k1.hex(a); rotas.add(k); val y = mia().busca("correo", base, MES, "ana@x", h(T + 5_000)); assertEquals(BuscaPide.YA, y.como); rotas.clear(); f[k] = "basura"
        val b = mia().busca("correo", base, MES, "ana@x", h(T + 9_000)); assertEquals(BuscaPide.NUEVA, b.como); assertFalse(a.contentEquals(b.rid!!)); assertContentEquals(b.rid, mia().buzones(h(T + 9_000)).single().rid)
    }
    @Test fun `M14 lo que falta se manda solo a los que faltan, caduca con la pregunta, y nadie espera por una que no quieren`() {
        val m = mia(); busca(); tercos = setOf("wss://b"); assertTrue(m.publica(h())); assertTrue(m.publica(h(T + 1000))); assertEquals(1, publicado.size, "no enseguida"); tercos = emptySet(); m.publica(h(T + D / 24)); assertEquals(2, publicado.size); m.publica(h(T + D / 6)); assertEquals(2, publicado.size, "ya la tienen todos")
        m.publica(h(T + D)); assertEquals(setOf(T / 1000 + 3 * 86_400), hastas.toSet(), "el segundo día no estrena otros 3")
        mia().busca("numero", base, MES, "+1", h(T + D + 5_000)); mia().busca("numero", ByteArray(32) { 8 }, MES, "+2", h(T + D + 9_000)); publicado.clear(); sale = BuscaRecibe.Salida.SIN_OK
        m.publica(h(T + D + 10_000)); m.publica(h(T + D + 11_000)); m.publica(h(T + D + 12_000)); assertEquals(2, publicado.map { it.second }.toSet().size); assertEquals(2, publicado.size); m.publica(h(T + D + 80_000)); assertEquals(3, publicado.size)
        sale = BuscaRecibe.Salida.NO; publicado.clear(); m.publica(h(T + D + 300_000)); m.publica(h(T + D + 300_001)); assertEquals(4, publicado.size, "sin relés no espera")
    }
    @Test fun `M15 si ningun rele la quiere, se espera cada vez mas`() { // empieza a los 5 s (dueño 2-01), antes al minuto: unas pocas más al día
        val m = mia(); busca(); sale = BuscaRecibe.Salida.SIN_OK; for (i in 0 until 1440) m.publica(h(T + i * 60_000L)); assertTrue(publicado.size in 5..45, "${publicado.size} en un día")
    }
}
