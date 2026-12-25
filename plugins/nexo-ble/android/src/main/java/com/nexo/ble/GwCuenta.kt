package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-178: la REGLA del internet prestado parejo en archivos, gemela de src/net/gw_cuenta.js (ahí está explicada, con lo que decidió el dueño). Mismos
 * casos: tests/vectores/gw_cuenta.json (GwCuentaTest y tests/sim/gwcuentavec.js); si se cambia una sin la otra, fallan.
 * Sin red, disco ni reloj: quien llama pasa el mes y el día, guarda `texto()` y pone el candado (no es segura entre hilos).
 */
class GwCuenta(texto: String?) {
    private class Abierto(val id: String, val tam: Long, var pagado: Long)
    private var m = 0                     // mes de las sumas (0 = aún ninguno)
    private var g = 0L                    // del regalo, lo gastado este mes
    private var f = 0L                    // a favor: prestado y sin usar
    private var p = 0L; private var t = 0L // este mes: he prestado, me han prestado
    private var d = 0L                    // este mes: datos móviles míos para otros
    private var b = 0; private var bn = 0L // la bolsa: día y bytes
    private var v = 0                     // mes en que se le dijo que se le acabó
    private val a = ArrayList<Abierto>()  // a medio salir

    init {
        val j = try { JSONObject(texto ?: "") } catch (_: Exception) { JSONObject() }
        m = pos(j.opt("m")).toInt(); g = minOf(pos(j.opt("g")), REGALO); f = minOf(pos(j.opt("f")), FAVOR_MAX)
        p = pos(j.opt("p")); t = pos(j.opt("t")); d = pos(j.opt("d")); b = pos(j.opt("b")).toInt(); bn = pos(j.opt("bn")); v = pos(j.opt("v")).toInt()
        val l = j.optJSONArray("a")
        if (l != null) for (i in 0 until l.length()) {
            val x = l.optJSONArray(i) ?: continue; val id = x.opt(0) as? String ?: continue; val n = pos(x.opt(1))
            if (n > 0) a.add(Abierto(id, n, minOf(pos(x.opt(2)), n)))
        }
    }

    fun texto(): String {
        val l = JSONArray(); a.forEach { l.put(JSONArray().put(it.id).put(it.tam).put(it.pagado)) }
        return JSONObject().put("m", m).put("g", g).put("f", f).put("p", p).put("t", t).put("d", d).put("b", b).put("bn", bn).put("v", v).put("a", l).toString()
    }

    fun mes(mes: Int, seguro: Boolean) {
        if (m > 0 && (!seguro || mes == m)) return
        if (m <= 0 || mes < m) { m = mes; return }
        m = mes; g = 0; p = 0; t = 0; d = 0
    }
    fun tiene(): Long = maxOf(0L, REGALO - g + f - a.sumOf { it.tam - it.pagado })
    fun prestado(): Long = p
    fun usado(): Long = t
    fun datosMes(): Long = d
    fun bolsaHoy(dia: Int): Long = if (dia > b) 0L else bn

    fun abre(id: String, bytes: Long): Boolean {
        if (a.any { it.id == id }) return true
        if (bytes <= 0 || bytes > tiene() || a.size >= ABIERTOS) return false
        a.add(Abierto(id, bytes, 0)); return true
    }
    fun usa(id: String, bytes: Long): Long {
        val x = a.firstOrNull { it.id == id } ?: return 0
        val n = minOf(maxOf(0L, bytes), x.tam - x.pagado); val r = minOf(n, REGALO - g)
        x.pagado += n; t += n; g += r; f = maxOf(0L, f - (n - r))
        return n
    }
    fun cierra(id: String) { a.removeAll { it.id == id } }
    fun quedan(ids: Collection<String>) { a.removeAll { it.id !in ids } }
    fun presta(bytes: Long) { val n = maxOf(0L, bytes); p += n; f = minOf(FAVOR_MAX, f + n) }
    fun datos(bytes: Long): Boolean { val n = maxOf(0L, bytes); if (d + n > DATOS_MES) return false; d += n; return true }
    fun bolsa(dia: Int, bytes: Long): Boolean {
        if (dia > b) { b = dia; bn = 0 }
        val n = maxOf(0L, bytes); if (bn + n > BOLSA_DIA) return false
        bn += n; return true
    }
    fun aviso(): Boolean { if (m <= 0 || v == m) return false; v = m; return true }

    companion object {
        private const val MB = 1_048_576L
        const val REGALO = 25 * MB
        const val FAVOR_MAX = 75 * MB
        const val DATOS_MES = 100 * MB
        const val BOLSA_DIA = 10 * MB
        const val ABIERTOS = 40
        private fun pos(x: Any?): Long = (x as? Number)?.toLong()?.takeIf { it > 0 } ?: 0L
    }
}
