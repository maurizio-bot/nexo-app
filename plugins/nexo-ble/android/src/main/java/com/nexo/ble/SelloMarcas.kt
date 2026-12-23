package com.nexo.ble

import org.json.JSONObject
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
 * Segundo sello de pareja (`s2`): ata al mensaje lo que aquí se lee de él sin poder abrirlo (callado, llamada, vídeo, colgar, grupo, tipo de
 * adjunto) y su texto cifrado. Gemelo exacto de src/ui/sello_marcas.js. `sl` (BgInbox.sealCheck) se sigue comprobando igual, además.
 * Sin dependencias de Android: se prueba en JVM (SinAppCoreTest).
 */
object SelloMarcas {
    /** Por contacto: desde cuándo (ms, su reloj) pone `s2` en todo lo que manda. Lo da la app con las claves (setAckKeys). */
    val desde = ConcurrentHashMap<String, Long>()
    fun de(nx: String): Long = desde[nx.lowercase()] ?: 0L

    private val HORA = Regex("^[A-Za-z]{2,6}_?(\\d{13})")
    private fun uno(o: JSONObject, k: String) = if (o.optInt(k) == 1) 1 else 0

    fun campos(o: JSONObject, from: String, me: String): String {
        val m = o.optString("type") == "chat" && o.optString("msgId").isNotEmpty() // lo mismo que mira BgInbox.classify
        val huella = if (m) hex(o.optJSONObject("payload")?.optString("text") ?: "") else o.optString("a").substringBefore('n')
        return listOf("msg2", if (m) "m" else o.optString("t") + o.optString("type"), if (m) o.optString("msgId") else o.optString("m"), from.lowercase(), me.lowercase(),
            (if (m) o.optString("to") else o.optString("dt")).trim().lowercase(), uno(o, "q"), uno(o, "cl"), uno(o, "cv"),
            o.optString("ce"), o.optString("g"), o.optString("cs"), o.optString("tp"), huella).joinToString("|")
    }
    private fun hex(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    /**
     * ¿Vale lo que se lee de este mensaje? [d] = desde cuándo su contacto pone `s2` (0 = no lo ha dicho: versión anterior). Si viene, tiene que
     * cuadrar; si falta, solo vale lo preparado antes de esa hora. Una señal de llamada (cs…) no lleva hora y nunca es de antes: caduca en segundos.
     */
    fun vale(o: JSONObject, from: String, me: String, d: Long, sign: (String) -> String?): Boolean {
        val s2 = o.optString("s2")
        if (s2.isEmpty()) {
            if (d <= 0L) return true
            val id = o.optString("msgId").ifEmpty { o.optString("m") }
            if (BgInbox.CALL_ID.matches(id)) return false
            val t = HORA.find(id)?.groupValues?.get(1)?.toLongOrNull() ?: return true
            return t < d
        }
        val exp = sign(campos(o, from, me)) ?: return false
        return MessageDigest.isEqual(exp.toByteArray(Charsets.UTF_8), s2.toByteArray(Charsets.UTF_8))
    }
}
