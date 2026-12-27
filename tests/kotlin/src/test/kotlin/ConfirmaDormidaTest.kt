package com.nexo.ble

import org.junit.Assert.*
import org.junit.Test

/** F-217: las cuentas de lo que hizo la parte nativa con la app dormida: por contacto, sin crecer. */
class ConfirmaDormidaTest {
    @Test fun cuentaPorContactoYNoCrece() {
        val a = "nx00000001"
        repeat(3) { ConfirmaDormida.nota(a, ConfirmaDormida.Que.VISTO) }; ConfirmaDormida.nota(a.uppercase(), ConfirmaDormida.Que.SELLO); ConfirmaDormida.nota("", ConfirmaDormida.Que.APP)
        assertEquals("confirmados 3, sin su sello 1", ConfirmaDormida.resumen()[a])
        for (i in 100..199) ConfirmaDormida.nota("nx00000$i", ConfirmaDormida.Que.APP)
        assertEquals(40, ConfirmaDormida.resumen().size)
    }
    @Test fun loQueQuedaParaLaAppSeCuenta() {
        var viva: (() -> Unit)? = null; val l = ArrayList<String>()
        val d = TrozosDormida(pregunta = { viva = it }, luego = { _, _ -> }, atiende = { }, log = {}, now = { 0L }, deLaApp = { l.add(it.json) })
        d.llega(TrozosDormida.Trozo("aa", "x", BgInbox.Info(BgInbox.Kind.MESSAGE, "nx12345678", "m1", true, "text"), true, entero = true)); viva!!()
        assertEquals(listOf("x"), l)
    }
}
