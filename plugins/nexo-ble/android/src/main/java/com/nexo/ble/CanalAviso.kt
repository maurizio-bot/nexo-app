package com.nexo.ble

/**
 * F-71: los avisos de mensaje y de solicitud vibran con el timbre normal. Android fija la vibración al CREAR el canal, así que a quien
 * actualiza hay que darle un canal nuevo; aquí se decide cómo nace (JVM: tests/kotlin CanalAvisoTest). Lo que el usuario hubiera
 * cambiado en el viejo (apagado, sin sonido, menos importancia) pasa tal cual, y a ese no se le añade una vibración que no pidió.
 */
object CanalAviso {
    class Viejo(val importance: Int, val hasSound: Boolean, val vibrates: Boolean)
    class Nuevo(val importance: Int, val vibrates: Boolean)

    fun nace(viejo: Viejo?): Nuevo = when {
        viejo == null -> Nuevo(SilencedPolicy.IMP_HIGH, true)
        viejo.importance < SilencedPolicy.IMP_DEFAULT || !viejo.hasSound -> Nuevo(viejo.importance, viejo.vibrates)
        else -> Nuevo(viejo.importance, true)
    }

    /** El canal viejo se borra cuando ya no hay avisos suyos en la barra: borrarlo antes los quitaría sin que el usuario los viera. */
    fun borraViejo(canalesEnBarra: List<String?>?, viejo: String): Boolean = canalesEnBarra != null && viejo !in canalesEnBarra
}
