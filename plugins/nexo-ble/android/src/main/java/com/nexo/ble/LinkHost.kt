package com.nexo.ble

/**
 * Fase 2 de Bluetooth (docs/PLAN_BLUETOOTH_28-11.md §5.1): el dueño ÚNICO del estado del Bluetooth por contacto, uno por proceso
 * (como GattServerHost). PORQUÉ aquí y no en la app: el proceso sigue vivo con la app oculta, congelada o cerrada; así quien atienda
 * (la app, la app cerrada o el servicio sin la app) lee la MISMA foto en vez de llevar cada uno la suya.
 *
 * PURA (sin Android; LinkHostTest): guarda la máquina (LinkFsm) y reparte lo que ella decide entre quien esté enganchado:
 *  - `sink`: la foto de cada contacto que cambia (la app a la vista);
 *  - `actor`: lo que hay que HACER con Android (paso 2: mandar la pregunta `lp`, cortar los dos papeles de una dirección);
 *  - `timer`: el despertador (cuántos ms faltan para el siguiente `tick`; UNO solo para todos los plazos).
 * La máquina decide y el plugin ejecuta: aquí no hay Bluetooth. Conectar y reconectar siguen en el plugin hasta el paso 3.
 */
object LinkHost {
    private val fsm = LinkFsm("", System.nanoTime() and 0xffffffffL)
    /** Quien quiere enterarse de los cambios (la app a la vista). Sin nadie enganchado no se pierde nada: la foto sigue al día. */
    @Volatile var sink: ((LinkFsm.Snap) -> Unit)? = null
    /** Quien ejecuta las decisiones (LinkFsm.Action.SendLp y Cut). */
    @Volatile var actor: ((LinkFsm.Action) -> Unit)? = null
    /** Quien lleva el despertador: recibe los ms que faltan para el siguiente `tick`, o −1 si no hay nada esperando. */
    @Volatile var timer: ((Long) -> Unit)? = null

    private fun out(acts: List<LinkFsm.Action>, now: Long) {
        for (a in acts) try {
            if (a is LinkFsm.Action.Emit) sink?.invoke(fsm.snap(a.nx, now)) else actor?.invoke(a)
        } catch (e: Throwable) { }
        arm(now)
    }

    private fun arm(now: Long) {
        val t = timer ?: return
        val w = fsm.nextWake()
        try { t(if (w <= 0L) -1L else maxOf(0L, w - now)) } catch (e: Throwable) { }
    }

    fun setMy(nx: String, now: Long) = out(fsm.setMy(nx), now)
    /** Mi NEXO ID («» si nadie lo ha dicho aún en este proceso). Vive aquí, por proceso: una instancia nueva del plugin (la app
     *  reabierta) tarda un momento en saberlo y entretanto ya hay preguntas que firmar y que contestar. */
    fun my(): String = fsm.my()
    fun sync(clients: List<LinkFsm.In>, servers: List<LinkFsm.In>, now: Long) = out(fsm.sync(clients, servers, now), now)
    fun identified(mac: String, nx: String, now: Long) = out(fsm.identified(mac, nx, now), now)
    fun seen(nx: String, mac: String, rssi: Int, coded: Boolean, now: Long) = out(fsm.seen(nx, mac, rssi, coded, now), now)
    fun heard(role: String, mac: String, now: Long) { fsm.heard(role, mac, now) }
    fun btOff(now: Long) = out(fsm.btOff(now), now)
    fun btOn(now: Long) = out(fsm.btOn(now), now)
    fun clock(now: Long) = out(fsm.clock(now), now)
    /** El despertador sonó (o alguien quiere que se mire ya: al volver a la app). */
    fun tick(now: Long) = out(fsm.tick(now), now)
    /** Las claves de pareja cambiaron. */
    fun keys(now: Long) = out(fsm.keys(now), now)
    fun snapshot(now: Long): List<LinkFsm.Snap> = fsm.snapshot(now)
    fun snap(nx: String, now: Long): LinkFsm.Snap = fsm.snap(nx, now)
    fun contactOf(mac: String): String = fsm.contactOf(mac)

    /**
     * La foto de un contacto tal como CRUZA a la app (campo → valor; `all` es una lista de textos). Está aquí, y no en el plugin, para
     * que una prueba en JVM (LinkHostTest) compruebe que lleva TODOS los campos que lee la app, los mismos que manda el nativo del
     * simulador (lista «campos» de tests/vectores/link_fsm.json). PORQUÉ: en el paso 1 el plugin armaba esto a mano y se dejó `all`;
     * el simulador (que copia la foto entera) no lo vio y en el teléfono ningún enlace habría quedado listo. `wall` pasa una hora del
     * reloj de la máquina a hora de pared (la app compara con la suya).
     */
    fun snapMap(s: LinkFsm.Snap, wall: (Long) -> Long = { it }): Map<String, Any> = linkedMapOf(
        "nx" to s.nx, "state" to s.state.name, "ready" to s.ready, "link" to (s.link ?: ""), "role" to (s.role ?: ""), "mac" to (s.mac ?: ""),
        "mtu" to s.mtu, "mtuExplicit" to s.mtuExplicit, "coded" to s.coded, "near" to s.near, "seenAt" to wall(s.seenAt), "rssi" to s.rssi,
        "readySince" to wall(s.readySince), "heardAt" to wall(s.heardAt), "links" to s.links, "all" to s.all,
        "awake" to s.awake, "awakeAt" to wall(s.awakeAt), "rttMs" to s.rttMs, "lostWhy" to s.lostWhy, "lostAt" to wall(s.lostAt), "idFail" to s.idFail
    )

    /** El texto de la pregunta que la máquina mandó hacer. `me` = mi NEXO ID; `awake` = mi app está despierta; `sign` = firma de
     *  pareja con ese contacto (null sin clave). */
    fun lpJson(a: LinkFsm.Action.SendLp, me: String, awake: Boolean, sign: (String, String) -> String?): String = LinkLp.build(a.id, me, a.nx, awake, sign)

    /**
     * Llegó por esa dirección algo que parece de la prueba de vida (LinkLp.looksLike). Si es una PREGUNTA devuelve la respuesta que
     * hay que mandar por el mismo sitio (y, si viene firmada por un contacto, la máquina aprende de quién es el enlace). Si es una
     * RESPUESTA a una pregunta nuestra, se la pasa a la máquina ya comprobada y devuelve null. null también si no era nada de esto.
     * `awake` = la app está a la vista y su JS late; `keysLoaded` = ya hay claves de pareja cargadas.
     */
    fun lpRx(role: String, mac: String, json: String, me: String, awake: Boolean, keysLoaded: Boolean, sign: (String, String) -> String?, now: Long): String? {
        val p = LinkLp.read(json) ?: return null
        if (p.ack) {
            val to = fsm.lpTarget(mac, p.id) ?: return null
            // Si aún no sé quién soy, mi pregunta no pudo decirlo ni ir firmada: la respuesta solo prueba que el otro vive (se
            // vuelve a preguntar, ya firmado, en cuanto se sepa: LinkFsm.setMy). Nunca cuenta como «no probó ser él».
            val chk = if (me.isBlank() && to.isNotEmpty()) LinkLp.Check.SIN_CLAVE else LinkLp.check(p, me, to, sign)
            val name = when (chk) { LinkLp.Check.OK -> "ok"; LinkLp.Check.SIN_CLAVE -> "sinclave"; LinkLp.Check.MALA -> "mala" }
            out(fsm.lpAck(mac, p.id, name, p.aw == 1 && chk != LinkLp.Check.MALA, now), now)
            return null
        }
        if (LinkLp.proofOf(p, me, sign) == LinkLp.Proof.FIRMADO) out(fsm.lpIn(role, mac, p.fr, p.aw == 1, now), now)
        return LinkLp.answer(p, me, awake, keysLoaded, sign)
    }
}
