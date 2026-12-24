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
    private val COPIA = Regex("^gm[0-9a-z]+_[0-9a-z]{8}$") // id de la copia de un mensaje de grupo para un miembro (groups.js)
    /** F-84: lo que avisa de un MIEMBRO que no es contacto: (id, sobre) de sus mensajes de grupo. Ni llamada, ni lo 1 a 1, ni su saludo (sin
     *  contestarlo no sabe si estoy en línea); tampoco ✓✓: la da la app, que es quien tiene su clave. Todo queda guardado para la app. */
    fun deMiembro(o: JSONObject, nx: String = ""): List<Pair<String, String>> = if (o.optInt("h") == 1) emptyList() else
        NetBg.partsOf(o).filter { COPIA.matches(it.optString("n")) && it.optInt("cl") != 1 }.map { it.optString("n") to it.optString("p") }
            .filter { !MutedChats.mudo(nx) || !MutedChats.ignores(nx, NetBg.groupOf(it.second)) } // F-135: un bloqueado no avisa sin decir de qué grupo
    /** ¿De este contacto se atiende solo lo del grupo y no se le confirma nada? Un miembro que no es contacto o (F-135) un bloqueado. */
    fun solo(c: NetBg.Contact): Boolean = c.gm || MutedChats.isBlocked(c.nx)
    /** ¿Se guarda para la app? De un bloqueado, solo lo de un grupo (lo demás llenaría el sitio de otros: la app lo pide al abrir y lo tira). */
    fun guarda(nx: String, o: JSONObject): Boolean = o.optInt("h") != 1 && (!MutedChats.mudo(nx) || traeGrupo(o, nx))
    private val TROZO = Regex("^\\{\"v\":\\d+,\"t\":\"[cf]\",\"m\":\"gm[0-9a-z]") // de un archivo (f) o de un texto largo (c), como los escribe chat_stream.js
    /** F-135: ¿trae algo de un grupo? Un mensaje o señal con el grupo por fuera, un trozo de un archivo del grupo o el ✓✓ de una copia mía. */
    private fun traeGrupo(o: JSONObject, nx: String): Boolean = NetBg.partsOf(o).any { x -> val p = x.optString("p"); val g = NetBg.groupOf(p)
        (if (g.isNotEmpty()) !MutedChats.ignores(nx, g) else (COPIA.matches(x.optString("n")) || TROZO.containsMatchIn(p)) && !MutedChats.ignores(nx, MutedChats.ALGUNO)) || NetOutbox.receiptOf(p)?.startsWith("gm") == true }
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
    /**
     * (e) seguridad 08-12 (como `_tagsOn` de la app, SEG-3): las etiquetas de grupo que se escuchan en un relé. Las de un remitente que me
     * publica repartido (rf), solo en el par de relés de la etiqueta (`enPar`); las demás, en todos. Antes iban TODAS a todos los relés (el
     * pendiente «NetBg aún suscribe todas las etiquetas»): cada relé podía ligar todas mis etiquetas de grupo a mi IP.
     */
    fun escuchar(m: Map<String, Tag>, rf: Set<String>, enPar: (String) -> Boolean): List<String> =
        m.entries.filter { (pub, t) -> t.from.lowercase() !in rf || enPar(pub) }.map { it.key }
    fun toJson(m: Map<String, Tag>): JSONArray = JSONArray(m.entries.sortedBy { it.key }.map { JSONObject().put("p", it.key).put("g", it.value.gid).put("f", it.value.from) })

    /** El id del aviso de un sobre de grupo (no hay id de mensaje: va cifrado dentro): el del evento, que no se repite. */
    fun noticeId(evId: String): String = "gs" + evId.take(24)

    // SEG-5 (07-12, sesión de seguridad): la etiqueta va en claro en los relés y antes bastaba verla para publicar otro evento con ella y
    // que este teléfono avisara «Ana: mensaje nuevo» en el grupo (aviso falso, con nombre de grupo y de persona, sin ser nada). Ahora el
    // aviso con grupo y remitente solo sale si el evento lo firmó la clave de la etiqueta (signed: solo la calcula quien tiene la llave
    // de remitente). Si no (sobre de una build anterior, que firmaba con una clave al azar, o uno falso): aviso GENÉRICO, sin grupo ni
    // nombre («Nexbeat: mensaje nuevo»; como mucho uno cada GRP_GEN_MS), y el evento queda para la app igual, que lo abre y comprueba la
    // firma de identidad de dentro (group_sobre.onSobre): un mensaje de verdad nunca se pierde ni se queda sin aviso.
    // PORQUÉ no se abre aquí: abrirlo pide pasarle al nativo las llaves de remitente de todos mis grupos (hoy solo van las etiquetas
    // públicas, NetBgGrp) y las claves de identidad de los miembros; la firma de la etiqueta ya dice que viene de quien tiene la llave.
    // SEG-5 (07-12): ¿el sobre de grupo lo firmó quien tiene la llave de la etiqueta? Desde esta build quien manda firma el evento con
    // la clave de la etiqueta del día (net_grp.publishGroup: pubkey = p). La etiqueta va en claro en los relés y cualquiera que la vea
    // puede publicar otro evento con ella; firmarlo con esa clave solo puede quien tiene la llave de remitente (los miembros). Se
    // comprueba el id (sha256 del evento serializado), que pubkey sea la etiqueta y la firma Schnorr (BIP-340).
    fun signed(ev: JSONObject, p: String): Boolean = try {
        val id = ev.getString("id"); val pub = ev.getString("pubkey"); val sig = ev.getString("sig")
        val tags = ev.getJSONArray("tags")
        val tl = (0 until tags.length()).map { i -> val t = tags.getJSONArray(i); (0 until t.length()).map { t.getString(it) } }
        val tagsJson = tl.joinToString(",", "[", "]") { t -> t.joinToString(",", "[", "]") { NetBg.q(it) } }
        val ser = "[0," + NetBg.q(pub) + "," + ev.getLong("created_at") + "," + ev.getInt("kind") + "," + tagsJson + "," + NetBg.q(ev.getString("content")) + "]"
        HEX64.matches(id) && pub == p && HEX64.matches(pub) && Regex("^[0-9a-f]{128}$").matches(sig) &&
            Secp256k1.hex(Secp256k1.sha256(ser.toByteArray(Charsets.UTF_8))) == id &&
            Secp256k1.verify(Secp256k1.unhex(sig), Secp256k1.unhex(id), Secp256k1.unhex(pub))
    } catch (e: Exception) { false }
}
