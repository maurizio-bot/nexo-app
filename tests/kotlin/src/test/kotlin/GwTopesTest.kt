package com.nexo.ble

import kotlin.test.*

/** F-184: la cuenta única de lo que se presta (GwTopes): lo guardado, la hora, el día y lo que no cabe. */
class GwTopesTest {
    private var texto = ""
    private fun w() = GwTopes({ texto }, { texto = it }) // otra vez desde lo guardado: como al cerrar y abrir la app
    private val t0 = 20_003L * 86_400_000L + 3_600_000L

    @Test fun seGuardaYSeSuma() {
        w().gasta(listOf("nxa", "link|nxa"), 60, t0); w().gasta(listOf("nxa", "link|nxa"), 30, t0 + 1000)
        assertEquals(90, w().uso("nxa", t0 + 1000).d); assertEquals(90, w().uso("link|nxa", t0 + 1000).h); assertEquals(90, w().total(t0 + 1000), "en el total, una vez")
        assertTrue(w().cabe(listOf("nxa"), 10, 100, 1000, t0 + 2000)); assertFalse(w().cabe(listOf("nxa"), 11, 100, 1000, t0 + 2000))
        assertTrue(w().cabe(listOf("otro"), 100, 100, 1000, t0 + 2000)); assertFalse(w().cabe(listOf("otro", "nxa"), 11, 100, 1000, t0 + 2000))
    }
    @Test fun laHoraYElDiaVuelvenAEmpezar() {
        w().gasta(listOf("nxa"), 100, t0); val otra = t0 + 3_600_000L
        assertEquals(0, w().uso("nxa", otra).h); assertEquals(100, w().uso("nxa", otra).d); assertFalse(w().cabe(listOf("nxa"), 1, 100, 100, otra), "el día sigue")
        val manana = 20_004L * 86_400_000L
        assertEquals(0, w().uso("nxa", manana).d); assertEquals(0, w().total(manana)); assertTrue(w().cabe(listOf("nxa"), 100, 100, 100, manana + 3_600_000L))
    }
    @Test fun laHoraCruzaLaMedianoche() {
        val tarde = 20_004L * 86_400_000L - 60_000L; w().gasta(listOf("nxa"), 100, tarde)
        assertEquals(100, w().uso("nxa", tarde + 120_000L).h); assertEquals(0, w().uso("nxa", tarde + 120_000L).d)
    }
    @Test fun elTotalEsCuatroVecesLoDeUno() {
        for (i in 0 until 4) w().gasta(listOf("nx$i"), 1000, t0)
        assertFalse(w().cabe(listOf("nuevo"), 1, 5000, 1000, t0)); assertTrue(w().cabe(listOf("nuevo"), 1, 5000, 1001, t0))
    }
    @Test fun nadaNoGuardaYLoRotoEmpiezaDeCero() {
        w().gasta(listOf("nxa"), 0, t0); assertEquals("", texto)
        for (x in listOf("{", "null", "[]", "{\"dia\":20003,\"t\":-5,\"q\":[1,[\"x\"],[\"y\",\"z\",-3,-4]]}")) { texto = x; assertEquals(0, w().total(t0), x); assertTrue(w().cabe(listOf("x", "y"), 5, 5, 5, t0), x) }
    }
    @Test fun noCreceSinFin() {
        for (i in 0 until GwTopes.GENTE_MAX + 5) w().gasta(listOf("nx$i"), 1, t0)
        assertEquals(0, w().uso("nx0", t0).d); assertEquals(1, w().uso("nx${GwTopes.GENTE_MAX + 4}", t0).d); assertEquals(GwTopes.GENTE_MAX + 5L, w().total(t0))
    }
    @Test fun elNombreDelEnlaceEsElDeLaApp() {
        assertEquals("link|nxaaaaaaaa", GwTopes.enlace("nxaaaaaaaa", "AA:BB")); assertEquals("link|mac:aabb", GwTopes.enlace(null, "AA:BB")); assertEquals("link|nxaaaaaaaa", GwTopes.enlace(null, "lan:nxaaaaaaaa"), "por Wi-Fi local")
    }
}
