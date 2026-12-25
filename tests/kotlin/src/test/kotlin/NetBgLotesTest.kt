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

    // F-170: una clave por conexión (nos.lol, nostr.mom)
    @Test fun relesDeUnaClavePorConexion() {
        val r = NetBgRele("wss://a"); r.conecta(0L); r.nuevoReto("x"); val l = firma(r, 1_000L, false); assertEquals(20, l.size)
        r.authContesta("e${l[0]}-1000", true); l.subList(1, 10).forEach { r.authContesta("e$it-1000", false, "auth failed: already authenticated as different pubkey") }
        val lim = "rate-limited: too many auth attempts"; var pide = false
        l.drop(10).forEach { assertFalse(r.authLimita(lim, 1_200L, "e$it-1000")); if (r.authContesta("e$it-1000", false, lim)) pide = true }
        assertTrue(pide, "al final se le pide lo mío"); assertEquals(0L, r.authHasta(1_300L)); assertFalse(r.porLotes); assertTrue(r.sePide("p20")); assertTrue(firma(r, 60_000L).isEmpty())
        r.conecta(0L); r.nuevoReto("y"); val dos = r.porFirmar(pubs, 71_000L); assertEquals(2, dos.size, "una y la sonda"); dos.forEach { r.firmada(it, "z$it", 71_000L) }
        r.authContesta("z${dos[0]}", true); r.authContesta("z${dos[1]}", false, "auth failed: already authenticated as different pubkey"); assertTrue(r.porFirmar(pubs, 72_000L).isEmpty(), "y ninguna más")
        r.conecta(0L); r.nuevoReto("w"); val otra = r.porFirmar(pubs, 80_000L); assertEquals(2, otra.size); otra.forEach { r.firmada(it, "w$it", 80_000L); r.authContesta("w$it", true) }
        assertEquals(18, r.porFirmar(pubs, 81_000L).size, "ya acepta varias: como los demás"); assertTrue(r.repide)
    }

    // F-170: un segundo reto en la misma conexión: valen otra vez las mismas dos claves (firmar otras mezclaba más etiquetas en ese relé) y lo que
    // conteste al reto de antes ya no cuenta, ni parece la respuesta a algo que publiqué
    @Test fun conOtroRetoLasMismasDos() {
        val r = NetBgRele("wss://a"); r.esUna(); r.conecta(0L); r.nuevoReto("x"); val a = r.porFirmar(pubs, 1_000L); a.forEach { r.firmada(it, "x$it", 1_000L) }
        r.nuevoReto("y"); assertEquals(a, r.porFirmar(pubs, 2_000L)); a.forEach { r.firmada(it, "y$it", 2_000L) }
        assertFalse(r.authContesta("x${a[0]}", true)); assertFalse(r.authed); assertTrue(r.esAuth("x${a[0]}"))
        r.authContesta("y${a[0]}", true); assertTrue(r.authContesta("y${a[1]}", false, "auth failed: already authenticated as different pubkey"))
    }

    // F-170: al saber que el límite era de aquella conexión, tampoco se espera para abrir otra; la espera por no poder conectar sí se queda
    @Test fun alSaberloSeReabreYa() {
        val r = NetBgRele("wss://a"); r.conecta(0L); assertTrue(r.authLimita("rate-limited: too many auth attempts", 1_000L)); r.retryAt = maxOf(5_000L, r.authHasta(1_000L)); r.esUna(); assertEquals(0L, r.retryAt)
        val b = NetBgRele("wss://b"); b.conecta(0L); b.retryAt = 7_000L; b.esUna(); assertEquals(7_000L, b.retryAt)
    }

    // F-170: aceptó alguna y aun así cierra la petición (la quiere de todas): una vez más solo con las aceptadas y, si no, a esperar. Antes, sordo
    // hasta que se cayera. El motivo que escriba el relé no alarga la pausa
    @Test fun siCierraTrasIdentificarmeSeVuelveAPedir() {
        for (una in listOf(true, false)) {
            val r = NetBgRele("wss://a"); if (una) r.esUna(); r.conecta(0L); r.nuevoReto("x"); assertNull(r.cerro("auth-required: identifícate"), "aún sin identificar: al aceptar se pide")
            val dos = r.porFirmar(pubs, 1_000L); dos.forEach { r.firmada(it, "z$it", 1_000L) }; r.authContesta("z${dos[0]}", true); assertNull(r.cerro("auth-required: x"), "faltan por contestar")
            dos.drop(1).forEach { r.authContesta("z$it", false, if (una) "auth failed: already authenticated as different pubkey" else "restricted") }
            assertTrue(r.sePide(dos[1])); val m = r.cerro("auth-required: paid members, others banned"); assertNotNull(m); assertTrue(r.soloAceptadas); assertTrue(r.sePide(dos[0])); assertFalse(r.sePide(dos[1]))
            assertTrue(r.authLimita(m, 2_000L)); assertTrue(r.authHasta(2_000L) - 2_000L in 1L..60_000L, "sin insistir ni pasarse")
            assertNull(r.cerro("error: apagando"), "otro motivo no es de identificarse")
            r.nuevoReto("otro"); assertFalse(r.authed); assertFalse(r.soloAceptadas); assertNull(r.cerro("auth-required: identifícate"), "reto nuevo: aún sin identificar")
        }
        val n = NetBgRele("wss://b"); n.conecta(0L); assertNotNull(n.cerro("rate-limited: too many auth attempts"))
    }

    // F-152: con más de 40 etiquetas, la segunda tanda no es «etiquetas nuevas» (medida)
    @Test fun laSegundaTandaEsPorTandas() {
        val muchas = (1..45).map { "q$it" }; val r = NetBgRele("wss://a"); r.conecta(0L); r.nuevoReto("x"); assertFalse(r.porTandas(101_000L)); val l = r.porFirmar(muchas, 101_000L); assertEquals(40, l.size); l.forEach { r.firmada(it, "e$it", 101_000L) }
        assertTrue(r.porTandas(110_000L)); assertEquals(5, r.porFirmar(muchas, 110_000L).size); assertFalse(r.porTandas(1101_000L))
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
