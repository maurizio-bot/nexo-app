package com.nexo.ble

/**
 * F-212: QUÉ OYE EL TELÉFONO, para que con la app detrás no escuchen los relés los dos a la vez. La app suelta sus conexiones cuando él ya oye
 * los mismos relés (net_oida.js) y vuelve a abrirlas en cuanto él baje, pare o entre una llamada.
 *  - [listos]: los relés que oye de verdad (NetBgRele.oyeTodo). [alCambiar] avisa cada vez que cambian.
 *  - [suelta]: la app soltó los suyos. Entonces [alGuardar] avisa de TODO lo que se guarda para ella (no solo de lo que se avisa al dueño),
 *    junto cada [JUNTA_MS]; lo de una llamada, en el acto ([ya]).
 */
internal class NetBgEscucha(private val luego: (Long, () -> Unit) -> Unit = ::enUnRato) {
    @Volatile var suelta = false
    @Volatile var alCambiar: () -> Unit = {}
    @Volatile var alGuardar: () -> Unit = {}
    private var oye: List<String> = emptyList(); private var enCola = false
    @Synchronized fun listos(): List<String> = oye

    /** Se cuenta con el cerrojo puesto: si no, un hilo que contó antes dejaba apuntado lo viejo. Se llama SIN el cerrojo de NetBg. */
    fun mira(cuenta: () -> List<String>) {
        val cambia = synchronized(this) { val l = cuenta(); (l.toSet() != oye.toSet()).also { oye = l } }
        if (cambia) dice(alCambiar)
    }
    /** Algo quedó guardado para la app. */
    fun guardo() {
        if (!suelta || synchronized(this) { enCola.also { enCola = true } }) return
        try { luego(JUNTA_MS) { ya() } } catch (e: Throwable) { ya() }
    }
    fun ya() { synchronized(this) { enCola = false }; if (suelta) dice(alGuardar) }
    /** La escucha paró: la app vuelve a encargarse. */
    fun para() { suelta = false; synchronized(this) { oye = emptyList() }; dice(alCambiar) }
    private fun dice(f: () -> Unit) { try { f() } catch (e: Throwable) { } }

    companion object {
        const val JUNTA_MS = 500L
        private val reloj by lazy { java.util.Timer("nexo-escucha", true) }
        private fun enUnRato(ms: Long, f: () -> Unit) = reloj.schedule(object : java.util.TimerTask() { override fun run() { f() } }, ms)
    }
}
