package com.nexo.ble

import kotlin.test.Test
import kotlin.test.assertEquals

// Qué huellas valen para confirmar: solo las que ya estaban, contadas con el reloj de encendido.
class FenixHuellaTest {
    private val dia = 24L * 60 * 60 * 1000
    private class Testigo : HuellaTestigo {
        var hayLlave = false; var valida = false; var creadas = 0; var rota = false
        override fun existe() = hayLlave
        override fun sirve(): Boolean { if (rota) throw IllegalStateException("Keystore ocupado"); return valida }
        override fun crear() { hayLlave = true; valida = true; creadas++ }
        override fun borrar() { hayLlave = false; valida = false }
        fun otraHuella() { valida = false } // lo que hace Android al registrar otra
    }
    private class Telefono { val k = Testigo(); var c: HuellaCuenta? = null; var hay = true
        fun mira(encendido: Int, ahora: Long) = huellaRevisa(hay, k, c, encendido, ahora) { c = it } }

    @Test fun reciénPuestaEsperaYALosTresDiasVale() {
        val t = Telefono()
        assertEquals(HuellaEstado.ESPERA, t.mira(1, 1000))
        assertEquals(HuellaEstado.ESPERA, t.mira(1, 1000 + 3 * dia - 1))
        assertEquals(HuellaEstado.LISTA, t.mira(1, 1000 + 3 * dia))
        assertEquals(1, t.k.creadas)
    }
    @Test fun registrarOtraHuellaVuelveAEmpezar() {
        val t = Telefono(); t.mira(1, 0); assertEquals(HuellaEstado.LISTA, t.mira(1, 10 * dia))
        t.k.otraHuella()
        assertEquals(HuellaEstado.ESPERA, t.mira(1, 10 * dia + 1)); assertEquals(2, t.k.creadas)
        assertEquals(HuellaEstado.ESPERA, t.mira(1, 12 * dia)); assertEquals(HuellaEstado.LISTA, t.mira(1, 13 * dia + 1))
    }
    @Test fun sinHuellasNoValeYPonerlaDespuesEspera() {
        val t = Telefono(); t.hay = false
        assertEquals(HuellaEstado.SIN, t.mira(1, 9 * dia)); assertEquals(0, t.k.creadas)
        t.hay = true; assertEquals(HuellaEstado.ESPERA, t.mira(1, 9 * dia + 1))
    }
    @Test fun unReinicioNoRegalaTiempoNiPierdeElContado() {
        val t = Telefono(); t.mira(1, 0); t.mira(1, 2 * dia)
        assertEquals(HuellaEstado.ESPERA, t.mira(2, 9 * dia)) // otro encendido: ese tramo no se cuenta
        assertEquals(2 * dia, t.c!!.lleva)
        assertEquals(HuellaEstado.LISTA, t.mira(2, 10 * dia))
        assertEquals(HuellaEstado.LISTA, t.mira(3, 5)) // lo ya contado no se pierde
    }
    @Test fun siNoSePuedeSaberNoValeYNoSeTiraNada() {
        val t = Telefono(); t.mira(1, 0); t.mira(1, 4 * dia); val antes = t.c
        t.k.rota = true; assertEquals(HuellaEstado.FALLA, t.mira(1, 5 * dia)); assertEquals(antes, t.c); assertEquals(1, t.k.creadas)
        t.k.rota = false; assertEquals(HuellaEstado.LISTA, t.mira(1, 5 * dia))
    }
    @Test fun laCuentaSinSuLlaveNoSirveNiAlReves() {
        val t = Telefono(); t.mira(1, 0); t.mira(1, 9 * dia); t.k.borrar()
        assertEquals(HuellaEstado.ESPERA, t.mira(1, 9 * dia + 1))
        val u = Telefono(); u.k.crear(); assertEquals(HuellaEstado.ESPERA, u.mira(1, 9 * dia))
    }
    // Pasar la cuenta: quitar la huella para que baste el PIN espera lo mismo que poner otra
    @Test fun quitarLaHuellaTambienEspera() {
        var sin: HuellaCuenta? = null; val habia = HuellaCuenta(1, 0, 9 * dia)
        fun mira(e: Int, t: Long, previa: HuellaCuenta? = habia) = huellaFalta(previa, sin, e, t) { sin = it }
        assertEquals(HuellaEstado.SIN, mira(1, 100, null)); assertEquals(null, sin) // aquí nunca hubo
        assertEquals(HuellaEstado.QUITADA, mira(1, 1000)); assertEquals(HuellaEstado.QUITADA, mira(1, 1000 + 3 * dia - 1))
        assertEquals(HuellaEstado.QUITADA, mira(2, 9 * dia)) // con un reinicio en medio ese tramo no cuenta
        assertEquals(HuellaEstado.SIN, mira(2, 9 * dia + 1))
        assertEquals(HuellaEstado.FALLA, huellaFalta(habia, sin, 2, 9 * dia) { throw IllegalStateException("disco") })
    }
    @Test fun elPermisoValeUnaVezYCincoMinutos() {
        val p = PermisoUnaVez(); assertEquals(false, p.gasta(5))
        p.da(1000); assertEquals(true, p.gasta(1000 + PERMISO_MS)); assertEquals(false, p.gasta(1001))
        p.da(1000); assertEquals(false, p.gasta(1001 + PERMISO_MS)); assertEquals(false, p.gasta(1001))
        p.da(9000); assertEquals(false, p.gasta(10)) // otro encendido
    }
}
