package com.nexo.ble

/**
 * F-150: me pidieron internet y no lo presté: ¿cuenta como falla mía? Regla pura, sin Android (GwCulpaTest). La aprobó el dueño el 25-12.
 * En roaming y sin Wi-Fi no cuenta nunca (dueño 25-12): ahí la app no presta los datos. Lo demás se mira en este orden:
 *  1. Excusas (modo avión, sin señal, poca batería): protegen solo a quien HOY no usó internet de otros. Dos vecinos de mi compañía pesan
 *     más: si a ellos les va, mi falta de señal cuenta; si a ellos tampoco, es una caída y no cuenta.
 *  2. Android dice que le corté la red a Nexbeat: cuenta. Si la durmió Android, no.
 *  3. La red del teléfono funciona y ningún relé abre: por sí solo NO cuenta (pueden estar caídos, o tapados en el país). Cuenta si a dos
 *     vecinos de mi compañía sí les abren por datos, o si llevo más de 7 días sin abrir ninguno por datos y por Wi-Fi sí.
 *  4. Los datos apagados por mí o cortados por la compañía (sin saldo): cuenta.
 *  5. Datos encendidos y con señal, pero sin internet: lo dicen dos vecinos de mi compañía; si no los hay, mi historial.
 * Lo que no se pueda saber va a favor de la persona.
 */
object GwCulpa {
    const val VECINOS = 2
    const val HISTORIAL_DIAS = 7

    /** enlace = por dónde lo dijo (no el nombre que da, que puede cambiar); compania = MCC-MNC; va = por sus datos abre algún relé. */
    data class Vecino(val enlace: String, val compania: String, val va: Boolean)

    data class Estado(
        val avion: Boolean = false,
        val roaming: Boolean = false,       // fuera de su red y sin un Wi-Fi que funcione
        val senal: Boolean,
        val wifi: Boolean = false,          // conectado a un Wi-Fi SIN salida: no es internet y no cambia nada; si la tuviera, habría prestado
        val datos: Boolean,                 // datos móviles encendidos por la persona
        val portadora: Boolean = true,      // false = la compañía no se los da
        val cautivo: Boolean = false,       // la red móvil pide pagar o entrar en una página
        val cortado: Boolean = false,       // Android dice que la persona no deja a Nexbeat usar la red que hay
        val validada: Boolean = false,      // la red del teléfono funciona (y ningún relé abre: si no, habría prestado)
        val diasSinRele: Int = 0,           // con esa red y por datos, días sin abrir ningún relé
        val wifiAbre: Boolean = false,      // y en esos días por Wi-Fi sí abrió alguno
        val dormido: Boolean = false,       // Android tiene la app en reposo: es él quien le corta la red
        val bateria: Boolean = true,
        val usoHoy: Boolean = false,        // hoy usó internet de otros
        val compania: String = "",
        val vecinos: List<Vecino> = emptyList(),
        val diasSinDatos: Int? = null,      // desde la última vez que sus datos funcionaron; null = no se sabe
    )

    fun cuenta(e: Estado): Boolean {
        if (e.roaming) return false
        if (e.avion || !e.bateria) return e.usoHoy
        if (e.dormido) return false
        if (e.cortado) return true
        val v = vecinos(e)
        if (e.validada) return v ?: (e.wifiAbre && e.diasSinRele > HISTORIAL_DIAS)
        if (!e.senal) return v ?: e.usoHoy
        if (!e.datos || !e.portadora || e.cautivo) return true
        return v ?: ((e.diasSinDatos ?: 0) > HISTORIAL_DIAS)
    }

    /** true = a los de mi compañía les va; false = tampoco (caída); null = no hay bastantes o no se ponen de acuerdo. */
    private fun vecinos(e: Estado): Boolean? {
        if (e.compania.isEmpty()) return null
        val mios = e.vecinos.filter { it.compania == e.compania }.associateBy { it.enlace }.values
        val si = mios.count { it.va } >= VECINOS; val no = mios.count { !it.va } >= VECINOS
        return if (si == no) null else si
    }
}
