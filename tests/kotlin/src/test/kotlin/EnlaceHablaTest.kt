package com.nexo.ble

import kotlin.test.Test
import kotlin.test.assertEquals

class EnlaceHablaTest {
    @Test fun oyeYNoContesta() {
        val a = "aa0000000001"
        EnlaceHabla.salio(a, "{\"v\":1,\"type\":\"chat\"}", 1_000)
        EnlaceHabla.oido(a, 15_000); EnlaceHabla.pregunta(a, 15_000)
        EnlaceHabla.oido(a, 21_000); EnlaceHabla.pregunta(a, 21_000)
        assertEquals(mapOf("oidoS" to 6L, "salioS" to 26L, "debeS" to 12L), EnlaceHabla.alCaer(a, 27_000))
        assertEquals(emptyMap(), EnlaceHabla.alCaer(a, 28_000)) // el enlace siguiente empieza de cero
    }

    @Test fun contestadaNoDebeNada() {
        val b = "bb0000000002"
        EnlaceHabla.oido(b, 5_000); EnlaceHabla.pregunta(b, 5_000)
        EnlaceHabla.salio(b, "{\"v\":1,\"type\":\"lp\",\"id\":\"1\"}", 5_100) // una pregunta mía no es la respuesta
        assertEquals(1L, EnlaceHabla.alCaer(b, 6_500)["debeS"])
        EnlaceHabla.pregunta(b, 7_000); EnlaceHabla.salio(b, LinkLp.build("00000001", "", "", true) { _, _ -> null }.replace("\"lp\"", "\"lpa\""), 7_100)
        assertEquals(mapOf("salioS" to 1L), EnlaceHabla.alCaer(b, 8_200))
    }
}
