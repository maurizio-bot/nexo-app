package com.nexo.ble

/**
 * Fase 2 de Bluetooth, paso 1 (docs/PLAN_BLUETOOTH_28-11.md §5.1): el dueño ÚNICO del estado del Bluetooth por contacto, uno por
 * proceso (como GattServerHost). PORQUÉ aquí y no en la app: el proceso sigue vivo con la app oculta, congelada o cerrada; así quien
 * atienda (la app, la app cerrada o el servicio sin la app) lee la MISMA foto en vez de llevar cada uno la suya.
 *
 * PURA (sin Android; LinkHostTest): guarda la máquina (LinkFsm) y avisa a quien esté enganchado (`sink`) de cada contacto que cambia.
 * En el paso 1 solo SABE; conectar y cortar siguen en el plugin hasta el paso 3.
 */
object LinkHost {
    private val fsm = LinkFsm("")
    /** Quien quiere enterarse de los cambios (la app a la vista). Sin nadie enganchado no se pierde nada: la foto sigue al día. */
    @Volatile var sink: ((LinkFsm.Snap) -> Unit)? = null

    private fun out(acts: List<LinkFsm.Action>, now: Long) {
        val s = sink ?: return
        for (a in acts) if (a is LinkFsm.Action.Emit) try { s(fsm.snap(a.nx, now)) } catch (e: Throwable) { }
    }

    fun setMy(nx: String, now: Long) = out(fsm.setMy(nx), now)
    fun sync(clients: List<LinkFsm.In>, servers: List<LinkFsm.In>, now: Long) = out(fsm.sync(clients, servers, now), now)
    fun identified(mac: String, nx: String, now: Long) = out(fsm.identified(mac, nx, now), now)
    fun seen(nx: String, mac: String, rssi: Int, coded: Boolean, now: Long) = out(fsm.seen(nx, mac, rssi, coded, now), now)
    fun heard(role: String, mac: String, now: Long) { fsm.heard(role, mac, now) }
    fun btOff(now: Long) = out(fsm.btOff(now), now)
    fun btOn(now: Long) = out(fsm.btOn(now), now)
    fun clock(now: Long) = out(fsm.clock(now), now)
    fun snapshot(now: Long): List<LinkFsm.Snap> = fsm.snapshot(now)
    fun snap(nx: String, now: Long): LinkFsm.Snap = fsm.snap(nx, now)
    fun contactOf(mac: String): String = fsm.contactOf(mac)
}
