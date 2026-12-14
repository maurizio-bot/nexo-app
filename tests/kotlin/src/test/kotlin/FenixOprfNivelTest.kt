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
        // 14-12 (CAMBIOS de la revisora): el AndroidKeyStore envuelve en UnrecoverableKeyException CUALQUIER error del Keystore (también
        // los pasajeros): sola, sin un código que diga que es de la llave, NO es fallo de la llave (no se borra una llave buena)
        assertFalse(FenixOprfNivel.esFalloLlave(UnrecoverableKeyException("Failed to obtain information about key")))
        assertFalse(FenixOprfNivel.esFalloLlave(java.security.ProviderException("System error")))
        assertFalse(FenixOprfNivel.esFalloLlave(IllegalArgumentException("punto no válido")))
        assertEquals("LLAVE", FenixOprfNivel.COD_LLAVE)
    }

    // Igual que android.security.KeyStoreException (API 33): código numérico y si es pasajero (aquí no hay SDK)
    class KeyStoreException(m: String, private val codigo: Int, private val pasajero: Boolean) : Exception(m) {
        fun getNumericErrorCode() = codigo
        fun isTransientFailure() = pasajero
        companion object {
            @JvmField val ERROR_INTERNAL_SYSTEM_ERROR = 4
            @JvmField val ERROR_KEY_DOES_NOT_EXIST = 7
            @JvmField val ERROR_KEY_CORRUPTED = 8
            @JvmField val ERROR_KEY_OPERATION_EXPIRED = 15
        }
    }
    private fun envuelta(c: Exception) = UnrecoverableKeyException("Failed to obtain information about key").apply { initCause(c) }

    @Test fun keystorePasajeroNoEsDeLaLlave() {
        // SYSTEM_ERROR / BACKEND_BUSY durante la recuperación: la llave queda (antes se borraba y moría la vía PIN + guardián)
        assertFalse(FenixOprfNivel.esFalloLlave(envuelta(KeyStoreException("busy", KeyStoreException.ERROR_INTERNAL_SYSTEM_ERROR, true))))
        // pasajero aunque el texto diga KEY_NOT_FOUND: manda el código
        assertFalse(FenixOprfNivel.esFalloLlave(envuelta(KeyStoreException("KEY_NOT_FOUND", KeyStoreException.ERROR_KEY_DOES_NOT_EXIST, true))))
        assertFalse(FenixOprfNivel.esFalloLlave(envuelta(KeyStoreException("otro", KeyStoreException.ERROR_INTERNAL_SYSTEM_ERROR, false))))
    }

    @Test fun keystoreConCodigoDeLlaveSiLoEs() {
        assertTrue(FenixOprfNivel.esFalloLlave(envuelta(KeyStoreException("no está", KeyStoreException.ERROR_KEY_DOES_NOT_EXIST, false))))
        assertTrue(FenixOprfNivel.esFalloLlave(envuelta(KeyStoreException("blob", KeyStoreException.ERROR_KEY_CORRUPTED, false))))
        // caduca la operación, no la llave (CAMBIOS 5a9fd38)
        assertFalse(FenixOprfNivel.esFalloLlave(envuelta(KeyStoreException("usos", KeyStoreException.ERROR_KEY_OPERATION_EXPIRED, false))))
    }

    @Test fun strongBoxSinLimiteSeRehaceEnTee() {
        // StrongBox crea la llave pero sin el límite de usos (remainingUsageCount = -1): se rehace en el TEE (antes: sinLim 7 días)
        val intentos = mutableListOf<Boolean>(); var borrada = 0; var q = -1
        val r = FenixOprfNivel.limiteConRespaldo(true, 4, { q }, { s -> intentos.add(s); q = 4 }, { borrada++ }, {})
        assertEquals(Pair(false, 4), r); assertEquals(listOf(false), intentos); assertEquals(1, borrada)
    }

    @Test fun conLimiteOEnTeeNoSeRehace() {
        assertEquals(Pair(true, 4), FenixOprfNivel.limiteConRespaldo(true, 4, { 4 }, { fail("no se crea") }, { fail("no se borra") }, {}))
        assertEquals(Pair(false, -1), FenixOprfNivel.limiteConRespaldo(false, 4, { -1 }, { fail("no se crea") }, { fail("no se borra") }, {}))
    }
}
