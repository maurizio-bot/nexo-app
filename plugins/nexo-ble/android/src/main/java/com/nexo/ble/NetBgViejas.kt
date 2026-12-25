package com.nexo.ble

import org.json.JSONObject

/**
 * F-176 (dueño 25-12): MI BUZÓN DE LOS DÍAS DE ANTES DE AYER, UNA VEZ AL DÍA POR RELÉ. Una solicitud, un «sí» o un aviso de Fénix se manda una sola
 * vez, en la etiqueta de ese día, y solo se escuchaban hoy y ayer: con el teléfono apagado más tiempo se perdía, aunque el relé la guarda 7 días.
 * Igual que la app (net_req.js _viejas…). Queda hecho cuando el relé termina de contestar, y se recuerda aunque el proceso muera (lee y guarda los
 * pone NetBgHome). La cuenta de la app es otra: a un relé se le pueden pedir una vez con ella y otra sin ella.
 */
object NetBgViejas {
    const val DIAS = 3 // SOLICITUD_DIAS de la app
    const val DIA_MS = 86_400_000L
    @Volatile var lee: () -> String = { "" }
    @Volatile var guarda: (String) -> Unit = { }
    private var at: HashMap<String, Long>? = null
    @Volatile private var yo = "" // de qué cuenta: con otra en este teléfono, el buzón es otro
    private fun k(url: String) = "$yo $url"

    private fun mapa(): HashMap<String, Long> = at ?: HashMap<String, Long>().also { m ->
        at = m
        try { val o = JSONObject(lee()); o.keys().forEach { m[it] = o.optLong(it) } } catch (_: Exception) { }
    }
    @Synchronized fun toca(url: String, now: Long): Boolean { val a = mapa()[k(url)] ?: 0L; return a <= 0 || a > now || now - a >= DIA_MS }
    @Synchronized fun hecho(url: String, now: Long) {
        val m = mapa(); m[k(url)] = now; m.values.removeAll { now - it >= DIA_MS }
        try { guarda(JSONObject(m as Map<*, *>).toString()) } catch (_: Exception) { }
    }
    @Synchronized fun olvida() { at = null }

    /** Etiqueta → su clave, de cada uno de esos días. */
    fun etiquetas(me: String): Map<String, ByteArray> {
        yo = Integer.toHexString(me.hashCode())
        return if (me.isEmpty()) emptyMap() else (2..DIAS).associate { o -> NetBg.reqKey(me, NetBg.day(-o)).let { Secp256k1.hex(Secp256k1.xOnly(it)) to it } }
    }
    /** Desde cuándo pedirlas: el primero de esos días, con una hora de margen. */
    fun desde(now: Long): Long = (now / DIA_MS - DIAS) * DIA_MS - 3_600_000L
}
