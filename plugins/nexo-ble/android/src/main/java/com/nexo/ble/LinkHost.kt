package com.nexo.ble

/**
 * Fase 2 de Bluetooth (docs/PLAN_BLUETOOTH_28-11.md §5.1): el dueño ÚNICO del estado del Bluetooth por contacto, uno por proceso
 * (como GattServerHost). PORQUÉ aquí y no en la app: el proceso sigue vivo con la app oculta, congelada o cerrada; así quien atienda
 * (la app, la app cerrada o el servicio sin la app) lee la MISMA foto en vez de llevar cada uno la suya.
 *
 * PURA (sin Android; LinkHostTest): guarda la máquina con su reconector (LinkCore = LinkFsm + LinkDial) y reparte lo que deciden
 * entre quien esté enganchado:
 *  - `sink`: la foto de cada contacto que cambia (la app a la vista);
 *  - `actor`: lo que hay que HACER con Android (paso 2: mandar la pregunta `lp`, cortar los dos papeles de una dirección; paso 3:
 *    abrir un enlace de cliente: la ÚNICA llamada a conectar que queda en todo el plugin con la app abierta);
 *  - `timer`: el despertador (cuántos ms faltan para el siguiente `tick`; UNO solo para todos los plazos);
 *  - `saver`: la memoria del reconector cambió (para guardarla pequeña: un reinicio del proceso no olvida quién está congelado).
 * La máquina decide y el plugin ejecuta: aquí no hay Bluetooth.
 */
object LinkHost {
    private fun nueva(my: String, seed: Long, azar: () -> Double = { Math.random() }) = LinkCore(my, seed, azar).also { c -> c.diaDe { t -> diaDe(t) } }
    @Volatile private var core = nueva("", System.nanoTime() and 0xffffffffL)
    /** Quien quiere enterarse de los cambios (la app a la vista). Sin nadie enganchado no se pierde nada: la foto sigue al día. */
    @Volatile var sink: ((LinkCore.Snap) -> Unit)? = null
    /** Quien ejecuta las decisiones (LinkCore.Out.SendLp, Cut y Connect). */
    @Volatile var actor: ((LinkCore.Out) -> Unit)? = null
    /** Quien lleva el despertador: recibe los ms que faltan para el siguiente `tick`, o −1 si no hay nada esperando. */
    @Volatile var timer: ((Long) -> Unit)? = null
    /** F1 E2b: true = hay una `lp` en vuelo (tomar el wakelock con plazo duro); false = soltarlo. */
    @Volatile var awake: ((Boolean) -> Unit)? = null
    /** Quien guarda la memoria del reconector: se le avisa cuando cambió (un texto pequeño; él decide cuándo escribirlo). */
    @Volatile var saver: ((String) -> Unit)? = null
    private var memSaved = ""
    /** F-92 C33: de la hora de la máquina al número del día del teléfono (sin nadie que lo ponga, no hay días). */
    @Volatile var diaDe: (Long) -> Long = { -1L }
    /** Algo pudo cambiar la cuenta del día: quien la guarda pide el texto (`diaTexto`) cuando le venga bien. */
    @Volatile var diaSaver: (() -> Unit)? = null
    /** Quien cuenta los escaneos del día. */
    @Volatile var hubDia: ScanHub = ScanHub.shared
    @Volatile private var diaBase = LinkDia.VACIO

    private fun out(acts: List<LinkCore.Out>, now: Long) {
        for (a in acts) try {
            if (a is LinkCore.Out.Emit) sink?.invoke(core.snap(a.nx, now)) else actor?.invoke(a)
        } catch (e: Throwable) { }
        arm(now)
        try { awake?.invoke(core.lpInFlight()) } catch (e: Throwable) { } // F1 E2b: CPU despierta solo con una `lp` en vuelo
        saver?.let { sv -> try { val m = core.memSig(now); if (m != memSaved) { memSaved = m; sv(core.memJson(now, System.currentTimeMillis())) } } catch (e: Throwable) { } }
        try { diaSaver?.invoke() } catch (e: Throwable) { }
    }

    /** F-213: ¿la máquina tiene algo que hacer en los próximos ms? (p. ej. espera la llamada del otro antes de llamar ella) */
    fun esperaAlgo(ms: Long, now: Long): Boolean = core.nextWake().let { it > 0L && it - now <= ms }

    private fun arm(now: Long) {
        val t = timer ?: return
        val w = core.nextWake()
        try { t(if (w <= 0L) -1L else maxOf(0L, w - now)) } catch (e: Throwable) { }
    }

    fun setMy(nx: String, now: Long) = out(core.setMy(nx, now), now)
    /** Mi NEXO ID («» si nadie lo ha dicho aún en este proceso). Vive aquí, por proceso: una instancia nueva del plugin (la app
     *  reabierta) tarda un momento en saberlo y entretanto ya hay preguntas que firmar y que contestar. */
    fun my(): String = core.my()
    fun sync(clients: List<LinkFsm.In>, servers: List<LinkFsm.In>, now: Long) = out(core.sync(clients, servers, now), now)
    fun identified(mac: String, nx: String, now: Long) = out(core.identified(mac, nx, now), now)
    fun services(mac: String, ok: Boolean, now: Long) = out(core.services(mac, ok, now), now)
    fun seen(nx: String, mac: String, rssi: Int, coded: Boolean, now: Long) = out(core.seen(nx, mac, rssi, coded, now), now)
    fun heard(role: String, mac: String, now: Long) { core.heard(role, mac, now) }
    fun btOff(now: Long) = out(core.btOff(now), now)
    fun btOn(now: Long) = out(core.btOn(now), now)
    fun clock(now: Long) = out(core.clock(now), now)
    /** El despertador sonó (o alguien quiere que se mire ya: al volver a la app). */
    fun tick(now: Long) = out(core.tick(now), now)
    /** Las claves de pareja cambiaron. */
    fun keys(now: Long) = out(core.keys(now), now)
    /** Paso 3: la lista ENTERA de deseos de quien la manda («app» o «tray», la bandeja nativa). */
    fun setWants(src: String, list: List<LinkDial.WantIn>, now: Long, addOpenUntil: Long = 0) = out(core.setWants(src, list, now, addOpenUntil), now)
    /** La app está a la vista o no (onResume / onPause). */
    fun visible(on: Boolean, now: Long) { core.visible(on, now) }
    /** Paso 3: soltar a un contacto (se cortan sus enlaces; no es un fallo). */
    fun drop(nx: String, why: String, now: Long) = out(core.drop(nx, why, now), now)
    /** Paso 3: carga la memoria guardada del reconector (al arrancar el proceso). Devuelve cuántos contactos quedaron. */
    fun memLoad(text: String?, now: Long, wall: Long): Int { val n = core.memLoad(text, now, wall); memSaved = core.memSig(now); return n }
    fun snapshot(now: Long): List<LinkCore.Snap> = core.snapshot(now)
    fun snap(nx: String, now: Long): LinkCore.Snap = core.snap(nx, now)
    fun contactOf(mac: String): String = core.contactOf(mac)

    /**
     * F-92 C33: la cuenta de HOY = lo guardado de los procesos anteriores del mismo día + lo de este.
     */
    private fun hoy(now: Long, wall: (Long) -> Long): Pair<LinkDia, Map<String, Int>> {
        val (s, fr) = core.stats(now); val e = hubDia.hoy(wall(now))
        val mismo = e.dia == s.dia || s.dia < 0
        return Pair(diaBase.mas(LinkDia(s.dia, if (s.since > 0) wall(s.since) else 0L, s.readyMs, s.reconn, s.cuts, s.dupMs, if (mismo) e.n else 0, if (mismo) e.max else 0)), fr)
    }
    /** Lo que contaron los procesos anteriores (una vez, al arrancar). */
    fun diaLoad(text: String?) { diaBase = LinkDia.lee(text) }
    fun diaTexto(now: Long, wall: (Long) -> Long = { it }): String = hoy(now, wall).first.texto()

    /**
     * M9c (plan §5.7): las medidas de HOY para el diagnóstico tal como cruzan a la app. `since` = desde cuándo cuenta (hora de pared);
     * `readyMs` = de conectado a listo (las últimas 50); `reconn` = { contacto: [veces, máx/min] }; `cuts` = { motivo: n } (cortes
     * NUESTROS de enlaces listos); `dupS` = { contacto: segundos con dos enlaces listos }; `frozen` = { contacto: congelaciones seguidas };
     * `escHoy` y `escMax` = escaneos de hoy y el máximo en 30 s.
     */
    fun statsMap(now: Long, wall: (Long) -> Long = { it }): Map<String, Any> {
        val (s, fr) = hoy(now, wall)
        return linkedMapOf("since" to s.since, "readyMs" to s.readyMs,
            "reconn" to s.reconn.mapValues { listOf(it.value[0], it.value[1]) }, "cuts" to s.cuts,
            "dupS" to s.dupMs.mapValues { Math.round(it.value / 1000.0) }, "frozen" to fr, "escHoy" to s.esc, "escMax" to s.escMax)
    }
    /** Solo para las pruebas: una máquina nueva (el objeto es uno por proceso y las pruebas comparten proceso). */
    fun resetForTest(azar: () -> Double = { 0.5 }) { core = nueva("", 0L, azar); memSaved = ""; diaDe = { -1L }; diaSaver = null; hubDia = ScanHub(); diaBase = LinkDia.VACIO }

    /**
     * La foto de un contacto tal como CRUZA a la app (campo → valor; `all` es una lista de textos). Está aquí, y no en el plugin, para
     * que una prueba en JVM (LinkHostTest) compruebe que lleva TODOS los campos que lee la app, los mismos que manda el nativo del
     * simulador (lista «campos» de tests/vectores/link_dial.json). PORQUÉ: en el paso 1 el plugin armaba esto a mano y se dejó `all`;
     * el simulador (que copia la foto entera) no lo vio y en el teléfono ningún enlace habría quedado listo. `wall` pasa una hora del
     * reloj de la máquina a hora de pared (la app compara con la suya).
     */
    fun snapMap(c: LinkCore.Snap, wall: (Long) -> Long = { it }): Map<String, Any> = c.base.let { s -> linkedMapOf(
        "nx" to s.nx, "state" to c.state, "ready" to s.ready, "link" to (s.link ?: ""), "role" to (s.role ?: ""), "mac" to (s.mac ?: ""),
        "mtu" to s.mtu, "mtuExplicit" to s.mtuExplicit, "coded" to s.coded, "near" to s.near, "seenAt" to wall(s.seenAt), "rssi" to s.rssi,
        "readySince" to wall(s.readySince), "heardAt" to wall(s.heardAt), "links" to s.links, "all" to s.all,
        "awake" to s.awake, "awakeAt" to wall(s.awakeAt), "rttMs" to s.rttMs, "lostWhy" to s.lostWhy, "lostAt" to wall(s.lostAt), "idFail" to s.idFail,
        "pausedUntil" to wall(c.pausedUntil), "frozenUntil" to wall(c.frozenUntil), "why" to c.why, "fails" to c.fails, "want" to c.want
    ) }

    /** El texto de la pregunta que la máquina mandó hacer. `me` = mi NEXO ID; `awake` = mi app está despierta; `sign` = firma de
     *  pareja con ese contacto (null sin clave). */
    fun lpJson(a: LinkCore.Out.SendLp, me: String, awake: Boolean, sign: (String, String) -> String?): String {
        val j = LinkLp.build(a.id, me, a.nx, awake, sign)
        // diag. 3232: las preguntas a un contacto que salen SIN firma (aún sin clave): su respuesta se juzga sin clave (LinkLp.check)
        if (a.nx.isNotEmpty() && !j.contains("\"t\":")) synchronized(lpUnsigned) { lpUnsigned.add(a.id); while (lpUnsigned.size > 64) lpUnsigned.remove(lpUnsigned.first()) }
        return j
    }
    private val lpUnsigned = LinkedHashSet<String>()

    /**
     * Llegó por esa dirección algo que parece de la prueba de vida (LinkLp.looksLike). Si es una PREGUNTA devuelve la respuesta que
     * hay que mandar por el mismo sitio (y, si viene firmada por un contacto, la máquina aprende de quién es el enlace). Si es una
     * RESPUESTA a una pregunta nuestra, se la pasa a la máquina ya comprobada y devuelve null. null también si no era nada de esto.
     * `awake` = la app está a la vista y su JS late; `keysLoaded` = ya hay claves de pareja cargadas.
     */
    fun lpRx(role: String, mac: String, json: String, me: String, awake: Boolean, keysLoaded: Boolean, sign: (String, String) -> String?, now: Long): String? {
        val p = LinkLp.read(json) ?: return null
        if (p.ack) {
            val to = core.lpTarget(mac, p.id) ?: return null
            // Si aún no sé quién soy, mi pregunta no pudo decirlo ni ir firmada: la respuesta solo prueba que el otro vive (se
            // vuelve a preguntar, ya firmado, en cuanto se sepa: LinkFsm.setMy). Nunca cuenta como «no probó ser él».
            val signed = synchronized(lpUnsigned) { !lpUnsigned.remove(p.id) }
            val chk = if (me.isBlank() && to.isNotEmpty()) LinkLp.Check.SIN_CLAVE else LinkLp.check(p, me, to, signed, sign)
            val name = when (chk) { LinkLp.Check.OK -> "ok"; LinkLp.Check.SIN_CLAVE -> "sinclave"; LinkLp.Check.MALA -> "mala" }
            out(core.lpAck(mac, p.id, name, p.aw == 1 && chk != LinkLp.Check.MALA, now), now)
            return null
        }
        if (LinkLp.proofOf(p, me, sign) == LinkLp.Proof.FIRMADO) out(core.lpIn(role, mac, p.fr, p.aw == 1, now), now)
        return LinkLp.answer(p, me, awake, keysLoaded, sign)
    }
}
