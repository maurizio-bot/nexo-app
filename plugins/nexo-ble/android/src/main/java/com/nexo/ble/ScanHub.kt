package com.nexo.ble

/**
 * M1c paso A (03-12; docs/PLAN_BLUETOOTH_28-11.md paso 4, CALIDAD_CAMINOS M1c): el CUPO de escaneos de TODO el proceso en un solo sitio.
 * Hasta hoy cada uno arrancaba por su cuenta —la app (`startScan`: presencia, re-búsqueda, «Agregar», «Buscar a…»), la bandeja con la
 * app oculta (PluginBackground), el servicio sin la app (BleSinApp) y la búsqueda rápida de una dirección (PluginRx)— y el límite de
 * Android (5 `startScan` por 30 s POR APP; al 6.º deja de dar resultados, a veces sin avisar) solo lo contaba la app, y solo los suyos.
 * Ahora TODOS preguntan aquí antes de arrancar: como mucho 4 en la ventana para lo automático y el 5.º hueco solo para el usuario; nunca
 * un 6.º. Tras un «demasiado seguido» de Android (6/2) nadie arranca en 31 s; sin soporte (4), nada hasta que se encienda el Bluetooth.
 * Lleva la cuenta el mismo `ScanPlan` que hará de único escáner en el paso B (hoy solo cuenta: no arranca nada) y su foto sale en el
 * diagnóstico (§5.7 «escaneos por 30 s —máximo visto— y por hora»).
 * PORQUÉ: un escaneo que Android ignora en silencio = contactos que no aparecen y enlaces que no se rehacen sin que nadie lo vea.
 */
class ScanHub(private val plan: ScanPlan = ScanPlan()) {
    /** ¿Puede arrancar ahora? Si sí, ya queda contado. `usuario` = lo pidió la persona («Agregar», «Buscar a…»). */
    @Synchronized fun tryStart(quien: String, usuario: Boolean, now: Long): Boolean {
        val f = plan.foto(now)
        if (f.bloqueado) { negados++; ultimoNo = "$quien: ${f.motivo}"; return false }
        val tope = if (usuario) LinkConf.SCAN_PER_30S + 1 else LinkConf.SCAN_PER_30S
        if (f.en30 >= tope) { negados++; ultimoNo = "$quien: cupo ${f.en30}/30 s"; return false }
        plan.started(now); porQuien[quien] = (porQuien[quien] ?: 0) + 1
        return true
    }
    /** Cuánto falta para que quepa uno más (ms; 0 = ya cabe). Para que quien fue negado reintente a tiempo y no a ciegas. */
    @Synchronized fun waitMs(usuario: Boolean, now: Long): Long {
        val f = plan.foto(now)
        if (f.bloqueado) return if (f.bloqueadoHasta < 0) -1L else maxOf(0L, f.bloqueadoHasta - now)
        val tope = if (usuario) LinkConf.SCAN_PER_30S + 1 else LinkConf.SCAN_PER_30S
        return if (f.en30 < tope) 0L else LinkConf.SCAN_WINDOW_MS + LinkConf.SCAN_WINDOW_SLACK_MS
    }
    @Synchronized fun failed(codigo: Int, now: Long) { plan.failed(codigo, now) }
    @Synchronized fun btOn(now: Long) { plan.btOn(now) }
    @Synchronized fun btOff(now: Long) { plan.btOff(now) }
    /** Para el diagnóstico: en los últimos 30 s, el máximo visto, en la última hora, negados y por quién. */
    @Synchronized fun stats(now: Long): Map<String, Any> {
        val f = plan.foto(now)
        return linkedMapOf("en30" to f.en30, "max30" to f.max30, "porHora" to f.porHora, "negados" to negados, "ultimoNo" to ultimoNo,
            "porQuien" to HashMap(porQuien), "bloqueo" to f.motivo)
    }
    private var negados = 0; private var ultimoNo = ""; private val porQuien = HashMap<String, Int>()

    companion object { val shared = ScanHub() }
}
