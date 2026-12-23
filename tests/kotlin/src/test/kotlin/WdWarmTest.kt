import com.nexo.ble.WdWarm
import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue

// F-30: decisiones del grupo de Wi-Fi Direct preparado al abrir el chat (WdWarm.kt). Lo de Android (WifiP2p) se valida en los teléfonos.
class WdWarmTest {
    @Test fun nuncaAguantaMasDelTope() {
        assertEquals(6_000L, WdWarm.ttl(6_000L))
        assertEquals(WdWarm.IDLE_TTL_MS, WdWarm.ttl(0L))
        assertEquals(WdWarm.IDLE_TTL_MS, WdWarm.ttl(-5L))
        assertEquals(WdWarm.IDLE_TTL_MS, WdWarm.ttl(3_600_000L))
    }

    @Test fun soloConLaRadioLibre() {
        assertNull(WdWarm.noMontar(true, 0, false, false))
        assertEquals("WD_WIFI_OFF", WdWarm.noMontar(false, 0, false, false))
        assertEquals("WD_AP", WdWarm.noMontar(true, 5180, false, false))     // no se toca el Wi-Fi normal
        assertEquals("WD_BUSY", WdWarm.noMontar(true, 0, true, false))       // hay una transferencia
        assertEquals("WD_BUSY", WdWarm.noMontar(true, 0, false, true))       // grupo de otra app o de antes
    }

    @Test fun seBajaAlVencerOSiVuelveElWifiNormal() {
        assertFalse(WdWarm.bajar(44_999L, 45_000L, 0))
        assertTrue(WdWarm.bajar(45_000L, 45_000L, 0))
        assertTrue(WdWarm.bajar(1_000L, 45_000L, 2437))
    }

    @Test fun soloParaElContactoQueLoPidio() {
        assertTrue(WdWarm.sirve("nxaaaaaaaa", "DIRECT-ab-NEXO", "nxaaaaaaaa", "DIRECT-ab-NEXO"))
        assertFalse(WdWarm.sirve("nxaaaaaaaa", "DIRECT-ab-NEXO", "nxbbbbbbbb", "DIRECT-ab-NEXO"))
        assertFalse(WdWarm.sirve("nxaaaaaaaa", "DIRECT-ab-NEXO", null, "DIRECT-ab-NEXO"))
        assertFalse(WdWarm.sirve("", "DIRECT-ab-NEXO", "", "DIRECT-ab-NEXO"))
    }

    @Test fun siAndroidLoBajoNoVale() {
        assertFalse(WdWarm.sirve("nxaaaaaaaa", "DIRECT-ab-NEXO", "nxaaaaaaaa", null))
        assertFalse(WdWarm.sirve("nxaaaaaaaa", "DIRECT-ab-NEXO", "nxaaaaaaaa", "DIRECT-zz-OTRA"))
    }
}
