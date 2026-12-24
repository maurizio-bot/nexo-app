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

    // F-152: cuándo toca otra vez la etiqueta de ayer en un relé
    @Test fun loDeAyerUnaVezPorHora() {
        val dia = 20_000 * 86_400_000L; val h = 3_600_000L
        assertTrue(NetBgRele.vence(0L, dia + 5 * h), "nunca oída"); assertFalse(NetBgRele.vence(dia + 5 * h - 60_000, dia + 5 * h)); assertTrue(NetBgRele.vence(dia + 4 * h, dia + 5 * h), "hace 1 h")
        assertTrue(NetBgRele.vence(dia - 60_000, dia + 120_000), "oída solo antes del cambio de día: faltaría lo del final")
        assertTrue(NetBgRele.vence(dia + 6 * h, dia + 5 * h), "el reloj volvió atrás")
        val r = NetBgRele("wss://a"); r.conecta(0L); assertFalse(r.sobra("a", dia + 5 * h)); r.pidio(listOf("a")); assertTrue(r.tocaAyer(listOf("a", "b"), setOf("a", "b"))); assertFalse(r.tocaAyer(listOf("a", "c"), setOf("a", "b")))
        assertNull(r.desdeAyer(listOf("a"), setOf("a")), "la primera vez, con lo demás")
    }

    // F-152 (lectura en frío): lo que se pidió ANTES de que el relé aceptara la etiqueta, o en una suscripción que cerró, no cuenta como oído
    @Test fun loPedidoSinIdentificarNoCuentaComoOido() {
        val ay = setOf("t"); val r = NetBgRele("wss://a"); r.ws = WsClient("wss://a", {}, {})
        r.conecta(0L); r.ws = WsClient("wss://a", {}, {}); r.pidio(listOf("t")); r.eose(); r.oye(); assertNotNull(r.desdeAyerDeOtra(ay), "sin reto, en vivo: oída")
        r.conecta(0L); r.nuevoReto("x"); r.pidio(listOf("t")); r.eose(); r.firmada("t", "e", 0L); r.authContesta("e", true)
        assertNotNull(r.desdeAyer(listOf("t"), ay), "contestó vacío sin decir que faltaba identificarse: se vuelve a pedir desde lo oído")
        r.pidio(listOf("t")); r.eose(); assertNull(r.desdeAyer(listOf("t"), ay), "ya aceptada al pedirla")
        r.pidio(listOf("t")); r.cerro(); assertNotNull(r.desdeAyer(listOf("t"), ay), "cerrada"); r.pidio(listOf("t")); r.eose(); assertNull(r.desdeAyer(listOf("t"), ay), "el cierre no deja un EOSE pendiente")
    }
    private fun NetBgRele.desdeAyerDeOtra(ay: Set<String>): Pair<List<String>, Long>? { conecta(0L); return desdeAyer(ay.toList(), ay) }
}
