package com.nexo.ble

import org.json.JSONObject

/**
 * F-150: UN solo sitio guardado para la cuenta del internet recíproco. PORQUÉ: el puente nativo vive en dos instancias (el plugin y BleSinApp)
 * y la app cuenta lo suyo aparte; cada una con su memoria contaría una parte. Aquí nada se queda en memoria: cada operación lee, aplica la
 * regla (GwRecip) y guarda solo si cambió, bajo un candado de todo el proceso. Así, además, borrar la cuenta lo borra de verdad.
 */
class GwRecipCaja(private val lee: () -> String, private val guarda: (String) -> Unit, private val dia: () -> Int) {
    private fun <T> con(f: (GwRecip, Int) -> T): T = synchronized(CANDADO) {
        val antes = lee(); val r = GwRecip(antes); val nuevo = r.texto(); val out = f(r, dia())
        val t = r.texto()
        if (t != (if (antes.isEmpty()) nuevo else antes)) guarda(t)
        out
    }

    /** Me pidieron y no presté pudiendo (GwRecip.podia). true = empieza un recorte. */
    fun falla(): Boolean = con { r, hoy -> r.falla(hoy, hoy) }
    fun presto() = con { r, hoy -> r.presto(hoy) }
    fun pidio(): Boolean = con { r, hoy -> r.pidio(hoy) }
    fun abre(): Boolean = con { r, hoy -> r.abre(hoy) }
    fun bt(encendido: Boolean, baja: Boolean, aLaVista: Boolean) = con { r, _ -> r.bt(encendido, baja, aLaVista) }
    fun gasta(id: String, bytes: Int): Int = con { r, hoy -> r.gasta(hoy, id, bytes) }
    fun visto() = con { r, _ -> r.visto() }

    /** Lo que la app necesita saber: queda = bytes de textos suyos por internet prestado hoy (-1 = sin tope). */
    fun foto(): JSONObject = con { r, hoy ->
        JSONObject().put("recortado", r.recortado(hoy)).put("queda", r.queda(hoy)).put("semanas", r.semanas()).put("aviso", r.aviso(hoy))
    }

    private companion object { val CANDADO = Any() }
}
