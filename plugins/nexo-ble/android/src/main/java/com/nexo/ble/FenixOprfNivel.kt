package com.nexo.ble

// S7 (CAMBIOS de la revisora, 14-12): lo de FenixOprf.kt que no toca el Keystore, aparte para probarlo en JVM (tests/kotlin
// FenixOprfNivelTest).
//  - crearConRespaldo: StrongBox puede aceptar la llave de prueba (sin límite de usos) y rechazar la de verdad (StrongBoxUnavailableException
//    o cualquier fallo al generar con setIsStrongBoxBacked, p. ej. por setMaxUsageCount). Antes ese fallo tumbaba el alta entera y el
//    guardián se quedaba sin PIN con OPRF; ahora se borra lo que quedara y la llave se crea en el TEE (sigue contando los usos KeyMint).
//  - esFalloLlave: el fallo es DE LA LLAVE (no está, KeyMint la invalidó o la borró al agotar sus usos, sin límite): se rechaza con el
//    código COD_LLAVE y el JS (fenix_oprf.js fxOprfFalloLlave) la quita y pide otra alta. Por el TIPO de la excepción (también envuelta),
//    no por el texto: el de KeyPermanentlyInvalidatedException puede venir vacío. Un error pasajero del Keystore no es de la llave.
object FenixOprfNivel {
    const val COD_LLAVE = "LLAVE"

    /** Llave nuestra que ya no sirve: no está («sin llave») o no tiene el límite de usos. */
    class LlaveMala(msg: String) : IllegalStateException(msg)

    private val TIPOS_LLAVE = setOf("KeyPermanentlyInvalidatedException", "UnrecoverableKeyException", "KeyNotYetValidException", "KeyExpiredException")
    private val TEXTO_LLAVE = Regex("KEY_NOT_FOUND|INVALID_KEY_BLOB|KEY_MAX_OPS_EXCEEDED|key not found", RegexOption.IGNORE_CASE)

    /** crear(true) en StrongBox si se pide; si falla, borrar() y crear(false) en el TEE. true = quedó en StrongBox. Si el TEE también
     *  falla, la excepción sigue hacia arriba. */
    fun crearConRespaldo(strongBox: Boolean, crear: (Boolean) -> Unit, borrar: () -> Unit, aviso: (String) -> Unit): Boolean {
        if (strongBox) {
            try { crear(true); return true } catch (e: Exception) {
                aviso("StrongBox no aceptó la llave (${e.javaClass.simpleName}); la creo en el TEE")
                try { borrar() } catch (_: Exception) {}
            }
        }
        crear(false)
        return false
    }

    fun esFalloLlave(e: Throwable): Boolean {
        var t: Throwable? = e
        var n = 0
        while (t != null && n < 6) {
            if (t is LlaveMala || t.javaClass.simpleName in TIPOS_LLAVE || TEXTO_LLAVE.containsMatchIn(t.message ?: "")) return true
            t = t.cause; n++
        }
        return false
    }
}
