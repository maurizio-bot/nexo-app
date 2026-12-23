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
    private val HORA36 = Regex("^(?:cc|gsn)([0-9a-z]{8})|^(?:avb|gvb|stm).*([0-9a-z]{8})$") // ids con la hora en base 36
    private val SENAL = Regex("^g?cs[0-9a-f]{12}$") // señales de llamada: caducan en segundos, nunca son de antes
    /** La hora (ms) que lleva el id de un mensaje, o null. */
    fun hora(id: String): Long? = HORA.find(id)?.groupValues?.get(1)?.toLongOrNull()
        ?: HORA36.find(id)?.groupValues?.drop(1)?.firstOrNull { it.isNotEmpty() }?.toLongOrNull(36)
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
     * cuadrar; si falta, solo vale lo preparado antes de esa hora, y solo como mensaje: nunca para llamar, colgar o buscar.
     * Lo que la app tiraría al abrirlo (otro remitente por dentro, otra versión de sobre) tampoco vale: si no, se confirmaría y se perdería.
     */
    fun vale(o: JSONObject, from: String, me: String, d: Long, sign: (String) -> String?): Boolean {
        if (o.optString("type") == "chat") {
            val q = (o.optJSONObject("payload")?.optString("senderNexoId") ?: "").trim()
            if (o.optInt("v", 1) != 1 || (q.isNotEmpty() && !q.equals(from.trim(), true))) return false
        }
        val s2 = o.optString("s2")
        if (s2.isEmpty()) {
            if (d <= 0L) return true
            val id = o.optString("msgId").ifEmpty { o.optString("m") }
            if (SENAL.matches(id) || o.optString("type").startsWith("nexo_") || uno(o, "cl") + uno(o, "cv") > 0 || o.optString("ce").isNotEmpty() || o.optString("cs").isNotEmpty()) return false
            val t = hora(id) ?: return true
            return t < d
        }
        val exp = sign(campos(o, from, me)) ?: return false
        return MessageDigest.isEqual(exp.toByteArray(Charsets.UTF_8), s2.toByteArray(Charsets.UTF_8))
    }
}
