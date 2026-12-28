package com.nexo.ble

/**
 * Fase 2 de Bluetooth, paso 3 (docs/PLAN_BLUETOOTH_28-11.md §5.3): el RECONECTOR ÚNICO. Decide quién llama, a quién, cuándo, y a
 * quién se corta. PORQUÉ: hasta hoy conectaban nueve sitios (la app al ver a alguien, al abrir un chat, al mandar, el puente, la
 * cámara, el reintento de la app, el del nativo, la bandeja…) y cortaban ocho, cada uno con su espera y sin saber de los demás: un
 * teléfono con el proceso congelado se rehacía y caía sin fin, y dos teléfonos se llamaban a la vez y luego se cortaban el repetido.
 * Ahora hay UNA entrada (la lista de deseos), UNA memoria de fallos (LinkMemory) y UN tope (LinkCap), y vive en el nativo, que no se
 * duerme con la app.
 *
 * Lo que hace en cada repaso (`run`, con las tablas de LinkFsm delante):
 *  0. corta lo que la app mandó soltar (`drop`): no es un fallo y no se le vuelve a llamar en T_HOLD;
 *  1. plazos de los enlaces que abrió este teléfono: T_CONNECT en el aire y T_SETUP de puesta en marcha (conectó, su servicio está y
 *     nadie termina = «la radio acepta y su proceso no contesta»: cuenta como medio muerto para la regla del congelado);
 *  2. un enlace por contacto: si hay dos direcciones, se queda el enlace que abrió el teléfono de NEXO ID MENOR (los dos calculan lo
 *     mismo) en cuanto está listo; si los dos los abrí yo, decido yo; mientras el preferido no esté listo no se corta nada (cortar
 *     «el que aún no está listo» desde los dos lados a la vez dejaba a los dos sin enlace);
 *  3. el tope (LinkCap), contando conexiones físicas: los dos papeles de una dirección son una;
 *  4. a lo sumo UNA llamada en el aire: primero quien más prisa tiene; solo a quien está cerca; respeta la espera de la memoria y la
 *     congelación (un intento «a mano» se las salta UNA vez); el de NEXO ID mayor espera la llamada del menor (T_YIELD con prisa, el
 *     triple sin ella) y si no entra llama él (no se cierra ese camino); un intento sin prisa cede ante uno con prisa;
 *  5. listo y estable T_STABLE → se olvidan sus fallos.
 *
 * No toca Bluetooth: devuelve acciones (`Connect`, `Cut`, `Emit`) y `wake` (cuándo hay que volver a llamarlo). PURA: el azar se
 * inyecta. Se prueba en JVM (LinkDialTest) con los vectores tests/vectores/link_dial.json, los MISMOS que corre el gemelo del
 * simulador (tests/sim/link_dial.js, prueba linkdialvec.js). Si se cambia una sin la otra, fallan.
 */
class LinkDial(azar0: () -> Double = { Math.random() }) {
    sealed class Action {
        data class Connect(val mac: String, val nx: String, val coded: Boolean) : Action()
        data class Cut(val mac: String, val why: String) : Action()
        /** F-189: que la máquina pregunte ya por esa dirección. */
        data class Ask(val mac: String) : Action()
        data class Emit(val nx: String) : Action()
    }

    /** Un deseo tal como lo manda quien lo pide. `manual` y `alive` son sellos (la hora del gesto o de la evidencia de vida): cuentan
     *  una vez por sello. */
    //  Solo en las de paso («a:<dirección>»): `carga` = hay algo esperando que ese equipo podría llevar; `eq` = quién es para la espera (su
    //  NEXO ID o su código rotativo); `why` «agregar» = lo pide el usuario, no el puente.
    data class WantIn(val nx: String, val prio: Int, val why: String = "", val manual: Long = 0, val alive: Long = 0, val carga: Boolean = false, val eq: String = "")

    /** Lo que se cuenta de un contacto además de su enlace. `want` = prioridad con la que se le quiere (−1 = nadie lo pide). */
    data class Info(val want: Int, val pausedUntil: Long, val frozenUntil: Long, val why: String, val fails: Int, val frozenCount: Int)

    private class W(val nx: String, var prio: Int, var since: Long, val carga: Boolean = false, val ya: Boolean = false)
    private class Hold(val until: Long, val why: String)
    private class Elig(val at: Long, val r: Double)
    private class Pending(val mac: String, val nx: String, val at: Long)

    private val azar: () -> Double = { val r = azar0(); if (!(r >= 0.0)) 0.0 else if (r > 1.0) 1.0 else r }
    private val mem = LinkMemory(azar)
    private var app = LinkedHashMap<String, W>(); private var tray = LinkedHashMap<String, W>()
    private var appAt = 0L; private var addOpenUntil = 0L
    private val paso = PasoEspera()
    private var oculta = false; private var vistaAt = 0L   // la app no está a la vista; cuándo volvió a estarlo
    private val manual = HashSet<String>()
    private val manualSeen = HashMap<String, Long>(); private val aliveSeen = HashMap<String, Long>()
    private val hold = HashMap<String, Hold>()
    private val redial = HashMap<String, Long>()
    private val elig = HashMap<String, Elig>()
    private val seenLast = HashMap<String, Long>()   // contacto → último anuncio suyo que se ha mirado
    private val back = HashSet<String>()             // contactos que VOLVIERON (se dejó de verlos un rato y se les ve otra vez)
    private val drops = ArrayList<String>()
    private var pending: Pending? = null
    private var waitUntil = 0L; private var trimAt = 0L
    private val sig = HashMap<String, String>()
    private val setupOtra = HashMap<String, Long>()   // F-193: conexión mía (dirección y hora) → desde cuándo cuenta su segundo plazo
    private class Eco { var c = 0; var n = 0; var at = 0L }
    private val eco = HashMap<String, Eco>()          // F-189: conexión mía (dirección y hora) → veces cortada por repetida (c) y preguntada antes (n, la última en at)
    private val repe = HashMap<String, String>()      // F-248: conexión de paso cortada por repetida → el contacto que resultó ser
    private val tardes = HashMap<String, Int>()       // F-193: contacto → plazos vencidos tarde desde la última vez que estuvo listo
    // 30-11 (puente5.js, verificación del paso 3): a quien falló la CONEXIÓN (12 s en el aire sin contestar = no está al alcance) no se le
    // vuelve a llamar hasta verlo en un anuncio POSTERIOR al fallo. Antes se le llamaba a ciegas mientras constara «cerca» (2 min desde
    // el último anuncio): 12 s de radio por intento y, como solo hay una llamada en el aire, nadie más entraba (los puentes de Jump).
    private val connFail = HashMap<String, Long>()
    /** Cuándo hay que volver a llamar a `run` (0 = no hay nada esperando). Vale tras cada `run`. */
    @Volatile var wake = 0L; private set

    companion object {
        private val RE_NX = Regex("^nx[0-9a-z]{8}$"); private val RE_ANON = Regex("^a:[0-9a-f]{12}$")
        fun esNx(nx: String) = RE_NX.matches(nx)
        fun esAnon(nx: String) = RE_ANON.matches(nx)
    }

    // ── entradas ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /** La lista ENTERA de deseos de quien la manda (`src`: «app» o «tray»). `addOpenUntil`: «Agregar» está abierto hasta esa hora. */
    @Synchronized fun setWants(src: String, list: List<WantIn>, now: Long, addOpenUntil: Long = 0) {
        val cur = if (src == "tray") tray else app; val m = LinkedHashMap<String, W>()
        for (w in list) {
            val nx = LinkFsm.normNx(w.nx); if (!esNx(nx) && !esAnon(nx)) continue
            val prev = cur[nx]
            m[nx] = W(nx, w.prio.coerceIn(0, 4), prev?.since ?: now, w.carga, w.why == "agregar")
            if (esAnon(nx)) { paso.es(nx.substring(2), LinkFsm.normNx(w.eq), now); paso.vuelve(nx.substring(2), w.alive) }
            if (w.manual > 0 && manualSeen[nx] != w.manual) { manualSeen[nx] = w.manual; manual.add(nx) }
            if (w.alive > 0 && aliveSeen[nx] != w.alive) { aliveSeen[nx] = w.alive; mem.alive(nx, now) }
        }
        if (src == "tray") tray = m else { app = m; appAt = now; this.addOpenUntil = addOpenUntil }
        for (k in manualSeen.keys.toList()) if (!app.containsKey(k) && !tray.containsKey(k)) { manualSeen.remove(k); manual.remove(k) }
        for (k in aliveSeen.keys.toList()) if (!app.containsKey(k) && !tray.containsKey(k)) aliveSeen.remove(k)
    }

    /** La app dejó de estar a la vista, o volvió (las esperas largas de paso se acortan: quien la abre quiere que salga). Aquí no se llama a
     *  nadie: al volver, la app manda su lista (y esa decide). */
    @Synchronized fun visible(on: Boolean, now: Long) { if (on && oculta) { vistaAt = now; paso.abre() }; oculta = !on }

    /** La app suelta a ese contacto (cámara, conexión de paso sin uso, contacto borrado): se cortan sus enlaces y no se le llama en T_HOLD. */
    @Synchronized fun drop(nx: String, why: String, now: Long) {
        val k = LinkFsm.normNx(nx); if (!esNx(k) && !esAnon(k)) return
        drops.add(k); hold[k] = Hold(now + LinkConf.T_HOLD_MS, "cerrado_por_nosotros")
    }

    /** Lo que la máquina del enlace apunta de un enlace de ese contacto (LinkFsm.Action.Note). */
    @Synchronized fun note(nx: String, mac: String, what: String, now: Long) {
        val k = LinkFsm.normNx(nx); val prisa = hurry(k, now)
        paso.pasa(LinkFsm.normMac(mac), what, now)
        when (what) {
            "listo" -> { mem.alive(k, now); manual.remove(k); redial.remove(k); back.remove(k); connFail.remove(k); tardes.remove(k) }
            "caida" -> redial[k] = now + (azar() * LinkConf.T_REDIAL_MS).toLong()
            "medio_muerto", "sin_respuesta" -> mem.fail(k, LinkMemory.Fail.MEDIO_MUERTO, now, prisa)
            // «vida corta» (un enlace que VERIFICÓ y cae antes de 1 min) es radio o distancia, no un proceso congelado: cuenta como un
            // fallo más (espera creciente) pero NO congela. PORQUÉ: dos teléfonos en el borde del alcance se congelaban 10 min LOS DOS a la vez.
            "vida_corta" -> mem.fail(k, LinkMemory.Fail.A_MEDIAS, now, prisa)
            else -> { if (LinkMemory.Fail.of(what) == LinkMemory.Fail.CONEXION) connFail[k] = now; mem.fail(k, LinkMemory.Fail.of(what), now, prisa) }
        }
        if (pending?.mac == LinkFsm.normMac(mac)) pending = null
    }

    /** Se encendió el Bluetooth: todo vuelve a cero (el problema podía ser nuestra radio). */
    @Synchronized fun btOn() { mem.btOn(); hold.clear(); redial.clear(); elig.clear(); back.clear(); connFail.clear(); tardes.clear(); paso.olvida(); pending = null }
    @Synchronized fun memJson(now: Long, wall: Long = now): String = mem.toJson(now, wall)
    @Synchronized fun memLoad(text: String?, now: Long, wall: Long = now): Int = mem.fromJson(text, now, wall)
    /** Una firma corta de lo recordado: cambia cuando cambia algo que merezca guardarse (un fallo nuevo, una congelación, un olvido). */
    @Synchronized fun memSig(now: Long): String = mem.snapshot(now).joinToString(";") { it.nx + ":" + it.n + ":" + it.frozenUntil + ":" + it.noServiceUntil }

    // ── lectura ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Synchronized fun info(nx: String, now: Long): Info {
        val k = LinkFsm.normNx(nx); val w = merged(now)[k]; val mv = mem.view(k, now)
        var pausedUntil = 0L; var why = ""
        val t = mem.nextAt(k, hurry(k, now))
        if (t > now) { pausedUntil = t; why = if (mv.noServiceUntil > now) "sin_servicio" else "fallo" }
        val h = hold[k]
        if (h != null && h.until > now && h.until > pausedUntil) { pausedUntil = h.until; why = h.why }
        val p = if (w != null && esAnon(k)) esperaPaso(w, now) else 0L
        if (p > now && p > pausedUntil) { pausedUntil = p; why = "fallo" }
        val frozenUntil = if (mv.frozen) mv.frozenUntil else 0L
        if (frozenUntil > 0) why = mv.frozenWhy.ifEmpty { "medio_muerto" }
        return Info(w?.prio ?: -1, pausedUntil, frozenUntil, why, mv.n, mv.frozenCount)
    }

    /** Los contactos con una espera o una congelación en curso (para que salgan en la foto aunque ya no estén cerca). */
    /** M9c: contactos con congelaciones encadenadas ahora (cuántas). */
    @Synchronized fun frozenCounts(now: Long): Map<String, Int> = mem.snapshot(now).filter { it.frozenCount > 0 }.associate { it.nx to it.frozenCount }
    @Synchronized fun remembered(now: Long): List<String> = mem.snapshot(now).filter { it.frozen || it.nextAt > now }.map { it.nx }

    // ── el repaso ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Synchronized fun run(v: LinkFsm.DialView, now: Long): List<Action> {
        val acts = ArrayList<Action>()
        wake = 0L
        val wants = merged(now)
        if (!v.on) { pending = null; drops.clear(); return emits(wants, now, acts) }
        val live = v.links.filter { !it.cutting }; val cutMacs = LinkedHashSet<String>()
        fun cut(mac: String, why: String) { if (cutMacs.add(mac)) acts.add(Action.Cut(mac, why)) }
        fun vivo(l: LinkFsm.DialLink) = l.mac !in cutMacs
        for (l in live) if (l.ok) paso.listo(l.mac, now)
        // 0. lo que la app mandó soltar
        // («a:<dirección>» = esa conexión de paso, solo si para la máquina SIGUE sin dueño: si ya probó ser un contacto es SU enlace y lo
        // llevan las reglas de siempre —un enlace por contacto, tope—. PORQUÉ: diag. S24 04-12 19:13/21:04/22:10, «esperas eternas»: al
        // volver la app soltaba «sin uso» conexiones que la prueba de vida ya había identificado como Katy y el S23 (×5, ×2, ×2) y los
        // cortaba vivos → ble→ninguno con el S23 sin internet. Antes: esa dirección, fuera de quien fuera.)
        for (nx in drops) for (l in live) if (l.nx == nx || (esAnon(nx) && l.mac == nx.substring(2) && !esNx(l.nx))) cut(l.mac, "suelta")
        drops.clear()
        // la llamada mandada: ¿ya salió en las tablas?
        pending?.let { p ->
            if (v.links.any { it.mac == p.mac }) pending = null
            else if (now - p.at >= LinkConf.T_DIAL_START_MS) { connFail[p.nx] = now; mem.fail(p.nx, LinkMemory.Fail.CONEXION, now, hurry(p.nx, now)); pending = null }
            else wakeAt(p.at + LinkConf.T_DIAL_START_MS)
        }
        if (setupOtra.isNotEmpty()) { val hay = v.links.mapTo(HashSet()) { "${it.mac} ${it.connAt}" }; setupOtra.keys.retainAll(hay) }
        // 1. plazos de los enlaces que abrí yo: un intento en el aire y la puesta en marcha
        for (l in live) {
            if (l.role != 'c' || !vivo(l)) continue
            if (!l.connected) {
                if (now - l.at >= LinkConf.T_CONNECT_MS) { connFail[l.nx] = now; mem.fail(l.nx, LinkMemory.Fail.CONEXION, now, hurry(l.nx, now)); paso.pasa(l.mac, "conexion", now); cut(l.mac, "conexion") }
                else wakeAt(l.at + LinkConf.T_CONNECT_MS)
            } else if (!l.setUp) {
                // conectó y nadie termina la puesta en marcha: con su servicio a la vista es «la radio acepta y su proceso no contesta»
                // F-193: si el plazo venció con mucho retraso (T_JUMP), el dormido fui yo y lo suyo puede estar en cola: otro plazo, una vez por
                // conexión; si vuelve a pasar se corta, pero no cuenta para el congelado. Como mucho JUMP_MAX veces por contacto hasta que esté
                // listo: dormido a ratos TODO vence tarde, y a uno muerto de verdad se le llamaba sin freno. Tampoco cuenta si está listo por otro
                // enlace (también el otro papel de esta dirección): su app contesta. «Sin servicio» se apunta siempre: tiene su pausa y no congela.
                val x = "${l.mac} ${l.connAt}"; val vence = (setupOtra[x] ?: l.connAt) + LinkConf.T_SETUP_MS
                if (now < vence) { wakeAt(vence); continue }
                val tarde = now - vence > LinkConf.T_JUMP_MS; val n = (tardes[l.nx] ?: 0) + (if (tarde) 1 else 0); val gracia = tarde && n <= LinkConf.JUMP_MAX
                if (tarde) tardes[l.nx] = n
                if (gracia && x !in setupOtra) { setupOtra[x] = now; wakeAt(now + LinkConf.T_SETUP_MS) }
                else {
                    if (l.noService || v.links.none { it.nx == l.nx && it.ok && vivo(it) })
                        mem.fail(l.nx, if (l.noService) LinkMemory.Fail.SIN_SERVICIO else if (gracia) LinkMemory.Fail.A_MEDIAS else LinkMemory.Fail.MEDIO_MUERTO, now, hurry(l.nx, now))
                    paso.pasa(l.mac, "a_medias", now); cut(l.mac, "a_medias")
                }
            }
        }
        // 2. un enlace por contacto: se queda el que abrió el teléfono de NEXO ID menor (los dos calculan lo mismo); si todos los abrí yo, decido yo
        val porNx = LinkedHashMap<String, ArrayList<LinkFsm.DialLink>>()
        for (l in live) if (vivo(l) && esNx(l.nx)) porNx.getOrPut(l.nx) { ArrayList() }.add(l)
        fun mejor(ls: List<LinkFsm.DialLink>) = ls.sortedWith(compareByDescending<LinkFsm.DialLink> { it.mtu }.thenByDescending { it.okAt }.thenBy { it.key }).firstOrNull()
        if (eco.isNotEmpty()) eco.keys.retainAll(v.links.mapTo(HashSet()) { idCon(it) })
        for (nx in porNx.keys.sorted()) {
            val ls = porNx[nx]!!; val macs = ls.map { it.mac }.distinct()
            if (macs.size < 2) continue
            val pref = if (v.my.isEmpty() || v.my < nx) 'c' else 's'
            var keep = mejor(ls.filter { it.ok && it.role == pref })
            // F-189 (dueño 25-12: 22 min con dos). Android avisa TAMBIÉN al servidor de las conexiones que abrí yo: salen además como «s», sin
            // suscribir y en la misma dirección que mi «c» (el eco). Con el NEXO ID mayor, «todas las abrí yo» era falso siempre y no elegía
            // nadie: el otro solo ve llamadas mías.
            val ecos = ls.filter { l -> l.role == 's' && !l.setUp && ls.any { it.role == 'c' && it.connected && it.mac == l.mac } }
            if (keep == null && ls.all { it.role == 'c' || it in ecos }) keep = if (ecos.isEmpty()) mejor(ls.filter { it.ok }) else sinEco(ls, ecos, acts, ::cut, now)
            // 30-11 (resumeciego.js): solo se corta «por repetido» cuando el que se queda PROBÓ ser el contacto (firma de pareja). PORQUÉ:
            // sin clave suya («sinclave») quién es cada dirección solo se cree; si él sí tiene la mía, mi enlace no le prueba quién soy,
            // me llama por otra dirección y yo le cortaba esa llamada una y otra vez (tormenta sin fin). Se dejan los dos hasta que
            // lleguen las claves: entonces se vuelve a preguntar firmado y se queda uno.
            if (keep != null && keep.proven) for (m in macs.sorted()) if (m != keep.mac) { repe[m] = nx; cut(m, "repetido") }
        }
        // 3. el tope: los enlaces por dirección (los dos papeles de una dirección son una sola conexión)
        fun capList(): List<LinkCap.Link> {
            val g = LinkedHashMap<String, ArrayList<LinkFsm.DialLink>>()
            for (l in live) if (vivo(l)) g.getOrPut(l.mac) { ArrayList() }.add(l)
            return g.keys.sorted().map { mac ->
                val ls = g[mac]!!; val nx = ls[0].nx; val w = wants[nx]
                val opened = ls.minOf { if (it.connAt > 0) it.connAt else it.at }
                LinkCap.link(mac, w?.prio ?: 0, esNx(nx) && w != null, ls.any { it.ok }, opened, ls.maxOf { it.heardAt }, now, nx, ls[0].role.toString())
            }
        }
        val addOpen = now < addOpenUntil
        var list = capList()
        if (LinkCap.trimDue(list.size)) {
            if (!addOpen && now - trimAt >= LinkConf.T_TRIM_MS) {
                trimAt = now
                for (key in LinkCap.trim(list, now)) cut(key, "tope")
                list = capList()
            }
            wakeAt(maxOf(now, trimAt) + LinkConf.T_TRIM_MS)
        }
        // se fue y volvió: a quien se dejó de ver T_BACK y se le ve otra vez, si lo último que falló fue la CONEXIÓN (no estaba al
        // alcance), se le llama ya sin esperar lo sorteado: lo que fallaba era la distancia. (Volver a casa y reconectar al momento.)
        for (c in v.contacts) {
            val prev = seenLast[c.nx] ?: 0L
            if (c.seenAt > prev) {
                if (prev > 0 && c.seenAt - prev >= LinkConf.T_BACK_MS && mem.why(c.nx) == "conexion") back.add(c.nx)
                seenLast[c.nx] = c.seenAt
            }
        }
        if (seenLast.size > 600) { val vivos = v.contacts.map { it.nx }.toSet(); seenLast.keys.retainAll(vivos); back.retainAll(vivos) }
        // 4. el reconector: a lo sumo UNA llamada en el aire; primero quien más prisa tiene y, a igualdad, quien más lleva esperando
        val inAir = live.filter { it.role == 'c' && !it.connected && vivo(it) }
        val macsUsadas = v.links.map { it.mac }.toSet(); val nxEnlazados = v.links.map { it.nx }.toSet()
        val cont = v.contacts.associateBy { it.nx }
        if (repe.isNotEmpty()) repe.values.retainAll(nxEnlazados)
        fun pr(w: W) = if (w.nx in manual) maxOf(w.prio, LinkCap.PENDIENTE) else w.prio
        val cands = wants.values.filter { it.nx !in nxEnlazados }.sortedWith(compareByDescending<W> { pr(it) }.thenBy { it.since }.thenBy { it.nx })
        val candSet = cands.map { it.nx }.toSet()
        for (k in elig.keys.toList()) if (k !in candSet) elig.remove(k)
        for (w in cands) {
            val nx = w.nx; val anon = esAnon(nx); val c = if (anon) null else cont[nx]
            val mac = if (anon) nx.substring(2) else if (c != null && c.near) c.mac else ""
            if (mac.isEmpty()) { elig.remove(nx); continue }             // no está cerca: no se intenta
            if (mac in macsUsadas || mac in cutMacs) continue             // esa dirección ya tiene un enlace (p. ej. uno sin dueño)
            // F-248: ya se sabe de quién es y tiene su enlace: volver a llamarla la conectaba y la cortaba unas 10 veces por segundo mientras la
            // app la pidiera, quitándole la radio al enlace bueno. Si ese enlace cae o deja de contestar, se le llama como siempre
            if (anon && nx !in manual) { val de = repe[mac]; if (de != null && v.links.any { it.nx == de && it.ok }) continue }
            // S24 3909 (26-12, 11 llamadas de 10 s en 8 min): la app pide una de paso por 10 s y la retira ella; con su JS parado no la retiraba nadie
            // y aquí se repetía hasta 10 min. Con la app detrás solo se le llama si hay algo esperando que ese equipo pueda llevar; recién vuelta,
            // manda la lista nueva, no lo pedido antes.
            if (anon && !w.carga && (oculta || appAt < vistaAt)) continue
            val man = nx in manual; val prisa = man || w.prio >= LinkCap.PENDIENTE
            // falló la conexión: hasta verlo de nuevo (también con un gesto del usuario: abrir el chat y mandar eran un intento de 12 s cada
            // uno a quien ya no está; el gesto queda apuntado y vale en cuanto se le vea)
            if (c != null) { val cf = connFail[nx]; if (cf != null) { if (c.seenAt <= cf) continue else connFail.remove(nx) } }
            if (!man) {
                val h = hold[nx]
                if (h != null && h.until > now && !(h.why == "cede" && prisa)) { wakeAt(h.until); continue }
                val volvio = nx in back && !mem.isFrozen(nx, now)
                val t = maxOf(mem.nextAt(nx, prisa || (anon && w.carga)), if (anon) esperaPaso(w, now) else 0L)
                if (t > now && !volvio) { wakeAt(t); continue }
                val rd = redial[nx] ?: 0L
                if (rd > now && !volvio) { wakeAt(rd); continue }
                if (!anon && v.my.isNotEmpty() && v.my > nx) {
                    // soy el de NEXO ID mayor: espero la llamada del menor (con prisa, T_YIELD; sin ella, el triple) y, si no entra, llamo yo
                    val e = elig.getOrPut(nx) { Elig(now, azar()) }
                    val base = LinkConf.T_YIELD_MS + (e.r * LinkConf.T_YIELD_JITTER_MS).toLong()
                    val until = e.at + (if (w.prio >= LinkCap.CHAT) base else LinkConf.YIELD_CALM_X * base)
                    if (now < until) { wakeAt(until); continue }
                }
            }
            val plan = LinkCap.plan(list, LinkCap.Want(w.prio, man), waiting = waitUntil > now, addOpen = addOpen)
            if (!plan.allow) { if (plan.hold) waitUntil = now + LinkConf.LINK_WAIT_MS; continue }
            if (pending != null || inAir.isNotEmpty()) {
                // paso libre: un intento sin prisa que lleva un rato en el aire cede ante quien la tiene (no cuenta como fallo)
                val a = inAir.firstOrNull()
                if (prisa && a != null && pending == null) {
                    val aw = wants[a.nx]; val aPrisa = a.nx in manual || (aw != null && aw.prio >= LinkCap.PENDIENTE)
                    if (!aPrisa) {
                        if (now - a.at >= LinkConf.T_CEDE_MIN_MS) { cut(a.mac, "cede"); hold[a.nx] = Hold(now + LinkConf.T_CEDE_HOLD_MS, "cede") }
                        else wakeAt(a.at + LinkConf.T_CEDE_MIN_MS)
                    }
                }
                break
            }
            for (key in plan.close) cut(key, "tope")
            acts.add(Action.Connect(mac, nx, c != null && c.coded)); if (anon) paso.llama(mac, !aLaVista(w, now))
            pending = Pending(mac, nx, now); wakeAt(now + LinkConf.T_DIAL_START_MS)
            manual.remove(nx); elig.remove(nx); back.remove(nx)
            break
        }
        // 5. listo y estable: se olvidan sus fallos
        for (nx in porNx.keys.sorted()) {
            val oks = porNx[nx]!!.filter { it.ok && vivo(it) }; if (oks.isEmpty()) continue
            val okAt = oks.minOf { it.okAt }; val mv = mem.view(nx, now)
            if (mv.n > 0 || mv.noService > 0 || mv.frozenCount > 0) { if (now - okAt >= LinkConf.T_STABLE_MS) mem.stable(nx, okAt, now, oks.any { it.role == 'c' }) else wakeAt(okAt + LinkConf.T_STABLE_MS) }
        }
        return emits(wants, now, acts)
    }

    // ── por dentro ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /** «Agregar» con la app a la vista no espera (regla del dueño 11-11). */
    private fun aLaVista(w: W, now: Long) = !oculta && (w.ya || now < addOpenUntil)
    private fun esperaPaso(w: W, now: Long) = if (aLaVista(w, now)) 0L else paso.hasta(w.nx.substring(2), now)

    private fun idCon(l: LinkFsm.DialLink) = l.mac + " " + l.connAt
    /**
     * F-189: abrí yo las dos (lo demás es eco). Una llamada suya de verdad por esa misma conexión empieza igual que el eco y, al terminar,
     * elegiría él: hasta T_ECO no se decide. Se queda la misma siempre (a igual MTU, la más nueva por su hora de CONEXIÓN, que no cambia;
     * la de «listo» sí), y solo si acaba de contestar: haberla oído no prueba que él me oiga. Si no, se le pregunta y no se corta ninguna.
     */
    private fun sinEco(ls: List<LinkFsm.DialLink>, ecos: List<LinkFsm.DialLink>, acts: ArrayList<Action>, cut: (String, String) -> Unit, now: Long): LinkFsm.DialLink? {
        val desde = ecos.maxOf { it.connAt } + LinkConf.T_ECO_MS
        if (now < desde) { wakeAt(desde); return null }
        // la que ya mandé cortar puede revivir (Android tarda): no se elige nunca, o se cortarían las dos
        val k = ls.filter { it.ok && it.proven && (eco[idCon(it)]?.c ?: 0) == 0 }.sortedWith(compareByDescending<LinkFsm.DialLink> { it.mtu }.thenByDescending { it.connAt }.thenBy { it.key }).firstOrNull() ?: return null
        val otras = ls.filter { it.role == 'c' && it.mac != k.mac }.sortedBy { it.mac }.map { it.mac to eco.getOrPut(idCon(it)) { Eco() } }.filter { it.second.c < LinkConf.ECO_MAX }
        val e = eco.getOrPut(idCon(k)) { Eco() }
        if (otras.isEmpty()) return null
        if (now - k.ackAt <= LinkConf.T_ECO_VIVO_MS) { for ((mac, o) in otras) { o.c++; cut(mac, "repetido") }; e.n = 0; e.at = 0L; return null }
        if (e.n >= LinkConf.ECO_MAX) return null
        if (e.at == 0L || now - e.at >= LinkConf.T_SETUP_MS) { e.n++; e.at = now; acts.add(Action.Ask(k.mac)) }
        wakeAt(e.at + LinkConf.T_SETUP_MS)
        return null
    }
    private fun wakeAt(t: Long) { if (t > 0 && (wake == 0L || t < wake)) wake = t }

    private fun merged(now: Long): LinkedHashMap<String, W> {
        val out = LinkedHashMap<String, W>()
        fun add(m: Map<String, W>) { for (w in m.values) { val o = out[w.nx]; if (o == null) out[w.nx] = W(w.nx, w.prio, w.since, w.carga, w.ya) else { if (w.prio > o.prio) o.prio = w.prio; if (w.since < o.since) o.since = w.since } } }
        if (appAt > 0 && now - appAt <= LinkConf.T_WANT_TTL_MS) add(app)
        add(tray)
        return out
    }

    private fun hurry(nx: String, now: Long): Boolean { val w = merged(now)[nx]; return nx in manual || (w != null && w.prio >= LinkCap.PENDIENTE) }

    private fun emits(wants: Map<String, W>, now: Long, acts: ArrayList<Action>): List<Action> {
        hold.entries.removeAll { it.value.until <= now }
        redial.entries.removeAll { it.value <= now }
        val nxs = HashSet<String>(wants.keys); nxs.addAll(hold.keys); nxs.addAll(sig.keys)
        for (mv in mem.snapshot(now)) nxs.add(mv.nx)
        for (nx in nxs.sorted()) {
            val i = info(nx, now)
            val s = if (i.frozenUntil > now) "F" + i.frozenUntil else if (i.pausedUntil > now) "P" else "-"
            if (s != (sig[nx] ?: "-")) acts.add(Action.Emit(nx))
            if (s == "-") sig.remove(nx) else sig[nx] = s
            if (i.frozenUntil > now) wakeAt(i.frozenUntil) else if (i.pausedUntil > now) wakeAt(i.pausedUntil)
        }
        if (appAt > 0 && app.isNotEmpty() && now - appAt <= LinkConf.T_WANT_TTL_MS) wakeAt(appAt + LinkConf.T_WANT_TTL_MS + 1)
        return acts
    }
}

/**
 * La espera creciente de las conexiones DE PASO (a quien no es contacto), por EQUIPO: la lleva quien llama, no la app, que con el JS
 * parado ni se entera de los fallos. Un equipo es el mismo si conserva su dirección o su código (`eq`), aunque cambie lo otro.
 * Solo cuenta lo que se llamó por el puente (`llama`): los intentos de «Agregar» no castigan. PURA; el gemelo está en link_dial.js.
 */
internal class PasoEspera {
    private class P { var n = 0; var hasta = 0L; var at = 0L; var listoAt = 0L; var vueltaAt = 0L; var cortes = 0; var cortesAt = 0L; var sello = 0L }
    private val de = LinkedHashMap<String, P>()   // dirección, y código o NEXO ID, → su cuenta (la misma para los dos)
    private val enCurso = HashSet<String>()

    // Se encendió el Bluetooth: las cuentas a cero, pero sin soltarlas: con el JS parado nadie vuelve a decir quién es quién y no se contaría más
    fun olvida() { for (p in de.values) { p.n = 0; p.hasta = 0L; p.listoAt = 0L; p.vueltaAt = 0L; p.cortes = 0; p.cortesAt = 0L }; enCurso.clear() }
    /** Se le llama; `cuenta` = si falla, crece su espera (lo que pide «Agregar» a la vista, no). */
    fun llama(mac: String, cuenta: Boolean) { if (enCurso.size > TOPE) enCurso.clear(); if (cuenta) enCurso.add(mac) else enCurso.remove(mac) }
    // Una espera larga se queda en la del primer fallo (1 min desde el último), sin borrar la cuenta: si vuelve a fallar, sigue creciendo donde iba
    private fun acorta(p: P) { p.hasta = minOf(p.hasta, p.at + LinkConf.PASO_BASE_MS) }
    /** La app volvió a la vista. */
    fun abre() { for (p in de.values) acorta(p) }
    /** Se había dejado de oír a ese equipo y se le oye otra vez cerca (`sello` = cuándo; cuenta una vez). */
    fun vuelve(mac: String, sello: Long) { val p = de[mac] ?: return; if (sello > p.sello) { p.sello = sello; acorta(p) } }
    fun hasta(mac: String, now: Long): Long { val p = de[mac] ?: return 0L; return if (now - p.at > LinkConf.MEM_TTL_MS) 0L else p.hasta }

    fun es(mac: String, eq: String, now: Long) {
        val a = de[mac]; val b = if (eq.isEmpty()) null else de[eq]
        // dos cuentas de un mismo equipo: manda la que conectó después del último fallo de la otra; si no, la que más espera
        val p = if (a == null) b ?: P().also { it.at = now } else if (b == null || a.listoAt > b.at) a else if (b.listoAt > a.at) b else if (a.hasta >= b.hasta) a else b
        pon(mac, p); if (eq.isNotEmpty()) pon(eq, p)
    }
    /** Hay un enlace listo con esa dirección: contesta, su cuenta se borra (salvo la del que sube y cae sin parar, `cortes`). */
    fun listo(mac: String, now: Long) { de[mac]?.let { it.listoAt = now; it.at = now; if (it.cortes <= LinkConf.PASO_VUELTAS) { it.n = 0; it.hasta = 0L } } }
    /** Lo que le pasó a un enlace con esa dirección (los motivos de LinkDial.note). */
    fun pasa(mac: String, what: String, now: Long) {
        val p = de[mac] ?: return
        when (what) {
            "caida" -> { p.n = 0; p.hasta = 0L; p.cortes = 0; p.at = now }   // vivió más de 1 min: contesta
            "identidad", "listo" -> Unit
            else -> {
                if (!enCurso.remove(mac)) return
                if (now - p.at > LinkConf.MEM_TTL_MS) p.n = 0
                val corto = what == "vida_corta"
                if (corto) { if (now - p.cortesAt >= LinkConf.PASO_SIRVIO_MS) { p.cortes = 0; p.cortesAt = now }; p.cortes++ }
                val sirvio = p.cortes <= LinkConf.PASO_VUELTAS && (corto || (p.listoAt > p.vueltaAt && now - p.listoAt < LinkConf.PASO_SIRVIO_MS && what != "medio_muerto" && what != "sin_respuesta"))
                if (sirvio) { if (!corto) p.vueltaAt = now; p.hasta = now + LinkConf.PASO_VUELTA_MS }
                else { p.n++; p.hasta = now + minOf(LinkConf.PASO_MAX_MS, LinkConf.PASO_BASE_MS shl minOf(p.n - 1, 10)) }
                p.at = now
            }
        }
    }
    private fun pon(k: String, p: P) { de.remove(k); de[k] = p; if (de.size > TOPE) de.remove(de.keys.first()) }
    private companion object { const val TOPE = 400 }
}
