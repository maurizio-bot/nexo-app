package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/**
 * F-165/F-166, pieza 5: cuánto puede buscar esta persona. 50 personas distintas al día (repetir no gasta), 3 segundos entre una y otra, UNA pregunta por
 * persona y día, y 20 respuestas comprobadas por búsqueda. La cuenta y crear la pregunta van en la misma llamada: sin apuntarla no hay pregunta.
 * Sin disco ni reloj: [lee] y [guarda] (true = quedó escrito); la hora, en [BuscaHora], y ms = GwRecipHome.ahora.
 */
class BuscaPide(lee: () -> String, guarda: (String) -> Boolean) {
    private val disco = BuscaDisco(lee, guarda)
    /** [rid]: la de la pregunta (NUEVA o YA). [faltaMs]: solo con PRONTO. */
    class Sale(val como: String, val rid: ByteArray? = null, val faltaMs: Long = 0)
    private class Una(val rid: String, val quien: String, val dia: String, var at: Long, var n: Int, var cancelada: Boolean, val vistas: LinkedHashSet<String>)

    private class Hoja(texto: String, ms: Long) {
        var d = BuscaDia(null); var ult = 0L; val gente = LinkedHashMap<String, Long>(); val l = ArrayList<Una>()
        init {
            try {
                val j = JSONObject(texto.ifEmpty { "{}" }); d = BuscaDia(j.optJSONObject("d")); ult = j.optLong("u")
                j.optJSONArray("g")?.let { g -> for (i in 0 until g.length()) g.getJSONArray(i).let { gente[it.getString(0)] = it.getLong(1) } }
                j.optJSONArray("q")?.let { q -> for (i in 0 until q.length()) q.getJSONArray(i).let { l.add(Una(it.getString(0), it.getString(1), it.getString(2), it.getLong(3), it.getInt(4), it.getInt(5) == 1, it.getJSONArray(6).let { v -> (0 until v.length()).mapTo(LinkedHashSet()) { n -> v.getString(n) } })) } }
            } catch (_: Exception) { d = BuscaDia(null); ult = 0L; gente.clear(); l.clear() } // roto: se empieza de cero; quien pueda romperlo también puede borrarlo
            l.forEach { it.at = minOf(it.at, ms) } // la hora estaba adelantada y se corrigió
            val hoy = utc(ms); l.removeAll { ms - it.at >= VIVE_MS || (it.cancelada && it.dia < hoy) }
        }
        fun texto(): String = JSONObject().put("d", d.json()).put("u", ult).put("g", JSONArray().also { g -> gente.forEach { (k, v) -> g.put(JSONArray().put(k).put(v)) } }).put("q", JSONArray().also { q -> l.forEach { q.put(JSONArray().put(it.rid).put(it.quien).put(it.dia).put(it.at).put(it.n).put(if (it.cancelada) 1 else 0).put(JSONArray(it.vistas))) } }).toString()
    }

    /**
     * Una búsqueda. Nunca desde el hilo principal: [crea] tarda y va con el candado cogido. [base]: la del mes (dice quién es, sin guardarla). [rid]: 16 bytes al azar, por si es nueva. [crea]: hace las llaves y el
     * comprobante y los deja en disco; false = no pudo, y no cuenta.
     */
    fun busca(clase: String, base: ByteArray, t: BuscaHora, rid: ByteArray, crea: (ByteArray) -> Boolean): Sale = synchronized(CANDADO) {
        require(rid.size == 16)
        val ms = t.ms; val h = Hoja(disco.lee(), ms); val dia = utc(ms); val quien = Secp256k1.hex(Secp256k1.sha256(BuscaFormato.lv("nexo-bp-1", clase, base))).substring(0, 32)
        h.l.firstOrNull { it.quien == quien && it.dia == dia }?.let {
            if (it.cancelada) { it.cancelada = false; if (!disco.guarda(h.texto())) return Sale(NO_PUDO) }
            return Sale(YA, Secp256k1.unhex(it.rid))
        }
        val apunta = h.d.mira(t); val desde = h.d.desde; h.gente.values.removeAll { it < h.d.viejas }
        if ((h.gente[quien] ?: -1) < desde && h.gente.values.count { it >= desde } >= PERSONAS_DIA) { if (apunta) disco.guarda(h.texto()); return Sale(MANANA) }
        if (ms - h.ult in 0 until ENTRE_MS) return Sale(PRONTO, faltaMs = ENTRE_MS - (ms - h.ult))
        if (!crea(rid)) return Sale(NO_PUDO)
        h.gente[quien] = h.d.total; h.ult = ms; h.l.add(Una(Secp256k1.hex(rid), quien, dia, ms, 0, false, LinkedHashSet()))
        if (disco.guarda(h.texto())) Sale(NUEVA, rid) else Sale(NO_PUDO)
    }
    /** Deja de buscar. La pregunta se guarda hasta acabar su día: si vuelve a buscar a esa persona sale la misma, y no le llegan dos. */
    fun cancela(rid: ByteArray, ms: Long): Boolean = synchronized(CANDADO) { val h = Hoja(disco.lee(), ms); val x = h.una(rid) ?: return true; x.cancelada = true; disco.guarda(h.texto()) }
    /** Las que se publican hoy. PORQUÉ menos que las que se escuchan: una pregunta de más de 7 días ya no la abre nadie. */
    fun publicables(ms: Long): List<ByteArray> = synchronized(CANDADO) { Hoja(disco.lee(), ms).l.filter { !it.cancelada && ms - it.at < PUBLICA_MS }.map { Secp256k1.unhex(it.rid) } }
    /** Las que se escuchan. */
    fun abiertas(ms: Long): List<ByteArray> = synchronized(CANDADO) { Hoja(disco.lee(), ms).l.filter { !it.cancelada }.map { Secp256k1.unhex(it.rid) } }
    /** Las que aún necesitan sus llaves: las de las demás se tiran. */
    fun guardadas(ms: Long): List<ByteArray> = synchronized(CANDADO) { Hoja(disco.lee(), ms).l.map { Secp256k1.unhex(it.rid) } }
    /** El `tope` de GwPrueba.comprueba al mirar una respuesta: ¿queda para esa búsqueda? Y lo gasta. PORQUÉ ahí y no antes: quien sepa el correo puede cerrar respuestas
     *  falsas para esa búsqueda, y con 20 taparía la buena. La misma otra vez ([contenido] igual) no gasta: puede llegar por varios relés y repetida. */
    fun comprueba(rid: ByteArray, contenido: String, ms: Long): Boolean = synchronized(CANDADO) {
        val h = Hoja(disco.lee(), ms); val x = h.una(rid) ?: return false
        val c = Secp256k1.hex(Secp256k1.sha256(contenido.toByteArray())).substring(0, 32)
        if (x.cancelada) return false; if (c in x.vistas) return true; if (x.n >= RESPUESTAS) return false
        x.n++; x.vistas.add(c); disco.guarda(h.texto())
    }
    private fun Hoja.una(rid: ByteArray): Una? { val k = Secp256k1.hex(rid); return l.firstOrNull { it.rid == k } }

    companion object {
        const val NUEVA = "nueva"; const val YA = "ya"; const val PRONTO = "pronto"; const val MANANA = "mañana"; const val NO_PUDO = "no pudo"
        const val PERSONAS_DIA = 50; const val ENTRE_MS = 3000L; const val RESPUESTAS = 20
        const val VIVE_MS = 16 * 86_400_000L; const val PUBLICA_MS = 7 * 86_400_000L
        private val CANDADO = Any()
        internal fun utc(ms: Long): String = LocalDate.ofEpochDay(Math.floorDiv(ms, 86_400_000L)).toString()
    }
}
