package com.nexo.ble

import org.json.JSONObject

/** El momento, sin la fecha del teléfono: [hoy] = GwRecipHome.hoy, [ms] = GwRecipHome.ahora, [el] = elapsedRealtime, [boot] = BOOT_COUNT. */
class BuscaHora(val hoy: Int, val ms: Long, val el: Long, val boot: Int)

/**
 * F-165/F-166: desde cuándo se cuenta lo de hoy (las 50 de quien busca, las 100 de quien es buscado). PORQUÉ aparte: con un relé propio con la fecha movida, hacia
 * atrás o hacia delante, y reiniciar, el día iba y volvía, y con cada vuelta se renovaba la cuenta. Con la fecha en su sitio cuenta lo gastado en ese día.
 * Con una anterior a otra ya vista no se fía de ninguna: cuenta lo de las últimas 24 horas de teléfono ENCENDIDO, que nadie puede mover, sea del día que sea.
 */
internal class BuscaDia(j: JSONObject?) {
    private var d = j?.optInt("d") ?: 0; private var e = j?.optLong("e") ?: 0L; private var b = j?.optInt("b", -1) ?: -1
    private var ini = j?.optLong("i") ?: 0L
    /** Cuánto lleva encendido, sumando arranques: de menos, nunca de más. Es lo que se apunta de cada cosa gastada. */
    var total = j?.optLong("t") ?: 0L; private set
    /** Lo gastado en [desde] o después cuenta; lo de antes de [viejas] ya no contará nunca. */
    var desde = 0L; private set
    val viejas get() = minOf(ini, total - DIA_MS + 1)
    fun json(): JSONObject = JSONObject().put("d", d).put("e", e).put("b", b).put("i", ini).put("t", total)

    /** Pone [desde] al día. true = conviene guardar, aunque no se gaste nada, para no perder lo que lleva encendido. */
    fun mira(h: BuscaHora): Boolean {
        val otro = h.boot != b || h.el < e; val paso = if (otro) h.el else h.el - e; val atras = h.hoy < d
        total += paso; e = h.el; b = h.boot
        if (h.hoy > d) { d = h.hoy; total++; ini = total }
        desde = if (atras) maxOf(0L, total - DIA_MS + 1) else ini // nunca negativo: -1 es «sin contar»
        return atras && (otro || paso >= APUNTA_MS)
    }
    private companion object { const val DIA_MS = 86_400_000L; const val APUNTA_MS = 600_000L }
}

/** Un texto en disco. PORQUÉ: SharedPreferences cambia lo que se lee aunque diga que no pudo escribir; al fallar se repone lo de antes. */
internal class BuscaDisco(private val lee: () -> String, private val guarda: (String) -> Boolean) {
    fun lee(): String = lee.invoke()
    fun guarda(s: String): Boolean { val antes = lee(); if (guarda.invoke(s)) return true; guarda.invoke(antes); return false }
}
