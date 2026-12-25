package com.nexo.ble

// SEG-Q (25-12): ¿el APK bajado lo firmó quien firmó la app instalada? Pura (sin Android): FirmaApkTest.kt.
object FirmaApk {
    /** Huellas SHA-256 de los certificados: [actuales] = quienes firman; [historial] = las llaves por las que pasó, si Android lo da. */
    class Firma(val actuales: Set<String>, val historial: List<String> = emptyList())

    /** null = es de los nuestros; si no, el motivo. */
    fun motivo(archivo: Firma, mia: Firma): String? {
        val a = archivo.actuales; val b = mia.actuales
        // Con el MISMO paquete, Android ya exige la misma firma para instalar encima; si alguna versión de Android no deja leer la
        // firma del archivo, no se bloquea por eso (lo importante es que no sea otro paquete). Firmas leídas y distintas = fuera.
        return if (a.isNotEmpty() && b.isNotEmpty() && a != b) "otra firma" else null
    }
}
