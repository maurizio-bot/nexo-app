package com.nexo.ble

/**
 * Fase 2 de Bluetooth, paso 3 (docs/PLAN_BLUETOOTH_28-11.md §5.3 «Tope», B14): el TOPE de enlaces Bluetooth.
 * Es `linkPlan` / `linkTrim` de la app (src/ui/ble_linkmgr.js, 3276; decisión del dueño 22-11) pasados TAL CUAL: mismos números,
 * mismos casos (tests/sim/enlacestope.js) y los mismos textos de motivo.
 *
 * PORQUÉ: Android aguanta ~7 enlaces a la vez. Con POCOS contactos cerca todo sigue como siempre (enlace abierto = entrega al
 * instante). Solo cuando no caben todos entra el orden:
 *  - tope de 6 enlaces (uno de margen), contando TODOS los del proceso: cliente y servidor, app y bandeja (M13);
 *  - por «estar cerca» se enlaza con hasta 4 contactos; el resto queda sin enlace y se conecta A DEMANDA;
 *  - un hueco queda para quien tiene algo esperando o el chat abierto, y otro para una conexión de paso;
 *  - si aun así no hay sitio, quien tiene prisa DESALOJA al menos importante que no esté ocupado ni recién abierto: primero una
 *    conexión de paso, luego el contacto que lleva más tiempo callado;
 *  - pasada la urgencia, los contactos «por estar cerca» de sobra que llevan > 2 min callados sueltan su enlace (`trim`).
 * Nunca se cierra un enlace ocupado (transferencia, llamada) ni uno recién abierto (aún se está identificando).
 *
 * Prioridades (las de `_prio`): OCUPADO 4 > PENDIENTE 3 > CHAT 2 > CERCA 1 > PASO 0.
 *
 * PURA (sin Android) y sin estado: solo DECIDE con lo que le pasan; quien corta y conecta es LinkHost. Se prueba en JVM (LinkCapTest)
 * con los vectores tests/vectores/link_cap.json, los MISMOS que corre el gemelo del simulador (tests/sim/link_cap.js, prueba
 * linkcapvec.js). Si se cambia una sin la otra, fallan.
 */
object LinkCap {
    const val OCUPADO = 4     // transferencia o llamada en curso
    const val PENDIENTE = 3   // tiene mensajes esperando
    const val CHAT = 2        // su chat está abierto
    const val CERCA = 1       // un contacto, por estar cerca
    const val PASO = 0        // conexión de paso (Jump, puente, «quién es»)

    /**
     * Un enlace que hay (abierto o conectando). `prio` = la mayor prioridad con la que se quiere a ese contacto; `contact` = es de un
     * contacto (aunque nadie lo pida cuenta como CERCA, y el de quien no es contacto, por debajo de CHAT, como PASO: así era en la
     * app); `fresh` = recién abierto o aún sin terminar de abrir; `lastAt` = desde cuándo está callado (lo último oído o, si nada,
     * cuando se abrió). `nx` y `role` no deciden: son para el registro.
     */
    data class Link(
        val key: String, val prio: Int, val contact: Boolean = prio >= CERCA, val fresh: Boolean = false, val lastAt: Long = 0,
        val nx: String = "", val role: String = ""
    )

    /** Quién pide enlace: su prioridad y si es un intento a mano («Agregar», abrir el chat), que vale como PENDIENTE. */
    data class Want(val prio: Int, val manual: Boolean = false)

    /**
     * La decisión: `allow` = se puede abrir; `close` = enlaces que hay que cortar ANTES para hacerle sitio; `why` = motivo (registro);
     * `hold` = un contacto con prisa (pendientes o chat abierto) se quedó sin sitio: durante LINK_WAIT_MS no debe entrar nadie «de
     * paso» (quien llama lo recuerda y lo pasa como `waiting`).
     */
    data class Plan(val allow: Boolean, val close: List<String>, val why: String, val hold: Boolean = false)

    /** La prioridad de un contacto a partir de lo que pasa con él (igual que `_prio` de la app). */
    fun prio(busy: Boolean, pending: Boolean, chat: Boolean, contact: Boolean): Int =
        if (busy) OCUPADO else if (pending) PENDIENTE else if (chat) CHAT else if (contact) CERCA else PASO

    /** La prioridad con la que cuenta un enlace: de CHAT para arriba, la que se pide; por debajo manda si es de un contacto (CERCA) o no (PASO), como en la app. */
    fun prioOf(l: Link): Int = if (l.prio >= OCUPADO) OCUPADO else if (l.prio >= CHAT) l.prio else if (l.contact) CERCA else PASO

    /**
     * Un enlace tal como lo mira el tope (lo que hacía `_linkList`): recién abierto = aún no está listo, o se abrió hace menos de 15 s;
     * callado desde = lo último oído o, si no se oyó nada, cuando se abrió.
     */
    fun link(key: String, prio: Int, contact: Boolean, ready: Boolean, openedAt: Long, heardAt: Long, now: Long, nx: String = "", role: String = ""): Link =
        Link(key, prio, contact, fresh = !ready || (openedAt > 0 && now - openedAt < LinkConf.LINK_FRESH_MS), lastAt = maxOf(heardAt, openedAt), nx = nx, role = role)

    /** El menos importante que se puede cerrar entre los de prioridad < `maxPrio` (a igual prioridad, el que lleva más tiempo callado). */
    private fun victim(links: List<Link>, maxPrio: Int): Link? {
        var best: Link? = null
        for (l in links) {
            val p = prioOf(l)
            if (p >= maxPrio || p >= OCUPADO || l.fresh) continue
            val b = best
            if (b == null || p < prioOf(b) || (p == prioOf(b) && l.lastAt < b.lastAt)) best = l
        }
        return best
    }

    /**
     * ¿Se puede abrir un enlace nuevo? `links` = los que hay (abiertos o conectando). `waiting` = hay un contacto con prisa esperando
     * sitio (ver `Plan.hold`). `addOpen` = «Agregar» está abierto: las conexiones de paso las reparte el relevo con su propio tope y su
     * rotación (3277: «todo NEXO cercano sale al instante»), aquí no se frenan. `cap` / `near` ≤ 0 = los de LinkConf.
     */
    fun plan(links: List<Link>, want: Want, cap: Int = LinkConf.CAP_LINKS, near: Int = LinkConf.CAP_NEAR, waiting: Boolean = false, addOpen: Boolean = false): Plan {
        val c = if (cap > 0) cap else LinkConf.CAP_LINKS
        val cmax = if (near > 0) near else LinkConf.CAP_NEAR
        val n = links.size
        // quien pide: OCUPADO cuenta como PENDIENTE (la app nunca pidió con más); a mano = intención del usuario
        var wp = if (want.prio >= PENDIENTE) PENDIENTE else if (want.prio > PASO) want.prio else PASO
        if (want.manual) wp = PENDIENTE
        val hold = want.prio >= CHAT
        if (wp >= CHAT) {
            if (n < c) return Plan(true, emptyList(), "hay sitio")
            val v = victim(links, wp)
            return if (v != null) Plan(true, listOf(v.key), "desaloja a " + (if (v.contact) "un contacto callado" else "una conexión de paso"))
            else Plan(false, emptyList(), "todos los enlaces están ocupados", hold)
        }
        if (wp == CERCA) {
            val normales = links.count { it.contact }
            if (normales < cmax && n < c - 1) return Plan(true, emptyList(), "hay sitio")
            return Plan(false, emptyList(), if (normales >= cmax) "ya hay $normales contactos enlazados: a demanda" else "el hueco libre es para quien tenga pendientes")
        }
        // de paso (Jump, puente): solo con dos huecos libres (uno queda para un contacto con pendientes) y sin nadie esperando
        if (addOpen) return Plan(true, emptyList(), "«Agregar» abierto: las reparte el relevo")
        if (waiting) return Plan(false, emptyList(), "hay un contacto esperando enlace")
        return if (n < c - 1) Plan(true, emptyList(), "hay sitio") else Plan(false, emptyList(), "sin hueco para conexiones de paso")
    }

    /**
     * Repaso: qué enlaces soltar ahora. Por encima del tope, el menos importante; y los contactos «por estar cerca» de sobra que llevan
     * más de `idleMs` callados (el más callado primero). Con «Agregar» abierto no se suelta nada (3277).
     */
    fun trim(links: List<Link>, now: Long, cap: Int = LinkConf.CAP_LINKS, near: Int = LinkConf.CAP_NEAR, idleMs: Long = LinkConf.LINK_IDLE_MS, addOpen: Boolean = false): List<String> {
        if (addOpen) return emptyList()
        val c = if (cap > 0) cap else LinkConf.CAP_LINKS
        val cmax = if (near > 0) near else LinkConf.CAP_NEAR
        val idle = if (idleMs > 0) idleMs else LinkConf.LINK_IDLE_MS
        val rest = ArrayList(links); val out = ArrayList<String>()
        fun drop(l: Link) { out.add(l.key); rest.removeAt(rest.indexOfFirst { it === l }) }
        while (rest.size > c) drop(victim(rest, OCUPADO) ?: break)
        while (true) {
            val calm = rest.filter { prioOf(it) == CERCA }
            if (calm.size <= cmax) break
            var old: Link? = null
            for (l in calm) if (!l.fresh && now - l.lastAt > idle && (old == null || l.lastAt < old.lastAt)) old = l
            drop(old ?: break)
        }
        return out
    }

    /** ¿Toca el repaso? Solo con los enlaces casi llenos (como la app: con menos de tope − 1 ni se mira). */
    fun trimDue(n: Int, cap: Int = LinkConf.CAP_LINKS): Boolean = n >= (if (cap > 0) cap else LinkConf.CAP_LINKS) - 1
}
