package com.nexo.ble

/**
 * UpdCerca — F-109, parte 1: ¿se puede instalar una APK de Nexbeat que llegó de OTRO TELÉFONO? Lógica PURA, sin nada de Android (tests/kotlin/UpdCercaTest.kt).
 * Más estricta que lo que baja de GitHub (PluginUpdate.apkNotOurs): aquí lo que no se puede leer se rechaza. Todo sale del ARCHIVO recibido,
 * nunca de lo que diga el contacto. Aún no la llama nadie (la recepción es la parte 2).
 */
object UpdCerca {
    /** Variante de tienda: no ofrece ni acepta, y lo decide el nativo, no la página. */
    const val PAQUETE_TIENDA = "com.nexbeat.app"
    /** Marca del manifiesto (android/app/build.gradle): «si» solo en lo que se compila en NEXOCHAT; las pruebas de rev/ llevan «no». */
    const val MARCA = "com.nexo.publicada"
    const val MARCA_SI = "si"

    /** Lo leído de la APK. firmantes = huellas SHA-256 de los firmantes actuales; historial = las de su rotación de llave, YA verificada por
     *  Android (signingCertificateHistory), vacío si no hay; abis vacío = no trae código nativo; null = no se pudo leer. */
    data class Archivo(
        val paquete: String?, val version: Long?, val firmantes: Set<String>, val historial: Set<String> = emptySet(),
        val publicada: Boolean?, val depurable: Boolean?, val minSdk: Int?, val abis: Set<String>?, val bytes: Long,
    )
    /** Este teléfono y la app instalada. */
    data class Aqui(val paquete: String, val version: Long, val firmantes: Set<String>, val sdk: Int, val abis: Set<String>)

    /** null = se puede instalar; si no, el motivo (corto, para el registro). */
    fun rechazo(a: Archivo?, y: Aqui): String? = when {
        !permitida(y.paquete) -> "tienda"
        a == null -> "ilegible"
        a.bytes <= 0L || a.bytes > UpdateSpec.MAX_APK_BYTES -> "tamano"
        a.paquete != y.paquete -> "paquete"
        a.firmantes.isEmpty() || y.firmantes.isEmpty() -> "firma_ilegible"
        !mismaLlave(a, y) -> "firma"
        a.publicada != true -> "sin_publicar"   // las APK de prueba del CI llevan la misma llave y el mismo contador
        a.depurable != false -> "depurable"
        // (version 1 = compilación local, sin número del CI: no se sabe qué es más nuevo)
        a.version == null || y.version <= 1L || a.version <= y.version -> "version"
        a.minSdk == null || a.minSdk > y.sdk -> "android"
        a.abis == null || (a.abis.isNotEmpty() && a.abis.none { it in y.abis }) -> "procesador"
        else -> null
    }

    // Los mismos firmantes, o mi único firmante en la rotación de una APK de un solo firmante. Al revés (yo con la nueva, el archivo con la vieja) no.
    private fun mismaLlave(a: Archivo, y: Aqui): Boolean =
        a.firmantes == y.firmantes || (a.firmantes.size == 1 && y.firmantes.size == 1 && a.historial.containsAll(a.firmantes + y.firmantes))

    /** Procesadores para los que la APK trae código («lib/<abi>/x.so»). */
    fun abisDe(entradas: Sequence<String>): Set<String> =
        entradas.mapNotNull { Regex("^lib/([^/]+)/[^/]+\\.so$").find(it)?.groupValues?.get(1) }.toSet()

    /** ¿Esta app puede ofrecer o recibir por aquí? */
    fun permitida(paquete: String?): Boolean = !paquete.isNullOrEmpty() && paquete != PAQUETE_TIENDA
}
