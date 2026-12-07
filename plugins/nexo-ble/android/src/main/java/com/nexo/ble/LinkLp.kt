package com.nexo.ble

import org.json.JSONObject

/**
 * Fase 2 de Bluetooth, paso 2 (docs/PLAN_BLUETOOTH_28-11.md §5.2 y §7.0 punto 3): la PRUEBA DE VIDA de un enlace, `lp` → `lpa`.
 *
 * PORQUÉ: hasta aquí «¿este enlace sirve?» lo preguntaba la app con un ping que contestaba la app del otro (o su nativo solo con la
 * app detrás). Una app dormida parecía un enlace muerto («zombi» falso) y un enlace heredado se daba por bueno sin probarlo. Ahora
 * pregunta y contesta SIEMPRE el nativo, que no se duerme con la app, y la respuesta dice además si la app del otro está despierta.
 *
 *   pregunta   {"v":1,"type":"lp","id":"<8 hex>","fr":"nx…","aw":0|1,"t":"<firma>"}
 *   respuesta  {"v":1,"type":"lpa","id":"…","fr":"nx…","aw":0|1,"t":"<firma>"}
 *
 * Firma (decisión P1 = A): `t` = firma corta de pareja (la misma clave que firma el ✓✓, `ackTag`) de «lp|id|de|para|aw» y de
 * «lpa|id|de|para|aw». Con ella un enlace solo cuenta como de un contacto si el otro lado lo PRUEBA.
 * `aw` = «mi app está despierta». Va también en la PREGUNTA firmada (el plan solo lo ponía en la respuesta): con dos teléfonos que
 * se preguntan por turnos, o con uno que siempre oye algo del nativo del otro y nunca necesita preguntar, así los dos se enteran
 * en cada ida y vuelta de si la app del otro duerme. Sin firma no va (ese dato es solo para un contacto).
 * Regla 12A (mi NEXO ID solo a un contacto): a quien no prueba ser un contacto se le contesta sin `fr` ni `aw`; eso solo dice que el
 * proceso vive. Y por un enlace sin identificar se pregunta sin `fr`.
 *
 * PURA (sin Android): LinkLpTest con los vectores tests/vectores/link_lp.json, los mismos que corre el gemelo del simulador
 * (tests/sim/link_lp.js). `sign(nx, campos)` = la firma con la clave de pareja de ese contacto, o null si no hay clave; si la hay y
 * la firma falla, LANZA (seguridad 07-12): al comprobar, eso cuenta como firma mala, nunca como «sin clave».
 */
object LinkLp {
    const val MAX_LEN = 240
    private val ID = Regex("^[0-9a-f]{8}$")
    private val NX = Regex("^nx[0-9a-z]{8}$")
    private val TAG = Regex("^[A-Za-z0-9+/=]{8,44}$")

    /** `aw`: 1 / 0, o −1 si no viene. `fr` y `t` vacíos si no vienen o no tienen la forma debida. */
    class Packet(val ack: Boolean, val id: String, val fr: String, val aw: Int, val t: String)

    /** Quién dice ser el que pregunta y si lo prueba. */
    enum class Proof { FIRMADO, SIN_CLAVE, MALO, ANONIMO }
    /** Qué prueba una respuesta sobre el contacto al que se preguntó. */
    enum class Check { OK, SIN_CLAVE, MALA }

    /** Barato (sin leer el JSON): ¿puede ser una pregunta o una respuesta de esta prueba? */
    fun looksLike(json: String): Boolean = json.length <= MAX_LEN && (json.contains("\"type\":\"lp\"") || json.contains("\"type\":\"lpa\""))

    fun read(json: String): Packet? {
        if (!looksLike(json)) return null
        return try {
            val o = JSONObject(json)
            // solo textos de verdad (un número con forma de id o de firma no vale): igual que el gemelo del simulador
            val type = o.opt("type") as? String ?: return null
            if (type != "lp" && type != "lpa") return null
            val id = o.opt("id") as? String ?: return null
            if (!ID.matches(id)) return null
            val fr = (o.opt("fr") as? String ?: "").trim().lowercase()
            val t = o.opt("t") as? String ?: ""
            val awRaw = if (o.has("aw")) o.opt("aw") else null
            val aw = if (!o.has("aw")) -1 else if ((awRaw is Number && awRaw.toDouble() == 1.0) || awRaw == "1") 1 else 0
            Packet(type == "lpa", id, if (NX.matches(fr)) fr else "", aw, if (TAG.matches(t)) t else "")
        } catch (e: Throwable) { null }
    }

    /** La pregunta que mando por un enlace. `to` = el contacto de ese enlace, o vacío si no se sabe de quién es (va sin `fr`).
     *  `awake` = mi app está despierta (solo viaja si la pregunta va firmada). */
    fun build(id: String, me: String, to: String, awake: Boolean, sign: (String, String) -> String?): String {
        val my = me.trim().lowercase(); val peer = to.trim().lowercase()
        if (!NX.matches(my) || !NX.matches(peer)) return "{\"v\":1,\"type\":\"lp\",\"id\":\"$id\"}"
        val aw = if (awake) 1 else 0
        val t = (try { sign(peer, "lp|$id|$my|$peer|$aw") } catch (e: Throwable) { null }) ?: return "{\"v\":1,\"type\":\"lp\",\"id\":\"$id\",\"fr\":\"$my\"}"
        return "{\"v\":1,\"type\":\"lp\",\"id\":\"$id\",\"fr\":\"$my\",\"aw\":$aw,\"t\":\"$t\"}"
    }

    /** Lo que prueba una pregunta que me llega. */
    fun proofOf(p: Packet, me: String, sign: (String, String) -> String?): Proof {
        if (p.ack || p.fr.isEmpty()) return Proof.ANONIMO
        // Seguridad 07-12: null = sin clave; un ERROR al firmar (clave rota) no es «sin clave»: no prueba nada → MALO
        val want = (try { sign(p.fr, "lp|${p.id}|${p.fr}|${me.trim().lowercase()}|${p.aw}") } catch (e: Throwable) { return Proof.MALO }) ?: return Proof.SIN_CLAVE
        return if (p.aw >= 0 && p.t.isNotEmpty() && same(want, p.t)) Proof.FIRMADO else Proof.MALO
    }

    /**
     * La respuesta a una pregunta. Con `fr`, `aw` y firma solo a quien probó ser un contacto. `keysLoaded` = el nativo ya tiene las
     * claves de pareja: sin ninguna todavía (proceso recién arrancado) no sabe quién es contacto y contesta como hasta ahora, con
     * `fr` y `aw` pero sin firma (quien pregunta decide si le basta).
     */
    fun answer(p: Packet, me: String, awake: Boolean, keysLoaded: Boolean, sign: (String, String) -> String?): String {
        val my = me.trim().lowercase()
        val proof = proofOf(p, my, sign)
        val named = NX.matches(my) && (proof == Proof.FIRMADO || (proof == Proof.SIN_CLAVE && !keysLoaded))
        if (!named) return "{\"v\":1,\"type\":\"lpa\",\"id\":\"${p.id}\"}"
        val aw = if (awake) 1 else 0
        val t = if (proof == Proof.FIRMADO) (try { sign(p.fr, "lpa|${p.id}|$my|${p.fr}|$aw") } catch (e: Throwable) { null }) else null
        return "{\"v\":1,\"type\":\"lpa\",\"id\":\"${p.id}\",\"fr\":\"$my\",\"aw\":$aw" + (if (t != null) ",\"t\":\"$t\"" else "") + "}"
    }

    /**
     * Lo que prueba una respuesta sobre el contacto `to` al que pregunté. Con clave de pareja: tiene que venir de él y firmada.
     * Sin clave todavía: basta la ida y vuelta, salvo que la respuesta diga ser de OTRO. `to` vacío (enlace sin identificar): vale.
     */
    fun check(p: Packet, me: String, to: String, askedSigned: Boolean = true, sign: (String, String) -> String?): Check {
        val peer = to.trim().lowercase()
        if (!p.ack) return Check.MALA
        if (peer.isEmpty()) return Check.OK
        // Diag. 3232 / btcopias.js: la pregunta salió SIN firma (aún no había clave) y la respuesta llega cuando ya la hay. Esa respuesta
        // no pudo ir firmada (el otro solo firma a quien le firma): se juzga como entonces, sin clave. Antes salía «no probó ser él» →
        // enlace sin dueño → el otro llamaba sin fin por otra dirección y se le cortaba por «repetido». Ya con clave se pregunta firmado.
        if (!askedSigned) return if (p.fr.isEmpty() || p.fr == peer) Check.SIN_CLAVE else Check.MALA
        // Seguridad 07-12: un ERROR al firmar (clave rota) no es «sin clave»: la respuesta no se pudo comprobar → MALA
        val want = (try { sign(peer, "lpa|${p.id}|$peer|${me.trim().lowercase()}|${p.aw}") } catch (e: Throwable) { return Check.MALA })
            ?: return if (p.fr.isEmpty() || p.fr == peer) Check.SIN_CLAVE else Check.MALA
        return if (p.fr == peer && p.aw >= 0 && p.t.isNotEmpty() && same(want, p.t)) Check.OK else Check.MALA
    }

    /** Comparación sin atajos (el tiempo no depende de cuántos caracteres coinciden). */
    private fun same(a: String, b: String): Boolean {
        if (a.length != b.length) return false
        var d = 0
        for (i in a.indices) d = d or (a[i].code xor b[i].code)
        return d == 0
    }
}
