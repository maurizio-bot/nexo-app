package com.nexo.ble

import org.json.JSONObject

/** El momento, sin la fecha del teléfono: [hoy] = GwRecipHome.hoy, [ms] = GwRecipHome.ahora, [el] = elapsedRealtime, [boot] = BOOT_COUNT. */
class BuscaHora(val hoy: Int, val ms: Long, val el: Long, val boot: Int)

/**
 * F-165/F-166: cuándo empieza otra cuenta del día (las 50 de quien busca, las 100 de quien es buscado). PORQUÉ aparte: un relé propio con la fecha atrasada y
 * reiniciar hacían volver el día, y con cada vuelta se renovaba la cuenta. Aquí el día solo avanza. Y si resulta que estaba adelantado, no se fía de
 * ninguna fecha anterior: hasta alcanzarlo, otra cuenta cada 24 horas de teléfono encendido, que es un reloj que nadie puede mover.
 */
internal class BuscaDia(j: JSONObject?) {
    private var d = j?.optInt("d") ?: 0; private var e = j?.optLong("e") ?: 0L; private var b = j?.optInt("b", -1) ?: -1
    private var real = j?.optLong("r") ?: 0L // encendido desde que empezó esta cuenta: de menos, nunca de más
    /** Qué cuenta es, de 1 en adelante. */
    var n = j?.optInt("n") ?: 0; private set
    fun json(): JSONObject = JSONObject().put("d", d).put("e", e).put("b", b).put("r", real).put("n", n)

    enum class Va { IGUAL, APUNTA, OTRA }
    /** OTRA = empieza otra cuenta. APUNTA = sigue la misma, pero conviene guardar lo que lleva encendido. */
    fun mira(h: BuscaHora): Va {
        val paso = if (h.boot == b && h.el >= e) h.el - e else h.el
        if (h.hoy > d || (h.hoy < d && real + paso >= DIA_MS)) { d = maxOf(d, h.hoy); n++; real = 0L; e = h.el; b = h.boot; return Va.OTRA }
        if (h.hoy == d || (h.boot == b && paso < APUNTA_MS)) return Va.IGUAL
        real += paso; e = h.el; b = h.boot; return Va.APUNTA
    }
    private companion object { const val DIA_MS = 86_400_000L; const val APUNTA_MS = 600_000L }
}

/** Un texto en disco. PORQUÉ: SharedPreferences cambia lo que se lee aunque diga que no pudo escribir; al fallar se repone lo de antes. */
internal class BuscaDisco(private val lee: () -> String, private val guarda: (String) -> Boolean) {
    fun lee(): String = lee.invoke()
    fun guarda(s: String): Boolean { val antes = lee(); if (guarda.invoke(s)) return true; guarda.invoke(antes); return false }
}
