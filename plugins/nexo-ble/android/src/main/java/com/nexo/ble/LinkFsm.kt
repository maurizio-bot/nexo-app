package com.nexo.ble

/**
 * Fase 2 de Bluetooth, paso 1 (docs/PLAN_BLUETOOTH_28-11.md §5.1): el estado del Bluetooth POR CONTACTO, en un solo sitio.
 *
 * PORQUÉ: hasta hoy «¿hay enlace con X y cuál?» lo contestaban tres registros distintos (el JS por dirección, el plugin y el servicio
 * sin la app), cada uno con sus claves. Esta clase es la única que lo sabe: recibe los avisos de Android ya traducidos a eventos y
 * dice, por contacto, en qué estado está y por qué enlace se le habla.
 *
 * PURA (sin Android): se prueba en JVM (LinkFsmTest) con los vectores tests/vectores/link_fsm.json, los MISMOS que corre el gemelo del
 * simulador (tests/sim/link_fsm.js, prueba linkvec.js). Si se cambia una sin la otra, fallan.
 *
 * Claves (una sola forma): contacto «nx…» en minúsculas (o «a:<mac>» mientras no se sabe quién es); dirección = 12 hexadecimales en
 * minúsculas; enlace = «c:<mac>» (lo abrí yo) o «s:<mac>» (lo abrió el otro).
 *
 * PASO 1 = solo SABER (no decide conectar ni cortar: eso sigue donde estaba hasta el paso 3). «Listo» = puesta en marcha completa en
 * el sentido que toca: conectado + suscripción confirmada, con el MTU apuntado (el real, o 23 explícito si el otro no lo negoció).
 * La prueba de ida y vuelta (`lp`, estado VERIFICANDO) es el paso 2; las esperas (EN_PAUSA, CONGELADO), el paso 3.
 */
class LinkFsm(myNx: String) {
    enum class State { SIN_ENLACE, CONECTANDO, PREPARANDO, LISTO }

    sealed class Action {
        /** El estado visible del contacto cambió (estado, enlace en uso o MTU): avisar a quien mire (`onContactLink`). */
        data class Emit(val nx: String) : Action()
    }

    /** Lo que se cuenta de un contacto (§5.6, la parte que el paso 1 ya sabe). */
    data class Snap(
        val nx: String, val state: State, val ready: Boolean, val link: String?, val role: String?, val mac: String?,
        val mtu: Int, val mtuExplicit: Boolean, val coded: Boolean, val near: Boolean, val seenAt: Long, val rssi: Int,
        val readySince: Long, val heardAt: Long, val links: Int
    )

    private class Link(val key: String, val role: Char, val mac: String) {
        var dialAt = 0L; var connected = false; var connAt = 0L
        var subscribed = false; var mtu = 0; var readyAt = 0L; var heardAt = 0L
        var coded = false; var noService = false
        val ready get() = connected && subscribed
        /** El MTU que se usa: el negociado o, si el otro no contestó el intercambio, 23 dicho en claro. */
        val mtuUse get() = if (mtu > 0) mtu else LinkConf.MTU_MIN
    }
    private class Contact { var seenAt = 0L; var seenMac: String? = null; var rssi = 0; var seenCoded = false; var dropAt = 0L }

    private val my = normNx(myNx)
    private val links = LinkedHashMap<String, Link>()
    private val macNx = HashMap<String, String>()        // dirección → contacto (vale para los dos papeles: misma dirección = mismo teléfono)
    private val contacts = HashMap<String, Contact>()
    private val lastSig = HashMap<String, String>()      // lo último avisado por contacto
    private var btOn = true

    companion object {
        fun normMac(mac: String?): String { val s = StringBuilder(); for (ch in (mac ?: "").lowercase()) if (ch in '0'..'9' || ch in 'a'..'f') s.append(ch); return s.toString() }
        fun normNx(nx: String?): String = (nx ?: "").trim().lowercase()
        fun linkKey(role: String, mac: String?): String = (if (role.startsWith("s")) "s:" else "c:") + normMac(mac)
        private const val SIG0 = "SIN_ENLACE||0"
    }

    // ── eventos ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /** Anuncio visto y ya resuelto a un contacto (escaneo). */
    @Synchronized fun seen(nx: String, mac: String, rssi: Int, coded: Boolean, now: Long): List<Action> {
        val n = normNx(nx); val m = normMac(mac); if (n.isEmpty() || m.isEmpty()) return emptyList()
        val c = contact(n); c.seenAt = now; c.seenMac = m; c.rssi = rssi; c.seenCoded = coded
        return identify(m, n)
    }

    /** Empieza un intento de cliente (alguien llamó a connectGatt). `nx` si ya se sabe a quién. */
    @Synchronized fun dial(mac: String, nx: String?, coded: Boolean, now: Long): List<Action> {
        if (!btOn) return emptyList()
        val m = normMac(mac); if (m.isEmpty()) return emptyList()
        val n = normNx(nx); if (n.isNotEmpty()) macNx[m] = n
        val l = link('c', m); if (!l.connected) { l.dialAt = now; l.coded = coded }
        return changes()
    }

    @Synchronized fun connected(role: String, mac: String, now: Long): List<Action> {
        if (!btOn) return emptyList()
        val m = normMac(mac); if (m.isEmpty()) return emptyList()
        val l = link(role[0], m)
        if (!l.connected) { l.connected = true; l.connAt = now; l.subscribed = false; l.mtu = 0; l.readyAt = 0; l.noService = false }
        return changes()
    }

    /** El enlace cayó, o el intento de cliente falló o se abandonó. */
    @Synchronized fun dropped(role: String, mac: String, now: Long): List<Action> {
        val l = links.remove(linkKey(role, mac)) ?: return emptyList()
        if (l.connected) contact(nxOf(l.mac)).dropAt = now
        return changes()
    }

    /** Cliente: servicios descubiertos; `ok` = está el servicio NEXO. */
    @Synchronized fun services(mac: String, ok: Boolean, now: Long): List<Action> {
        val l = links[linkKey("c", mac)] ?: return emptyList()
        l.noService = !ok
        return changes()
    }

    @Synchronized fun mtu(role: String, mac: String, mtu: Int, now: Long): List<Action> {
        val l = links[linkKey(role, mac)] ?: return emptyList()
        if (mtu >= LinkConf.MTU_MIN) l.mtu = mtu
        return changes()
    }

    /** Cliente: NUESTRA suscripción confirmada. Servidor: el otro escribió el CCCD (`on` = false si lo apagó). */
    @Synchronized fun subscribed(role: String, mac: String, on: Boolean, now: Long): List<Action> {
        val l = links[linkKey(role, mac)] ?: return emptyList()
        if (!l.connected) return emptyList()
        if (on && !l.subscribed) l.readyAt = now
        if (!on) l.readyAt = 0
        l.subscribed = on
        return changes()
    }

    /** Se supo de quién es esa dirección (`kx`, código rotativo, o la app lo sabía). */
    @Synchronized fun identified(mac: String, nx: String, now: Long): List<Action> {
        val m = normMac(mac); val n = normNx(nx); if (m.isEmpty() || n.isEmpty()) return emptyList()
        return identify(m, n)
    }

    /** Llegó un mensaje completo por ese enlace. No avisa (sería ruido): queda en la foto. */
    @Synchronized fun heard(role: String, mac: String, now: Long): List<Action> {
        links[linkKey(role, mac)]?.heardAt = now
        return emptyList()
    }

    @Synchronized fun btOff(now: Long): List<Action> {
        btOn = false; links.clear()
        for (c in contacts.values) { c.seenAt = 0; c.dropAt = 0 }
        return changes()
    }

    @Synchronized fun btOn(now: Long): List<Action> { btOn = true; return emptyList() }

    /** Limpieza con el reloj: contactos sin enlace que ya no están cerca y direcciones sin uso. */
    @Synchronized fun clock(now: Long): List<Action> {
        val gone = contacts.filter { (nx, c) -> links.values.none { nxOf(it.mac) == nx } && !near(c, now) }.keys
        for (nx in gone) { contacts.remove(nx); lastSig.remove(nx) }
        val used = links.values.map { it.mac }.toSet()
        macNx.entries.removeAll { it.key !in used && !contacts.containsKey(it.value) }
        return changes()
    }

    // ── lectura ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Synchronized fun snapshot(now: Long): List<Snap> = allNx().sorted().map { snapOf(it, now) }
    @Synchronized fun snap(nx: String, now: Long): Snap = snapOf(normNx(nx), now)
    /** El contacto de una dirección («a:<mac>» si aún no se sabe). */
    @Synchronized fun contactOf(mac: String): String = nxOf(normMac(mac))

    // ── por dentro ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

    private fun nxOf(mac: String) = macNx[mac] ?: "a:$mac"
    private fun contact(nx: String) = contacts.getOrPut(nx) { Contact() }
    private fun link(role: Char, mac: String): Link { val r = if (role == 's') 's' else 'c'; return links.getOrPut("$r:$mac") { Link("$r:$mac", r, mac) } }
    private fun near(c: Contact, now: Long) = (c.seenAt > 0 && now - c.seenAt < LinkConf.NEAR_SEEN_MS) || (c.dropAt > 0 && now - c.dropAt < LinkConf.NEAR_DROP_MS)
    private fun allNx(): Set<String> { val s = HashSet(contacts.keys); for (l in links.values) s.add(nxOf(l.mac)); s.addAll(lastSig.keys); return s }

    private fun identify(mac: String, nx: String): List<Action> {
        val old = macNx[mac]
        if (old == nx) return changes()
        macNx[mac] = nx
        // lo que se sabía del anónimo de esa dirección pasa al contacto
        contacts.remove("a:$mac")?.let { a -> val c = contact(nx); if (a.dropAt > c.dropAt) c.dropAt = a.dropAt }
        return changes()
    }

    /** El enlace por el que se habla al contacto: de los listos, el de MTU mayor (como eligió siempre `_bleReadyFor`); a igualdad,
     *  aquel cuyo CLIENTE es el teléfono de NEXO ID menor (los dos teléfonos calculan lo mismo); luego el más reciente. */
    private fun best(nx: String): Link? {
        val wantClient = nx.startsWith("a:") || my.isEmpty() || my < nx
        return links.values.filter { it.ready && nxOf(it.mac) == nx }.sortedWith(
            compareByDescending<Link> { it.mtuUse }.thenByDescending { (it.role == 'c') == wantClient }.thenByDescending { it.readyAt }.thenBy { it.key }
        ).firstOrNull()
    }

    private fun stateOf(nx: String): State {
        var st = State.SIN_ENLACE
        for (l in links.values) if (nxOf(l.mac) == nx) {
            val s = if (l.ready) State.LISTO else if (l.connected) State.PREPARANDO else State.CONECTANDO
            if (s.ordinal > st.ordinal) st = s
        }
        return st
    }

    private fun sigOf(nx: String): String { val b = best(nx); return stateOf(nx).name + "|" + (b?.key ?: "") + "|" + (b?.mtuUse ?: 0) }

    private fun changes(): List<Action> {
        val out = ArrayList<Action>()
        for (nx in allNx().sorted()) {
            val sig = sigOf(nx)
            if (sig != (lastSig[nx] ?: SIG0)) out.add(Action.Emit(nx))
            if (sig == SIG0) lastSig.remove(nx) else lastSig[nx] = sig
        }
        return out
    }

    private fun snapOf(nx: String, now: Long): Snap {
        val c = contacts[nx]; val b = best(nx); val mine = links.values.filter { nxOf(it.mac) == nx }
        // sin enlace listo se cuenta el que más avanzado va (para saber con quién se está conectando)
        val shown = b ?: mine.maxWithOrNull(compareBy<Link> { it.connected }.thenBy { it.connAt }.thenBy { it.dialAt })
        return Snap(
            nx = nx, state = stateOf(nx), ready = b != null, link = shown?.key, role = shown?.role?.toString(), mac = shown?.mac ?: c?.seenMac,
            mtu = b?.mtuUse ?: 0, mtuExplicit = b != null && b.mtu == 0, coded = shown?.coded ?: (c?.seenCoded ?: false),
            near = c != null && near(c, now), seenAt = c?.seenAt ?: 0, rssi = c?.rssi ?: 0,
            readySince = b?.readyAt ?: 0, heardAt = mine.maxOfOrNull { it.heardAt } ?: 0, links = mine.size
        )
    }
}
