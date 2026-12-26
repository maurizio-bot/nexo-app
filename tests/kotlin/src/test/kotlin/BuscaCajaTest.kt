import com.nexo.ble.*
import kotlin.test.*

/** F-165/F-166, pieza 6: lo guardado de las búsquedas y las etiquetas que se escuchan. El disco es de mentira y falla cuando se le pide. */
class BuscaCajaTest {
    private class D : BuscaCaja.Disco {
        val f = LinkedHashMap<String, String>(); var cerrado = false; var lleno = false; var alListar = {}
        private fun abre() { if (cerrado) throw java.io.IOException("sin llave") }
        override fun lee(n: String): String? { abre(); return f[n] }
        override fun escribe(n: String, t: String) { abre(); if (lleno) throw java.io.IOException("lleno"); f[n] = t }
        override fun borra(n: String) { abre(); f.remove(n) }
        override fun archivos(): List<String> { alListar(); return f.keys.toList() }
    }
    private val T0 = 1_800_000_000_000L
    private fun h(ms: Long = T0) = BuscaHora(20_000, ms, ms - T0 + 1_000, 1)
    private fun rid(n: Int) = ByteArray(16) { n.toByte() }
    private val base = ByteArray(32) { 7 }

    @Test fun `C1 lo que no existe es vacio y lo que no se puede abrir es un fallo, nunca vacio`() {
        val d = D(); val c = BuscaCaja(d); assertEquals("", c.lee(BuscaCaja.PIDE)); assertTrue(c.guarda(BuscaCaja.PIDE, "x")); assertEquals("x", c.lee(BuscaCaja.PIDE))
        d.lleno = true; assertFalse(c.guarda(BuscaCaja.PIDE, "y")); assertEquals("x", c.lee(BuscaCaja.PIDE))
        d.cerrado = true; assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) }; assertFalse(c.guarda(BuscaCaja.PIDE, "y"))
    }
    @Test fun `C2 el cajon solo ve lo suyo y no acepta nombres raros`() {
        val d = D(); val c = BuscaCaja(d); d.f["nexo_groups.json"] = "g"; c.guarda(BuscaCaja.PIDE, "x")
        assertTrue(c.pon("ab12", "uno")); assertTrue(c.pon("r-ab12", "dos")); assertEquals(setOf("ab12", "r-ab12"), c.cajon().toSet()); assertEquals("dos", c.de("r-ab12"))
        for (x in listOf("", "../nexo_groups", "a/b", "a.json", "A B")) { assertFalse(c.pon(x, "mal"), x); assertNull(c.de(x)); c.tira(x) }
        c.tira("ab12"); assertEquals(listOf("r-ab12"), c.cajon()); assertEquals("g", d.f["nexo_groups.json"])
        d.f[BuscaCaja.CAJON + "zz.json.tmp"] = "a medias"; assertEquals(listOf("r-ab12"), c.cajon())
    }
    @Test fun `C3 las llaves de una busqueda viven lo que ella, y limpiar no toca las de la que se esta creando`() {
        val d = D(); val c = BuscaCaja(d); val p = BuscaPide({ c.lee(BuscaCaja.PIDE) }, { c.guarda(BuscaCaja.PIDE, it) })
        assertTrue(c.ponLlaves(rid(9), "huérfana"))
        var crea: Thread? = null; var como = ""
        d.alListar = { d.alListar = {}; crea = Thread { como = p.busca("correo", base, h(), rid(1)) { c.ponLlaves(it, "sk") }.como }.also { x -> x.start(); while (x.state != Thread.State.BLOCKED && x.state != Thread.State.TERMINATED) Thread.onSpinWait() } }
        c.limpiaLlaves(p, h()); crea!!.join(); assertEquals(BuscaPide.NUEVA, como)
        assertEquals("sk", c.llaves(rid(1)), "la que se creaba a la vez conserva las suyas"); assertNull(c.llaves(rid(9)), "de nadie: fuera")
        d.cerrado = true; assertFailsWith<java.io.IOException> { c.limpiaLlaves(p, h()) }; d.cerrado = false; assertEquals("sk", c.llaves(rid(1)))
    }
    @Test fun `C4 sin poder guardar las llaves no hay busqueda ni gasta`() {
        val d = D(); val c = BuscaCaja(d); val p = BuscaPide({ c.lee(BuscaCaja.PIDE) }, { c.guarda(BuscaCaja.PIDE, it) }); d.lleno = true
        assertEquals(BuscaPide.NO_PUDO, p.busca("correo", base, h(), rid(1)) { c.ponLlaves(it, "sk") }.como); d.lleno = false
        assertEquals(BuscaPide.NUEVA, p.busca("correo", base, h(T0 + 5_000), rid(2)) { c.ponLlaves(it, "sk") }.como)
    }
    @Test fun `C5 borrar la cuenta se lo lleva todo, y lo que no se deja borrar no para lo demas`() {
        val d = object : BuscaCaja.Disco { val q = D(); override fun lee(n: String) = q.lee(n); override fun escribe(n: String, t: String) = q.escribe(n, t); override fun archivos() = q.archivos()
            override fun borra(n: String) { if (n == BuscaCaja.PIDE) throw java.io.IOException("ocupado"); q.borra(n) } }
        val c = BuscaCaja(d); d.q.f["nexo_groups.json"] = "g"; c.guarda(BuscaCaja.PIDE, "x"); c.guarda(BuscaCaja.CONTESTA, "x"); c.pon("ab", "x"); c.ponLlaves(rid(1), "x")
        assertFalse(c.olvida()); assertEquals(setOf("nexo_groups.json", BuscaCaja.PIDE), d.q.f.keys.toSet())
    }
    @Test fun `C6 se escucha hoy y los 7 dias de antes, cada dia con la base de su mes`() {
        val dia1 = java.time.LocalDate.parse("2027-02-03").toEpochDay() * 86_400_000L; val pedidas = ArrayList<String>()
        val l = BuscaEscucha.etiquetas(dia1 + 5) { c, d -> if (c == "numero") null else { pedidas.add(d); ByteArray(32) { d.substring(5, 7).toInt().toByte() } } }
        assertEquals(listOf("2027-02-03", "2027-02-02", "2027-02-01", "2027-01-31", "2027-01-30", "2027-01-29", "2027-01-28", "2027-01-27"), l.map { it.dia }); assertEquals(l.map { it.dia }, pedidas)
        assertTrue(l.all { it.clase == "correo" }, "la apagada no se escucha"); assertEquals(8, l.map { it.pub }.toSet().size)
        assertEquals(Secp256k1.hex(BuscaFormato.etiqueta("correo", ByteArray(32) { 1 }, "2027-01-31").second), l[3].pub)
        assertEquals(86_400_000L - 5 + 1, BuscaEscucha.cambiaEn(dia1 + 5)); assertEquals(l[2], BuscaEscucha.de(l, l[2].pub.uppercase())); assertNull(BuscaEscucha.de(l, "00"))
    }
    @Test fun `C7 si ahora no se puede saber la base, no se da por apagada`() {
        assertFailsWith<java.io.IOException> { BuscaEscucha.etiquetas(T0) { _, _ -> throw java.io.IOException("sin llave") } }
    }
}
