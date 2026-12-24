package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * D-5 (dueño 22-12): mensajes programados. Los manda la app (programados.js) a su hora; aquí solo se sabe para quién y cuándo, para que
 * nunca pasen en silencio: si a su hora la app no lo mandó (cerrada, congelada, el teléfono recién encendido), sale un aviso que al
 * tocarlo la abre y lo manda. El texto NO llega aquí. Se guarda cifrado (AtRestStore; «nexo_netbg_…» no viaja al pasar la cuenta).
 * Sin Android: se prueba en JVM (ProgramadosTest).
 */
object Programados {
    const val FILE = "nexo_netbg_prog.json"
    const val GRACIA_MS = 30_000L       // lo que se espera a que lo mande la app antes de avisar
    const val MAX = 200
    private val CHAT = Regex("^(nx|gr)[0-9a-z]{8}$"); private val ID = Regex("^[0-9A-Za-z_]{1,64}$")

    /** avisado = ya salió su aviso (no se repite). */
    data class Uno(val id: String, val chat: String, val name: String, val at: Long, val avisado: Boolean = false)

    fun leer(a: JSONArray?): List<Uno> = if (a == null) emptyList() else (0 until minOf(a.length(), MAX)).mapNotNull { i ->
        val o = a.optJSONObject(i) ?: return@mapNotNull null
        val id = o.optString("id"); val c = o.optString("chat").lowercase(); val at = o.optLong("at", 0L)
        if (!ID.matches(id) || !CHAT.matches(c) || at <= 0L) null else Uno(id, c, o.optString("name").take(60), at, o.optBoolean("av", false))
    }.distinctBy { it.id }
    fun json(l: List<Uno>): String = JSONObject().put("v", 1).put("l", JSONArray(l.map { JSONObject().put("id", it.id).put("chat", it.chat).put("name", it.name).put("at", it.at).put("av", it.avisado) })).toString()
    fun de(text: String?): List<Uno> = try { if (text == null || SafeJson.reject(text)) emptyList() else leer(JSONObject(text).optJSONArray("l")) } catch (e: Exception) { emptyList() }

    /** La lista que da la app reemplaza a la de antes; lo ya avisado sigue avisado si no cambió su hora. */
    fun une(antes: List<Uno>, app: List<Uno>): List<Uno> = app.map { n -> if (antes.any { it.id == n.id && it.at == n.at && it.avisado }) n.copy(avisado = true) else n }

    /** Cuándo despertar (hora del reloj), o null si no queda nada por avisar. */
    fun despertar(l: List<Uno>): Long? = l.filter { !it.avisado }.minOfOrNull { it.at + GRACIA_MS }
    /** Los que ya deberían haber salido y siguen aquí. */
    fun vencidos(l: List<Uno>, now: Long): List<Uno> = l.filter { !it.avisado && it.at + GRACIA_MS <= now }.sortedBy { it.at }
    fun avisa(l: List<Uno>, ids: Set<String>): List<Uno> = l.map { if (it.id in ids) it.copy(avisado = true) else it }
}
