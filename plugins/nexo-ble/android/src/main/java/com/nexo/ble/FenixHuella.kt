package com.nexo.ble

// Fénix: qué huellas valen para confirmar «sí, soy yo» (FenixVeto.kt pone el Keystore; aquí solo se decide, sin Android).
// Una segunda llave del Keystore, que nunca sale del teléfono ni se anuncia, hace de testigo: Android la invalida cuando cambian las
// huellas registradas. Con una testigo nueva se espera HUELLA_ESPERA_MS. El tiempo se cuenta con el reloj de encendido, no con la hora
// del teléfono: entre dos miradas del mismo encendido se suma lo que pasó; con un reinicio en medio, ese tramo no se cuenta.
internal const val HUELLA_ESPERA_MS = 3L * 24 * 60 * 60 * 1000

internal enum class HuellaEstado { LISTA, ESPERA, SIN, FALLA, QUITADA }

/** Lo que se guarda: en qué encendido y a qué hora de ese encendido se miró por última vez, y cuánto lleva esta testigo. */
internal data class HuellaCuenta(val encendido: Int, val visto: Long, val lleva: Long)

/** La llave testigo. sirve(): true = las huellas son las mismas; false = Android la invalidó; lanza = no se pudo saber. */
internal interface HuellaTestigo { fun existe(): Boolean; fun sirve(): Boolean; fun crear(); fun borrar() }

internal fun huellaSuma(c: HuellaCuenta, encendido: Int, ahora: Long): HuellaCuenta =
    HuellaCuenta(encendido, ahora, if (c.encendido == encendido && ahora > c.visto) c.lleva + (ahora - c.visto) else c.lleva)

/** Mira la testigo (la crea o la cambia si hace falta), pone al día la cuenta y dice si la huella vale ya. */
internal fun huellaRevisa(hay: Boolean, k: HuellaTestigo, c: HuellaCuenta?, encendido: Int, ahora: Long, guarda: (HuellaCuenta) -> Unit): HuellaEstado {
    if (!hay) return HuellaEstado.SIN
    return try {
        val sigue = k.existe() && k.sirve()
        val nueva = if (sigue && c != null) huellaSuma(c, encendido, ahora) else HuellaCuenta(encendido, ahora, 0L)
        guarda(nueva) // antes de crear la llave: si algo se corta en medio, la cuenta queda en cero, no con la de la anterior
        if (!sigue) { k.borrar(); k.crear() }
        if (nueva.lleva >= HUELLA_ESPERA_MS) HuellaEstado.LISTA else HuellaEstado.ESPERA
    } catch (e: Exception) { HuellaEstado.FALLA }
}

/** Sin huellas ahora. Si aquí nunca las hubo (previa == null), SIN. Si las hubo, quitarlas espera lo mismo que poner otra: QUITADA. */
internal fun huellaFalta(previa: HuellaCuenta?, sin: HuellaCuenta?, encendido: Int, ahora: Long, guarda: (HuellaCuenta) -> Unit): HuellaEstado {
    if (previa == null) return HuellaEstado.SIN
    return try {
        val c = if (sin != null) huellaSuma(sin, encendido, ahora) else HuellaCuenta(encendido, ahora, 0L)
        guarda(c)
        if (c.lleva >= HUELLA_ESPERA_MS) HuellaEstado.SIN else HuellaEstado.QUITADA
    } catch (e: Exception) { HuellaEstado.FALLA }
}

/** Permiso para pasar la cuenta: lo da el sistema al confirmar quién es, vale una vez y PERMISO_MS (reloj de encendido). */
internal const val PERMISO_MS = 5L * 60 * 1000
internal class PermisoUnaVez {
    private var desde = -1L
    @Synchronized fun da(ahora: Long) { desde = ahora }
    @Synchronized fun gasta(ahora: Long): Boolean { val d = desde; desde = -1L; return d >= 0 && ahora >= d && ahora - d <= PERMISO_MS }
}
