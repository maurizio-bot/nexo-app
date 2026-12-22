import com.nexo.ble.BigSpool
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetOutbox
import kotlin.test.*

/** F-36: archivos de más de 1 MB en la bandeja de salida: los trozos por tandas al disco y de ahí, de uno en uno, a los relés. */
class BigSpoolTest {
    private val A = "nxaaaaaaaa"
    private fun hid(f: Int, i: Int) = String.format("%064x", f * 1000 + i + 1)
    private fun ev(f: Int, i: Int) = """{"id":"${hid(f, i)}","pubkey":"${"b".repeat(64)}","created_at":1700000000,"kind":1064,"tags":[["expiration","1700600000"]],"content":"${"QUJD".repeat(50)}","sig":"${"c".repeat(128)}"}"""
    private class Mem : BigSpool.Disk {
        val m = LinkedHashMap<String, String>()
        override fun write(name: String, text: String) { m[name] = text }
        override fun read(name: String) = m[name]
        override fun delete(name: String) { m.remove(name) }
        override fun names(prefix: String) = m.keys.filter { it.startsWith(prefix) }
    }
    private fun give(s: BigSpool, id: String, f: Int, n: Int, t: Long = 1_000L, busy: Set<String> = emptySet()) =
        (0 until n step 8).all { i -> s.put(id, i, n, (i until minOf(i + 8, n)).map { ev(f, it) }, busy, t) }
    private fun big(o: NetOutbox, id: String, f: Int, n: Int, up: List<Int> = emptyList()) = NetOutbox.Item(id, A, "{\"x\":1}", 1_000L).also {
        val ids = (0 until n).map { i -> hid(f, i) }
        it.big = true; it.stub = n
        if (o.spool!!.complete(id, ids)) it.chunks = NetOutbox.bigOf(id, ids, up)!!
    }
    private fun box(d: Mem) = NetOutbox().also { it.spool = BigSpool(d) }

    @Test fun saleEnteroDelDiscoYElAvisoSoloAlFinal() {
        val d = Mem(); val o = box(d); var t = 10_000L
        assertTrue(give(o.spool!!, "g_uno1", 1, 61))
        o.set(listOf(big(o, "g_uno1", 1, 61, listOf(0, 1, 2))), t = t)
        assertEquals(61 to 3, o.chunkState("g_uno1"), "sigue donde iba la app")
        assertTrue(o.chunkFiles()["g_uno1"]!!.isEmpty(), "los trozos no están en memoria")
        assertTrue(o.chunksDue(t).isEmpty(), "margen para la app"); t += NetOutbox.FILE_GRACE_MS
        var sent = 0
        while (true) {
            val l = o.chunksDue(t); if (l.isEmpty()) break
            assertTrue(l.size <= 3); assertTrue(o.due(t).isEmpty())
            l.forEach { c -> assertEquals(ev(1, c.k), o.chunkEv(c)); o.chunkSent(c, t); o.chunkAccepted(c.id); sent++ }
        }
        assertEquals(58, sent); assertEquals(listOf("g_uno1"), o.due(t).map { it.id })
    }

    @Test fun conInternetMedidoOPocaBateriaEsperaYLoPequenoVaPrimero() {
        val o = box(Mem()); val t = 100_000L; var ok = false; o.bigOk = { ok }
        give(o.spool!!, "g_uno1", 1, 40)
        val foto = NetOutbox.Item("foto_1", A, "{\"x\":1}", 1_000L).also { it.chunks = NetOutbox.chunksOf(listOf(ev(2, 0)))!! }
        o.set(listOf(big(o, "g_uno1", 1, 40), foto), t = t - NetOutbox.FILE_GRACE_MS)
        assertEquals(listOf(hid(2, 0)), o.chunksDue(t).map { it.id }, "lo pequeño sí sale")
        ok = true
        assertEquals(listOf(hid(2, 0), hid(1, 0), hid(1, 1)), o.chunksDue(t).map { it.id })
    }

    @Test fun mientrasLaAppAvanzaElNativoLeCedeElArchivo() {
        val o = box(Mem()); var t = 100_000L
        give(o.spool!!, "g_uno1", 1, 30); o.set(listOf(big(o, "g_uno1", 1, 30)), t = t); t += NetOutbox.FILE_GRACE_MS
        assertTrue(o.bigUp("g_uno1", 0, hid(1, 0), t)); assertFalse(o.bigUp("g_uno1", 0, hid(1, 0), t)); assertFalse(o.bigUp("g_uno1", 99, hid(1, 99), t)); assertFalse(o.bigUp("nadie", 0, hid(1, 0), t))
        assertFalse(o.bigUp("g_uno1", 1, hid(7, 1), t), "el trozo de otro cifrado no cuenta como subido")
        assertTrue(o.chunksDue(t).isEmpty())
        (1 until 30).forEach { o.bigUp("g_uno1", it, hid(1, it), t) }
        assertTrue(o.due(t).isEmpty(), "la app acaba de terminar: el aviso es suyo")
        assertEquals(1, o.due(t + NetOutbox.FILE_GRACE_MS).size, "se durmió antes de mandarlo: lo manda el nativo")
        assertEquals((0 until 30).toList(), o.bigDone("g_uno1")); assertNull(o.bigDone("nadie"))
    }

    @Test fun muereElProcesoYSigueDondeIba() {
        val d = Mem(); val o = box(d); val t = 100_000L
        give(o.spool!!, "g_uno1", 1, 40); o.set(listOf(big(o, "g_uno1", 1, 40, listOf(5, 6))), t = t)
        val json = o.toJson(); assertFalse(json.contains("QUJD"))
        val o2 = box(d); assertEquals(1, o2.load(json, t)); assertEquals(listOf(5, 6), o2.bigDone("g_uno1"))
        assertEquals(ev(1, 0), o2.chunkEv(o2.chunksDue(t).first()))
        d.m.remove(BigSpool.file("g_uno1", 20))
        assertEquals(0, box(d).load(json, t), "falta un trozo en el disco: no se carga (lo manda la app)")
    }

    @Test fun loQueMandaLaAppNuncaSeConfiaYHayTope() {
        val d = Mem(); val s = BigSpool(d)
        assertFalse(s.put("g_uno1", 0, 4, listOf("{}"), emptySet(), 1_000L)); assertFalse(s.put("../x", 0, 1, listOf(ev(1, 0)), emptySet(), 1_000L))
        assertFalse(s.put("g_uno1", 3, 4, listOf(ev(1, 0), ev(1, 1)), emptySet(), 1_000L), "se sale")
        assertFalse(s.put("g_uno1", 0, NetOutbox.MAX_CHUNKS_BIG + 1, listOf(ev(1, 0)), emptySet(), 1_000L)); assertTrue(d.m.isEmpty())
        assertTrue(give(s, "g_uno1", 1, 30)); assertTrue(give(s, "g_dos2", 2, 30)); assertFalse(give(s, "g_tres3", 3, 30), "dos a la vez")
        assertFalse(give(s, "g_uno1", 1, 30, busy = setOf("g_uno1")), "a cargo de la bandeja: sus trozos no se tocan")
        assertTrue(give(s, "g_tres3", 3, 30, 1_000L + BigSpool.HALF_MS + 1), "una entrega abandonada deja sitio")
        assertNull(s.read("g_uno1", 0, hid(9, 9)), "no es el que se espera")
        assertTrue(d.m.keys.all { NetBgSaved.isFile(it) && it.startsWith(NetBgSaved.BLOB_PREFIX) }, "se borra con la cuenta y no viaja a otro teléfono")
        s.delete("g_uno1"); assertFalse(d.m.keys.any { it.startsWith(BigSpool.prefix("g_uno1")) }); assertTrue(s.complete("g_dos2", (0 until 30).map { hid(2, it) }))
        assertNull(NetOutbox.bigOf("g", listOf(hid(1, 1), hid(1, 1)))); assertNull(NetOutbox.bigOf("g", listOf("zz")))
    }

    @Test fun despiertoConTope() {
        val s = BigSpool(Mem()); val t = 10_000_000L
        assertTrue(s.awake(t)); assertTrue(s.awake(t + BigSpool.AWAKE_MS - 1)); assertFalse(s.awake(t + BigSpool.AWAKE_MS)); assertTrue(s.awake(t + BigSpool.AWAKE_EVERY_MS))
    }

    @Test fun retirarUnoQueAunSeEstaEntregandoBorraSusTrozosYDejaSitio() {
        val d = Mem(); val bg = com.nexo.ble.NetBg({ _, _, _, _, _, _ -> }); bg.outbox.spool = BigSpool(d)
        give(bg.outbox.spool!!, "g_uno1", 1, 30); give(bg.outbox.spool!!, "g_dos2", 2, 30)
        bg.outboxDrop("g_uno1")
        assertTrue(d.names(BigSpool.prefix("g_uno1")).isEmpty()); assertTrue(give(bg.outbox.spool!!, "g_tres3", 3, 30))
    }

    @Test fun laAppAbreEnUnProcesoNuevoYSigueDondeIba() {
        val d = Mem(); val o = box(d); val t = System.currentTimeMillis(); val me = "nxbbbbbbbb"
        give(o.spool!!, "g_uno1", 1, 40); o.set(listOf(NetOutbox.Item("g_uno1", A, "{\"x\":1}", t).also { it.big = true; it.chunks = NetOutbox.bigOf("g_uno1", (0 until 40).map { i -> hid(1, i) }, listOf(5, 6))!! }), t = t)
        val s = NetBgSaved.Saved(NetBgSaved.Config(me, emptyList(), 0L, emptyList()), emptyMap(), o.toJson())
        fun nuevo() = com.nexo.ble.NetBg({ _, _, _, _, _, _ -> }).also { it.outbox.spool = BigSpool(d) }
        assertEquals(0, NetBgSaved.adopt(nuevo(), s, "nxcccccccc"), "de otra cuenta: no")
        val bg = nuevo(); assertEquals(1, NetBgSaved.adopt(bg, s, me)); assertEquals(listOf(5, 6), bg.outbox.bigDone("g_uno1"))
        assertEquals(0, NetBgSaved.adopt(bg, s, me), "ya hay bandeja: no se pisa")
    }
}
