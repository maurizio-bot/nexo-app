package com.nexo.ble

/**
 * F-234: qué días escucha la parte nativa (igual que la app: net_link_shared._diasEscucho). Hoy y ayer y, SOLO en los últimos 15 min del día UTC,
 * también mañana: quien tiene el reloj algo adelantado ya escribe en la etiqueta de mañana y no se le oía hasta mi medianoche. Son las mismas que
 * tocarían al cambiar el día, pedidas un poco antes; hasta entonces no cuentan para la marca del relé (NetBgRele.quiere): lo hacen con el día nuevo.
 */
object NetBgVispera {
    const val DIA_MS = 86_400_000L
    const val MS = 15 * 60_000L
    /** El reloj de las etiquetas (las pruebas lo ponen al filo de la medianoche). */
    @Volatile var ahora: () -> Long = { System.currentTimeMillis() }
    fun dias(now: Long): IntArray = if (DIA_MS - Math.floorMod(now, DIA_MS) <= MS) intArrayOf(0, -1, 1) else intArrayOf(0, -1)
}
