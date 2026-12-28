package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-85 paso 1 y F-88 (dueño 23-12): MEDIR antes de cambiar nada; ninguna decisión depende de esto. La parte nativa de src/net/net_medida.js (allí
 * está el formato y ahí se lee): cada conexión de la escucha con un relé, cada tanda de identificaciones, cada «too many auth» y cada cambio de
 * red con lo que Android dice de ella (velocidad, señal, internet) antes y durante 2 min después. Una por proceso; se guarda para el día.
 */
object MedidaRed {
    private const val GUARDA_S = 48 * 3600L; private const val MAX = 800; private const val MAX_R = 60; private const val RED_S = 15L
    const val CADA_MS = 15_000L; const val DURANTE_MS = 120_000L; private const val ANTES = 8; private const val ANTES_CADA_S = 10L
    @Volatile var ahora: () -> Long = { System.currentTimeMillis() }
    /** Dónde se guarda (NetBgHome); null = solo en memoria. */
    @Volatile var guarda: ((String) -> Unit)? = null

    private class Viva(val h: Int, val t: Long, val por: String, val vida: () -> Long) { var auth = false }
    private val hs = ArrayList<String>(); private val c = ArrayList<JSONArray>(); private val a = ArrayList<JSONArray>(); private val l = ArrayList<JSONArray>(); private val r = ArrayList<JSONArray>()
    private val vivas = LinkedHashMap<String, Viva>(); private val cerro = HashMap<String, Pair<Long, String>>(); private var redAt = 0L
    private fun s() = ahora() / 1000
    private fun rele(url: String): Int { val h = nombreDe(url); val i = hs.indexOf(h); return if (i >= 0) i else { hs.add(h); hs.size - 1 } }
    /** Solo el nombre: ni usuario ni clave ni parámetros, aunque el relé se haya puesto con ellos. */
    fun nombreDe(url: String) = url.substringAfter("://").split('/', '?', '#')[0].substringAfterLast('@').take(80)
    private fun fila(vararg x: Any) = JSONArray().also { j -> x.forEach { j.put(it) } }

    /** Arranca la escucha: la app se la pasa (o no hay app): lo que se abra ahora es por eso. */
    @Synchronized fun inicio() { cerro.clear(); vivas.clear() }
    @Synchronized fun abre(url: String, porque: String = "", vida: () -> Long) {
        val x = cerro[url]
        val por = when { porque.isNotEmpty() -> porque; x == null -> "nativo"; x.second == "red" || redAt >= x.first - RED_S -> "red"; else -> "caida" }
        vivas[url] = Viva(rele(url), s(), por, vida)
    }
    /** Se cortó (si estaba abierta). por: rele, red, app, datos, fuera. */
    @Synchronized fun cierra(url: String, por: String) {
        val v = vivas.remove(url) ?: return; val t = s()
        val p = if (por == "rele" && t - redAt <= RED_S) "red" else por
        cerro[url] = Pair(t, p)
        c.add(fila(v.h, v.t, t, senal(v, t), v.por, p))
    }
    private fun senal(v: Viva, t: Long) = (v.vida() / 1000).coerceIn(v.t, maxOf(v.t, t))
    @Synchronized fun auth(url: String, n: Int, lote: Boolean = false) { if (n <= 0) return; val v = vivas[url]; a.add(fila(rele(url), s(), n, if (v != null && !v.auth) v.por else if (v == null) "nativo" else if (lote) "lotes" else "etiquetas")); v?.auth = true }
    @Synchronized fun limite(url: String) { l.add(fila(rele(url), s())) }
    private var escrito = ""; private var escritoAt = 0L
    /** Cada minuto de escucha y tras cada cambio de red: solo escribe si hay algo nuevo, o cada 5 min para la última señal de las abiertas. */
    fun latido() { try {
        val g = guarda ?: return
        val x = synchronized(this) { val k = "${c.size}:${c.lastOrNull()}|${a.size}:${a.lastOrNull()}|${l.size}|${r.size}:${r.lastOrNull()}|${vivas.values.map { it.t }}"; if (k == escrito && s() - escritoAt < 300) return; escrito = k; escritoAt = s(); texto() }
        g(x)
    } catch (e: Throwable) { } }
    /** Se para la escucha (la app vuelve, en el hilo principal): se escribe aparte. */
    fun alParar() { if (guarda != null) Thread({ latido() }, "nexo-medida").apply { isDaemon = true }.start() }

    // ===== F-88: la red del teléfono =====
    /** Lo que Android dice de la red en uso: kbps de bajada, enlace Wi-Fi en Mbps y señal en dBm (-1 y 0 = no lo da). */
    class Lectura(val red: String, val tipo: String, val kbps: Int, val enlace: Int, val dbm: Int, val valida: Boolean)
    interface Telefono { fun lee(): Lectura?; fun luego(ms: Long, f: () -> Unit) }
    private var red = ""; private var tipo = ""; private var desde = 0L; private var vuelta = 0
    private val antes = ArrayDeque<Pair<Long, String>>(); private var tras: JSONArray? = null
    private fun texto(x: Lectura) = "${x.kbps}:${x.enlace}:${x.dbm}:${if (x.valida) "sí" else "no"}"

    /** ¿Vale la pena leer la señal ya? Android avisa con cada cambio de señal; con la misma red basta una lectura cada 10 s. */
    @Synchronized fun toca(id: String, tp: String) = id != red || tp != tipo || antes.isEmpty() || s() - antes.last().first >= ANTES_CADA_S
    /** Cada aviso de Android sobre la red en uso (x null = sin red). Las lecturas de antes de un cambio salen de estos avisos: no cuestan nada. */
    fun aviso(x: Lectura?, tel: Telefono) {
        val v = synchronized(this) {
            val t = s(); val n = x?.red ?: ""; val tp = x?.tipo ?: "none"
            if (n == red && tp == tipo) {
                if (x != null && (antes.isEmpty() || t - antes.last().first >= ANTES_CADA_S)) { antes.addLast(Pair(t, texto(x))); if (antes.size > ANTES) antes.removeFirst() }
                return
            }
            val primera = tipo.isEmpty()
            if (!primera) {
                redAt = t; c.asReversed().takeWhile { t - it.getLong(2) <= RED_S }.forEach { if (it.getString(5) == "rele") it.put(5, "red") } // la caída se notó antes que el aviso
                tras = fila(t, nombre(tipo), nombre(tp), t - desde, antes.joinToString(" ") { "${it.first - t}:${it.second}" }, "").also { r.add(it) }
            }
            red = n; tipo = tp; desde = t; antes.clear()
            if (x != null) antes.addLast(Pair(t, texto(x)))
            if (primera || x == null) { vuelta++; return }
            ++vuelta
        }
        mide(v, 0L, tel)
    }
    private fun mide(v: Int, ms: Long, tel: Telefono) {
        val x = try { tel.lee() } catch (e: Throwable) { null }
        synchronized(this) { if (v != vuelta) return; val f = tras ?: return; if (x != null && x.red == red) f.put(5, (f.getString(5) + " ${s() - f.getLong(0)}:${texto(x)}").trim()) }
        if (ms < DURANTE_MS) tel.luego(CADA_MS) { mide(v, ms + CADA_MS, tel) } else latido()
    }
    private fun nombre(t: String) = when (t) { "wifi" -> "Wi-Fi"; "cell" -> "datos"; "none" -> "sin red"; "eth" -> "cable"; "vpn" -> "VPN"; else -> t }

    @Synchronized fun texto(): String {
        val piso = s() - GUARDA_S
        fun poda(x: ArrayList<JSONArray>, i: Int, max: Int) { x.removeAll { it.getLong(i) < piso }; while (x.size > max) x.removeAt(0) }
        poda(c, 2, MAX); poda(a, 1, MAX); poda(l, 1, MAX); poda(r, 0, MAX_R)
        val t = s()
        return JSONObject().put("h", JSONArray(hs)).put("c", JSONArray(c)).put("a", JSONArray(a)).put("l", JSONArray(l)).put("r", JSONArray(r))
            .put("k", JSONArray(vivas.values.map { fila(it.h, it.t, senal(it, t), it.por) })).toString()
    }
    /** Lo del proceso anterior; lo que seguía abierto se cortó al morir (hasta donde se sabe, su última señal). */
    @Synchronized fun carga(txt: String?) {
        if (txt.isNullOrBlank() || hs.isNotEmpty()) return
        try {
            val o = JSONObject(txt); val h = o.getJSONArray("h"); for (i in 0 until h.length()) hs.add(h.getString(i))
            fun lee(k: String, a: ArrayList<JSONArray>) { val j = o.optJSONArray(k) ?: return; for (i in 0 until j.length()) a.add(j.getJSONArray(i)) }
            lee("c", c); lee("a", a); lee("l", l); lee("r", r)
            val k = o.optJSONArray("k") ?: return
            for (i in 0 until k.length()) { val x = k.getJSONArray(i); c.add(fila(x.getInt(0), x.getLong(1), x.getLong(2), x.getLong(2), x.getString(3), "proceso")) }
        } catch (e: Throwable) { limpia() }
    }
    @Synchronized internal fun limpia() { hs.clear(); c.clear(); a.clear(); l.clear(); r.clear(); vivas.clear(); cerro.clear(); redAt = 0; escrito = ""; escritoAt = 0; red = ""; tipo = ""; desde = 0; vuelta++; antes.clear(); tras = null }
}
