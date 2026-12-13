import com.nexo.ble.AdvertisedId
import kotlin.test.*

// Coordinación P4 (docs/COORDINACION_CAMINOS.md §4 N0 y §9; AREAS 🔴 1a): 1 byte de banderas ABIERTAS (§10a) detrás del ID en el anuncio
// (internet · prestado · lleno · puede ser puente · batería baja · app despierta). Los dos ID anunciados miden 10 (nx+8 / r+9), así que
// el byte va en la posición 12. Despliegue en dos tiempos (como las extensiones de TLS: primero se tolera, luego se manda):
//  B1 el lector de hoy ya entiende «NX + ID + banderas» (sin esto, mandarlas deja al teléfono INVISIBLE para el que lee todo como ID)
//  B2 sin byte de banderas → banderas null (anuncio viejo: no se supone nada)
//  B3 más de 1 byte detrás del ID, o ID mal formado → se ignora como hoy (nada de basura del aire)
//  B4 los bits de las 6 banderas salen como tal; los 2 bits altos (sin uso) no cambian nada
class AnuncioBanderasTest {
    private fun ad(id: String, vararg extra: Int) = byteArrayOf(0x4E, 0x58) + id.toByteArray(Charsets.UTF_8) + extra.map { it.toByte() }.toByteArray()
    @Test fun b1_idConBanderasDetras() {
        assertEquals("NX0AB12C3D", AdvertisedId.fromManufacturerData(ad("NX0AB12C3D", 0x05)))
        assertEquals("rabcde234f", AdvertisedId.fromManufacturerData(ad("rabcde234f", 0x3F)))
        assertEquals(0x05, AdvertisedId.flagsFromManufacturerData(ad("NX0AB12C3D", 0x05)))
    }
    @Test fun b2_anuncioViejoSinBanderas() {
        assertEquals("NX0AB12C3D", AdvertisedId.fromManufacturerData(ad("NX0AB12C3D")))
        assertNull(AdvertisedId.flagsFromManufacturerData(ad("NX0AB12C3D")))
    }
    @Test fun b3_basuraSeIgnora() {
        assertNull(AdvertisedId.fromManufacturerData(ad("NX0AB12C3D", 1, 2)))
        assertNull(AdvertisedId.flagsFromManufacturerData(ad("NX0AB12C3D", 1, 2)))
        assertNull(AdvertisedId.fromManufacturerData(ad("NX0AB!2C3D", 1)))
    }
    @Test fun b4_bitsAltosSinUso() {
        assertEquals(0x3F, AdvertisedId.flagsFromManufacturerData(ad("NX0AB12C3D", 0xFF)))
    }
}
