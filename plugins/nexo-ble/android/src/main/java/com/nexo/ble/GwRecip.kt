package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-150: la REGLA del internet prestado recíproco, gemela de src/net/gw_recip.js (ahí está explicada, con lo que cerró el dueño). Mismos
 * casos: tests/vectores/gw_recip.json (GwRecipTest y tests/sim/gwrecipvec.js); si se cambia una sin la otra, fallan.
 * Sin red, disco ni reloj: quien llama pasa el día LOCAL como número, guarda `texto()` y pone el candado (no es segura entre hilos).
 */
class GwRecip(texto: String?) {
    private var f = ArrayList<Int>()      // días con falla
    private var u = 0                     // último día en que prestó
    private var h = 0                     // recortado hasta este día (sin incluirlo)
    private var s = 0                     // semanas del último recorte (0 = ninguno desde que prestó)
    private var gd = 0; private var gb = 0 // gasto: día y bytes
    private var gi = ArrayList<String>()  // sobres ya contados ese día
    private var b = -1                    // Bluetooth: 1 encendido, 0 apagado, -1 no se sabe
    private var p = 0                     // día en que pidió en esta vuelta
    private var a = 0                     // 1 = recorte sin decir todavía a la persona
    private val l = HashMap<String, Int>() // a quién le presté para quitar un recorte, y qué día
    private var q = 0                     // pidió ese día y luego lo apagó: pendiente de ver si sigue así
    private var n = 0                     // día en que se creó aquí la cuenta (0 = ya la tenía)
    private var ni = ""                   // y cuál
    private var nc = false                // ese día está sin comprobar: es nueva hasta que se compruebe la hora, y ahí empiezan sus siete días

    init {
        val d = try { JSONObject(texto ?: "") } catch (_: Exception) { JSONObject() }
        d.optJSONArray("f")?.let { a -> for (i in 0 until a.length()) pos(a.opt(i)).let { if (it > 0) f.add(it) } }
        u = pos(d.opt("u")); h = pos(d.opt("h")); s = minOf(pos(d.opt("s")), SEMANAS_MAX)
        gd = pos(d.opt("gd")); gb = pos(d.opt("gb"))
        d.optJSONArray("gi")?.let { a -> for (i in 0 until a.length()) gi.add(a.optString(i)) }
        d.optJSONObject("l")?.let { o -> for (k in o.keys()) pos(o.opt(k)).let { if (it > 0) l[k] = it } }
        b = (d.opt("b") as? Number)?.toInt()?.takeIf { it == 0 || it == 1 } ?: -1
        p = pos(d.opt("p")); q = pos(d.opt("q")); a = if (pos(d.opt("a")) == 1) 1 else 0
        n = pos(d.opt("n")); ni = d.optString("ni"); nc = pos(d.opt("nc")) == 1
    }

    fun texto(): String = JSONObject().put("f", JSONArray(f)).put("u", u).put("h", h).put("s", s).put("gd", gd).put("gb", gb)
        .put("gi", JSONArray(gi)).put("b", b).put("p", p).put("q", q).put("a", a).put("l", JSONObject(l as Map<*, *>)).put("n", n).put("ni", ni).put("nc", if (nc) 1 else 0).toString()

    fun semanas(): Int = s

    fun recortado(hoy: Int): Boolean {
        if (h > hoy + 7 * s) h = hoy + 7 * s // el reloj estaba adelantado
        return hoy < h
    }

    /** Se creó esa cuenta en este teléfono: 50 KB al día entre todos los que le presten, hasta su primer préstamo o siete días. */
    fun fija(hoy: Int) { if (nc) { nc = false; n = hoy } }
    fun nace(hoy: Int, id: String, segura: Boolean = true) { n = hoy; nc = !segura; ni = id; gd = 0; gb = 0; gi.clear() }
    /** La cuenta de ahora: si no es la que nació aquí (recuperada o traída de otro teléfono), no es nueva. */
    fun soy(id: String) { if (id.isNotEmpty() && n > 0 && id != ni) { n = 0; nc = false; ni = "" } }
    fun nueva(hoy: Int): Boolean {
        if (nc) return true
        if (n > hoy + 1) n = hoy // la fecha estaba adelantada
        return n > 0 && u < n && hoy < n + NUEVA_DIAS
    }
    fun limitado(hoy: Int): Boolean = recortado(hoy) || nueva(hoy)

    /** Me pidieron y no presté pudiendo. dia = el de la falla; hoy = el de ahora. Devuelve si empieza un recorte. */
    fun falla(dia: Int, hoy: Int): Boolean {
        if (recortado(hoy)) return false
        f.removeAll { it <= hoy - VENTANA_DIAS || it > hoy + 1 }
        if (dia == u || dia <= hoy - VENTANA_DIAS || dia in f) return false
        f.add(dia)
        if (f.size < FALLAS) return false
        f.clear()
        s = if (s > 0) minOf(s * 2, SEMANAS_MAX) else 1
        h = hoy + 7 * s
        if (!nueva(hoy)) { gd = 0; gb = 0; gi.clear() } // la nueva ya gastaba: no se le devuelve
        a = 1
        return true
    }

    /** La misma persona (de) solo quita un recorte una vez al mes; si no lo quita, tampoco cuenta como préstamo. */
    fun presto(dia: Int, de: String = "") {
        if (de.isNotEmpty() && recortado(dia)) {
            l.values.removeAll { it <= dia - LEVANTA_DIAS || it > dia + 1 }
            if (de in l) return
            l[de] = dia
        }
        if (nc) { n = 0; nc = false; ni = "" }
        f.clear(); u = dia; h = 0; s = 0; gd = 0; gb = 0; gi.clear(); p = 0; q = 0; a = 0
    }
    /** ¿Usó hoy internet de otros? (GwCulpa: hoy no le valen las excusas) */
    fun usoHoy(hoy: Int): Boolean = p == hoy
    fun aviso(hoy: Int): Boolean = a == 1 && recortado(hoy)
    fun visto() { a = 0 }

    private fun vuelta(hoy: Int): Boolean { val x = q; q = 0; return x > 0 && falla(x, hoy) }
    fun pidio(hoy: Int): Boolean { val r = vuelta(hoy); if (b != 0) p = hoy; return r }
    fun abre(hoy: Int): Boolean = vuelta(hoy)

    /** Cerró la app a la fuerza o le quitó el permiso ese día, después de pedir y sin haber prestado. Lo ve el siguiente arranque. */
    fun cierre(dia: Int, hoy: Int): Boolean { if (p <= 0 || dia != p) return false; p = 0; return falla(dia, hoy) }

    fun bt(encendido: Boolean, baja: Boolean, aLaVista: Boolean) {
        val v = if (encendido) 1 else 0
        if (v == b) return
        b = v
        if (v == 0) { if (p > 0 && !baja) q = p; p = 0 }
        else if (aLaVista && q > 0) { p = q; q = 0 }
    }

    /** Bytes que le quedan hoy para textos suyos por internet prestado; -1 = sin recorte ni cuenta nueva, sin tope. */
    fun queda(hoy: Int): Int = if (!limitado(hoy)) -1 else if (gd == hoy) maxOf(0, BYTES_DIA - gb) else BYTES_DIA

    fun gasta(hoy: Int, id: String, bytes: Int): Int {
        if (!limitado(hoy)) return -1
        if (gd != hoy) { gd = hoy; gb = 0; gi.clear() }
        val k = id.take(ID_MAX)
        if (k !in gi) { gi.add(k); gb += maxOf(0, bytes) }
        return queda(hoy)
    }

    companion object {
        const val FALLAS = 3
        const val VENTANA_DIAS = 7
        const val SEMANAS_MAX = 8
        const val BYTES_DIA = 50 * 1024
        const val LEVANTA_DIAS = 30
        const val NUEVA_DIAS = 7
        private const val ID_MAX = 16

        /** El día del calendario del teléfono, como número. */
        fun dia(ms: Long, tz: java.util.TimeZone): Int = Math.floorDiv(ms + tz.getOffset(ms), 86_400_000L).toInt()

        private fun pos(x: Any?): Int = (x as? Number)?.toInt()?.takeIf { it > 0 } ?: 0
    }
}
