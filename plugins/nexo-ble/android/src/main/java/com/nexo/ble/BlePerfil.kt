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
    const val REVISA_MS = 5_000L // mientras esté alto se mira cada 5 s (UN solo aviso en cola): la histéresis nunca se acorta más de eso
    const val BALANCED = 1
    const val LOW_LATENCY = 2
    private val fuentes = java.util.concurrent.ConcurrentHashMap<String, () -> Boolean>()
    @Volatile private var ultimoActivo = Long.MIN_VALUE / 2

    /** Quien tiene algo que entregar o en uso (llamada, bandeja, transferencia…) se apunta con su nombre; mismo nombre = reemplaza. */
    fun registra(nombre: String, activo: () -> Boolean) { fuentes[nombre] = activo }

    /** Lo pidieron ahora (app en primer plano, par nuevo visto, mensaje por salir): sube sin esperar a que alguien pregunte. */
    fun marca(now: Long) { ultimoActivo = now; evalua(now) }

    // Flancos: al subir (o bajar tras OCIOSO_MS) se avisa a quien escanea/anuncia para que reinicie con el modo nuevo (sin tocar GATT).
    private val escuchas = java.util.concurrent.CopyOnWriteArrayList<() -> Unit>()
    @Volatile private var ultimoAlto = false
    /** Android lo pone: ejecuta algo dentro de `ms` (el Handler del escaneo); en pruebas, un reloj falso. */
    @Volatile var programa: ((Long, Runnable) -> Unit)? = null
    /** Quita el aviso pendiente (el Handler: removeCallbacks). Así hay UNO solo en cola aunque evalua() se llame mil veces. */
    @Volatile var cancela: ((Runnable) -> Unit)? = null
    private val vuelve = Runnable { evalua() }
    fun alCambiar(f: () -> Unit) { escuchas.addIfAbsent(f) }
    fun evalua(now: Long = System.currentTimeMillis()) {
        val a = apunta(now)
        val cambio = synchronized(this) { val c = a != ultimoAlto; ultimoAlto = a; c }
        if (cambio) escuchas.forEach { try { it() } catch (e: Throwable) { } }
        cancela?.invoke(vuelve)
        if (a) programa?.invoke(REVISA_MS, vuelve) // mientras esté alto se vuelve a mirar: así baja solo al quedar ocioso
    }

    fun hayActividad(): Boolean = fuentes.values.any { try { it() } catch (e: Throwable) { true } } // ante la duda, alto

    /** ¿Modo alto ahora? Activo ahora o dentro de [OCIOSO_MS] de la última actividad (histéresis). */
    fun alto(now: Long, activoAhora: Boolean = hayActividad()): Boolean = alto(activoAhora, ultimoActivo, now) // lectura PURA: no apunta nada
    /** La única que apunta «hubo actividad» (la llama evalua); alto() solo lee. */
    private fun apunta(now: Long): Boolean { val a = hayActividad(); if (a) ultimoActivo = now; return alto(a, ultimoActivo, now) }
    fun alto(activo: Boolean, ultimo: Long, now: Long): Boolean = activo || now - ultimo < OCIOSO_MS
    /** Escaneo: SCAN_MODE_LOW_LATENCY = 2, SCAN_MODE_BALANCED = 1. El anuncio usa AdvertiseSettings.ADVERTISE_MODE_* explícitas (BleService). */
    fun modo(alto: Boolean): Int = if (alto) LOW_LATENCY else BALANCED
    fun reinicia() { fuentes.clear(); escuchas.clear(); programa = null; cancela = null; ultimoAlto = false; ultimoActivo = Long.MIN_VALUE / 2 }
}

/**
 * F7 c1 (= b1 del validador): Android niega el escaneo de una app que lo arranca más de 5 veces en 30 s (error 2, sin aviso: BLE ciego).
 * Cada flanco de modo pide un reinicio; solo se hace si caben (≤ SCAN_PER_30S en la ventana, contando TODO arranque de la app); si no,
 * se aplaza (un solo reintento en cola) hasta que quepa, y al hacerlo se lee el modo vigente. Nunca se para el escaneo para cambiarlo.
 */
class ReinicioEscaneo(
    private val en30: (Long) -> Int,
    private val arranca: () -> Unit,
    private val programa: (Long, Runnable) -> Unit,
    private val cancela: (Runnable) -> Unit,
    private val reintentoMs: Long = 2_000L,
    private val transferencia: (Long) -> Boolean = { false }, // n2: con transferencia en curso no se reinicia (se aplaza como el cupo)
) {
    private val reintento = Runnable { flanco(System.currentTimeMillis()) }
    @Volatile var aplazados = 0
    fun flanco(now: Long) {
        cancela(reintento)
        if (en30(now) < LinkConf.SCAN_PER_30S && !transferencia(now)) arranca()
        else { aplazados++; programa(reintentoMs, reintento) }
    }
    fun reintentoYa(now: Long) = flanco(now)
}
