import com.nexo.ble.WdDecide
import com.nexo.ble.WdTurno
import com.nexo.ble.WdDesenlace
import com.nexo.ble.Ocupados
import com.nexo.ble.WdDecide.Paso
import kotlin.test.*

/**
 * 06-12 (auditoría, hallazgo 6): qué hacer cuando Android dice «no» al montar o unirse a Wi-Fi Direct. Antes: 3 reintentos fijos fuera cual
 * fuera el motivo (un teléfono sin Wi-Fi Direct esperaba ~5 s para fallar igual). Ahora por motivo.
 */
class WdDecideTest {
    @Test fun noSoportadoFallaAlMomento() {
        assertEquals(Paso.Fallar("WD_UNSUPPORTED"), WdDecide.alFallar(WdDecide.P2P_UNSUPPORTED, 0, true, "WD_GROUP"), "rojo antes: se reintentaba 3 veces")
    }
    @Test fun ocupadoSeReintentaConEsperaCrecienteYCanalNuevoEnElSegundo() {
        val p = (0..2).map { WdDecide.alFallar(WdDecide.BUSY, it, true, "WD_GROUP") }
        assertEquals(listOf(Paso.Reintentar(700, false), Paso.Reintentar(1500, true), Paso.Reintentar(2500, false)), p)
        assertEquals(Paso.Fallar("WD_GROUP"), WdDecide.alFallar(WdDecide.BUSY, 3, true, "WD_GROUP"), "tope: falla con su código")
    }
    @Test fun errorInternoUnaVezConCanalNuevo() {
        assertEquals(Paso.Reintentar(WdDecide.ERROR_RETRY_MS, true), WdDecide.alFallar(WdDecide.ERROR, 0, true, "WD_GROUP"))
        assertEquals(Paso.Fallar("WD_CONNECT"), WdDecide.alFallar(WdDecide.ERROR, 1, true, "WD_CONNECT"))
    }
    @Test fun wifiApagadoNoEsFalloDeWifiDirect() {
        assertEquals(Paso.Fallar("WD_WIFI_OFF"), WdDecide.alFallar(WdDecide.BUSY, 0, false, "WD_GROUP"), "con el Wi-Fi apagado ni se reintenta")
    }
    @Test fun otroMotivoFallaYa() {
        assertEquals(Paso.Fallar("WD_GROUP"), WdDecide.alFallar(3, 0, true, "WD_GROUP"))
    }
    /** F-31: el tope de montaje deja acabar el peor caso con respuesta y avisa antes de que venza la oferta. */
    @Test fun topeDeMontajeEntreElPeorCasoYLaOferta() {
        val peor = WdDecide.BUSY_RETRY_MS.sum() + (WdDecide.BUSY_RETRY_MS.size + 1) * WdDecide.REMOVE_WAIT_MS
        assertTrue(WdDecide.HOST_WATCH_MS > peor, "$peor")
        assertTrue(WdDecide.HOST_WATCH_MS < 20_000L, "antes que el tope de la app (HOST_WATCH_MS de wifi_direct.js)")
    }
    @Test fun unMontajeTieneUnSoloDesenlace() {
        val d = WdDesenlace()
        assertFalse(d.cerrado); assertTrue(d.cerrar()); assertTrue(d.cerrado); assertFalse(d.cerrar(), "lo tardío no contesta otra vez")
    }
    @Test fun loTotalDeReintentosCabeEnLaOfertaDelOtro() {
        assertTrue(WdDecide.BUSY_RETRY_MS.sum() + WdDecide.REMOVE_WAIT_MS < 25_000L, "la oferta del otro espera 25 s (wifi_direct.js OFFER_TIMEOUT_MS)")
    }
}

/** 06-12 (auditoría, hallazgo 10): un turno con dueño e id; antes montar un grupo cerraba el servidor de la transferencia en curso. */
class WdTurnoTest {
    @Test fun otraTransferenciaNoPisaLaEnCurso() {
        val t = WdTurno()
        assertTrue(t.tomar("in", "a"))
        assertFalse(t.tomar("in", "b"), "rojo antes: la segunda cerraba el servidor de la primera")
        assertFalse(t.tomar("out", "a"), "otro dueño con el mismo id tampoco")
        assertTrue(t.tomar("in", "a"), "el mismo dueño puede volver a pedirlo")
    }
    @Test fun soloLoSueltaQuienLoTiene() {
        val t = WdTurno()
        t.tomar("out", "a")
        assertFalse(t.soltar("in", "b"))
        assertEquals("out:a", t.quien())
        assertTrue(t.soltar("out", "a"))
        assertTrue(t.tomar("in", "b"))
    }
    @Test fun unTurnoPerdidoNoBloqueaParaSiempre() {
        var ahora = 0L
        val t = WdTurno(topeMs = 1000, reloj = { ahora })
        t.tomar("in", "a")
        ahora = 999; assertFalse(t.tomar("in", "b"))
        ahora = 1000; assertTrue(t.tomar("in", "b"))
    }
}

/** 06-12 (auditoría, hallazgo 19): aviso al quedar libre en vez de preguntar cada 5 s. */
class OcupadosTest {
    @Test fun avisaAlTerminarLaUltima() {
        val o = Ocupados(); var avisos = 0
        o.empieza(); o.empieza()
        o.alQuedarLibre { avisos++ }
        o.termina(); assertEquals(0, avisos, "aún queda una")
        o.termina(); assertEquals(1, avisos)
        o.empieza(); o.termina(); assertEquals(1, avisos, "una sola vez")
    }
    @Test fun sinNingunaAvisaYa() {
        val o = Ocupados(); var avisos = 0
        o.alQuedarLibre { avisos++ }
        assertEquals(1, avisos)
    }

    // F-255: ¿la conexión que entra viene por la red del grupo? (quien lo monta no sabe la dirección del otro)
    @Test fun laRedDelGrupo() {
        fun ip(s: String) = java.net.InetAddress.getByName(s).address
        org.junit.Assert.assertTrue(com.nexo.ble.WdEnlaceRed.misma(ip("192.168.49.137"), ip("192.168.49.1"), 24))
        org.junit.Assert.assertFalse(com.nexo.ble.WdEnlaceRed.misma(ip("192.168.1.137"), ip("192.168.49.1"), 24))
        org.junit.Assert.assertTrue(com.nexo.ble.WdEnlaceRed.misma(ip("10.0.0.6"), ip("10.0.0.5"), 30))
        org.junit.Assert.assertFalse(com.nexo.ble.WdEnlaceRed.misma(ip("10.0.0.8"), ip("10.0.0.5"), 30))
        org.junit.Assert.assertFalse(com.nexo.ble.WdEnlaceRed.misma(ip("fe80::1"), ip("192.168.49.1"), 24))
        org.junit.Assert.assertFalse(com.nexo.ble.WdEnlaceRed.misma(ip("10.0.0.5"), ip("10.0.0.5"), 0))
    }
}
