package com.nexo.ble

/**
 * F-132 (dueño 23-12): la llamada entrante ocupa toda la pantalla, siempre. Aquí, solo las decisiones (sin Android: CallFrontTest en JVM);
 * quien las cumple es CallFront.
 */
object CallFrontPlan {
    enum class Modo {
        /** La app está a la vista: la pantalla de llamada la pone ella. */
        NADA,
        /** Bloqueado o con la pantalla apagada: la app se deja poder ver sobre el bloqueo ANTES del aviso, que es quien la abre. */
        SOBRE_BLOQUEO,
        /** En otra app o en el inicio, con «mostrar sobre otras aplicaciones»: la app se abre sola. */
        ABRE,
        /** Sin ese permiso: el aviso de arriba, como siempre. */
        AVISO
    }

    fun alSonar(visible: Boolean, bloqueado: Boolean, encendida: Boolean, sobreOtras: Boolean): Modo = when {
        visible && encendida -> Modo.NADA
        bloqueado || !encendida -> Modo.SOBRE_BLOQUEO
        sobreOtras -> Modo.ABRE
        else -> Modo.AVISO
    }

    /** ¿Encender ya la pantalla? Solo si nada más la va a encender: encenderla antes puede dejar la llamada en un aviso pequeño. */
    fun enciendeYa(modo: Modo, completa: Boolean, sobreOtras: Boolean): Boolean = modo == Modo.SOBRE_BLOQUEO && !completa && !sobreOtras
    /** F-291: la app ya está delante pero su página aún no puso la llamada: se espera antes de poner la barra de arriba. */
    const val ABRIENDO_MS = 4000L
    fun esperaMas(visible: Boolean, queda: Long): Boolean = visible && queda > 0
    /** El sistema no la abrió (permiso quitado, fabricante): al rato se abre desde aquí si se puede. */
    fun reintenta(modo: Modo, visible: Boolean, sobreOtras: Boolean): Boolean = modo == Modo.SOBRE_BLOQUEO && !visible && sobreOtras
}

/** Qué se ve sobre el bloqueo: nunca un chat. [tapada]: la página lleva encima una tapa negra con quién llama. */
class CallFrontState {
    enum class Cambio { NADA, SUELTA, ARMA }
    var armada = false; private set   // la app puede verse sobre el bloqueo
    var aLaVista = false; private set // la página dice que la pantalla de llamada está puesta
    var tapada = false; private set
    private var porLlamada = false    // la abrió (o la preparó) una llamada que aún no ha terminado

    @Synchronized fun suena(bloqueado: Boolean) { armada = true; porLlamada = true; if (bloqueado && !aLaVista) tapada = true }
    /** La página pone o quita la pantalla de llamada. Quitada (minimizada) la app NUNCA sigue pudiéndose ver sobre el bloqueo, tampoco si se
     *  minimizó desbloqueado y se bloquea después: detrás está la lista de chats. Al volver a la llamada, sí. */
    @Synchronized fun vista(on: Boolean, bloqueado: Boolean): Cambio {
        val antes = aLaVista; aLaVista = on
        if (on) { tapada = false; if (porLlamada && !armada) { armada = true; return Cambio.ARMA }; return Cambio.NADA }
        if (!antes || !armada) return Cambio.NADA
        armada = false; tapada = bloqueado
        return Cambio.SUELTA
    }
    /** Acabó. Con el teléfono bloqueado la tapa se queda hasta que se desbloquee: al quitarse la llamada no asoma lo de detrás. */
    @Synchronized fun fin(bloqueado: Boolean) {
        if (armada && bloqueado) tapada = true
        if (!bloqueado) tapada = false
        armada = false; aLaVista = false; porLlamada = false
    }
    /** La ventana es otra (se cerró o se rehízo): lo que dijo la página de antes ya no vale. */
    @Synchronized fun ventanaNueva() { aLaVista = false }
    @Synchronized fun desbloqueado() { tapada = false }
}

/**
 * F-291 (dueño 1-01: «cuando entra una llamada tiene que ser solo pantalla entera. Y solo en caso de que alguien saliera de esa pantalla… se le
 * dejaría la barra arriba… o es una o es otra»). Aquí, qué avisos van puestos y cuáles esperan con la pantalla de llamada a la vista (sin Android:
 * CallFrontTest en JVM); quien los pone y los quita es MsgNotifier.
 */
class CallBarra {
    data class Aviso(val from: String, val name: String, val video: Boolean, val offer: String, val callado: Boolean)
    private val puestos = LinkedHashMap<String, Aviso>()
    private val esperan = LinkedHashMap<String, Aviso>()
    private fun k(a: Aviso) = a.from.lowercase()

    /** Toca poner el aviso. false: la pantalla de llamada está a la vista; queda esperando por si se sale de ella. */
    @Synchronized fun pone(a: Aviso, pantalla: Boolean): Boolean {
        if (pantalla) { puestos.remove(k(a)); esperan[k(a)] = a; return false }
        esperan.remove(k(a)); puestos[k(a)] = a; return true
    }
    /** La pantalla de llamada ya se ve: los avisos que hay que quitar de arriba. */
    @Synchronized fun abre(): List<Aviso> { val l = puestos.values.toList(); l.forEach { esperan[k(it)] = it }; puestos.clear(); return l }
    /** Se salió de la pantalla con la llamada sonando: los que vuelven arriba. */
    @Synchronized fun sale(): List<Aviso> { val l = esperan.values.toList(); esperan.clear(); return l }
    /** Contestada, rechazada o perdida (sin [from], todas). */
    @Synchronized fun quita(from: String) { if (from.isEmpty()) { puestos.clear(); esperan.clear() } else { puestos.remove(from.lowercase()); esperan.remove(from.lowercase()) } }
    @Synchronized fun espera(): Boolean = esperan.isNotEmpty()
}
