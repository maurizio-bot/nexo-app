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
    /** Hay algo que apuntar aunque no se cambie nada más: ver [cuenta]. */
    var apunta = false
    private var mucho = false
    val viejas get() = minOf(ini, total - DIA_MS + 1)
    fun json(): JSONObject = JSONObject().put("d", d).put("e", e).put("b", b).put("i", ini).put("t", total)

    /** Suma lo encendido hasta [h]. Repetirlo con la misma hora no suma, y una tomada antes que otra ya vista (otro hilo) tampoco: no es un reinicio. */
    fun pasa(h: BuscaHora) {
        val otro = h.boot != b || (h.boot < 0 && h.el < e); val paso = if (otro) h.el else maxOf(0L, h.el - e)
        total += paso; e = if (otro) h.el else maxOf(e, h.el); b = h.boot; if (otro || paso >= APUNTA_MS) mucho = true
    }
    /**
     * ¿Se conserva? PORQUÉ: la hora puede dar un salto (un relé con la fecha mal, un reinicio) y corregirse después; lo que se borra por ella ya no vuelve. Lo
     * [caducada] se esconde, y se borra a las 24 horas ENCENDIDO de estar así. Lo que llegó después de ahora, tras 24 horas así, pasa a haber llegado cuando se vio.
     */
    fun cuenta(x: BuscaEdad, caducada: Boolean, ms: Long, llego: Boolean = true): Boolean {
        x.viva = !caducada; val van = if (caducada) 1 else if (llego && x.at > ms) -1 else 0
        if (van == 0) { if (x.raro != 0L) { x.raro = 0L; apunta = true }; return true }
        if (x.raro * van <= 0) { x.raro = van * (total + 1); apunta = true; return true } // total + 1: el 0 es «nada raro»
        val lleva = total + 1 - x.raro * van; if (lleva < DIA_MS) { if (mucho) apunta = true; return true }
        apunta = true; if (caducada) return false
        x.at = ms - lleva; x.raro = 0L; return true
    }

    /** Pone [desde] al día. true = conviene guardar, aunque no se gaste nada, para no perder lo que lleva encendido. */
    fun mira(h: BuscaHora): Boolean {
        pasa(h); val atras = h.hoy < d
        if (h.hoy > d) { d = h.hoy; total++; ini = total }
        // Nunca más atrás de 24 horas encendido: si la fecha se adelantó un rato, ini es de entonces y al llegar ese día contaría lo de todos los de en medio
        desde = maxOf(0L, total - DIA_MS + 1, if (atras) 0L else ini) // nunca negativo: -1 es «sin contar»
        return atras && mucho
    }
    private companion object { const val DIA_MS = 86_400_000L; const val APUNTA_MS = 600_000L }
}

/** Cuándo llegó algo ([at]) y desde cuándo su hora es rara ([raro]: BuscaDia.cuenta). [viva]: no ha caducado; lo demás está escondido, no borrado. */
internal class BuscaEdad(var at: Long, var raro: Long = 0L) { var viva = true }

/** Un texto en disco. PORQUÉ: SharedPreferences cambia lo que se lee aunque diga que no pudo escribir; al fallar se repone lo de antes. */
internal class BuscaDisco(private val lee: () -> String, private val guarda: (String) -> Boolean) {
    fun lee(): String = lee.invoke()
    fun guarda(s: String): Boolean { val antes = lee(); if (guarda.invoke(s)) return true; guarda.invoke(antes); return false }
}
