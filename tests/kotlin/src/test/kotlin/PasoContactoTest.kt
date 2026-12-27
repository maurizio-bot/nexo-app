package com.nexo.ble

import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

// F-224: pasar la cuenta sin huella. Con el bloqueo de pantalla solo no basta: confirma un contacto de confianza, a esta petición y a este código.
class PasoContactoTest {
    private val dia = 24L * 60 * 60 * 1000
    private val yo = "nxaaaa1111"; private val luis = "nxbbbb2222"; private val eva = "nxcccc3333"
    private val cod = PasoContacto.codigo("192.168.1.9", 4000, "movex", "t".repeat(32), "k".repeat(64))
    private class Tel { val par: KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        private fun fijo(v: java.math.BigInteger) = v.toByteArray().let { b -> if (b.size > 32) b.copyOfRange(b.size - 32, b.size) else ByteArray(32 - b.size) + b }
        val pub: String = (par.public as ECPublicKey).w.let { Base64.getEncoder().encodeToString(byteArrayOf(4) + fijo(it.affineX) + fijo(it.affineY)) }
        fun firma(x: String): String = Base64.getEncoder().encodeToString(vkDer(Signature.getInstance("SHA256withECDSA").run { initSign(par.private); update(x.toByteArray()); sign() }))
        private fun vkDer(der: ByteArray): ByteArray { var i = 2; fun e(): ByteArray { val n = der[i + 1].toInt(); val v = java.math.BigInteger(1, der.copyOfRange(i + 2, i + 2 + n)); i += 2 + n; return fijo(v) }; return e() + e() }
    }
    private val kLuis = Tel(); private val kEva = Tel(); private var num = 0
    private fun paso() = PasoContacto { "%032x".format(++num) }
    private fun lleva(k: Tel, ms: Long = 3 * dia) = ContactoCuenta(k.pub, HuellaCuenta(1, 0, ms))
    private fun si(k: Tel, n: String, g: String = luis, c: String = cod, ts: Long = 7) = k.firma(pasoTexto(yo, g, n, PasoContacto.huellaDe(c), ts))

    @Test fun conSuConfirmacionPasaUnaVez() {
        val p = paso(); p.pinBien(0); val n = assertNotNull(p.pide(yo, luis, lleva(kLuis), cod, 10))
        assertFalse(p.gasta(cod, 11)); // pedir no es tener permiso (y gastar en falso no estropea la petición)
        assertTrue(p.confirma(n, 7, si(kLuis, n), 20)); assertTrue(p.gasta(cod, 30)); assertFalse(p.gasta(cod, 31))
    }
    @Test fun elPinSoloNoBasta() { val p = paso(); p.pinBien(0); assertFalse(p.gasta(cod, 1)); p.pide(yo, luis, lleva(kLuis), cod, 2); assertFalse(p.gasta(cod, 3)) }
    @Test fun sinElPinNiSePide() { val p = paso(); assertNull(p.pide(yo, luis, lleva(kLuis), cod, 1)); p.pinBien(0); assertNull(p.pide(yo, luis, lleva(kLuis), cod, CONTACTO_MS + 1)) }
    @Test fun quienNoEsDeConfianzaNo() {
        val p = paso(); p.pinBien(0)
        assertNull(p.pide(yo, eva, null, cod, 1)); assertNull(p.pide(yo, eva, lleva(kEva, 3 * dia - 1), cod, 1)); assertNull(p.pide(yo, yo, lleva(kEva), cod, 1))
        val n = assertNotNull(p.pide(yo, luis, lleva(kLuis), cod, 2)) // se pidió a Luis y contesta Eva
        assertFalse(p.confirma(n, 7, si(kEva, n), 3)); assertFalse(p.confirma(n, 7, si(kEva, n, eva), 3)); assertFalse(p.gasta(cod, 4))
    }
    @Test fun repetidaNo() {
        val p = paso(); p.pinBien(0); val n = p.pide(yo, luis, lleva(kLuis), cod, 1)!!; val f = si(kLuis, n)
        assertTrue(p.confirma(n, 7, f, 2)); assertTrue(p.gasta(cod, 3)); assertFalse(p.confirma(n, 7, f, 4))
        p.pinBien(5); val m = p.pide(yo, luis, lleva(kLuis), cod, 6)!!; assertFalse(p.confirma(m, 7, f, 7)); assertFalse(p.confirma(n, 7, f, 7)); assertFalse(p.gasta(cod, 8))
    }
    @Test fun vencidaNo() {
        val p = paso(); p.pinBien(0); val n = p.pide(yo, luis, lleva(kLuis), cod, 1)!!; assertFalse(p.confirma(n, 7, si(kLuis, n), 2 + CONTACTO_MS))
        val q = paso(); q.pinBien(0); val m = q.pide(yo, luis, lleva(kLuis), cod, 1)!!; assertTrue(q.confirma(m, 7, si(kLuis, m), 2)); assertFalse(q.gasta(cod, 3 + PERMISO_MS))
    }
    @Test fun falsificadaOTocadaNo() {
        val p = paso(); p.pinBien(0); val n = p.pide(yo, luis, lleva(kLuis), cod, 1)!!; val f = si(kLuis, n)
        listOf("", "x", Base64.getEncoder().encodeToString(ByteArray(64)), Base64.getEncoder().encodeToString(ByteArray(63)), kLuis.firma("NEXO-FE-PASAR|1|no|$yo|$luis|$n|${PasoContacto.huellaDe(cod)}|7")).forEach { assertFalse(p.confirma(n, 7, it, 2)) }
        assertFalse(p.confirma(n, 8, f, 2)); assertTrue(p.confirma(n, 7, f, 2)) // la basura no gastó la petición
    }
    @Test fun paraOtroCodigoOTelefonoNo() {
        val otro = PasoContacto.codigo("192.168.1.66", 4000, "movex", "t".repeat(32), "k".repeat(64))
        val p = paso(); p.pinBien(0); val n = p.pide(yo, luis, lleva(kLuis), cod, 1)!!; assertFalse(p.confirma(n, 7, si(kLuis, n, luis, otro), 2))
        assertTrue(p.confirma(n, 7, si(kLuis, n), 2)); assertFalse(p.gasta(otro, 3)); assertFalse(p.gasta(cod, 4)) // un intento con otro código también la gasta
    }
    @Test fun otraPeticionAnulaLaDeAntes() {
        val p = paso(); p.pinBien(0); val n = p.pide(yo, luis, lleva(kLuis), cod, 1)!!; val m = p.pide(yo, eva, lleva(kEva), cod, 2)!!
        assertFalse(p.confirma(n, 7, si(kLuis, n), 3)); assertTrue(p.confirma(m, 7, si(kEva, m, eva), 3))
    }
    @Test fun canceladaNo() {
        val p = paso(); p.pinBien(0); val n = p.pide(yo, luis, lleva(kLuis), cod, 1)!!; p.fuera(); assertFalse(p.confirma(n, 7, si(kLuis, n), 2))
        p.pinBien(3); val m = p.pide(yo, luis, lleva(kLuis), cod, 4)!!; assertTrue(p.confirma(m, 7, si(kLuis, m), 5)); p.fuera(); assertFalse(p.gasta(cod, 6))
    }
    // Agregarse a uno mismo, cambiar la llave de un contacto o mover la hora del teléfono no acorta los 3 días
    @Test fun laConfianzaSeCuentaDesdeQueSeLeConoceEsaLlave() {
        var c = contactosSuma(emptyMap(), mapOf(luis to kLuis.pub), 1, 1000); assertEquals(3 * dia, contactoFalta(c[luis]))
        c = contactosSuma(c, mapOf(luis to kLuis.pub, eva to kEva.pub), 1, 1000 + 3 * dia); assertEquals(0, contactoFalta(c[luis])); assertEquals(3 * dia, contactoFalta(c[eva]))
        val otra = contactosSuma(c, mapOf(luis to kEva.pub), 1, 1000 + 4 * dia); assertEquals(3 * dia, contactoFalta(otra[luis])); assertNull(otra[eva])
        val r = contactosSuma(contactosSuma(emptyMap(), mapOf(luis to kLuis.pub), 1, 5 * dia), mapOf(luis to kLuis.pub), 2, 9 * dia); assertEquals(3 * dia, contactoFalta(r[luis])) // otro encendido: no se cuenta
        assertEquals(3 * dia, contactoFalta(null))
    }
}
