package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * 07-12 (pendiente «etiqueta de grupo en el nativo»; docs/PRESENCIA_RELES.md condición 7): la escucha sin la app (NetBg) oye también los
 * SOBRES DE GRUPO (un sobre por mensaje, src/net/net_grp.js) y avisa en el grupo, con su nombre y quién lo manda.
 * PORQUÉ: el sobre del grupo sale solo a los miembros con la app a la vista; si uno la oculta justo entonces (o Android la cierra sin su
 * «me voy»), su copia por miembro queda guardada en el calendario de quien manda «con el sobre del grupo» y no vuelve a salir hasta que él
 * abra la app: su parte nativa, que solo conocía sus sobres de a uno, no oía nada → ni aviso.
 * Cómo, sin abrir nada: la app le pasa (netBgConfig, campo gt) solo lo PÚBLICO de cada etiqueta que escucha —la clave pública que va en
 * claro en el sobre (p) → id del grupo y quién lo manda—, nunca la llave de remitente: el nativo no descifra el sobre. Al oír una: aviso
 * «Ana: mensaje nuevo» en el grupo (el nombre del grupo, de nexo_groups.json como siempre) y el evento queda para la app (lo abre ella al
 * volver: net_link._drainBg → _onGrpEv). Sin ✓✓ desde aquí (el id del mensaje va dentro): la da la app al volver, como hasta ahora.
 * Se guarda con la configuración (nexo_netbg_cfg.json, cifrada en reposo) para la escucha sin la app.
 */
object NetBgGrp {
    /** Etiqueta (clave pública en hex) → de qué grupo y de quién son los sobres con ella. */
    class Tag(val gid: String, val from: String)
    const val MAX = 300 // como GRP_BG_MAX de la app
    private val HEX64 = Regex("^[0-9a-f]{64}$")
    private val GID = Regex("^gr[0-9a-z]{8}$")
    private val NX = Regex("^nx[0-9a-z]{8}$")

    /** [{p, g, f}] (lo que manda la app o lo guardado) → mapa; lo que no cuadra se salta; como mucho MAX. */
    fun parse(a: JSONArray?): Map<String, Tag> {
        val m = LinkedHashMap<String, Tag>()
        if (a == null) return m
        for (i in 0 until a.length()) {
            if (m.size >= MAX) break
            val o = a.optJSONObject(i) ?: continue
            val p = o.optString("p").lowercase(); val g = o.optString("g").lowercase(); val f = o.optString("f").lowercase()
            if (HEX64.matches(p) && GID.matches(g) && NX.matches(f)) m[p] = Tag(g, f)
        }
        return m
    }
    fun toJson(m: Map<String, Tag>): JSONArray = JSONArray(m.entries.sortedBy { it.key }.map { JSONObject().put("p", it.key).put("g", it.value.gid).put("f", it.value.from) })

    /** El id del aviso de un sobre de grupo (no hay id de mensaje: va cifrado dentro): el del evento, que no se repite. */
    fun noticeId(evId: String): String = "gs" + evId.take(24)
}
