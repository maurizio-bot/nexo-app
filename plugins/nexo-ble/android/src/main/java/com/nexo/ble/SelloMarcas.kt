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
    private fun hexDe(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
    fun hex(s: String) = hexDe(MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8)))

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
            if (conEntero(o)) return false // quien pone esa marca pone siempre `s2`
            if (d <= 0L) return true
            val id = o.optString("msgId").ifEmpty { o.optString("m") }
            if (SENAL.matches(id) || o.optString("type").startsWith("nexo_") || uno(o, "cl") + uno(o, "cv") > 0 || o.optString("ce").isNotEmpty() || o.optString("cs").isNotEmpty()) return false
            val t = hora(id) ?: return true
            return t < d
        }
        val exp = sign(campos(o, from, me)) ?: return false
        return igual(exp, s2)
    }
    private fun igual(a: String, b: String) = MessageDigest.isEqual(a.toByteArray(Charsets.UTF_8), b.toByteArray(Charsets.UTF_8))

    /** ¿La marca de este trozo dice que el envío lleva el sello de su contenido entero (`s3`)? La marca va atada en `s2`. */
    fun conEntero(o: JSONObject): Boolean = !o.has("msgId") && o.optString("a").startsWith("H")
    private val AJENOS = listOf("data", "idx", "total", "from", "type", "msgId")
    /** Un trozo con esa marca solo vale escrito como lo escribe la app: mismos nombres y mismos tipos. */
    fun limpio(o: JSONObject): Boolean = AJENOS.none { o.has(it) } && o.opt("i") is Int && o.opt("n") is Int && listOf("t", "m", "a", "d").all { o.opt(it) is String } &&
        o.getString("d").isNotEmpty() && (!o.has("k") || o.opt("k") is String) && (!o.has("ro") || (o.opt("ro") as? Int ?: 0) > 0)
    /**
     * Con todos los trozos de un envío en disco y antes de confirmarlo: ¿son los que mandó [from]? [trozos] = los de un intento, en el orden en
     * que se guardaron (la app se queda con el primero de cada número). Sin la marca (versión anterior) no hay con qué compararlo: como siempre.
     */
    fun entero(trozos: List<JSONObject>, n: Int, from: String, me: String, sign: (String) -> String?): Boolean {
        val l = arrayOfNulls<JSONObject>(n)
        for (o in trozos) { val i = o.optInt("i", -1); if (i in 0 until n && l[i] == null) l[i] = o }
        val p = l.firstOrNull() ?: return false
        if (!conEntero(p)) return true
        val paso = p.optString("dt").isNotEmpty() // F-248: por un puente, su sello es `sh` (SobreOculto.camposPaso): la marca la pone cada puente
        val s3 = p.optString(if (paso) "sh" else "s3"); if (s3.isEmpty() || p.has("ro")) return false
        val md = MessageDigest.getInstance("SHA-256"); var largo = 0L
        for (o in l) { val d = (o ?: return false).optString("d"); if (!limpio(o) || o.optString("t") != p.optString("t")) return false; largo += d.length; md.update(d.toByteArray(Charsets.UTF_8)) }
        if (paso) return igual(sign(SobreOculto.camposPaso(p.optString("t"), p.optString("m"), from, me, uno(p, "q"), largo, hexDe(md.digest()))) ?: return false, s3)
        val f = listOf("msg3", p.optString("t"), p.optString("m"), from.lowercase(), me.lowercase(), p.optString("a").substringBefore('n'), largo, hexDe(md.digest())).joinToString("|")
        return igual(sign(f) ?: return false, s3)
    }
}
