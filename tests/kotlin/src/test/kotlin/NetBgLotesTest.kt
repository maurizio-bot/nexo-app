package com.nexo.ble

import kotlin.test.*

// F-85: pasado un límite de identificación, el relé no recibe todas mis etiquetas de golpe (volvía a limitar y la pausa se doblaba sin salir nunca)
class NetBgLotesTest {
    private val pubs = (1..20).map { "p$it" }
    private fun firma(r: NetBgRele, now: Long, ok: Boolean = true): List<String> = r.porFirmar(pubs, now).also { l -> l.forEach { r.firmada(it, "e$it-$now", now) }; if (ok) l.forEach { r.authContesta("e$it-$now", true) } }

    @Test fun sinLimiteTodasDeUnaVez() {
        val r = NetBgRele("wss://a"); r.conecta(0L); r.nuevoReto("x"); assertEquals(20, firma(r, 1_000L).size); assertFalse(r.porLotes); assertTrue(r.sePide("p1"))
    }

    @Test fun trasUnLimitePocoAPoco() {
        val r = NetBgRele("wss://a"); r.conecta(0L); r.nuevoReto("x"); val l = firma(r, 1_000L, false)
        assertTrue(r.authLimita("rate-limited: too many auth attempts", 1_100L, "e${l[0]}-1000")); l.drop(1).forEach { r.authLimita("rate-limited: too many auth attempts", 1_200L, "e$it-1000") }
        assertTrue(firma(r, 5_000L).isEmpty(), "en pausa"); var t = r.authHasta(5_000L) + 1
        assertEquals(8, firma(r, t).size); assertTrue(r.porLotes); assertTrue(r.sePide("p1")); assertFalse(r.sePide("p20"), "solo lo aceptado")
        assertTrue(firma(r, t + 5_000L).isEmpty()); assertTrue(r.porLotes, "sigue pendiente")
        t += NetBgRele.LOTE_MS; assertEquals(8, firma(r, t).size); t += NetBgRele.LOTE_MS; assertEquals(4, firma(r, t).size); assertFalse(r.porLotes); assertTrue(r.sePide("p20"))
        r.conecta(0L); r.nuevoReto("y"); assertEquals(8, firma(r, t + 60_000L).size, "en una conexión nueva, también")
        r.conecta(0L); r.nuevoReto("z"); assertEquals(20, firma(r, t + 3_600_000L).size, "olvidado el límite, como siempre")
    }

    @Test fun conCadaLimiteMenos() {
        val p = RelayPolicy.Pause("rate", 1, 0L, 100L); assertEquals(listOf(8, 4, 2, 2), listOf(1, 2, 3, 9).map { NetBgRele.lote(p.copy(n = it), 200L) }); assertEquals(0, NetBgRele.lote(null, 0L))
    }
}
