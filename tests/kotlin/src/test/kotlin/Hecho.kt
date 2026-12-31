import com.nexo.ble.NetBg
import com.nexo.ble.NetBgRele

/**
 * Las pruebas de NetBg esperan EL HECHO, no un rato (26-12: con la máquina cargada, los topes de 5 a 20 s daban rojas falsas).
 * El tope es largo y solo corta un fallo de verdad: en verde no se espera ni un instante de más.
 */
internal object Hecho {
    // F-234: en los últimos 15 min del día UTC se escucha también la etiqueta de mañana y la cuenta de firmas sube (rojo de rev/62d59d3 a las 23:5x UTC).
    // Lo de la víspera lo mira NetBgVisperaTest; quien cuenta firmas parte siempre de mediodía. HORA_UTC=23.9 lo repite.
    fun mediodia() { val h = ((System.getenv("HORA_UTC")?.toDoubleOrNull() ?: 12.0) * 3_600_000L).toLong(); com.nexo.ble.NetBgVispera.ahora = { System.currentTimeMillis() / 86_400_000L * 86_400_000L + h } }
    fun horaReal() { com.nexo.ble.NetBgVispera.ahora = { System.currentTimeMillis() } }
    const val TOPE_MS = 60_000L

    fun espera(ms: Long = TOPE_MS, hecho: () -> Boolean): Boolean {
        val t0 = System.nanoTime()
        while (System.nanoTime() - t0 < ms * 1_000_000L) { if (hecho()) return true; Thread.sleep(20) }
        return hecho()
    }

    private fun campo(o: Any, n: String): Any? = o.javaClass.getDeclaredField(n).also { it.isAccessible = true }.get(o)

    @Suppress("UNCHECKED_CAST")
    fun reles(bg: NetBg): List<NetBgRele> { val m = campo(bg, "relays") as Map<String, NetBgRele>; return try { m.values.toList() } catch (e: ConcurrentModificationException) { emptyList() } }

    /** El relé ya contestó «no hay más» a lo que se le pidió, con lo que le aceptó al identificarse: desde aquí, lo que llega es en vivo. */
    private fun oye(r: NetBgRele): Boolean = synchronized(r) {
        r.ws?.open == true && (campo(r, "pedidas") as Set<*>).isNotEmpty() && campo(r, "porEose") == 0 && campo(r, "cerrada") == false &&
            (r.reto.isEmpty() || (campo(r, "alPedir") as Set<*>).isNotEmpty())
    }
    fun escucha(bg: NetBg, n: Int = 1): Boolean = espera { reles(bg).count { oye(it) } >= n }

    /** Consta que ese relé dejó oír la etiqueta de ayer de los contactos (F-152). */
    fun oyoLoDeAyer(bg: NetBg, r: NetBgRele): Boolean {
        val ayer = campo(bg, "tagsAyer") as Set<*>
        return ayer.isNotEmpty() && synchronized(r) { (campo(r, "oido") as Map<*, *>).keys.containsAll(ayer) }
    }
}
