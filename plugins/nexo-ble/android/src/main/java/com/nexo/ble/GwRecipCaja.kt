package com.nexo.ble

import org.json.JSONObject

/**
 * F-150: UN solo sitio guardado para la cuenta del internet recíproco. PORQUÉ: el puente nativo vive en dos instancias (el plugin y BleSinApp)
 * y la app cuenta lo suyo aparte; cada una con su memoria contaría una parte. Aquí nada se queda en memoria: cada operación lee, aplica la
 * regla (GwRecip) y guarda solo si cambió, bajo un candado de todo el proceso. Así, además, borrar la cuenta lo borra de verdad.
 */
class GwRecipCaja(private val lee: () -> String, private val guarda: (String) -> Unit, private val dia: () -> Int,
    private val leeGente: () -> String = { "" }, private val guardaGente: (String) -> Unit = { },
    private val leeDatos: () -> Int = { 0 }, private val guardaDatos: (Int) -> Unit = { }) {
    private fun <T> con(f: (GwRecip, Int) -> T): T = synchronized(CANDADO) {
        val antes = lee(); val r = GwRecip(antes); val nuevo = r.texto(); val out = f(r, dia())
        val t = r.texto()
        if (t != (if (antes.isEmpty()) nuevo else antes)) guarda(t)
        out
    }

    /** Me pidieron y no presté pudiendo (GwCulpa). true = empieza un recorte. */
    fun falla(): Boolean = con { r, hoy -> r.falla(hoy, hoy) }
    fun presto() = con { r, hoy -> r.presto(hoy) }
    fun pidio(): Boolean = con { r, hoy -> r.pidio(hoy) }
    fun abre(): Boolean = con { r, hoy -> r.abre(hoy) }
    fun bt(encendido: Boolean, baja: Boolean, aLaVista: Boolean) = con { r, _ -> r.bt(encendido, baja, aLaVista) }
    fun gasta(id: String, bytes: Int): Int = con { r, hoy -> r.gasta(hoy, id, bytes) }
    fun visto() = con { r, _ -> r.visto() }

    fun usoHoy(): Boolean = con { r, hoy -> r.usoHoy(hoy) }

    /** Los datos móviles funcionan hoy. Se guarda el día, una vez por día. */
    fun datosVan() { synchronized(CANDADO) { val hoy = dia(); if (leeDatos() != hoy) guardaDatos(hoy) } }
    /** Días desde entonces; si nunca se vio, se empieza a contar hoy. */
    fun diasSinDatos(): Int = synchronized(CANDADO) {
        val v = leeDatos(); val hoy = dia()
        if (v in 1..hoy) hoy - v else { guardaDatos(hoy); 0 }
    }

    /** Lo que esa persona ha subido HOY por mi internet, sumando estos bytes (0 = solo leer). De cada día no queda nada al siguiente. */
    fun sube(de: String, bytes: Int): Int = synchronized(CANDADO) {
        val hoy = dia(); val j = try { JSONObject(leeGente()) } catch (_: Exception) { JSONObject() }
        val m = if (j.optInt("d") == hoy) j.optJSONObject("m") ?: JSONObject() else JSONObject()
        val n = m.optInt(de, 0).coerceAtLeast(0) + bytes.coerceIn(0, 1_000_000)
        if (bytes > 0) {
            m.put(de, n)
            if (m.length() > GENTE_MAX) m.keys().asSequence().filter { it != de }.minByOrNull { m.optInt(it) }?.let { m.remove(it) }
            guardaGente(JSONObject().put("d", hoy).put("m", m).toString())
        }
        n
    }

    /** Lo que la app necesita saber: queda = bytes de textos suyos por internet prestado hoy (-1 = sin tope). */
    fun foto(): JSONObject = con { r, hoy ->
        JSONObject().put("recortado", r.recortado(hoy)).put("queda", r.queda(hoy)).put("semanas", r.semanas()).put("aviso", r.aviso(hoy))
    }

    private companion object { val CANDADO = Any(); const val GENTE_MAX = 300 }
}
