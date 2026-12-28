package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-196 (dueño 26-12): los botones del aviso de un mensaje, «Responder» (se escribe ahí mismo) y «Silenciar» (8 horas, con «Deshacer»).
 * Lo escrito se guarda aquí, cifrado en reposo y con el id del mensaje ya fijado, hasta que la app dice que ya está en su chat (aviso_botones.js). Si la
 * app no corre, además sale en el momento (F-233, RespLlaves). sale: 0 no · 1 a parte de un grupo · 2 a todos. Un archivo por cosa («nexo_netbg_…» no viaja al pasar la cuenta): guardar una
 * respuesta nunca puede pisar otra que no se pudo leer. Sin Android: se prueba en JVM (AvisoBotonesTest).
 */
object AvisoBotones {
    const val PREF = "nexo_netbg_resp_"
    const val MUDO_MS = 8 * 3600_000L
    const val QUITAR = -1L // Mudo.until: vuelve a sonar
    private val CHAT = Regex("^(nx|gr)[0-9a-z]{8}$"); private val ID = Regex("^(msg|gm|mu)[0-9a-z]{10,40}$"); private const val B36 = "0123456789abcdefghijklmnopqrstuvwxyz"

    sealed class Cosa { abstract val id: String; abstract val chat: String; abstract val at: Long }
    /** vistos = los mensajes que enseñaba el aviso al contestar: quedan leídos. */
    data class Resp(override val id: String, override val chat: String, val t: String, override val at: Long, val vistos: List<String>, val no: Boolean = false, val di: Boolean = false, val sale: Int = 0) : Cosa() // no = no se manda (teléfono bloqueado, o ya no hay chat): va a la barra del chat. di = ya se dijo en el aviso; se guarda por si el chat vuelve
    data class Mudo(override val id: String, override val chat: String, val until: Long, override val at: Long) : Cosa()

    fun esChat(c: String): Boolean = CHAT.matches(c)
    /** El mismo formato que los de la app (send.js y groups_ui.js): tipo, hora y nueve al azar. */
    fun id(chat: String, now: Long, azar: (Int) -> Int, mudo: Boolean = false): String =
        (if (mudo) "mu" else if (chat.startsWith("gr")) "gm" else "msg") + now + (1..9).map { B36[azar(36)] }.joinToString("")

    fun archivo(id: String): String = "$PREF$id.json"
    fun idDe(archivo: String): String? = archivo.removePrefix(PREF).removeSuffix(".json").takeIf { archivo.startsWith(PREF) && archivo.endsWith(".json") && ID.matches(it) }

    fun json(c: Cosa): String = JSONObject().put("v", 1).put("id", c.id).put("chat", c.chat).put("at", c.at).also {
        when (c) { is Resp -> { it.put("t", c.t).put("vistos", JSONArray(c.vistos)); if (c.no) it.put("no", 1); if (c.di) it.put("di", 1); if (c.sale > 0) it.put("sale", c.sale) } is Mudo -> it.put("until", c.until) } }.toString()
    fun de(text: String?): Cosa? = try {
        val o = if (text == null || SafeJson.reject(text)) null else JSONObject(text)
        val id = o?.optString("id") ?: ""; val chat = o?.optString("chat") ?: ""
        if (o == null || !ID.matches(id) || !CHAT.matches(chat)) null
        else if (id.startsWith("mu")) o.optLong("until", -2L).let { u -> if (u < QUITAR) null else Mudo(id, chat, u, o.optLong("at")) }
        else o.optString("t").let { t -> if (t.isEmpty()) null else Resp(id, chat, t, o.optLong("at"), o.optJSONArray("vistos")?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList(), o.optInt("no") == 1, o.optInt("di") == 1, o.optInt("sale")) }
    } catch (e: Exception) { null }

    /** La app da su lista entera de silenciados: lo elegido en un aviso que aún no recogió gana (si no, al arrancar lo borraría). */
    fun conMudos(app: Map<String, Long>, m: List<Mudo>): Map<String, Long> = HashMap(app).also { r -> m.sortedBy { it.at }.forEach { if (it.until == QUITAR) r.remove(it.chat) else r[it.chat] = it.until } }

    /** Hasta cuándo queda silenciado: lo que ya duraba más no se acorta. */
    fun hasta(antes: Long?, now: Long): Long = if (antes != null && (antes == 0L || antes > now + MUDO_MS)) antes else now + MUDO_MS

    /** ¿Lleva botones el aviso de este chat? Ni sin saber de quién es, ni oculto (D-11), ni con el contenido oculto o la app con bloqueo. */
    fun lleva(chat: String, dudoso: Boolean): Boolean = esChat(chat) && !dudoso && !MutedChats.esOculto(chat) && !AvisoTexto.oculto(chat)
    /** ¿Puede este mensaje no ser del chat donde sale su aviso? [grupo] = el grupo que trae por fuera. */
    fun inseguro(chat: String, msgId: String, grupo: String, dudoso: Boolean): Boolean =
        dudoso || (grupo.isNotEmpty() && !grupo.equals(chat, true)) || (msgId.startsWith("gm") && !chat.startsWith("gr", true)) // gm = de un grupo, aunque por un puente no diga cuál
    /** Quién pide el aviso: la app (ya abrió el mensaje), el teléfono al recibirlo, o el teléfono otra vez al acabar el margen (F-200; ya consta como llegado). */
    enum class Viene { APP, TELEFONO, REPASO }
    fun duda(chat: String, msgId: String, grupo: String, dudoso: Boolean, v: Viene): Boolean = v != Viene.APP && inseguro(chat, msgId, grupo, dudoso)
    fun llevaResponder(chat: String): Boolean = !AvisoTexto.sinResponder(chat)

    /** Lo que enseña el aviso tras contestar: lo que ya enseñaba y lo mío. */
    fun lineas(antes: List<String>, tu: String, t: String): List<String> = (antes + mia(tu, t)).takeLast(UnreadBook.MAX_LINES)
    private fun mia(tu: String, t: String) = "$tu: ${if (t.length > 500) t.take(500) + "…" else t}"
    /** Lo mío entero, en el sitio de lo recortado si ya estaba. */
    fun entera(antes: List<String>, tu: String, t: String): List<String> =
        antes.lastIndexOf(mia(tu, t)).let { i -> if (i < 0) antes + "$tu: $t" else antes.mapIndexed { n, x -> if (n == i) "$tu: $t" else x } }.takeLast(UnreadBook.MAX_LINES)
    const val CABE = 1000 // Android corta el texto de un aviso a 1024
    /** Las últimas líneas que caben enteras: lo que se cortaría es lo último, lo mío y la nota. */
    fun caben(l: List<String>, nota: String): List<String> { var n = nota.length; return l.takeLastWhile { n += it.length + 1; n <= CABE }.ifEmpty { l.takeLast(1) } }
}
