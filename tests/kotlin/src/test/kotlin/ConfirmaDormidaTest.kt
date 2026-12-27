package com.nexo.ble

import org.junit.Assert.*
import org.junit.Test

/** F-217: las cuentas de lo que hizo la parte nativa con la app dormida: por contacto, sin crecer. */
class ConfirmaDormidaTest {
    @Test fun cuentaPorContactoYNoCrece() {
        val a = "nx00000001"
        repeat(3) { ConfirmaDormida.nota(a, ConfirmaDormida.Que.VISTO) }; ConfirmaDormida.nota(a.uppercase(), ConfirmaDormida.Que.SELLO); ConfirmaDormida.nota("", ConfirmaDormida.Que.VUELVE)
        assertEquals("confirmados 3, sin su sello 1", ConfirmaDormida.resumen()[a])
        for (i in 100..199) ConfirmaDormida.nota("nx00000$i", ConfirmaDormida.Que.VUELVE)
        assertEquals(40, ConfirmaDormida.resumen().size)
    }
    @Test fun loQueQuedaParaLaAppSeCuenta() {
        var viva: (() -> Unit)? = null; val l = ArrayList<String>()
        val d = TrozosDormida(pregunta = { viva = it }, luego = { _, _ -> }, atiende = { }, log = {}, now = { 0L }, deLaApp = { l.add(it.json) })
        d.llega(TrozosDormida.Trozo("aa", "x", BgInbox.Info(BgInbox.Kind.MESSAGE, "nx12345678", "m1", true, "text"), true, entero = true)); viva!!()
        assertEquals(listOf("x"), l)
    }
    // F-217: que la app conteste no dice que lo confirmara. Lo que lo dice es que el otro lo vuelva a mandar pasado un rato
    @Test fun loDejadoALaAppQueVuelveALlegarSeCuenta_yLoNormalNo() {
        val a = "nx00000002"; fun hay() = ConfirmaDormida.resumen()[a]
        ConfirmaDormida.copia(a, "m1", 0L); ConfirmaDormida.deja(a, "m1", 100L); assertNull(hay())       // la primera, y no vuelve: nada que contar
        ConfirmaDormida.copia(a, "m1", 1_200L); assertNull(hay())                                        // aún puede estar contestando
        ConfirmaDormida.deja(a, "m1", 1_300L); ConfirmaDormida.copia(a, "m1", 3_100L)                    // vale la hora de la primera vez
        assertEquals("se los dejé a la app y volvieron a llegar 1", hay())
        ConfirmaDormida.copia(a, "m2", 9_000L); ConfirmaDormida.copia("nx00000003", "m1", 9_000L)
        assertEquals("se los dejé a la app y volvieron a llegar 1", hay()); assertNull(ConfirmaDormida.resumen()["nx00000003"])
    }
}
