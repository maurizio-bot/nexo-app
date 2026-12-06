import com.nexo.ble.WdDecide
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
    @Test fun loTotalDeReintentosCabeEnLaOfertaDelOtro() {
        assertTrue(WdDecide.BUSY_RETRY_MS.sum() + WdDecide.REMOVE_WAIT_MS < 25_000L, "la oferta del otro espera 25 s (wifi_direct.js OFFER_TIMEOUT_MS)")
    }
}
