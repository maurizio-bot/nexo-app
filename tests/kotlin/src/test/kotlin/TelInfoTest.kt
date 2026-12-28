import com.nexo.ble.TelInfo
import kotlin.test.*

/** F-102: el número de red de Android → 2G/3G/4G/5G, y la gama del teléfono por su memoria. */
class TelInfoTest {
    @Test fun generaciones() {
        for (n in listOf(1, 2, 4, 7, 11, 16)) assertEquals("2G", TelInfo.gen(n), "red $n")
        for (n in listOf(3, 5, 6, 8, 9, 10, 12, 14, 15, 17)) assertEquals("3G", TelInfo.gen(n), "red $n")
        for (n in listOf(13, 19)) assertEquals("4G", TelInfo.gen(n), "red $n")
        assertEquals("5G", TelInfo.gen(20))
        for (n in listOf(-1, 0, 18, 99)) assertEquals("", TelInfo.gen(n), "lo que no se sabe no se inventa: $n")
    }
    @Test fun gamaPorMemoria() {
        assertEquals("baja", TelInfo.gama(true, 5_800_000_000L), "Android dice que es de poca memoria")
        assertEquals("baja", TelInfo.gama(false, 2_800_000_000L)); assertEquals("media", TelInfo.gama(false, 3_700_000_000L))
        assertEquals("media", TelInfo.gama(false, 5_600_000_000L)); assertEquals("alta", TelInfo.gama(false, 7_400_000_000L))
        assertEquals("", TelInfo.gama(false, 0L))
    }
    // F-257: un Vivo Y03 (4 GB, Helio G85) salía «media» por mirar solo la memoria
    @Test fun gamaTambienPorVelocidad() {
        assertEquals("baja", TelInfo.gama(false, 3_900_000_000L, 1200), "4 GB con procesador lento")
        assertEquals("baja", TelInfo.gama(false, 7_400_000_000L, 1200), "la memoria no lo arregla")
        assertEquals("media", TelInfo.gama(false, 7_400_000_000L, 500)); assertEquals("alta", TelInfo.gama(false, 11_600_000_000L, 230))
        assertEquals("baja", TelInfo.gama(false, 2_800_000_000L, 230), "ni la velocidad arregla la poca memoria")
        assertEquals("media", TelInfo.gama(false, 3_900_000_000L, 0), "sin medir, como antes")
        assertEquals("", TelInfo.gama(false, 0L, 500))
    }
    @Test fun laMedidaEsCorta() { val t = System.nanoTime(); val us = TelInfo.mideUs(); assertTrue(us > 0); assertTrue((System.nanoTime() - t) / 1_000_000 < 2_000) }
}
