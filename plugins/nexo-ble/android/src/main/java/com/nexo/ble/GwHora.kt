package com.nexo.ble

import org.json.JSONObject

/**
 * F-150: la hora con la que se cuentan los días del internet prestado. PORQUÉ: adelantando la fecha del teléfono se acababa la semana de recorte
 * y se renovaban los 50 KB. Dentro de un mismo arranque manda el reloj que nadie puede mover (elapsedRealtime) y la fecha del teléfono no se mira;
 * tras reiniciar se sigue desde la última hora sabida y se pone en hora con un relé, la red de Android o quien me presta internet.
 * Sin reloj ni disco propios: quien llama pasa las horas (tel = la del teléfono, el = elapsedRealtime, boot = BOOT_COUNT) y guarda texto().
 */
class GwHora(texto: String?) {
    private var o = 0L        // hora = o + elapsedRealtime
    private var b = -1        // arranque del que es `o`
    private var v = 0         // 0 = sin comprobar en este arranque, 1 = dicha por quien me presta, 2 = comprobada
    private var u = 0L        // última hora sabida
    private var e = 0L        // elapsedRealtime de entonces
    private var d = 0         // último día contado

    init {
        val j = try { JSONObject(texto ?: "") } catch (_: Exception) { JSONObject() }
        o = j.optLong("o"); b = j.optInt("b", -1); v = j.optInt("v").coerceIn(0, 2); u = j.optLong("u").coerceAtLeast(0); e = j.optLong("e"); d = j.optInt("d")
    }

    fun texto(): String = JSONObject().put("o", o).put("b", b).put("v", v).put("u", u).put("e", e).put("d", d).toString()
    /** Lo que obliga a guardar ya; lo demás (la última hora sabida) puede esperar a APUNTA_MS. */
    fun marca(): String = "$o,$b,$v,$d"
    fun sabida(): Long = u
    /** Dicha en este arranque por un relé o por la red, no por la fecha del teléfono. */
    fun segura(): Boolean = v == 2
    /** F-178: dicha al menos por quien me presta. Con la fecha del teléfono a secas no se renueva el mes. */
    fun dichaPorOtro(): Boolean = v >= 1
    /** El último día contado, sin avanzarlo: al arrancar, el del proceso anterior. */
    fun ultimoDia(): Int = d

    fun ahora(tel: Long, el: Long, boot: Int): Long {
        if (b != boot || u <= 0 || el < e) { o = (if (u > 0) u else tel) - el; b = boot; v = 0 }
        u = o + el; e = el
        return u
    }

    /** La hora de un relé o de la red. Si dos no coinciden vale la menor: un relé propio con la hora adelantada no regala días. */
    fun comprobada(ms: Long, tel: Long, el: Long, boot: Int) {
        if (ms < MINIMA) return
        ahora(tel, el, boot)
        val n = ms - el
        o = if (v == 2) minOf(o, n) else n
        v = 2; u = o + el
    }

    /** La hora de quien me presta. Solo adelanta, y nunca más allá de la de este teléfono: harían falta los dos mintiendo. */
    fun dicha(ms: Long, tel: Long, el: Long, boot: Int) {
        ahora(tel, el, boot)
        if (v == 2 || ms < MINIMA) return
        val n = minOf(ms, tel) - el
        if (n >= o) { o = n; v = 1; u = o + el }
    }

    /** El día, en la zona del teléfono. No vuelve atrás por cambiar de zona (ir y volver renovaba los 50 KB cada vez). */
    fun dia(tel: Long, el: Long, boot: Int, tz: java.util.TimeZone): Int {
        val n = GwRecip.dia(ahora(tel, el, boot), tz)
        if (d - n !in 1..ZONAS_DIAS) d = n
        return d
    }

    companion object {
        const val MINIMA = 1_767_225_600_000L // 1-1-2026: una hora de antes es un reloj sin poner
        const val APUNTA_MS = 600_000L
        private const val ZONAS_DIAS = 2 // entre las zonas más lejanas hay 26 h

        /** La cabecera Date de una respuesta HTTP, o 0. */
        fun cabecera(linea: String): Long {
            if (!linea.startsWith("date:", ignoreCase = true)) return 0L
            return try { java.time.ZonedDateTime.parse(linea.substring(5).trim(), java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant().toEpochMilli() } catch (_: Exception) { 0L }
        }
    }
}
