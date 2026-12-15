package com.nexo.ble

/**
 * F7 batería (dueño: «de lo más grave»; diseño APR 15-12 14:58, 3 condiciones): antes escaneo y anuncio iban SIEMPRE en baja latencia
 * (PluginScan.kt, ScanRunner.kt, BleService.kt). Ahora: modo ALTO (LOW_LATENCY) mientras haya algo que entregar o alguien usando la app
 * (llamada, transferencia, bandeja con cola propia o ajena, kx/ack pendiente, app en primer plano) y 30 s después; si no, BALANCED
 * (no LOW_POWER: el par que se acerca se descubre en segundos; ningún camino se cierra). TX_POWER_HIGH no cambia. Cambiar de modo solo
 * reinicia el escaneo/anuncio, nunca corta una conexión GATT. Un relé NET que entrega NO fuerza el modo alto (no usa el radio BLE).
 * Puro (sin Android) para probarlo en la JVM; los valores son las constantes de Android (SCAN_MODE_* y ADVERTISE_MODE_*: 1 = BALANCED, 2 = LOW_LATENCY).
 * Competencia: guía de energía BLE de Android, Battery Historian; Signal/WhatsApp suben a baja latencia solo con tráfico.
 */
object BlePerfil {
    const val OCIOSO_MS = 30_000L
    const val BALANCED = 1
    const val LOW_LATENCY = 2
    private val fuentes = java.util.concurrent.ConcurrentHashMap<String, () -> Boolean>()
    @Volatile private var ultimoActivo = Long.MIN_VALUE / 2

    /** Quien tiene algo que entregar o en uso (llamada, bandeja, transferencia…) se apunta con su nombre; mismo nombre = reemplaza. */
    fun registra(nombre: String, activo: () -> Boolean) { fuentes[nombre] = activo }

    /** Lo pidieron ahora (app en primer plano, par nuevo visto, mensaje por salir): sube sin esperar a que alguien pregunte. */
    fun marca(now: Long) { ultimoActivo = now }

    fun hayActividad(): Boolean = fuentes.values.any { try { it() } catch (e: Throwable) { true } } // ante la duda, alto

    /** ¿Modo alto ahora? Activo ahora o dentro de [OCIOSO_MS] de la última actividad (histéresis). */
    fun alto(now: Long, activoAhora: Boolean = hayActividad()): Boolean {
        if (activoAhora) ultimoActivo = now
        return alto(activoAhora, ultimoActivo, now)
    }
    fun alto(activo: Boolean, ultimo: Long, now: Long): Boolean = activo || now - ultimo < OCIOSO_MS
    fun modo(alto: Boolean): Int = if (alto) LOW_LATENCY else BALANCED
    fun reinicia() { fuentes.clear(); ultimoActivo = Long.MIN_VALUE / 2 }
}
