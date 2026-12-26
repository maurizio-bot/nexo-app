import com.nexo.ble.*
import kotlin.test.*

/** F-165/F-166, pieza 6: lo guardado de las búsquedas y las etiquetas que se escuchan. El disco es de mentira y falla cuando se le pide. */
class BuscaCajaTest {
    private class D : BuscaCaja.Disco {
        val f = LinkedHashMap<String, String>(); var cerrado = false; var lleno = false; var alEscribir: (String) -> Unit = {}; val rotos = HashSet<String>()
        private fun abre() { if (cerrado) throw java.io.IOException("sin llave") }
        override fun lee(n: String): String? { abre(); if (n in rotos) throw java.io.IOException("dañado"); return f[n] }
        override fun escribe(n: String, t: String) { alEscribir(n); abre(); if (lleno) throw java.io.IOException("lleno"); rotos.remove(n); f[n] = t }
        override fun llave() = !cerrado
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
        val d = D(); val c = BuscaCaja(d); d.f["nexo_groups.json"] = "g"; c.guarda(BuscaCaja.PIDE, "x"); c.ponLlaves(rid(1), "sk")
        assertTrue(c.pon("ab12", "uno\ndos")); assertTrue(c.pon("r-ab12", "")); assertEquals(setOf("ab12", "r-ab12"), c.cajon().toSet()); assertEquals("uno\ndos", c.de("ab12")); assertEquals("", c.de("r-ab12"))
        for (x in listOf("", "../nexo_groups", "a/b", "a.json", "A B")) { assertFalse(c.pon(x, "mal"), x); assertNull(c.de(x)); c.tira(x) }
        c.tira("ab12"); assertNull(c.de("ab12")); assertEquals(listOf("r-ab12"), c.cajon()); assertEquals("g", d.f["nexo_groups.json"])
        assertTrue(c.pon("r-ab12", "otra")); assertEquals("otra", BuscaCaja(d).de("r-ab12"), "también tras cerrar la app")
    }
    @Test fun `C8 miles de busquedas usan los mismos archivos, no dejan nada dentro ni dicen de quien son`() {
        val d = D(); val c = BuscaCaja(d)
        for (n in 0 until 3000) { val id = "%064x".format(n); assertTrue(c.pon(id, "secreto$n")); if (n >= 3) c.tira("%064x".format(n - 3)) }
        assertTrue(d.f.size <= 6, "${d.f.size} archivos"); assertTrue(d.f.keys.none { Regex("[0-9a-f]{16}").containsMatchIn(it) }, d.f.keys.toString())
        assertEquals(setOf("secreto2997", "secreto2998", "secreto2999"), Regex("secreto[0-9]+").findAll(d.f.values.joinToString(" ")).map { it.value }.toSet())
        for (n in 2997 until 3000) assertEquals("secreto$n", c.de("%064x".format(n)))
    }
    @Test fun `C9 morir a mitad de guardar o de tirar no mezcla una con otra`() {
        for (corte in 1..3) for (que in listOf("pon", "tira", "cambia")) {
            val d = D(); var c = BuscaCaja(d); c.pon("a", "de a"); c.pon("b", "de b"); var n = 0
            d.alEscribir = { if (++n >= corte) throw java.io.IOException("murió") }
            when (que) { "pon" -> c.pon("c", "de c"); "tira" -> c.tira("a"); else -> c.pon("a", "nueva") }
            d.alEscribir = {}; c = BuscaCaja(d)
            for (id in c.cajon()) if (!(que == "tira" && id == "a" && c.de(id) == null)) assertTrue(c.de(id) in listOf("de $id", if (id == "a") "nueva" else "de $id"), "$que $corte $id: ${c.de(id)}")
            assertEquals("de b", c.de("b")); assertTrue(c.pon("z", "de z")); assertEquals("de z", c.de("z")); assertEquals("de b", c.de("b"))
        }
    }
    @Test fun `C10 un archivo que no abre con la llave puesta se da por perdido a la hora, y sin la llave nunca`() {
        val d = D(); var el = 1_000L; val c = BuscaCaja(d) { el }; c.guarda(BuscaCaja.PIDE, "x"); d.rotos.add(BuscaCaja.PIDE)
        assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) }; el += 3_599_000; assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) }
        el += 1_000; assertEquals("", c.lee(BuscaCaja.PIDE)); assertTrue(c.guarda(BuscaCaja.PIDE, "y")); assertEquals("y", c.lee(BuscaCaja.PIDE))
        d.cerrado = true; assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) }; el += 90_000_000; assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) }
        d.cerrado = false; assertEquals("y", c.lee(BuscaCaja.PIDE), "sin llave no se cuenta el tiempo"); d.rotos.add(BuscaCaja.PIDE)
        assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) }; d.rotos.clear(); assertEquals("y", c.lee(BuscaCaja.PIDE)); el += 3_600_000; d.rotos.add(BuscaCaja.PIDE)
        assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) } // abrió en medio: vuelve a contar
    }
    @Test fun `C3 las llaves de una busqueda viven lo que ella, y limpiar no toca las de la que se esta creando`() {
        val d = D(); val c = BuscaCaja(d); val p = BuscaPide({ c.lee(BuscaCaja.PIDE) }, { c.guarda(BuscaCaja.PIDE, it) })
        assertTrue(c.ponLlaves(rid(9), "huérfana"))
        var crea: Thread? = null; var como = ""
        d.alEscribir = { d.alEscribir = {}; crea = Thread { como = p.busca("correo", base, h(), rid(1)) { c.ponLlaves(it, "sk") }.como }.also { x -> x.start(); while (x.state != Thread.State.BLOCKED && x.state != Thread.State.TERMINATED) Thread.onSpinWait() } }
        c.limpiaLlaves(p, h()); crea!!.join(); assertEquals(BuscaPide.NUEVA, como)
        assertEquals("sk", c.llaves(rid(1)), "la que se creaba a la vez conserva las suyas"); assertNull(c.llaves(rid(9)), "de nadie: fuera")
        d.cerrado = true; assertFailsWith<java.io.IOException> { c.limpiaLlaves(p, h()) }; d.cerrado = false; assertEquals("sk", c.llaves(rid(1)))
    }
    @Test fun `C4 sin poder guardar las llaves no hay busqueda ni gasta`() {
        val d = D(); val c = BuscaCaja(d); val p = BuscaPide({ c.lee(BuscaCaja.PIDE) }, { c.guarda(BuscaCaja.PIDE, it) }); d.lleno = true
        assertEquals(BuscaPide.NO_PUDO, p.busca("correo", base, h(), rid(1)) { c.ponLlaves(it, "sk") }.como); d.lleno = false
        assertEquals(BuscaPide.NUEVA, p.busca("correo", base, h(T0 + 5_000), rid(2)) { c.ponLlaves(it, "sk") }.como)
    }
    @Test fun `C5 al borrar la cuenta, una busqueda a medio crear ya no escribe nada`() {
        val d = D(); val c = BuscaCaja(d); val p = BuscaPide({ c.lee(BuscaCaja.PIDE) }, { c.guarda(BuscaCaja.PIDE, it) }); c.pon("ab", "x")
        val r = p.busca("correo", base, h(), rid(1)) { c.olvida(); d.f.clear(); c.ponLlaves(it, "sk") }.como
        assertEquals(BuscaPide.NO_PUDO, r); assertFalse(c.pon("cd", "x")); assertFalse(c.guarda(BuscaCaja.CONTESTA, "x")); assertTrue(d.f.isEmpty(), d.f.keys.toString())
        assertFailsWith<java.io.IOException> { c.lee(BuscaCaja.PIDE) }; assertEquals("", BuscaCaja(d).lee(BuscaCaja.PIDE), "la cuenta siguiente empieza limpia")
    }
    @Test fun `C11 el secreto se crea una vez, y sin poder guardarlo o leerlo no hay`() {
        val d = D(); val c = BuscaCaja(d); var n = 0; val azar = { k: Int -> n++; ByteArray(k) { n.toByte() } }
        d.lleno = true; assertFailsWith<java.io.IOException> { c.secreto(azar) }; d.lleno = false; val s = c.secreto(azar)
        assertEquals(32, s.size); assertContentEquals(s, c.secreto(azar)); assertContentEquals(s, BuscaCaja(d).secreto(azar))
        d.cerrado = true; assertFailsWith<java.io.IOException> { BuscaCaja(d).secreto(azar) }; d.cerrado = false; assertContentEquals(s, BuscaCaja(d).secreto(azar))
    }
    @Test fun `C6 se escucha hoy y los 7 dias de antes, cada dia con la base de su mes`() {
        val dia1 = java.time.LocalDate.parse("2027-02-03").toEpochDay() * 86_400_000L; val pedidas = ArrayList<String>()
        val x = BuscaEscucha.etiquetas(dia1 + 5, listOf("correo")) { _, d -> pedidas.add(d); ByteArray(32) { d.substring(5, 7).toInt().toByte() } }; val l = x.oye
        assertEquals(listOf("2027-02-03", "2027-02-02", "2027-02-01", "2027-01-31", "2027-01-30", "2027-01-29", "2027-01-28", "2027-01-27"), l.map { it.dia }); assertEquals(l.map { it.dia }, pedidas)
        assertTrue(l.all { it.clase == "correo" }, "la apagada no se escucha"); assertTrue(x.faltan.isEmpty()); assertEquals(8, l.map { it.pub }.toSet().size)
        assertEquals(Secp256k1.hex(BuscaFormato.etiqueta("correo", ByteArray(32) { 1 }, "2027-01-31").second), l[3].pub)
        assertEquals(86_400_000L - 5 + 1, BuscaEscucha.cambiaEn(dia1 + 5)); assertEquals(l[2], BuscaEscucha.de(l, l[2].pub.uppercase())); assertNull(BuscaEscucha.de(l, "00"))
    }
    @Test fun `C7 lo que falta de una clase se dice, y la otra se sigue escuchando`() {
        val x = BuscaEscucha.etiquetas(T0, listOf("correo", "numero")) { c, _ -> if (c == "correo") throw java.io.IOException("sin llave") else base }
        assertEquals(8, x.oye.size); assertTrue(x.oye.all { it.clase == "numero" }); assertEquals(listOf("correo"), x.faltan)
        val hoy = BuscaPide.utc(T0); val y = BuscaEscucha.etiquetas(T0, listOf("correo")) { _, d -> if (d == hoy) null else base }
        assertEquals(7, y.oye.size, "la base del mes nuevo aún no está"); assertEquals(listOf("correo"), y.faltan)
    }
}
