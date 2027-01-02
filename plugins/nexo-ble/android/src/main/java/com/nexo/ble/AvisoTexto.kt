package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-72 (22-12): qué chats NO deben decir nada de lo que llega en el aviso del teléfono: «Ocultar el texto en los avisos» del chat, o
 * todos con el bloqueo de la app puesto. La app ya lo cumplía en sus avisos (notify.js); los que pone el nativo con la app congelada o
 * cerrada decían «Foto» o «Nota de voz» porque no conocía el ajuste. La app lo da con setMutedChats («avisos»: { all, hid: [ids] }) al
 * arrancar y al cambiar; en memoria del proceso y CIFRADO en el teléfono (AtRestStore; «nexo_netbg_…» no viaja al pasar la cuenta).
 * Ante la duda, OCULTO: sin saberlo (la app aún no lo dio, archivo ilegible) el aviso sale genérico.
 * Sin Android: se prueba en JVM (AvisoTextoTest).
 */
object AvisoTexto {
    const val FILE = "nexo_netbg_aviso.json"
    private val ID = Regex("^(nx|gr)[0-9a-z]{8}$")
    private val HUELLA = Regex("^[0-9a-f]{64}$")
    private val NX = Regex("^nx[0-9a-z]{8}$")

    /** D-8: yo = mi NEXO ID; k = la clave ACEPTADA de cada contacto (base64): el texto solo se abre con una sesión de esa clave. */
    class Ajuste(val all: Boolean, val hid: Set<String>, val yo: String = "", val k: Map<String, String> = emptyMap(), val nr: Set<String> = emptySet(), val inv: Map<String, Long> = emptyMap())
    @Volatile private var aj: Ajuste? = null

    fun set(a: Ajuste) { aj = a }
    fun clear() { aj = null }

    /** ¿El aviso de este chat (NEXO ID o grupo) sale genérico? Sin saber de quién es ("", por un puente): oculto si hay algún chat oculto. */
    fun oculto(chat: String): Boolean { val a = aj ?: return true; return a.all || (if (chat.isEmpty()) a.hid.isNotEmpty() else chat.lowercase() in a.hid) }

    /** F-196: grupo donde no puedo escribir: su aviso no lleva «Responder». */
    fun sinResponder(chat: String): Boolean = aj?.nr?.contains(chat.lowercase()) == true

    val yo: String get() = aj?.yo ?: ""
    /** F-269: mis enlaces de invitación vigentes: huella del secreto → hasta cuándo valen. */
    val inv: Map<String, Long> get() = aj?.inv ?: emptyMap()
    fun clave(nx: String): String = aj?.k?.get(nx.lowercase()) ?: ""

    // { all, hid: [ids] }: sin «all» claro = oculto en todos; un id raro se salta. Sin tope: recortar la lista enseñaría un chat oculto
    fun fromApp(o: JSONObject?): Ajuste? {
        if (o == null) return null
        val s = HashSet<String>(); val a = o.optJSONArray("hid")
        if (a != null) for (i in 0 until a.length()) { val id = a.optString(i).lowercase(); if (ID.matches(id)) s.add(id) }
        val k = HashMap<String, String>(); val ko = o.optJSONObject("k")
        if (ko != null) for (id in ko.keys()) { val v = ko.optString(id); if (NX.matches(id) && v.length in 1..200) k[id] = v }
        val i = HashMap<String, Long>(); val io = o.optJSONObject("inv")
        if (io != null) for (h in io.keys()) if (i.size < 30 && HUELLA.matches(h)) i[h] = io.optLong(h)
        return Ajuste(o.optBoolean("all", true) || a == null, s, o.optString("yo").lowercase().takeIf { NX.matches(it) } ?: "", k, MutedChats.gruposFromApp(o.optJSONArray("nr")), i)
    }
    fun json(a: Ajuste): String = JSONObject().put("v", 1).put("all", a.all).put("hid", JSONArray(a.hid.sorted())).put("yo", a.yo).put("k", JSONObject(a.k as Map<*, *>)).put("nr", JSONArray(a.nr.sorted())).put("inv", JSONObject(a.inv as Map<*, *>)).toString()
    fun save(st: AtRestStore, w: NetBgSaved.Writer, a: Ajuste): Boolean = w.write(st, FILE, json(a))

    /** Si este proceso aún no lo sabe, lo lee de lo guardado; si no se puede, sigue sin saberlo (oculto) y se reintenta en el próximo. */
    fun ensureLoaded(read: () -> String?) {
        if (aj != null) return
        val a = try { val t = read(); if (t == null || SafeJson.reject(t)) null else fromApp(JSONObject(t)) } catch (e: Exception) { null }
        if (aj == null) aj = a
    }
}
