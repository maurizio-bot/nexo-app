package com.nexo.ble

/**
 * UpdCerca — F-109, parte 1: ¿se puede instalar una APK de Nexbeat que llegó de OTRO TELÉFONO? Lógica PURA, sin nada de Android (tests/kotlin/UpdCercaTest.kt).
 * Más estricta que lo que baja de GitHub (PluginUpdate.apkNotOurs): aquí lo que no se puede leer se rechaza. Todo sale del ARCHIVO recibido,
 * nunca de lo que diga el contacto. Aún no la llama nadie (la recepción es la parte 2).
 */
object UpdCerca {
    /** Variante de tienda: no ofrece ni acepta, y lo decide el nativo, no la página. */
    const val PAQUETE_TIENDA = "com.nexbeat.app"

    /** Lo leído de la APK. firmantes = huellas SHA-256 de los firmantes actuales; historial = las de su rotación de llave, YA verificada por
     *  Android (signingCertificateHistory), vacío si no hay; abis vacío = no trae código nativo; null = no se pudo leer. */
    data class Archivo(
        val paquete: String?, val version: Long?, val firmantes: Set<String>, val historial: Set<String> = emptySet(),
        val publicada: Boolean?, val depurable: Boolean?, val minSdk: Int?, val abis: Set<String>?, val bytes: Long,
    )
    /** Este teléfono y la app instalada. */
    data class Aqui(val paquete: String, val version: Long, val firmantes: Set<String>, val sdk: Int, val abis: Set<String>)

    /** null = se puede instalar; si no, el motivo (corto, para el registro). */
    fun rechazo(a: Archivo?, y: Aqui): String? = null

    /** ¿Esta app puede ofrecer o recibir por aquí? */
    fun permitida(paquete: String?): Boolean = true
}
