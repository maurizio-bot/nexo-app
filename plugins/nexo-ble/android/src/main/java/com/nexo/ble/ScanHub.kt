package com.nexo.ble

/**
 * M1c (docs/PLAN_BLUETOOTH_28-11.md paso 4, CALIDAD_CAMINOS M1c): UN SOLO ESCÁNER para todo el proceso. PURO (sin Android; ScanHubTest).
 *
 * Paso A (03-12): todos preguntaban aquí antes de arrancar (solo el cupo). Paso B (06-12): ya nadie arranca por su cuenta. La app
 * («Agregar», «Buscar a…», la vuelta a la app, el calendario de un contacto en falla, el puente Jump), la bandeja con la app oculta
 * (PluginBackground), el servicio sin la app (BleSinApp) y la búsqueda rápida de una dirección (PluginRx) PIDEN aquí ([request]) y
 * [ScanPlan] DECIDE: quién entra en el escaneo en marcha (no se reinicia: se alarga), el cupo de Android de todo el proceso (4 por 30 s
 * para lo automático, el 5.º del usuario, nunca un 6.º), el ritmo con una transferencia (como mucho uno cada 60 s, sin parar del todo)
 * y la recuperación de los fallos de Android (31 s tras un 6/2; 1,5→12 s tras un 3/5). Quien ejecuta las acciones con Android es
 * `ScanRunner` (un solo `startScan` con un solo callback que reparte los resultados a todos).
 * PORQUÉ: cada uno arrancaba el suyo y el límite de Android (5 `startScan` por 30 s POR APP; al 6.º deja de dar resultados, a veces sin
 * avisar) se pasaba sin que nadie lo viera: contactos que no aparecen y enlaces que no se rehacen. Además dos escaneos a la vez (la app
 * y la bandeja) gastaban dos arranques para lo mismo.
 */
class ScanHub(private val plan: ScanPlan = ScanPlan()) {

    /** Lo que dice quien pide (texto de la app o del nativo) → quién es para el plan. */
    fun who(s: String?): ScanPlan.Who = when ((s ?: "").lowercase()) {
        "usuario" -> ScanPlan.Who.USUARIO
        "presencia" -> ScanPlan.Who.PRESENCIA
        "puente" -> ScanPlan.Who.PUENTE
        "bandeja", "oculto", "sinapp" -> ScanPlan.Who.BANDEJA
        "rapida" -> ScanPlan.Who.RAPIDA
        else -> ScanPlan.Who.CALENDARIO   // «auto», «calendario» o sin decir: una vuelta de búsqueda de la app
    }

    /** Alguien pide escanear. `xfer` = hay una transferencia por Bluetooth que avanza (lo dice quien la ve; caduca a los 30 s). */
    @Synchronized fun request(quien: ScanPlan.Who, durMs: Long, now: Long, sinFiltro: Boolean = false, xfer: Boolean? = null): List<ScanPlan.Action> {
        val antes = ArrayList<ScanPlan.Action>()
        if (xfer != null) antes.addAll(transferencia(xfer, now))
        caduca(now, antes)
        val out = junta(antes, cuenta(plan.request(quien, durMs, now, 0L, sinFiltro), now))
        if (!plan.dentro(quien)) { esperas++; ultimaEspera = "${quien.name.lowercase()}: " + motivo(quien == ScanPlan.Who.USUARIO, now) }
        return out
    }
    @Synchronized fun cancel(quien: ScanPlan.Who, now: Long) = cuenta(plan.cancel(quien, now), now)
    @Synchronized fun started(now: Long) = cuenta(plan.started(now), now)
    @Synchronized fun stopped(now: Long) = cuenta(plan.stopped(now), now)
    @Synchronized fun failed(codigo: Int, now: Long) = cuenta(plan.failed(codigo, now), now)
    @Synchronized fun btOn(now: Long) = cuenta(plan.btOn(now), now)
    @Synchronized fun btOff(now: Long): List<ScanPlan.Action> { despierta = 0L; return plan.btOff(now) }
    @Synchronized fun tick(now: Long): List<ScanPlan.Action> { val antes = ArrayList<ScanPlan.Action>(); caduca(now, antes); return junta(antes, cuenta(plan.tick(now), now)) }
    @Synchronized fun transferencia(activa: Boolean, now: Long): List<ScanPlan.Action> {
        xferHasta = if (activa) now + XFER_TTL_MS else 0L
        if (activa == xferOn) return emptyList()
        xferOn = activa
        return cuenta(plan.transferencia(activa, now), now)
    }

    /** La foto del plan (para la app: ¿escanea?, quién pide; y para el diagnóstico). */
    @Synchronized fun foto(now: Long): ScanPlan.Foto = plan.foto(now)
    /** ¿Está quien pide dentro del escaneo en marcha? */
    @Synchronized fun dentro(quien: ScanPlan.Who): Boolean = plan.dentro(quien)

    /** Cuánto le falta a quien pide para entrar en un escaneo (ms; 0 = ya está dentro; -1 = no puede: Bluetooth apagado / sin soporte). */
    @Synchronized fun waitMs(quien: ScanPlan.Who, now: Long): Long {
        if (plan.dentro(quien)) return 0L
        val f = plan.foto(now)
        if (f.bloqueado && f.bloqueadoHasta < 0) return -1L
        return if (despierta > now) despierta - now else 1L
    }

    /** Por qué espera quien pide (para el registro y el diagnóstico). */
    @Synchronized fun motivo(usuario: Boolean, now: Long): String {
        val f = plan.foto(now)
        if (f.bloqueado) return f.motivo
        val tope = LinkConf.SCAN_PER_30S + if (usuario) LinkConf.SCAN_USER_EXTRA else 0
        if (f.en30 >= tope) return "cupo ${f.en30}/30 s"
        if (f.transferencia && !usuario) return "transferencia"
        return "turno"
    }

    /** Para el diagnóstico (§5.7): en 30 s, el máximo visto, en la última hora, cuántas peticiones esperaron su turno y quién arrancó. */
    @Synchronized fun stats(now: Long): Map<String, Any> {
        val f = plan.foto(now)
        return linkedMapOf("en30" to f.en30, "max30" to f.max30, "porHora" to f.porHora, "negados" to esperas, "ultimoNo" to ultimaEspera,
            "porQuien" to HashMap(porQuien), "bloqueo" to f.motivo, "piden" to f.piden.joinToString(","), "xfer" to f.transferencia)
    }

    /** F-92 C33: los escaneos que arrancaron HOY (hora del teléfono) y el máximo en 30 s; lo de procesos anteriores lo suma LinkDia. */
    data class Hoy(val dia: Long, val n: Int, val max: Int)
    @Volatile var diaDe: (Long) -> Long = { LinkDia.dia(it) }
    private var hoy = Hoy(-1L, 0, 0)
    @Synchronized fun hoy(now: Long): Hoy { val d = diaDe(now); if (d != hoy.dia) hoy = Hoy(d, 0, 0); return hoy }

    // ── por dentro ──
    private var esperas = 0; private var ultimaEspera = ""; private val porQuien = HashMap<String, Int>()
    private var xferOn = false; private var xferHasta = 0L; private var despierta = 0L

    private fun caduca(now: Long, out: MutableList<ScanPlan.Action>) {
        if (xferOn && xferHasta in 1..now) { xferOn = false; xferHasta = 0L; out.addAll(cuenta(plan.transferencia(false, now), now)) }
    }

    /** Lleva la cuenta de quién arrancó y de cuándo hay que despertar. */
    private fun cuenta(a: List<ScanPlan.Action>, now: Long): List<ScanPlan.Action> {
        for (x in a) if (x is ScanPlan.Action.Start) { val q = plan.foto(now).ultimoQuien.lowercase(); porQuien[q] = (porQuien[q] ?: 0) + 1; val h = hoy(now); hoy = h.copy(n = h.n + 1, max = maxOf(h.max, plan.foto(now).en30)) }
        despierta = (a.lastOrNull { it is ScanPlan.Action.WakeAt } as? ScanPlan.Action.WakeAt)?.hora ?: 0L
        return a
    }

    /** Dos llamadas al plan seguidas: manda el despertador de la ÚLTIMA (si no trae, no hay nada pendiente). */
    private fun junta(antes: List<ScanPlan.Action>, ultima: List<ScanPlan.Action>): List<ScanPlan.Action> =
        antes.filter { it !is ScanPlan.Action.WakeAt } + ultima

    companion object {
        /** Una transferencia de la que no se vuelve a oír en 30 s ya no frena el escaneo (quien la veía pudo quedarse dormido). */
        const val XFER_TTL_MS = 30_000L
        val shared = ScanHub()
    }
}
