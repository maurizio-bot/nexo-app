package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/**
 * F-165/F-166, pieza 5: cuánto puede buscar esta persona. 50 personas distintas al día (repetir no gasta), 3 segundos entre una y otra, UNA pregunta por
 * persona y día, y 20 respuestas comprobadas por búsqueda. La cuenta y crear la pregunta van en la misma llamada: sin apuntarla no hay pregunta.
 * Lo caducado se esconde y tarda en borrarse (BuscaDia.cuenta). Sin disco ni reloj: [lee] y [guarda] (true = quedó escrito); la hora, en [BuscaHora].
 */
class BuscaPide(lee: () -> String, guarda: (String) -> Boolean) {
    private val disco = BuscaDisco(lee, guarda)
    /** [rid]: la de la pregunta (NUEVA o YA). [faltaMs]: solo con PRONTO. */
    class Sale(val como: String, val rid: ByteArray? = null, val faltaMs: Long = 0)
    private class Una(val rid: String, val quien: String, val dia: String, val edad: BuscaEdad, var n: Int, var cancelada: Boolean, val vistas: LinkedHashSet<String>)

    private class Hoja(texto: String, t: BuscaHora) {
        var d = BuscaDia(null); var ult = 0L; val gente = LinkedHashMap<String, Long>(); val l = ArrayList<Una>()
        init {
            try {
                val j = JSONObject(texto.ifEmpty { "{}" }); d = BuscaDia(j.optJSONObject("d")); d.pasa(t); ult = j.optLong("u")
                j.optJSONArray("g")?.let { g -> for (i in 0 until g.length()) g.getJSONArray(i).let { gente[it.getString(0)] = it.getLong(1) } }
                j.optJSONArray("q")?.let { q -> for (i in 0 until q.length()) q.getJSONArray(i).let { l.add(Una(it.getString(0), it.getString(1), it.getString(2), BuscaEdad(it.getLong(3), it.getLong(4)), it.getInt(5), it.getInt(6) == 1, it.getJSONArray(7).let { v -> (0 until v.length()).mapTo(LinkedHashSet()) { n -> v.getString(n) } })) } }
            } catch (_: Exception) { d = BuscaDia(null); d.pasa(t); ult = 0L; gente.clear(); l.clear() } // roto: se empieza de cero; quien pueda romperlo también puede borrarlo
            val hoy = utc(t.ms); l.removeAll { !d.cuenta(it.edad, t.ms - it.edad.at >= VIVE_MS || (it.cancelada && it.dia < hoy), t.ms) }
        }
        fun texto(): String = JSONObject().put("d", d.json()).put("u", ult).put("g", JSONArray().also { g -> gente.forEach { (k, v) -> g.put(JSONArray().put(k).put(v)) } }).put("q", JSONArray().also { q -> l.forEach { q.put(JSONArray().put(it.rid).put(it.quien).put(it.dia).put(it.edad.at).put(it.edad.raro).put(it.n).put(if (it.cancelada) 1 else 0).put(JSONArray(it.vistas))) } }).toString()
    }

    /**
     * Una búsqueda. Nunca desde el hilo principal: [crea] tarda y va con el candado cogido. [base]: la del mes (dice quién es, sin guardarla). [rid]: 16 bytes al azar, por si es nueva. [crea]: hace las llaves y el
     * comprobante y los deja en disco; false = no pudo, y no cuenta.
     */
    fun busca(clase: String, base: ByteArray, t: BuscaHora, rid: ByteArray, crea: (ByteArray) -> Boolean): Sale = synchronized(CANDADO) {
        require(rid.size == 16)
        val ms = t.ms; val h = hoja(t); val dia = utc(ms); val quien = Secp256k1.hex(Secp256k1.sha256(BuscaFormato.lv("nexo-bp-1", clase, base))).substring(0, 32)
        h.l.firstOrNull { it.edad.viva && it.quien == quien && it.dia == dia }?.let {
            if (it.cancelada) { it.cancelada = false; if (!disco.guarda(h.texto())) return Sale(NO_PUDO) }
            return Sale(YA, Secp256k1.unhex(it.rid))
        }
        val apunta = h.d.mira(t); val desde = h.d.desde; h.gente.values.removeAll { it < h.d.viejas }
        if ((h.gente[quien] ?: -1) < desde && h.gente.values.count { it >= desde } >= PERSONAS_DIA) { if (apunta) disco.guarda(h.texto()); return Sale(MANANA) }
        if (ms - h.ult in 0 until ENTRE_MS) return Sale(PRONTO, faltaMs = ENTRE_MS - (ms - h.ult))
        if (!crea(rid)) { h.ult = ms; try { disco.guarda(h.texto()) } catch (_: Exception) {}; return Sale(NO_PUDO) } // cada intento hace otra llave del chip: también espera
        h.gente[quien] = h.d.total; h.ult = ms; h.l.add(Una(Secp256k1.hex(rid), quien, dia, BuscaEdad(ms), 0, false, LinkedHashSet()))
        if (disco.guarda(h.texto())) Sale(NUEVA, rid) else Sale(NO_PUDO)
    }
    /** Cancelada, pero si se vuelve a buscar hoy es la misma: lo que le llegue ahora aún puede valer. */
    fun cancelada(rid: ByteArray, t: BuscaHora): Boolean = synchronized(CANDADO) { hoja(t).una(rid)?.let { it.cancelada && it.edad.viva } ?: false }
    /** Deja de buscar. La pregunta se guarda hasta acabar su día: si vuelve a buscar a esa persona sale la misma, y no le llegan dos. */
    fun cancela(rid: ByteArray, t: BuscaHora): Boolean = synchronized(CANDADO) { val h = hoja(t); val x = h.una(rid) ?: return true; x.cancelada = true; disco.guarda(h.texto()) }
    /** Fuera del todo: sus llaves están dañadas y esa búsqueda ya no puede abrir nada. La persona sigue contada. */
    fun quita(rid: ByteArray, t: BuscaHora): Boolean = synchronized(CANDADO) { val h = hoja(t); val x = h.una(rid) ?: return true; h.l.remove(x); disco.guarda(h.texto()) }
    /** Las que se publican hoy. PORQUÉ menos que las que se escuchan: una pregunta de más de 3 días ya no la abre nadie. */
    fun publicables(t: BuscaHora): List<ByteArray> = synchronized(CANDADO) { hoja(t).l.filter { !it.cancelada && t.ms - it.edad.at < PUBLICA_MS }.map { Secp256k1.unhex(it.rid) } }
    /** Las que se escuchan. */
    fun abiertas(t: BuscaHora): List<ByteArray> = synchronized(CANDADO) { hoja(t).l.filter { !it.cancelada && it.edad.viva }.map { Secp256k1.unhex(it.rid) } }
    /** Las que aún necesitan sus llaves, también lo escondido: las de las demás se tiran. */
    fun guardadas(t: BuscaHora): List<ByteArray> = synchronized(CANDADO) { hoja(t).l.map { Secp256k1.unhex(it.rid) } }
    /** Lo mismo, y [f] con el candado cogido: mientras tanto no se crea ninguna. */
    fun conGuardadas(t: BuscaHora, f: (List<ByteArray>) -> Unit) = synchronized(CANDADO) { f(guardadas(t)) }
    /** El `tope` de GwPrueba.comprueba al mirar una respuesta: ¿queda para esa búsqueda? Y lo gasta. PORQUÉ ahí y no antes: quien sepa el correo puede cerrar respuestas
     *  falsas para esa búsqueda, y con 20 taparía la buena. La misma otra vez ([contenido] igual) no gasta: puede llegar por varios relés y repetida. [sinApuntar]: no fue el tope, es que ahora no se pudo escribir. */
    fun comprueba(rid: ByteArray, contenido: String, t: BuscaHora, sinApuntar: () -> Unit = {}): Boolean = synchronized(CANDADO) {
        val h = hoja(t); val x = h.una(rid) ?: return false
        val c = Secp256k1.hex(Secp256k1.sha256(contenido.toByteArray())).substring(0, 32)
        if (x.cancelada || !x.edad.viva) return false; if (c in x.vistas) return true; if (x.n >= RESPUESTAS) return false
        x.n++; x.vistas.add(c); disco.guarda(h.texto()).also { if (!it) sinApuntar() }
    }
    private fun hoja(t: BuscaHora) = Hoja(disco.lee(), t).also { if (it.d.apunta) disco.guarda(it.texto()) }
    private fun Hoja.una(rid: ByteArray): Una? { val k = Secp256k1.hex(rid); return l.firstOrNull { it.rid == k } }

    companion object {
        const val NUEVA = "nueva"; const val YA = "ya"; const val PRONTO = "pronto"; const val MANANA = "mañana"; const val NO_PUDO = "no pudo"; const val OTRO_MES = "otro mes"
        const val PERSONAS_DIA = 50; const val ENTRE_MS = 3000L; const val RESPUESTAS = 20
        /** 3 días la pregunta, 5 la cola de quien contesta y 3 la respuesta. */
        const val VIVE_MS = 11 * 86_400_000L; const val PUBLICA_MS = 3 * 86_400_000L
        private val CANDADO = Any()
        internal fun utc(ms: Long): String = LocalDate.ofEpochDay(Math.floorDiv(ms, 86_400_000L)).toString()
    }
}
