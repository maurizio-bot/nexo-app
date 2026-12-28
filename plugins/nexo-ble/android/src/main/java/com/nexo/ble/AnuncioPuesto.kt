package com.nexo.ble

/**
 * F-248: qué anuncio Bluetooth hay puesto y con qué código. Android arranca los anuncios en diferido: entre pedirlo y su aviso de «ya está»
 * pasa un rato. PORQUÉ: quitarlo en ese rato no hacía nada (aún no constaba como puesto) y al pedir otro se perdía su referencia: seguía en
 * el aire con su código para siempre, que a los 15-30 min ya no reconoce ningún contacto (S24, 28-12: el mismo código 41 min). Android deja
 * quitar uno que aún está arrancando. Sin Android (JVM: AnuncioPuestoTest). La usa BleService, siempre en el hilo principal.
 */
class AnuncioPuesto<C : Any>(private val para: (C) -> Unit) {
    var activo = false
    var codigo: String? = null
    private var cb: C? = null

    fun pide(c: C) { cb = c }
    // el aviso de uno que ya se quitó no dice nada del que hay
    fun listo(c: C) { if (c === cb) activo = true }
    fun fallo(c: C) { if (c === cb) { activo = false; cb = null } }

    fun quita() {
        val c = cb
        activo = false; codigo = null; cb = null
        if (c != null) para(c)
    }

    /** F-206: ¿lo que hay en el aire (o lo que se intentó y falló) ya no es [toca]? */
    fun viejo(toca: String): Boolean = codigo != null && codigo != toca
}
