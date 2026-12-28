package com.nexo.ble

/**
 * F-248: qué anuncio Bluetooth hay puesto y con qué código. Android arranca los anuncios en diferido: entre pedirlo y su aviso de «ya está»
 * pasa un rato. Sin Android (JVM: AnuncioPuestoTest). La usa BleService, siempre en el hilo principal.
 */
class AnuncioPuesto<C : Any>(private val para: (C) -> Unit) {
    var activo = false
    var codigo: String? = null
    private var cb: C? = null

    fun pide(c: C) { cb = c }
    fun listo(c: C) { activo = true }
    fun fallo(c: C) { activo = false }

    fun quita() {
        if (!activo) return
        cb?.let { para(it) }
        activo = false; codigo = null; cb = null
    }

    /** F-206: ¿lo que hay en el aire ya no es [toca]? */
    fun viejo(toca: String): Boolean = activo && codigo != null && codigo != toca
}
