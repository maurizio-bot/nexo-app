package com.nexo.ble

/**
 * P3 de la coordinación de caminos (docs/COORDINACION_CAMINOS.md §5 y §9), gemelo de `reglaP3` de la app (src/ui/calidad_live.js):
 * la regla común con lo que cada teléfono dice de sí (su «est»). Mismos casos: tests/vectores/regla_p3.json (EstReglaTest y
 * tests/sim/reglap3vec.js); si se cambia una sin la otra, fallan.
 *  · él LLENO (enlaces usados = tope, 6 si no lo dice) y SIN enlace conmigo → no se le pide uno nuevo si hay internet (tendría que soltar
 *    a otro); sin internet SÍ (Bluetooth es la emergencia).
 *  · batería baja (< 15 % sin cargar) de cualquiera de los dos → no se monta Wi-Fi Direct si internet lo lleva.
 * PORQUÉ (dueño 20-11 «NEXO = todos los caminos»): ninguna regla cierra un camino; solo elige entre los que hay.
 *
 * Con la app cerrada o muerta nadie lee el «est» de los saludos: la app, cuando lo recibe, se lo pasa al nativo (`setPeerEst`) y aquí se
 * recuerda 5 min como en la app (`Peers`), para que la bandeja que llama por Bluetooth sin la app (BleSinApp) siga la misma regla.
 */
object EstRegla {
    const val CAP = 6
    /** Lo que importa del «est»: enlaces usados (`l` en la app), tope (`L`; 0 = no lo dijo), batería baja (`b`, 1 = sí). null = «no sé». */
    data class Est(val usados: Int = 0, val tope: Int = 0, val baja: Int = 0)
    data class Res(val pedirBt: Boolean, val wd: Boolean, val por: List<String>)

    fun lleno(e: Est?): Boolean = e != null && e.usados >= (if (e.tope > 0) e.tope else CAP)

    fun regla(mio: Est?, suyo: Est?, netOk: Boolean, enlace: Boolean): Res {
        var pedirBt = true; var wd = true; val por = ArrayList<String>()
        if (lleno(suyo) && !enlace && netOk) { pedirBt = false; por.add("él lleno") }
        val bajaAqui = mio != null && mio.baja == 1; val bajaEl = suyo != null && suyo.baja == 1
        if ((bajaAqui || bajaEl) && netOk) { wd = false; por.add("batería baja " + if (bajaAqui) "aquí" else "en él") }
        return Res(pedirBt, wd, por)
    }

    /** Lo último que la app supo de cada contacto; vale TTL_MS (después, «no sé»: no cambia nada). */
    class Peers(private val ttlMs: Long = TTL_MS) {
        private val m = HashMap<String, Pair<Est, Long>>()
        @Synchronized fun put(nx: String, e: Est, now: Long) { m[nx.trim().lowercase()] = e to now; if (m.size > 300) m.keys.firstOrNull()?.let { m.remove(it) } }
        @Synchronized fun get(nx: String, now: Long): Est? { val p = m[nx.trim().lowercase()] ?: return null; return if (now - p.second <= ttlMs) p.first else null }
    }
    const val TTL_MS = 5 * 60_000L // = EST_VIGENTE_MS de la app
    val peers = Peers()
}
