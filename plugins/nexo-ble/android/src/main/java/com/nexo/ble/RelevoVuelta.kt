package com.nexo.ble

/**
 * F-197: el relevo al volver a la app. La escucha nativa sigue hasta que la app dice que tiene un relé vivo ([suelta]) o hasta [TOPE_MS]. Mientras
 * tanto lo que oye se lo pasa a la app ([avisaApp]) en vez de avisar; si en [ESPERA_APP_MS] la app no lo recogió (aún congelada o arrancando), avisa
 * el teléfono como siempre: una llamada no se queda sin sonar. Sin Android: lo prueba RelevoVueltaTest.
 */
class RelevoVuelta(private val luego: (ms: Long, f: () -> Unit) -> Unit, private val para: () -> Unit, private val avisaApp: () -> Unit) {
    private var vez = 0; private var abierto = false; private var recogidas = 0L
    val activo: Boolean get() = synchronized(this) { abierto }

    /** Volvió la app con la escucha en marcha. */
    fun pide() {
        val v = synchronized(this) { abierto = true; ++vez }
        luego(TOPE_MS) { if (cierra(v)) { para(); avisaApp() } }
    }
    /** La app tiene un relé vivo. @return si la escucha seguía */
    fun suelta(): Boolean { if (!cierra(-1)) return false; para(); return true }
    /** Para por otra causa: la escucha queda como la deje quien llama. */
    fun olvida() { cierra(-1) }
    /** Se oculta otra vez: la escucha sigue; en llamada no, que la app sigue viva y recibe ella (3318). */
    fun seOculta(enLlamada: Boolean) { if (cierra(-1) && enLlamada) { para(); avisaApp() } }
    /** La app se llevó lo guardado. */
    fun recogio() { synchronized(this) { recogidas++ } }
    /** Llegó algo que avisaría. false = no hay relevo: avisa quien llama. */
    fun oyo(avisa: () -> Unit): Boolean {
        val r = synchronized(this) { if (!abierto) return false; recogidas }
        avisaApp()
        luego(ESPERA_APP_MS) { if (synchronized(this) { recogidas == r }) avisa() }
        return true
    }
    private fun cierra(v: Int): Boolean = synchronized(this) { if (!abierto || (v >= 0 && v != vez)) false else { abierto = false; true } }

    companion object { const val TOPE_MS = 15_000L; const val ESPERA_APP_MS = 2_500L }
}
