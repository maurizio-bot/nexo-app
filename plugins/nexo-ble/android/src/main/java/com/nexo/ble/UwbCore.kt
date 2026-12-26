package com.nexo.ble

import org.json.JSONObject

/**
 * D-19 (UWB en el modo concierto), la parte sin Android: comprueba lo que la app pide antes de tocar la radio y lleva el ritmo y los
 * plazos de una medida. La sesión de verdad está en UwbSesion.kt; lo que se acuerdan los dos teléfonos, en src/ui/uwb_cerca.js.
 */
object UwbCore {
    const val CONFIG = 3                 // CONFIG_PROVISIONED_UNICAST_DS_TWR: la clave de 16 bytes viaja cifrada de un teléfono al otro
    const val AVISO_MS = 900L            // la pantalla pinta una vez por segundo: más avisos solo gastarían procesador
    const val SIN_NADIE_MS = 15_000L     // sin una sola medida en este rato, se apaga la radio
    const val TOPE_MS = 21 * 60_000L     // la búsqueda dura 20 min; esto es solo el respaldo
    private val CANALES = setOf(5, 6, 8, 9, 10, 12, 13, 14)
    private val PREAMBULOS = (9..12).toSet() + (25..32).toSet()

    class Pedido(val sesion: Int, val inicia: Boolean, val mia: ByteArray, val suya: ByteArray, val clave: ByteArray, val canal: Int, val preambulo: Int)

    /** Lo pedido por la app, o null si algo no cuadra (nunca se arranca la radio con datos a medias). */
    fun pedido(j: JSONObject): Pedido? {
        val s = j.optInt("s", 0)
        val mia = hex(j.optString("mia")); val suya = hex(j.optString("suya")); val k = hex(j.optString("k"))
        val c = j.optInt("c", -1); val q = j.optInt("q", -1)
        if (s <= 0 || !j.has("inicia") || !dir(mia) || !dir(suya) || mia.contentEquals(suya)) return null
        if (k == null || k.size != 16 || k.all { it == k[0] } || c !in CANALES || q !in PREAMBULOS) return null
        return Pedido(s, j.optBoolean("inicia"), mia!!, suya!!, k, c, q)
    }

    // 2 bytes; ni todo ceros ni la dirección «a todos»
    private fun dir(b: ByteArray?) = b != null && b.size == 2 && !b.all { it == 0.toByte() } && !b.all { it == 0xFF.toByte() }

    private fun hex(s: String?): ByteArray? {
        if (s.isNullOrEmpty() || s.length % 2 != 0 || !s.all { it in '0'..'9' || it in 'a'..'f' }) return null
        return ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    }

    /** Ritmo de una sesión: qué medida se cuenta a la app y cuándo hay que apagar. `now`: reloj que no da saltos. */
    class Ritmo(private val desde: Long) {
        private var aviso = -1L
        private var ultima = desde
        fun medida(now: Long): Boolean {
            ultima = now
            if (aviso >= 0 && now - aviso < AVISO_MS) return false
            aviso = now; return true
        }
        fun apagar(now: Long): String? = when {
            now - ultima >= SIN_NADIE_MS -> "sin_nadie"
            now - desde >= TOPE_MS -> "tope"
            else -> null
        }
    }
}
