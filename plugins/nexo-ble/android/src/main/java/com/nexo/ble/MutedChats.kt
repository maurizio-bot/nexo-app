package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * 3219 (dueño 17-11: las funciones de WhatsApp dentro del chat): chats y grupos SILENCIADOS (8 horas, 1 semana o siempre). La app
 * (chat_mute.js) da la lista con el fin de cada uno (setMutedChats: [{id, until}], until en ms; 0 = siempre) cada vez que cambia y al
 * arrancar, igual que da las claves del ✓✓ (setAckKeys). Aquí se decide que sus MENSAJES no avisen (ni suenen, ni vibren, ni enciendan
 * la pantalla) con la app congelada en segundo plano o CERRADA: por Bluetooth (PluginBackground: backgroundNotify, closedReceive,
 * notifyOnly) y por internet (NetBgHome.notifyMessage, también sin la app). Las LLAMADAS suenan igual, como en WhatsApp.
 * Vive en memoria del proceso (sobrevive con la app cerrada) y se guarda CIFRADA en el teléfono (AtRestStore, nexo_netbg_mute.json:
 * empieza por «nexo_netbg_», así que no viaja al pasar la cuenta y se borra con ella, como la configuración de NetBg) para la escucha
 * de internet sin la app (NetBgHome), que la lee la primera vez que la necesita.
 * Sin Android: se prueba en JVM (MutedChatsTest).
 *
 * Bloqueo (dueño 24-11, como WhatsApp): los contactos BLOQUEADOS viajan en la misma llamada (setMutedChats: blocked = [NEXO ID]) y se
 * guardan en el mismo archivo. Con la app cerrada o congelada, lo que llega de uno de ellos fuera de un grupo se ignora (BgInbox.classify):
 * ni buzón, ni aviso, ni llamada, ni ✓✓. Lo de un grupo sigue (en los grupos se le sigue viendo) y el puente para otros no se toca.
 *
 * Eliminados (F-90, dueño 23-12): los que la persona quitó de sus contactos viajan igual (removed) y, aparte, los que siguen en un grupo
 * suyo (removedGrp). De un eliminado no entra ni suena nada; solo lo de un grupo, y solo si comparte alguno.
 *
 * Periodos (F-90): de cada contacto desbloqueado, cuándo lo estuvo (blockedPast: [{id, p: [desde, hasta, …]}], como bloqueo.js). Lo que
 * escribió entonces tampoco entra, ni avisa, ni se confirma si llega después (deEntonces).
 *
 * Ocultos (D-11, dueño 25-12): los chats que se abren con un dibujo viajan igual (ocultos: [{id, vib}]) y se guardan con lo demás. De ellos no
 * sale ni aviso, ni timbre, ni su nombre (MsgNotifier.callaOculto), salvo abiertos Y con la app a la vista. Cuáles están abiertos (ocultosAb)
 * solo vive en memoria: sin la app, cerrados.
 */
object MutedChats {
    @Volatile private var ocultosMap: Map<String, Boolean> = emptyMap()
    @Volatile private var ocultosAb: Set<String> = emptySet()
    fun setOcultos(o: Map<String, Boolean>, abiertos: Set<String>) { ocultosAb = HashSet(abiertos); ocultosMap = HashMap(o) }
    fun ocultos(): Set<String> = ocultosMap.keys
    fun esOculto(id: String): Boolean = id.isNotEmpty() && ocultosMap.containsKey(id.lowercase())
    /** ¿No debe avisar ni sonar? aLaVista = la app está delante (solo entonces cuentan los abiertos). */
    fun ocultoCallado(id: String, aLaVista: Boolean): Boolean = esOculto(id) && !(aLaVista && ocultosAb.contains(id.lowercase()))
    /** ¿Se eligió para él un toque de vibración por mensaje? */
    fun ocultoVibra(id: String): Boolean = ocultosMap[id.lowercase()] == true
    /** Quién escribe, delante del texto en el aviso de un grupo: de un oculto, nada. */
    fun firma(nx: String, nombre: String): String = if (esOculto(nx)) "" else "$nombre: "
    /** El nombre que ve el sistema (Telecom, coche, aviso de llamada): de un oculto, el de la app. */
    fun nombre(nx: String, nombre: String): String = if (esOculto(nx)) "Nexbeat" else nombre
    private val INVITA = Regex("^gcs([0-9a-f]{6})([0-9a-f]{6})$")
    /**
     * Una llamada de grupo la decide el grupo si es uno mío (dueño 26-12): en uno que no está oculto todo sigue normal aunque quien llame lo esté.
     * → a quién mirar con ocultoCallado: el grupo, quien llama, o "" (suena).
     */
    fun mandaLlamada(from: String, grupo: String, mio: Boolean): String = if (esOculto(grupo)) grupo else if (grupo.isNotEmpty() && mio) "" else from
    /** De qué grupo de los míos es esta llamada: lo dice la marca del id de la invitación, con la clave de quien llama (ble_send._idLlamadaGrupo). "" = de ninguno. */
    fun grupoDeLlamada(id: String, clave: ByteArray?, mios: Collection<String> = emptyList()): String {
        val m = INVITA.find(id) ?: return ""; if (clave == null) return ""
        return (ocultosMap.keys + mios).firstOrNull { g -> GR.matches(g) && try {
            java.util.Base64.getDecoder().decode(NetBg.ackMac(clave, "gcall|${m.groupValues[1]}|$g")).take(3).joinToString("") { "%02x".format(it) } == m.groupValues[2]
        } catch (e: Exception) { false } } ?: ""
    }
    fun ocultosFromApp(arr: JSONArray?): Map<String, Boolean> {
        val m = HashMap<String, Boolean>()
        if (arr != null) for (i in 0 until arr.length()) {
            if (m.size >= 2 * MAX) break
            val o = arr.optJSONObject(i) ?: continue; val id = o.optString("id").lowercase()
            if (ID.matches(id)) m[id] = o.optBoolean("vib", false)
        }
        return m
    }
    fun gruposYPersonas(arr: JSONArray?): Set<String> = if (arr == null) emptySet() else (0 until arr.length()).map { arr.optString(it).lowercase() }.filter { ID.matches(it) }.toSet()
    private fun ocultosJson() = JSONArray(ocultosMap.entries.sortedBy { it.key }.map { JSONObject().put("id", it.key).put("vib", it.value) })
    private fun ocultosFrom(text: String?): Map<String, Boolean> = try {
        if (text == null || SafeJson.reject(text)) emptyMap() else ocultosFromApp(JSONObject(text).optJSONArray("ocultos"))
    } catch (e: Exception) { emptyMap() }
    // F-91: bloqueados con «Guardar como evidencia» encendida (evid: [NEXO ID]); viaja y se guarda con lo demás. Lo suyo sigue sin entrar (EvidCaja)
    @Volatile private var evidSet: Set<String> = emptySet()
    fun setEvid(e: Set<String>) { evidSet = HashSet(e) }
    fun hayEvid(): Boolean = evidSet.isNotEmpty()
    fun conEvid(nx: String): Boolean = nx.lowercase().let { evidSet.contains(it) && blockedSet.contains(it) }
    /** ¿Queda algún contacto no bloqueado cuya versión aún no pone el sello de SobreOculto? Lo da la app (sinSello); sin saberlo, sí. */
    @Volatile var sinSello = true
    const val FILE = "nexo_netbg_mute.json"
    const val MAX = 500
    private val ID = Regex("^(nx|gr)[0-9a-z]{8}$")

    @Volatile private var map: Map<String, Long> = emptyMap()
    @Volatile private var blockedSet: Set<String> = emptySet()
    @Volatile private var removedSet: Set<String> = emptySet()
    @Volatile private var removedGrpSet: Set<String> = emptySet()
    // SEG-R 10: de cada bloqueado o eliminado, mis grupos en los que sigue (comun: [{id, g: [grupo]}]).
    @Volatile private var comunMap: Map<String, Set<String>> = emptyMap()
    fun setComun(c: Map<String, Set<String>>) { comunMap = HashMap(c) }
    fun comun(): Map<String, Set<String>> = comunMap
    // D-1: grupos en los que una mención NO avisa mientras están silenciados (apagado en sus ajustes, o invitación sin aceptar)
    @Volatile private var sinMnSet: Set<String> = emptySet()
    fun setSinMn(g: Set<String>) { sinMnSet = HashSet(g) }
    /** ¿Un mensaje de este grupo silenciado avisa si me menciona? De alguien bloqueado, nunca. */
    fun avisaMencion(from: String, grupo: String): Boolean = grupo.isNotEmpty() && !sinMnSet.contains(grupo.lowercase()) && !isBlocked(from)
    @Volatile private var past: Map<String, LongArray> = emptyMap()
    /** ¿Ya se sabe la lista en este proceso? (la dio la app o se leyó de lo guardado) */
    @Volatile var loaded = false
        private set

    fun set(m: Map<String, Long>) { map = HashMap(m); loaded = true }
    fun set(m: Map<String, Long>, b: Set<String>) { map = HashMap(m); blockedSet = HashSet(b); loaded = true }
    /** ¿Se puede guardar? No, si lo guardado no se pudo leer: escribir encima borraría los bloqueados, los eliminados y los ocultos. */
    @Volatile var segura = false
        private set
    private val PARTES = setOf("chats", "blocked", "removed", "ocultos"); private val dadas = HashSet<String>()
    /** La app dio esa parte de la lista. Con todas, lo que se guarda ya no pierde nada. */
    fun dio(parte: String) { synchronized(dadas) { dadas.add(parte); if (dadas.containsAll(PARTES)) segura = true } }
    @Volatile private var encima: List<AvisoBotones.Mudo> = emptyList()
    /** F-196: lo elegido en un aviso y que la app aún no recogió. Sin haber leído la lista vale ya, pero la lista sigue sin saberse. */
    fun deAviso(m: List<AvisoBotones.Mudo>) { encima = m; val r = AvisoBotones.conMudos(map, m); if (loaded) set(r) else map = r }
    fun all(): Map<String, Long> = map
    fun blocked(): Set<String> = blockedSet
    fun removed(): Set<String> = removedSet
    fun removedGrp(): Set<String> = removedGrpSet
    fun setPast(p: Map<String, LongArray>) { past = HashMap(p) }
    private const val PAST_MS = 14 * 24 * 3600_000L; private const val SKEW_MS = 10_000L; private const val PAST_MAX = 20
    private val HORA = Regex("^msg_?(1\\d{12})")
    /** ¿Lo escribió mientras estaba bloqueado? La hora va en el id; si no, [ts]. La copia de un mensaje de grupo (gm…) no cuenta. */
    fun deEntonces(nx: String, msgId: String, ts: Long = 0L, now: Long = System.currentTimeMillis()): Boolean {
        val p = past[nx.lowercase()] ?: return false
        if (msgId.startsWith("gm")) return false
        val t = HORA.find(msgId)?.groupValues?.get(1)?.toLongOrNull() ?: ts
        return t > 0 && (0 until p.size / 2).any { now - p[2 * it + 1] < PAST_MS && t >= p[2 * it] && t < p[2 * it + 1] - SKEW_MS }
    }
    fun pastFromApp(arr: JSONArray?): Map<String, LongArray> {
        val m = HashMap<String, LongArray>()
        if (arr != null) for (i in 0 until arr.length()) {
            if (m.size >= MAX) break
            val o = arr.optJSONObject(i) ?: continue; val id = o.optString("id").lowercase(); val p = o.optJSONArray("p") ?: continue
            if (NX.matches(id) && p.length() in 2..PAST_MAX && p.length() % 2 == 0) m[id] = LongArray(p.length()) { p.optLong(it) }
        }
        return m
    }
    private fun pastJson() = JSONArray(past.entries.sortedBy { it.key }.map { JSONObject().put("id", it.key).put("p", JSONArray(it.value.toList())) })
    fun setRemoved(r: Set<String>, g: Set<String>) { removedSet = HashSet(r); removedGrpSet = HashSet(g) }
    /** La cuenta se borró del teléfono (NetBgHome.forget): se olvida. */
    fun clear() { map = emptyMap(); blockedSet = emptySet(); setRemoved(emptySet(), emptySet()); past = emptyMap(); evidSet = emptySet(); comunMap = emptyMap(); sinMnSet = emptySet(); setOcultos(emptyMap(), emptySet()); sinSello = true; loaded = false; segura = false; encima = emptyList(); synchronized(dadas) { dadas.clear() } }

    /** ¿Contacto bloqueado? (NEXO ID) */
    fun isBlocked(nx: String): Boolean = nx.isNotEmpty() && blockedSet.contains(nx.lowercase())
    /** Lo que dice ser de un grupo sin decir de cuál (una llamada de grupo suelta, la copia de un mensaje de grupo en un relé). */
    const val ALGUNO = "?"
    /** ¿Bloqueado o eliminado? De él solo se atiende lo de un grupo en común. */
    fun mudo(nx: String): Boolean = ignores(nx, "")
    /**
     * ¿Lo que manda se ignora? Bloqueado o eliminado: todo menos lo de un grupo MÍO en el que ÉL esté. SEG-R 10.
     * grupo: "" = no es de un grupo; ALGUNO = de alguno, sin decir cuál.
     */
    fun ignores(nx: String, grupo: String): Boolean {
        val id = nx.lowercase()
        if (id.isEmpty() || (!blockedSet.contains(id) && !removedSet.contains(id))) return false
        if (grupo.isEmpty()) return true
        val c = comunMap[id] ?: return removedSet.contains(id) && !removedGrpSet.contains(id)
        return if (grupo == ALGUNO) c.isEmpty() else !c.contains(grupo.lowercase())
    }
    private val GR = Regex("^gr[0-9a-z]{8}$")
    fun comunFromApp(arr: JSONArray?): Map<String, Set<String>> {
        val m = HashMap<String, Set<String>>()
        if (arr != null) for (i in 0 until arr.length()) {
            if (m.size >= 2 * MAX) break
            val o = arr.optJSONObject(i) ?: continue; val id = o.optString("id").lowercase(); val g = o.optJSONArray("g") ?: continue
            if (NX.matches(id)) m[id] = (0 until g.length()).map { g.optString(it).lowercase() }.filter { GR.matches(it) }.toSet()
        }
        return m
    }
    fun gruposFromApp(arr: JSONArray?): Set<String> = if (arr == null) emptySet() else (0 until arr.length()).map { arr.optString(it).lowercase() }.filter { GR.matches(it) }.take(MAX).toSet()
    private fun sinMnFrom(text: String?): Set<String> = try { if (text == null || SafeJson.reject(text)) emptySet() else gruposFromApp(JSONObject(text).optJSONArray("sinMn")) } catch (e: Exception) { emptySet() }
    private fun comunJson() = JSONArray(comunMap.entries.sortedBy { it.key }.map { JSONObject().put("id", it.key).put("g", JSONArray(it.value.sorted())) })
    private fun comunFrom(text: String?): Map<String, Set<String>> = try {
        if (text == null || SafeJson.reject(text)) emptyMap() else comunFromApp(JSONObject(text).optJSONArray("comun"))
    } catch (e: Exception) { emptyMap() }
    private val NX = Regex("^nx[0-9a-z]{8}$")
    // [NEXO ID]: lo que no es un NEXO ID se salta; como mucho MAX
    fun blockedFromApp(arr: JSONArray?): Set<String> {
        val b = HashSet<String>()
        if (arr == null) return b
        for (i in 0 until arr.length()) {
            if (b.size >= MAX) break
            val id = arr.optString(i).lowercase()
            if (NX.matches(id)) b.add(id)
        }
        return b
    }

    /** ¿Ese silencio sigue en pie a esta hora? (0 = siempre) */
    fun alive(until: Long, now: Long): Boolean = until == 0L || until > now

    fun isMuted(m: Map<String, Long>, chatId: String, now: Long): Boolean {
        val until = m[chatId.lowercase()] ?: return false
        return alive(until, now)
    }
    fun isMuted(chatId: String, now: Long = System.currentTimeMillis()): Boolean = isMuted(map, chatId, now)

    /**
     * ¿Se calla el aviso de este mensaje? El chat del aviso es el del grupo si se conoce su nombre (el aviso sale en el grupo) y, si no,
     * el de quien lo manda (como notifyMessage). Una llamada nunca se calla.
     */
    fun silences(m: Map<String, Long>, isCall: Boolean, from: String, group: String, groupKnown: Boolean, now: Long): Boolean {
        if (isCall) return false
        val chat = if (group.isNotEmpty() && groupKnown) group else from
        return chat.isNotEmpty() && isMuted(m, chat, now)
    }
    fun silences(isCall: Boolean, from: String, group: String, groupKnown: Boolean, now: Long = System.currentTimeMillis()): Boolean =
        silences(map, isCall, from, group, groupKnown, now)

    // ---------- lo que manda la app y lo guardado ----------
    // [{id, until}]: ids que no son de un chat (NEXO ID o grupo) se saltan, y los ya vencidos; como mucho MAX
    fun fromApp(arr: JSONArray?, now: Long): Map<String, Long> {
        val m = HashMap<String, Long>()
        if (arr == null) return m
        for (i in 0 until arr.length()) {
            if (m.size >= MAX) break
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optString("id").lowercase()
            val until = o.optLong("until", -1L)
            if (ID.matches(id) && until >= 0L && alive(until, now)) m[id] = until
        }
        return m
    }

    fun json(m: Map<String, Long>, b: Set<String> = emptySet(), r: Set<String> = emptySet(), g: Set<String> = emptySet()): String = JSONObject().put("v", 1)
        .put("chats", JSONArray(m.entries.sortedBy { it.key }.map { JSONObject().put("id", it.key).put("until", it.value) }))
        .put("blocked", JSONArray(b.sorted())).put("removed", JSONArray(r.sorted())).put("removedGrp", JSONArray(g.sorted())).put("past", pastJson()).put("comun", comunJson()).put("sinMn", JSONArray(sinMnSet.sorted())).put("sinSello", if (sinSello) 1 else 0).put("evid", JSONArray(evidSet.sorted())).put("ocultos", ocultosJson()).toString()

    // null si no se entiende
    fun from(text: String?, now: Long): Map<String, Long>? = try {
        if (text == null || SafeJson.reject(text)) null else fromApp(JSONObject(text).optJSONArray("chats"), now)
    } catch (e: Exception) { null }

    // Bloqueados de lo guardado (vacío si no hay o no se entiende)
    fun blockedFrom(text: String?, campo: String = "blocked"): Set<String> = try {
        if (text == null || SafeJson.reject(text)) emptySet() else blockedFromApp(JSONObject(text).optJSONArray(campo))
    } catch (e: Exception) { emptySet() }

    private fun sinSelloFrom(text: String?): Boolean = try { text == null || SafeJson.reject(text) || JSONObject(text).optInt("sinSello", 1) != 0 } catch (e: Exception) { true }
    private fun pastFrom(text: String?): Map<String, LongArray> = try {
        if (text == null || SafeJson.reject(text)) emptyMap() else pastFromApp(JSONObject(text).optJSONArray("past"))
    } catch (e: Exception) { emptyMap() }

    fun save(st: AtRestStore, w: NetBgSaved.Writer, m: Map<String, Long>, b: Set<String> = blockedSet): Boolean = w.write(st, FILE, json(m, b, removedSet, removedGrpSet))

    /**
     * Si este proceso aún no la sabe (la escucha de internet sin la app), la lee de lo guardado: sin archivo (o ilegible), ninguno
     * silenciado. Un error al leer (p. ej. el Keystore un instante no disponible): sigue sin saberla y se vuelve a intentar.
     */
    fun ensureLoaded(read: () -> String?, now: Long = System.currentTimeMillis()) {
        if (loaded) return
        val text = try { read() } catch (e: Exception) { return }
        val leida = if (text == null) emptyMap() else from(text, now); val m = AvisoBotones.conMudos(leida ?: emptyMap(), encima)
        if (!loaded) { if (leida != null) segura = true; setRemoved(blockedFrom(text, "removed"), blockedFrom(text, "removedGrp")); setPast(pastFrom(text)); setComun(comunFrom(text)); setSinMn(sinMnFrom(text)); sinSello = sinSelloFrom(text); setEvid(blockedFrom(text, "evid")); setOcultos(ocultosFrom(text), emptySet()); set(m, blockedFrom(text)) }
    }
}
