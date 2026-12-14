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
    // Todo fallo que NO es de la llave va con este código: sin código, el JS caería al texto («key not found» envuelto) y quitaría la llave
    const val COD_OTRO = "OTRO"

    /** Llave nuestra que ya no sirve: no está («sin llave») o no tiene el límite de usos. */
    class LlaveMala(msg: String) : IllegalStateException(msg)

    // 14-12 (CAMBIOS de la revisora): SIN UnrecoverableKeyException: el AndroidKeyStore envuelve en ella cualquier error del Keystore
    // distinto de «no está» (también los pasajeros: SYSTEM_ERROR, BACKEND_BUSY); sola no dice que sea de la llave
    private val TIPOS_LLAVE = setOf("KeyPermanentlyInvalidatedException", "KeyNotYetValidException", "KeyExpiredException")
    // Códigos de android.security.KeyStoreException (API 33+) que SÍ son de la llave; se leen por nombre (sin SDK en las pruebas JVM)
    // (sin ERROR_KEY_OPERATION_EXPIRED: caduca la OPERACIÓN —el begin/finish—, no la llave; CAMBIOS 5a9fd38)
    private val CODIGOS_LLAVE = listOf("ERROR_KEY_DOES_NOT_EXIST", "ERROR_KEY_CORRUPTED")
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

    /** Después de crear: si quedó en StrongBox SIN el límite pedido (KeyMint dice q fuera de 1..usos), se borra y se crea en el TEE.
     *  Devuelve (sb, q) de lo que quedó. PORQUÉ (revisora 14-12): antes se anotaba «sin límite» y el guardián no tenía OPRF 7 días. */
    fun limiteConRespaldo(sb: Boolean, usos: Int, quedan: () -> Int, crear: (Boolean) -> Unit, borrar: () -> Unit, aviso: (String) -> Unit): Pair<Boolean, Int> {
        val q = quedan()
        if (!sb || q in 1..usos) return Pair(sb, q)
        aviso("StrongBox creó la llave sin el límite de usos (quedan $q); la creo en el TEE")
        borrar()
        crear(false)
        return Pair(false, quedan())
    }

    /** Código de un android.security.KeyStoreException (API 33+): null si no lo es o no se puede leer (API 31-32). */
    private fun codigoKeystore(t: Throwable): Pair<Int, Boolean>? {
        if (t.javaClass.simpleName != "KeyStoreException") return null
        return try {
            val c = t.javaClass.getMethod("getNumericErrorCode").invoke(t) as Int
            val p = try { t.javaClass.getMethod("isTransientFailure").invoke(t) as Boolean } catch (_: Exception) { false }
            Pair(c, p)
        } catch (_: Exception) { null }
    }

    private fun codigoEsDeLlave(t: Throwable, c: Int): Boolean =
        CODIGOS_LLAVE.any { nombre -> try { t.javaClass.getField(nombre).getInt(null) == c } catch (_: Exception) { false } }

    fun esFalloLlave(e: Throwable): Boolean {
        // 1) Un error del Keystore con código manda: pasajero → no; si no, solo los códigos de la llave
        var k: Throwable? = e
        var m = 0
        while (k != null && m < 6) {
            val cod = codigoKeystore(k)
            if (cod != null) return !cod.second && codigoEsDeLlave(k, cod.first)
            k = k.cause; m++
        }
        // 2) Sin código (API 31-32 o lanzado por nosotros): por el tipo y, de respaldo, por los nombres de KeyMint en el texto
        var t: Throwable? = e
        var n = 0
        while (t != null && n < 6) {
            if (t is LlaveMala || t.javaClass.simpleName in TIPOS_LLAVE || TEXTO_LLAVE.containsMatchIn(t.message ?: "")) return true
            t = t.cause; n++
        }
        return false
    }
}
