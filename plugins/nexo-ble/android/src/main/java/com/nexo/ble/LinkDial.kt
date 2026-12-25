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
        data class Emit(val nx: String) : Action()
        /** F-189: preguntar ya por esa dirección si contesta (LinkFsm.ask). */
        data class Ask(val mac: String) : Action()
    }

    /** Un deseo tal como lo manda quien lo pide. `manual` y `alive` son sellos (la hora del gesto o de la evidencia de vida): cuentan
     *  una vez por sello. */
    data class WantIn(val nx: String, val prio: Int, val why: String = "", val manual: Long = 0, val alive: Long = 0)

    /** Lo que se cuenta de un contacto además de su enlace. `want` = prioridad con la que se le quiere (−1 = nadie lo pide). */
    data class Info(val want: Int, val pausedUntil: Long, val frozenUntil: Long, val why: String, val fails: Int, val frozenCount: Int)

    private class W(val nx: String, var prio: Int, var since: Long)
    private class Hold(val until: Long, val why: String)
    private class Elig(val at: Long, val r: Double)
    private class Pending(val mac: String, val nx: String, val at: Long)

    private val azar: () -> Double = { val r = azar0(); if (!(r >= 0.0)) 0.0 else if (r > 1.0) 1.0 else r }
    private val mem = LinkMemory(azar)
    private var app = LinkedHashMap<String, W>(); private var tray = LinkedHashMap<String, W>()
    private var appAt = 0L; private var addOpenUntil = 0L
    private val manual = HashSet<String>()
    private val manualSeen = HashMap<String, Long>(); private val aliveSeen = HashMap<String, Long>()
    private val hold = HashMap<String, Hold>()
    private val dupCut = HashMap<String, Int>()      // F-189: dirección → cortes de los 30 s que lleva la conexión que tiene abierta
    private val dupAsk = HashMap<String, Long>()     // F-189: dirección → cuándo se le preguntó por última vez si contesta
    private val redial = HashMap<String, Long>()
    private val elig = HashMap<String, Elig>()
    private val seenLast = HashMap<String, Long>()   // contacto → último anuncio suyo que se ha mirado
    private val back = HashSet<String>()             // contactos que VOLVIERON (se dejó de verlos un rato y se les ve otra vez)
    private val drops = ArrayList<String>()
    private var pending: Pending? = null
    private var waitUntil = 0L; private var trimAt = 0L
    private val sig = HashMap<String, String>()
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
            m[nx] = W(nx, w.prio.coerceIn(0, 4), prev?.since ?: now)
            if (w.manual > 0 && manualSeen[nx] != w.manual) { manualSeen[nx] = w.manual; manual.add(nx) }
            if (w.alive > 0 && aliveSeen[nx] != w.alive) { aliveSeen[nx] = w.alive; mem.alive(nx, now) }
        }
        if (src == "tray") tray = m else { app = m; appAt = now; this.addOpenUntil = addOpenUntil }
        for (k in manualSeen.keys.toList()) if (!app.containsKey(k) && !tray.containsKey(k)) { manualSeen.remove(k); manual.remove(k) }
        for (k in aliveSeen.keys.toList()) if (!app.containsKey(k) && !tray.containsKey(k)) aliveSeen.remove(k)
    }

    /** La app suelta a ese contacto (cámara, conexión de paso sin uso, contacto borrado): se cortan sus enlaces y no se le llama en T_HOLD. */
    @Synchronized fun drop(nx: String, why: String, now: Long) {
        val k = LinkFsm.normNx(nx); if (!esNx(k) && !esAnon(k)) return
        drops.add(k); hold[k] = Hold(now + LinkConf.T_HOLD_MS, "cerrado_por_nosotros")
    }

    /** Lo que la máquina del enlace apunta de un enlace de ese contacto (LinkFsm.Action.Note). */
    @Synchronized fun note(nx: String, mac: String, what: String, now: Long) {
        val k = LinkFsm.normNx(nx); val prisa = hurry(k, now)
        when (what) {
            "listo" -> { mem.alive(k, now); manual.remove(k); redial.remove(k); back.remove(k); connFail.remove(k) }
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
    @Synchronized fun btOn() { mem.btOn(); hold.clear(); redial.clear(); elig.clear(); dupCut.clear(); dupAsk.clear(); back.clear(); connFail.clear(); pending = null }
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
        // 1. plazos de los enlaces que abrí yo: un intento en el aire y la puesta en marcha
        for (l in live) {
            if (l.role != 'c' || !vivo(l)) continue
            if (!l.connected) {
                if (now - l.at >= LinkConf.T_CONNECT_MS) { connFail[l.nx] = now; mem.fail(l.nx, LinkMemory.Fail.CONEXION, now, hurry(l.nx, now)); cut(l.mac, "conexion") }
                else wakeAt(l.at + LinkConf.T_CONNECT_MS)
            } else if (!l.setUp) {
                // conectó y nadie termina la puesta en marcha: con su servicio a la vista es «la radio acepta y su proceso no contesta»
                if (now - l.connAt >= LinkConf.T_SETUP_MS) { mem.fail(l.nx, if (l.noService) LinkMemory.Fail.SIN_SERVICIO else LinkMemory.Fail.MEDIO_MUERTO, now, hurry(l.nx, now)); cut(l.mac, "a_medias") }
                else wakeAt(l.connAt + LinkConf.T_SETUP_MS)
            }
        }
        // 2. un enlace por contacto: se queda el que abrió el teléfono de NEXO ID menor (los dos calculan lo mismo); si todos los abrí yo, decido yo
        val porNx = LinkedHashMap<String, ArrayList<LinkFsm.DialLink>>()
        for (l in live) if (vivo(l) && esNx(l.nx)) porNx.getOrPut(l.nx) { ArrayList() }.add(l)
        fun mejor(ls: List<LinkFsm.DialLink>) = ls.sortedWith(compareByDescending<LinkFsm.DialLink> { it.mtu }.thenByDescending { it.okAt }.thenBy { it.key }).firstOrNull()
        val abiertas = v.links.map { it.mac }.toSet()
        dupCut.keys.retainAll(abiertas); dupAsk.keys.retainAll(abiertas)   // F-189: la cuenta de intentos es de cada conexión: se olvida cuando de verdad se cierra
        for (nx in porNx.keys.sorted()) {
            val ls = porNx[nx]!!; val macs = ls.map { it.mac }.distinct()
            if (macs.size < 2) continue
            val pref = if (v.my.isEmpty() || v.my < nx) 'c' else 's'
            var keep = mejor(ls.filter { it.ok && it.role == pref })
            if (keep == null && ls.all { it.role == 'c' }) keep = mejor(ls.filter { it.ok })
            // 30-11 (resumeciego.js): solo se corta «por repetido» cuando el que se queda PROBÓ ser el contacto (firma de pareja). PORQUÉ:
            // sin clave suya («sinclave») quién es cada dirección solo se cree; si él sí tiene la mía, mi enlace no le prueba quién soy,
            // me llama por otra dirección y yo le cortaba esa llamada una y otra vez (tormenta sin fin). Se dejan los dos hasta que
            // lleguen las claves: entonces se vuelve a preguntar firmado y se queda uno.
            // F-189: si las que valen las abrió ÉL y son varias, cuál se queda lo elige él, que las abrió: `mtu` y `okAt` no son iguales en los dos
            // lados y, eligiendo los dos, cada uno podía cortar la suya. Yo corto solo las que sobran seguro (las que abrí yo).
            val elige = (pref == 's' || ls.all { it.role == 's' }) && ls.filter { it.role == 's' }.map { it.mac }.distinct().size > 1
            val suyas = if (elige) ls.filter { it.role == 's' }.map { it.mac }.toSet() else emptySet()
            if (keep != null && keep.proven) for (m in macs.sorted()) if (m != keep.mac && m !in suyas) cut(m, "repetido")
            // F-189 (diag. 24-12: un enlace repetido 22 min): si él no corta (versión vieja), a los T_DUP_CUT se queda una. Solo entre las que
            // llevan ese rato PROBADAS: así no vuelve la tormenta de arriba ni manda una recién nacida. Se le pregunta a la elegida y las demás
            // se cortan en el momento en que contesta: si está muda no se toca nada, ya la corta la máquina del enlace. Para no cruzarse con un
            // corte suyo: él solo elige al probar una, y la prueba es nuestra respuesta; no se corta si preguntó hace menos de T_DUP_CALMA y por
            // la que se corta ya no se le contesta (LinkFsm.contesta). Una que ya se mandó cortar no puede ser la elegida (`okAt` cambia al volver
            // a probar). Si Android no hace caso, DUP_CUT_MAX intentos por conexión y se deja.
            val pr = if (elige) ls.filter { it.mac in suyas && it.ok && it.proven && vivo(it) } else emptyList()
            if (pr.map { it.mac }.distinct().size > 1) {
                val hechas = pr.filter { now - it.okAt >= LinkConf.T_DUP_CUT_MS }
                for (l in pr) if (now - l.okAt < LinkConf.T_DUP_CUT_MS) wakeAt(l.okAt + LinkConf.T_DUP_CUT_MS)
                val menos = hechas.minOfOrNull { dupCut[it.mac] ?: 0 }
                val k = mejor(hechas.filter { (dupCut[it.mac] ?: 0) == menos })
                val sobran = if (k == null) emptyList() else hechas.map { it.mac }.distinct().sorted().filter { it != k.mac && (dupCut[it] ?: 0) < LinkConf.DUP_CUT_MAX }
                val calma = (hechas.filter { it.mac in sobran && it.askAt > 0L }.maxOfOrNull { it.askAt } ?: -LinkConf.T_DUP_CALMA_MS) + LinkConf.T_DUP_CALMA_MS
                if (k != null && sobran.isNotEmpty()) {
                    if (now < calma) wakeAt(calma)
                    else if (k.ackAt == now && k.ackMs < LinkConf.T_DUP_ACK_MS) for (m in sobran) { dupCut[m] = (dupCut[m] ?: 0) + 1; cut(m, "repetido") }
                    else if (now - (dupAsk[k.mac] ?: -LinkConf.T_DUP_ASK_MS) >= LinkConf.T_DUP_ASK_MS) { dupAsk[k.mac] = now; acts.add(Action.Ask(k.mac)) }
                }
            }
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
        fun pr(w: W) = if (w.nx in manual) maxOf(w.prio, LinkCap.PENDIENTE) else w.prio
        val cands = wants.values.filter { it.nx !in nxEnlazados }.sortedWith(compareByDescending<W> { pr(it) }.thenBy { it.since }.thenBy { it.nx })
        val candSet = cands.map { it.nx }.toSet()
        for (k in elig.keys.toList()) if (k !in candSet) elig.remove(k)
        for (w in cands) {
            val nx = w.nx; val anon = esAnon(nx); val c = if (anon) null else cont[nx]
            val mac = if (anon) nx.substring(2) else if (c != null && c.near) c.mac else ""
            if (mac.isEmpty()) { elig.remove(nx); continue }             // no está cerca: no se intenta
            if (mac in macsUsadas || mac in cutMacs) continue             // esa dirección ya tiene un enlace (p. ej. uno sin dueño)
            val man = nx in manual; val prisa = man || w.prio >= LinkCap.PENDIENTE
            // falló la conexión: hasta verlo de nuevo (también con un gesto del usuario: abrir el chat y mandar eran un intento de 12 s cada
            // uno a quien ya no está; el gesto queda apuntado y vale en cuanto se le vea)
            if (c != null) { val cf = connFail[nx]; if (cf != null) { if (c.seenAt <= cf) continue else connFail.remove(nx) } }
            if (!man) {
                val h = hold[nx]
                if (h != null && h.until > now && !(h.why == "cede" && prisa)) { wakeAt(h.until); continue }
                val volvio = nx in back && !mem.isFrozen(nx, now)
                val t = mem.nextAt(nx, prisa)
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
            acts.add(Action.Connect(mac, nx, c != null && c.coded))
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

    private fun wakeAt(t: Long) { if (t > 0 && (wake == 0L || t < wake)) wake = t }

    private fun merged(now: Long): LinkedHashMap<String, W> {
        val out = LinkedHashMap<String, W>()
        fun add(m: Map<String, W>) { for (w in m.values) { val o = out[w.nx]; if (o == null) out[w.nx] = W(w.nx, w.prio, w.since) else { if (w.prio > o.prio) o.prio = w.prio; if (w.since < o.since) o.since = w.since } } }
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
