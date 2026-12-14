package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * Grande 14 E5a (docs/diseños_grandes/14_un_decisor.md, «E5a»): gemelo Kotlin PURO del decisor único de caminos de la app
 * (src/core/ruta/elegir.js: `elegir(h, tipo)` y sus piezas), copiado línea a línea; cada pieza lleva su línea JS. Sin cambio de conducta
 * en la app: todavía nadie lo llama (el nativo lo usará cuando sea ejecutor, contrato A.7.3). Puro: sin red, sin reloj propio, sin estado.
 * PORQUÉ (contrato A.7.2 [RIESGO]): si la app y el nativo ordenan los caminos con números distintos volvemos a «dos sitios que deciden
 * distinto». Se prueba con los mismos vectores (tests/vectores/elegir.json; RutaElegirTest.kt y tests/sim/elegirvectores.js).
 *
 * Entradas: los hechos `h` como JSONObject (las mismas claves que en JS: lan, ble, net, p2p, wd, gw, malo, prueba, btErr, bleDesde, now,
 * costo, sinProbar, sinAvance, p90, sin, jump, buzon, jumpBt, elPrestado, netArchivo, tiempo, est, l2, vel, wdBt, aware, hs, rf…), con la
 * verdad de JS («truthy»): ausente, null, false, 0 y "" = falso. Salida: JSONObject con los mismos campos que el JS
 * ({ sit, orden, carril, motivo[, plan][, wdBt] }).
 * Diferencia JS/Kotlin decidida: un número que en JS sería NaN (hecho ausente) aquí es Double.NaN y compara falso, igual que en JS; solo
 * al escribir el JSON de salida un NaN no cabe (org.json lo rechaza): los vectores siempre dan `tiempo.bytes` donde se calcula un plan.
 */
object RutaElegir {
    // ---- JS: export var ORDEN_TEXTO / ORDEN_ARCHIVO / ORDEN_LLAMADA (:44-46) ----
    val ORDEN_TEXTO = listOf("lan", "ble", "p2p", "net", "wd", "gw")
    val ORDEN_ARCHIVO = listOf("lan", "net", "p2p", "aware", "wd", "rf", "ble", "hs", "gw")
    val ORDEN_LLAMADA = listOf("lan", "p2p", "ble", "net", "gw")
    // JS: ordenCaminos(tipo) = tipo === 'text' ? ORDEN_TEXTO : tipo === 'call' ? ORDEN_LLAMADA : ORDEN_ARCHIVO (copia)
    fun ordenCaminos(tipo: String?): MutableList<String> = (if (tipo == "text") ORDEN_TEXTO else if (tipo == "call") ORDEN_LLAMADA else ORDEN_ARCHIVO).toMutableList()

    // ---- constantes (JS: ERR_VENTANA_MS, BLE_ARCHIVO_MAX, EST_CAP, WD_*, BT_KBPS_PRIOR, L2_WD_MARGIN, *_SETUP_S/*_KBPS) ----
    const val ERR_VENTANA_MS = 60000.0
    const val BLE_ARCHIVO_MAX = 2250000.0
    const val EST_CAP = 6.0
    const val WD_SETUP_S = 4.0; const val WD_KBPS = 5000.0; const val NET_KBPS_PRIOR = 30.0
    const val BT_KBPS_PRIOR = 17.0
    const val WD_MIN_BYTES = 100000.0; const val WD_MIN_BYTES_READY = 20000.0
    const val L2_WD_MARGIN = 1.2
    const val AW_SETUP_S = 3.0; const val AW_KBPS = 10000.0; const val HS_SETUP_S = 8.0; const val HS_KBPS = 5000.0
    const val RF_SETUP_S = 2.0; const val RF_KBPS = 150.0; const val L2_SETUP_S = 1.5; const val L2_KBPS = 1000.0
    private val INTERNET = setOf("net", "gw")   // JS: var INTERNET = { net: 1, gw: 1 }
    private val PAGO = setOf("net", "p2p", "gw") // JS: var PAGO = { net: 1, p2p: 1, gw: 1 }

    // ---- ayudas de «verdad de JS» ----
    private fun truthy(o: JSONObject?, k: String): Boolean {
        val v = o?.opt(k)
        return when (v) { null, JSONObject.NULL -> false; is Boolean -> v; is Number -> v.toDouble() != 0.0 && !v.toDouble().isNaN(); is String -> v.isNotEmpty(); else -> true }
    }
    private fun num(o: JSONObject?, k: String): Double { val v = o?.opt(k); return if (v is Number) v.toDouble() else Double.NaN } // undefined = NaN
    private fun obj(o: JSONObject?, k: String): JSONObject? = o?.optJSONObject(k)
    // un número como lo escribe JS en un texto (5 y no 5.0)
    private fun fmt(d: Double): String = if (d.isNaN()) "NaN" else if (d.isInfinite()) (if (d > 0) "Infinity" else "-Infinity") else if (d == Math.floor(d) && Math.abs(d) < 1e15) d.toLong().toString() else d.toString()
    private fun round1(x: Double): Double = Math.floor(x * 10 + 0.5) / 10 // JS: Math.round(x * 10) / 10

    // ---- JS: situacion(h) (:20) ----
    fun situacion(lan: Boolean, cerca: Boolean, yoNet: Boolean, gw: Boolean, elNet: Boolean, buzon: Boolean, jump: Boolean): String {
        if (lan) return "S1"
        if (cerca) return if (yoNet && elNet) "S3" else "S4"
        if (yoNet && buzon) return if (elNet) "S5" else "S6"
        if (gw && buzon) return "S7"
        if (jump) return "S8"
        return "S9"
    }

    // ---- JS: errorDecide(err, desde, now) (:148). null = nada ----
    fun errorDecide(err: JSONObject?, desde: Double?, now: Double?): String? {
        if (err == null) return null
        val causa = err.opt("causa") as? String
        if (causa.isNullOrEmpty()) return null                                                    // if (!err || !err.causa) return null
        val at = (err.opt("at") as? Number)?.toDouble()
        if (now != null && at != null && now - at > ERR_VENTANA_MS) return null                  // fuera de la ventana de 60 s
        if (at != null && desde != null && at < desde) return null                               // de un enlace anterior: no cuenta
        if (causa == "RADIO_APAGADA" || causa == "SIN_PERMISO") return "cambiar"                 // CAMBIAR_YA
        val tipo = err.opt("tipo")
        if (tipo == "DORMIDO" || tipo == "OCUPADO" || causa == "MTU_MINIMA") return "esperar"
        return null
    }

    // ---- JS: costoDeRed(st) (:174) ----
    fun costoDeRed(st: JSONObject?): JSONObject {
        val nm = st?.opt("noMedida")
        if (nm is Boolean) return JSONObject().put("net", if (nm) 0 else 1)                       // typeof st.noMedida === 'boolean'
        return JSONObject().put("net", if (truthy(st, "wifi")) 0 else 1)
    }

    // ---- JS: reglaP3(mio, suyo, o) y estLleno(e) (:297-310) ----
    class P3(val pedirBt: Boolean, val wd: Boolean, val por: List<String>)
    private fun estLleno(e: JSONObject?): Boolean {
        if (e == null) return false
        val L = num(e, "L"); val tope = if (L.isNaN() || L == 0.0) EST_CAP else L                 // e.L || EST_CAP
        return num(e, "l") >= tope
    }
    fun reglaP3(mio: JSONObject?, suyo: JSONObject?, netOk: Boolean, enlace: Boolean, elPrestado: Boolean): P3 {
        var pedirBt = true; var wd = true; val por = ArrayList<String>()
        val netOkF = netOk && !(elPrestado || (suyo?.opt("i") == "p"))                            // !!o.netOk && !(o.elPrestado || suyo.i === 'p')
        if (estLleno(suyo) && !enlace && netOkF) { pedirBt = false; por.add("él lleno") }
        val bajaAqui = mio != null && num(mio, "b") == 1.0
        val baja = bajaAqui || (suyo != null && num(suyo, "b") == 1.0)
        if (baja && netOkF) { wd = false; por.add("batería baja " + if (bajaAqui) "aquí" else "en él") }
        return P3(pedirBt, wd, por)
    }

    // ---- JS: wdPlan(bytes, netKbps, setupS) (:317) ----
    class Plan(val use: Boolean, val tNet: Double, val tWd: Double) {
        fun toJson(): JSONObject = JSONObject().put("use", use).put("tNet", tNet).put("tWd", tWd)
    }
    fun wdPlan(bytes: Double, netKbps: Double, setupS: Double): Plan {
        val kb = bytes / 1024
        val tNet = kb / Math.max(0.1, if (netKbps > 0) netKbps else NET_KBPS_PRIOR)
        val tWd = (if (setupS > 0) setupS else WD_SETUP_S) + kb / WD_KBPS
        return Plan(tWd * 1.5 < tNet && tNet - tWd >= 3, round1(tNet), round1(tWd))
    }
    // ---- JS: wdSlowSetup(bytes, setupS, btKbps) (:327) ----
    fun wdSlowSetup(bytes: Double, setupS: Double, btKbps: Double): Plan? {
        if (!(setupS > 0)) return null
        val bt = if (btKbps > 0) Math.min(btKbps, BT_KBPS_PRIOR) else BT_KBPS_PRIOR
        val p = wdPlan(bytes, bt, setupS)
        return if (p.use) null else p
    }
    // ---- JS: wdContraBt(t) (:342) ----
    class WdBt(val use: Boolean, val chico: Boolean?, val lento: Plan?, val por: String) {
        fun toJson(): JSONObject { val o = JSONObject().put("use", use); if (chico != null) o.put("chico", chico); if (lento != null) o.put("lento", lento.toJson()); return o.put("por", por) }
    }
    fun wdContraBt(t: JSONObject?): WdBt {
        val b = num(t, "bytes"); val atajo = truthy(t, "listo") || truthy(t, "btLento")
        if (!(b >= (if (atajo) WD_MIN_BYTES_READY else WD_MIN_BYTES))) return WdBt(false, true, null, if (atajo) "archivo chico" else "archivo chico (<100 KB) con Bluetooth normal")
        if (b >= WD_MIN_BYTES) {
            val sl = wdSlowSetup(b, num(t, "setupS"), num(t, "btKbps"))
            if (sl == null) return WdBt(true, null, null, "tamaño")
            if (!atajo) return WdBt(false, null, sl, "montarlo hoy tarda " + fmt(sl.tWd) + " s (Bluetooth ≈ " + fmt(sl.tNet) + " s)")
        }
        return WdBt(true, null, null, if (truthy(t, "listo")) "grupo ya preparado" else "Bluetooth lento (MTU 23)")
    }
    // ---- JS: l2BeatsWd(l2Kbps, wdKbps) (:352) ----
    fun l2BeatsWd(l2Kbps: Double, wdKbps: Double): Boolean = l2Kbps > 0 && wdKbps > 0 && l2Kbps >= wdKbps * L2_WD_MARGIN

    // ---- JS: tiempoCamino(c, bytes, h) y _tt (:364-376) ----
    private fun tt(kb: Double, medido: Double, setupS: Double, prior: Double): Double = if (medido > 0) kb / medido else setupS + kb / prior
    fun tiempoCamino(c: String, bytes: Double, h: JSONObject?): Double {
        val kb = (if (bytes.isNaN()) 0.0 else bytes) / 1024; val v = obj(h, "vel"); val ti = obj(h, "tiempo")
        fun setup(k: String, def: Double): Double { val s = num(ti, k); return if (s > 0) s else def }
        if (c == "aware") return tt(kb, num(v, "aware"), setup("awSetupS", AW_SETUP_S), AW_KBPS)
        if (c == "hs") return tt(kb, num(v, "hs"), setup("hsSetupS", HS_SETUP_S), HS_KBPS)
        if (c == "wd") return tt(kb, num(v, "wd"), setup("wdSetupS", WD_SETUP_S), WD_KBPS)
        if (c == "rf") return tt(kb, num(v, "rf"), RF_SETUP_S, RF_KBPS)
        if (c == "ble") return if (truthy(h, "l2")) tt(kb, num(v, "l2"), L2_SETUP_S, L2_KBPS) else kb / (if (num(v, "ble") > 0) Math.min(num(v, "ble"), BT_KBPS_PRIOR) else BT_KBPS_PRIOR)
        if (c in INTERNET) return kb / Math.max(0.1, if (num(ti, "netKbps") > 0) num(ti, "netKbps") else NET_KBPS_PRIOR)
        return Double.POSITIVE_INFINITY
    }
    private fun ganaClaro(tNuevo: Double, tOtro: Double): Boolean = tNuevo * 1.5 < tOtro && tOtro - tNuevo >= 3 // JS: _ganaClaro

    // ---- JS: _mover y _primerInternet (:188-189) ----
    private fun mover(orden: MutableList<String>, c: String, antesDe: String) { orden.removeAt(orden.indexOf(c)); orden.add(orden.indexOf(antesDe), c) }
    private fun primerInternet(orden: List<String>): Int { for (i in orden.indices) if (orden[i] in INTERNET) return i; return -1 }

    // ---- JS: _caminosNuevos(orden, h, est, prestado) (:378) — cambia `orden` en su sitio, devuelve el motivo del último cambio o "" ----
    private fun caminosNuevos(orden: MutableList<String>, h: JSONObject, mio: JSONObject?, suyo: JSONObject?, prestado: Boolean): String {
        var motivo = ""; val bytes = if (num(obj(h, "tiempo"), "bytes") > 0) num(obj(h, "tiempo"), "bytes") else 0.0; val vel = obj(h, "vel")
        for (c in listOf("aware", "hs")) {                                                          // Aware y el punto de acceso contra internet
            val iC = orden.indexOf(c); val iI = primerInternet(orden)
            if (!(iC > iI && iI >= 0 && bytes != 0.0)) continue
            val p3 = reglaP3(mio, suyo, true, true, prestado)
            if (!p3.wd) { motivo = c + ": " + p3.por.joinToString(", ") + ": por internet"; continue }
            if (ganaClaro(tiempoCamino(c, bytes, h), tiempoCamino(orden[iI], bytes, h))) { mover(orden, c, orden[iI]); motivo = c + " llega antes que internet" }
        }
        val iWd = orden.indexOf("wd")                                                               // Aware delante de Wi-Fi Direct
        if (iWd >= 0 && orden.indexOf("aware") > iWd) mover(orden, "aware", "wd")
        val iA = orden.indexOf("aware")
        if (truthy(h, "l2") && iA >= 0 && orden.indexOf("ble") > iA && l2BeatsWd(num(vel, "l2"), num(vel, "aware"))) { mover(orden, "ble", "aware"); motivo = "ble (canal rápido) más rápido que aware" }
        val iR = orden.indexOf("rf")                                                                // RFCOMM delante de los trozos
        if (truthy(h, "l2") && iR >= 0 && orden.indexOf("ble") > iR && !l2BeatsWd(num(vel, "rf"), num(vel, "l2"))) { mover(orden, "ble", "rf"); motivo = "ble (canal rápido) antes que rf" }
        val iH = orden.indexOf("hs"); val bt = orden.filter { it == "rf" || it == "ble" }          // el punto de acceso delante del Bluetooth
        if (iH >= 0 && bytes != 0.0 && bt.isNotEmpty() && orden.indexOf(bt[0]) < iH) {
            val tBt = bt.minOf { tiempoCamino(it, bytes, h) }
            if (ganaClaro(tiempoCamino("hs", bytes, h), tBt)) { mover(orden, "hs", bt[0]); motivo = "hs llega antes que el Bluetooth" }
        }
        return motivo
    }

    // ---- JS: _gratisPrimero(orden, h, tipo, archivo, malo) (:196) — cambia `orden` en su sitio, devuelve el motivo ----
    private fun gratisPrimero(orden: MutableList<String>, h: JSONObject, tipo: String?, archivo: Boolean, malo: JSONObject?): String {
        var motivo = ""; val sinProbarBle = truthy(obj(h, "sinProbar"), "ble")
        if (sinProbarBle && orden.size > 1 && orden.indexOf("ble") >= 0) { orden.removeAt(orden.indexOf("ble")); orden.add("ble"); motivo = "ble sin probar: detrás" }
        if (!truthy(obj(h, "costo"), "net") || tipo == "call" || orden.size < 2) return motivo
        val bleNoConfirma = num(obj(h, "sinAvance"), "ble") > RutaCalendario.sinAckMs(num(h, "p90").let { if (it.isNaN()) 0L else it.toLong() }).toDouble() // sinAckMs(h.p90)
        val bytes = num(obj(h, "tiempo"), "bytes")
        val gratis = orden.filter { it !in PAGO && it != "ble" }
        val bleVale = orden.indexOf("ble") >= 0 && !sinProbarBle && !truthy(malo, "ble") && !bleNoConfirma && (!archivo || (!(bytes > BLE_ARCHIVO_MAX) && gratis.isEmpty()))
        val antes = orden[0]
        // gratis → Bluetooth que vale → internet de pago (en su orden) → Bluetooth que no vale (que llegue) → puente (doble salto ajeno)
        val nuevo = ArrayList<String>(gratis); if (bleVale) nuevo.add("ble")
        orden.forEach { if (it in PAGO && it != "gw") nuevo.add(it) }
        if (!bleVale && orden.indexOf("ble") >= 0) nuevo.add("ble")
        if (orden.indexOf("gw") >= 0) nuevo.add("gw")
        orden.clear(); orden.addAll(nuevo)
        if (orden[0] != antes) motivo = "datos de pago: " + orden[0] + " primero" + (if (bleNoConfirma) " (ble sin ✓ en plazo)" else "")
        return motivo
    }

    // ---- JS: elegir(h, tipo) (:197) ----
    fun elegir(h0: JSONObject?, tipo: String?): JSONObject {
        val h = h0 ?: JSONObject()                                                                  // h = h || {}
        val sin = h.opt("sin") as? String; val malo = obj(h, "malo")
        var orden = ArrayList<String>(); var motivo = ""; var plan: Plan? = null; var wdBt: WdBt? = null
        val estO = obj(h, "est"); val mio = obj(estO, "mio"); val suyo = obj(estO, "suyo")
        val archivo = tipo != "text" && tipo != "call"
        val prestado = truthy(h, "elPrestado") || (suyo?.opt("i") == "p")
        val hay = { c: String -> truthy(h, c) && sin != c && !(h.opt("netArchivo") == false && c in INTERNET) }
        ordenCaminos(tipo).forEach { c -> if (hay(c)) orden.add(c) }
        if (archivo) {
            // 1b: Wi-Fi Direct contra internet (3261) y la regla P3 (batería baja)
            val iWd = orden.indexOf("wd"); val iNet = primerInternet(orden); val ti = obj(h, "tiempo")
            if (iWd > iNet && iNet >= 0 && ti != null) {
                val p3 = reglaP3(mio, suyo, true, true, prestado)
                if (!p3.wd) motivo = "wd: " + p3.por.joinToString(", ") + ": por internet"
                else {
                    plan = wdPlan(num(ti, "bytes"), num(ti, "netKbps"), num(ti, "wdSetupS"))
                    if (plan.use) { mover(orden, "wd", orden[iNet]); motivo = "wd llega antes que internet" }
                }
            }
            // 1b: Wi-Fi Direct contra el Bluetooth para ESTE archivo
            val iWb = orden.indexOf("wd")
            if (obj(h, "wdBt") != null && iWb >= 0 && orden.indexOf("ble") > iWb) {
                wdBt = wdContraBt(obj(h, "wdBt"))
                if (!wdBt.use) { mover(orden, "ble", "wd"); motivo = "wd: " + wdBt.por + ": por Bluetooth" }
            }
            // 1b: el canal rápido del Bluetooth contra Wi-Fi Direct (3289)
            val iW = orden.indexOf("wd"); val vel = obj(h, "vel")
            if (truthy(h, "l2") && iW >= 0 && orden.indexOf("ble") > iW && l2BeatsWd(num(vel, "l2"), num(vel, "wd"))) { mover(orden, "ble", "wd"); motivo = "ble (canal rápido) más rápido que wd" }
            val m1f = caminosNuevos(orden, h, mio, suyo, prestado)
            if (m1f.isNotEmpty()) motivo = m1f
        }
        // 1c: 🔴 3, con él PRESTADO internet al final (no en la llamada)
        if (prestado && tipo != "call") {
            val antes0 = orden.firstOrNull(); val inet = orden.filter { it in INTERNET }
            if (inet.isNotEmpty() && inet.size < orden.size) {
                orden = ArrayList(orden.filter { it !in INTERNET } + inet)
                if (orden[0] != antes0) motivo = "él con internet prestado: internet al final"
            }
        }
        val m1d = gratisPrimero(orden, h, tipo, archivo, malo)
        if (m1d.isNotEmpty()) motivo = m1d
        val btErr = obj(h, "btErr")
        val ed = if (orden.indexOf("ble") >= 0) errorDecide(btErr, (h.opt("bleDesde") as? Number)?.toDouble(), (h.opt("now") as? Number)?.toDouble()) else null
        if (ed == "cambiar" && orden.size > 1) {
            orden.removeAt(orden.indexOf("ble")); orden.add("ble"); motivo = "ble " + btErr!!.optString("causa") + ": cambia"
            val iRf = orden.indexOf("rf"); if (iRf >= 0 && orden.size > 2) { orden.removeAt(iRf); orden.add("rf") } // B.2.10: la misma radio
        } else if (ed == "esperar") motivo = "ble " + btErr!!.optString("causa") + ": espera"
        if (orden.size > 1) {
            // diag 3302: (a) el primero ni MALO ni en prueba; (b) si no hay, el primero que no está MALO MEDIDO; (c) todos MALO medido → el de siempre
            val prueba = obj(h, "prueba"); var iA = -1; var iB = -1
            for (i in orden.indices) {
                if (truthy(malo, orden[i])) continue
                if (iB < 0) iB = i
                if (!truthy(prueba, orden[i])) { iA = i; break }
            }
            val iSel = if (iA >= 0) iA else iB
            if (iSel > 0) { val c = orden.removeAt(iSel); motivo = orden[0] + " MALO: sale por " + c; orden.add(0, c) }
            else if (iSel < 0) motivo = "todos MALO: el de siempre"
        }
        var carril = orden.firstOrNull() ?: (if (truthy(h, "jump")) "jump" else if (truthy(h, "buzon")) "buzon" else "PAUSADO")
        // 1c: sin otro directo que ese internet de doble salto, Jump por un salto local antes
        if (prestado && truthy(h, "jumpBt") && orden.firstOrNull() in INTERNET) { carril = "jump"; motivo = "él con internet prestado: Jump local antes que internet" }
        // la situación S1–S9 con los nombres de la tabla del contrato
        val gwF = if (h.has("yoPrestado")) truthy(h, "yoPrestado") else truthy(h, "gw"); val inetYa = truthy(h, "net") || truthy(h, "gw")
        val sit = situacion(
            lan = truthy(h, "lan"), cerca = if (h.has("cerca")) truthy(h, "cerca") else truthy(h, "ble"),
            elNet = if (h.has("elNet")) truthy(h, "elNet") else inetYa, yoNet = if (h.has("yoNet")) truthy(h, "yoNet") else (truthy(h, "net") && !gwF),
            gw = gwF, buzon = if (h.has("buzon")) truthy(h, "buzon") else inetYa, jump = truthy(h, "jump"))
        val out = JSONObject().put("sit", sit).put("orden", JSONArray(orden)).put("carril", carril).put("motivo", motivo)
        if (plan != null) out.put("plan", plan.toJson())
        if (wdBt != null) out.put("wdBt", wdBt.toJson())
        return out
    }
}
