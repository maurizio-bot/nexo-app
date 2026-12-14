import com.nexo.ble.FenixOprfNivel
import com.nexo.ble.FenixOprfNivel.LlaveMala
import java.security.InvalidKeyException
import java.security.UnrecoverableKeyException
import kotlin.test.*

/**
 * S7 (CAMBIOS de la revisora, 14-12; FenixOprfNivel.kt, lo usa FenixOprf.kt):
 *  - StrongBox que acepta la llave de prueba y RECHAZA la de verdad (StrongBoxUnavailableException o cualquier fallo al generar con
 *    setIsStrongBoxBacked, p. ej. con setMaxUsageCount): se borra lo que quedara y la llave se crea en el TEE; antes el alta fallaba entera
 *    y ese guardián se quedaba sin PIN con OPRF.
 *  - Los fallos DE LA LLAVE (no está, invalidada, sin límite de usos, agotada) se reconocen por el tipo de la excepción (también envuelta)
 *    para rechazar con el código "LLAVE"; un error pasajero del Keystore no.
 */
class FenixOprfNivelTest {
    private class StrongBoxUnavailableException(m: String) : Exception(m) // mismo nombre que la de Android (aquí no hay SDK)
    private class KeyPermanentlyInvalidatedException(m: String?) : InvalidKeyException(m)

    @Test fun strongBoxRechazaYQuedaEnTee() {
        val intentos = mutableListOf<Boolean>(); var borrada = 0; val avisos = mutableListOf<String>()
        val sb = FenixOprfNivel.crearConRespaldo(true, { s -> intentos.add(s); if (s) throw StrongBoxUnavailableException("sin StrongBox") }, { borrada++ }, { avisos.add(it) })
        assertFalse(sb); assertEquals(listOf(true, false), intentos); assertEquals(1, borrada)
        assertTrue(avisos.any { it.contains("StrongBoxUnavailableException") })
    }

    @Test fun strongBoxRechazaLosUsosYQuedaEnTee() {
        val intentos = mutableListOf<Boolean>()
        val sb = FenixOprfNivel.crearConRespaldo(true, { s -> intentos.add(s); if (s) throw java.security.ProviderException("setMaxUsageCount no soportado") }, {}, {})
        assertFalse(sb); assertEquals(listOf(true, false), intentos)
    }

    @Test fun strongBoxAceptaYSeQueda() {
        val intentos = mutableListOf<Boolean>()
        assertTrue(FenixOprfNivel.crearConRespaldo(true, { s -> intentos.add(s) }, { fail("no se borra") }, {}))
        assertEquals(listOf(true), intentos)
    }

    @Test fun sinStrongBoxVaDirectoAlTee() {
        val intentos = mutableListOf<Boolean>()
        assertFalse(FenixOprfNivel.crearConRespaldo(false, { s -> intentos.add(s) }, {}, {}))
        assertEquals(listOf(false), intentos)
    }

    @Test fun teeTambienFallaSePropaga() {
        assertFailsWith<IllegalStateException> { FenixOprfNivel.crearConRespaldo(true, { throw IllegalStateException("nada") }, {}, {}) }
    }

    @Test fun falloDeLlavePorTipo() {
        assertTrue(FenixOprfNivel.esFalloLlave(LlaveMala("sin llave")))
        assertTrue(FenixOprfNivel.esFalloLlave(KeyPermanentlyInvalidatedException(null)))
        assertTrue(FenixOprfNivel.esFalloLlave(InvalidKeyException("envuelta", KeyPermanentlyInvalidatedException(null))))
        assertTrue(FenixOprfNivel.esFalloLlave(UnrecoverableKeyException("no se recupera")))
        assertFalse(FenixOprfNivel.esFalloLlave(java.security.ProviderException("System error")))
        assertFalse(FenixOprfNivel.esFalloLlave(IllegalArgumentException("punto no válido")))
        assertEquals("LLAVE", FenixOprfNivel.COD_LLAVE)
    }
}
