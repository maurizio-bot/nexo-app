package com.nexo.ble

/**
 * Fase 2 de Bluetooth, paso 3: la máquina del enlace (LinkFsm) y el reconector (LinkDial) JUNTOS. Cada evento pasa por la máquina; lo
 * que ella apunta (`Note`) va a la memoria del reconector; el reconector repasa con las tablas delante y lo que manda cortar vuelve a
 * la máquina (`cutReq`). Sale UNA lista de cosas que hacer, que ejecuta quien habla con Android (LinkHost → plugin).
 *
 * PURA (sin Android): JVM LinkDialTest con los vectores tests/vectores/link_dial.json, los MISMOS que corre el gemelo del simulador
 * (tests/sim/link_core.js, prueba linkdialvec.js).
 */
class LinkCore(myNx: String, seed: Long = 0L, azar: () -> Double = { Math.random() }) {
    sealed class Out {
        /** El estado visible del contacto cambió: avisar con su foto (`snap`). */
        data class Emit(val nx: String) : Out()
        data class SendLp(val mac: String, val nx: String, val id: String) : Out()
        /** Cortar LOS DOS papeles de esa dirección. Motivos de la máquina: «medio_muerto», «sin_respuesta»; del reconector: «conexion»,
         *  «a_medias», «repetido», «tope», «cede», «suelta». */
        data class Cut(val mac: String, val why: String) : Out()
        /** Abrir un enlace de cliente con esa dirección, que es de ese contacto («a:<mac>» = sin identificar). */
        data class Connect(val mac: String, val nx: String, val coded: Boolean) : Out()
    }

    /** La foto de un contacto: la de la máquina + lo del reconector. `state` añade EN_PAUSA y CONGELADO a los de la máquina. */
    data class Snap(val base: LinkFsm.Snap, val state: String, val pausedUntil: Long, val frozenUntil: Long, val why: String, val fails: Int, val want: Int)

    private val fsm = LinkFsm(myNx, seed)
    private val dial = LinkDial(azar)

    // ── eventos de la máquina ──
    @Synchronized fun seen(nx: String, mac: String, rssi: Int, coded: Boolean, now: Long) = after(fsm.seen(nx, mac, rssi, coded, now), now)
    @Synchronized fun sync(clients: List<LinkFsm.In>, servers: List<LinkFsm.In>, now: Long) = after(fsm.sync(clients, servers, now), now)
    @Synchronized fun identified(mac: String, nx: String, now: Long) = after(fsm.identified(mac, nx, now), now)
    /** Cliente: servicios descubiertos; `ok` = está el servicio NEXO (si no, el fallo se apunta como «sin servicio», B16). */
    @Synchronized fun services(mac: String, ok: Boolean, now: Long) = after(fsm.services(mac, ok, now), now)
    fun heard(role: String, mac: String, now: Long) { fsm.heard(role, mac, now) }
    fun lpInFlight(): Boolean = fsm.lpInFlight()
    @Synchronized fun lpIn(role: String, mac: String, nx: String, aw: Boolean, now: Long) = after(fsm.lpIn(role, mac, nx, aw, now), now)
    fun lpTarget(mac: String, id: String): String? = fsm.lpTarget(mac, id)
    @Synchronized fun lpAck(mac: String, id: String, check: String, aw: Boolean, now: Long) = after(fsm.lpAck(mac, id, check, aw, now), now)
    @Synchronized fun keys(now: Long) = after(fsm.keys(now), now)
    @Synchronized fun tick(now: Long) = after(fsm.tick(now), now)
    @Synchronized fun clock(now: Long) = after(fsm.clock(now), now)
    @Synchronized fun btOff(now: Long) = after(fsm.btOff(now), now)
    @Synchronized fun btOn(now: Long): List<Out> { dial.btOn(); return after(fsm.btOn(now), now) }
    @Synchronized fun setMy(nx: String, now: Long) = after(fsm.setMy(nx), now)
    fun my(): String = fsm.my()

    // ── entradas del reconector ──
    @Synchronized fun setWants(src: String, list: List<LinkDial.WantIn>, now: Long, addOpenUntil: Long = 0): List<Out> { dial.setWants(src, list, now, addOpenUntil); return after(emptyList(), now) }
    /** La app está a la vista o no: solo se apunta (LinkDial.visible). */
    @Synchronized fun visible(on: Boolean, now: Long): List<Out> { dial.visible(on, now); return emptyList() }
    @Synchronized fun drop(nx: String, why: String, now: Long): List<Out> { dial.drop(nx, why, now); return after(emptyList(), now) }
    fun memJson(now: Long, wall: Long = now): String = dial.memJson(now, wall)
    fun memLoad(text: String?, now: Long, wall: Long = now): Int = dial.memLoad(text, now, wall)
    /** Una firma corta de lo recordado (para saber si cambió sin escribirlo cada vez). */
    fun memSig(now: Long): String = dial.memSig(now)

    /** Cuándo hay que volver a llamar a `tick` (0 = no hay nada esperando): lo primero que venza de la máquina o del reconector. */
    @Synchronized fun nextWake(): Long {
        val a = fsm.nextWake(); val b = dial.wake
        return if (a > 0 && b > 0) minOf(a, b) else if (a > 0) a else b
    }

    // ── lectura ──
    @Synchronized fun snap(nx: String, now: Long): Snap = merge(fsm.snap(nx, now), now)
    @Synchronized fun snapshot(now: Long): List<Snap> {
        val out = LinkedHashMap<String, LinkFsm.Snap>()
        for (s in fsm.snapshot(now)) out[s.nx] = s
        // un contacto en espera o congelado que ya no está cerca tampoco se pierde de la foto
        for (nx in dial.remembered(now)) if (!out.containsKey(nx)) out[nx] = fsm.snap(nx, now)
        return out.keys.sorted().map { merge(out[it]!!, now) }
    }
    fun contactOf(mac: String): String = fsm.contactOf(mac)
    /** M9c: las medidas de la máquina + las congelaciones del reconector. */
    fun diaDe(f: (Long) -> Long) { fsm.diaDe = f }
    @Synchronized fun stats(now: Long): Pair<LinkFsm.Stats, Map<String, Int>> = Pair(fsm.stats(now), dial.frozenCounts(now))

    private fun merge(s: LinkFsm.Snap, now: Long): Snap {
        val i = dial.info(s.nx, now)
        var state = s.state.name
        if (s.state == LinkFsm.State.SIN_ENLACE) state = if (i.frozenUntil > now) "CONGELADO" else if (i.pausedUntil > now) "EN_PAUSA" else state
        val waiting = i.frozenUntil > now || i.pausedUntil > now
        return Snap(s, state, if (i.pausedUntil > now) i.pausedUntil else 0, if (i.frozenUntil > now) i.frozenUntil else 0, if (waiting) i.why else "", i.fails, i.want)
    }

    private fun after(acts: List<LinkFsm.Action>, now: Long): List<Out> {
        val emits = LinkedHashSet<String>(); val rest = ArrayList<Out>()
        fun take(list: List<LinkFsm.Action>) {
            for (a in list) when (a) {
                is LinkFsm.Action.Emit -> emits.add(a.nx)
                is LinkFsm.Action.Note -> dial.note(a.nx, a.mac, a.what, now)
                is LinkFsm.Action.SendLp -> rest.add(Out.SendLp(a.mac, a.nx, a.id))
                is LinkFsm.Action.Cut -> rest.add(Out.Cut(a.mac, a.why))
            }
        }
        take(acts)
        for (d in dial.run(fsm.dialView(now), now)) when (d) {
            is LinkDial.Action.Emit -> emits.add(d.nx)
            is LinkDial.Action.Ask -> take(fsm.askReq(d.mac, now))
            is LinkDial.Action.Cut -> take(fsm.cutReq(d.mac, d.why, now))
            is LinkDial.Action.Connect -> rest.add(Out.Connect(d.mac, d.nx, d.coded))
        }
        val out = ArrayList<Out>(emits.size + rest.size)
        for (nx in emits) out.add(Out.Emit(nx))
        out.addAll(rest)
        return out
    }
}
