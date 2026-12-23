package com.nexo.ble

/**
 * WdWarm — las decisiones PURAS (sin Android) del grupo de Wi-Fi Direct PREPARADO (F-30, dueño 25-11 y 22-12): lo monta quien va a recibir cuando
 * el otro abre el chat y no hay otro camino, para que el primer archivo no espere el montaje. Lo usa PluginWdListo.kt; prueba: WdWarmTest en JVM.
 */
object WdWarm {
    /** Sin usarse este rato, se baja (batería). El mismo valor en la app: LISTO_MS de wd_listo.js. */
    const val IDLE_TTL_MS = 45_000L
    /** Si Android no contesta al montarlo en este rato, se da por fallido y quien esperaba sigue con el montaje normal. */
    const val ARM_WATCH_MS = 4_000L
    /** Cada cuánto se mira, mientras está montado, si ya venció o si el teléfono se conectó a su Wi-Fi normal. */
    const val MIRAR_MS = 5_000L

    /** Cuánto aguanta: lo que pide la app, nunca más que IDLE_TTL_MS. */
    fun ttl(pedido: Long): Long = if (pedido in 1 until IDLE_TTL_MS) pedido else IDLE_TTL_MS

    /** ¿Se monta? null = sí; si no, el código del motivo. Nunca encima del Wi-Fi normal, de una transferencia ni de otro grupo. */
    fun noMontar(wifiOn: Boolean, apMhz: Int, ocupado: Boolean, hayGrupo: Boolean): String? = when {
        !wifiOn -> "WD_WIFI_OFF"
        apMhz > 0 -> "WD_AP"
        ocupado || hayGrupo -> "WD_BUSY"
        else -> null
    }

    /** ¿Se baja ya? `edadMs` con el reloj que sigue contando con el teléfono dormido. */
    fun bajar(edadMs: Long, ttlMs: Long, apMhz: Int): Boolean = edadMs >= ttlMs || apMhz > 0

    /** ¿Vale el grupo preparado para `nombre` y el contacto `listoNx` para la oferta de `nx`? Solo si es el mismo contacto y Android lo sigue teniendo. */
    fun sirve(listoNx: String, nombre: String, nx: String?, grupoActual: String?): Boolean =
        listoNx.isNotEmpty() && listoNx == nx && nombre.isNotEmpty() && nombre == grupoActual
}
