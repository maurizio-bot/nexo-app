package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/**
 * F-165/F-166, pieza 5: cuánto puede buscar esta persona. 50 personas distintas al día (repetir no gasta), 3 segundos entre una y otra, UNA pregunta por
 * persona y día, y 20 respuestas comprobadas por búsqueda. La cuenta y crear la pregunta van en la misma llamada: sin apuntarla no hay pregunta.
 * Sin disco ni reloj: [lee] y [guarda] (true = quedó escrito); hoy = GwRecipHome.hoy y ms = GwRecipHome.ahora, que no se mueven cambiando la fecha.
 */
class BuscaPide(private val lee: () -> String, private val guarda: (String) -> Boolean) {
    /** [rid]: la de la pregunta (NUEVA o YA). [faltaMs]: solo con PRONTO. */
    class Sale(val como: String, val rid: ByteArray? = null, val faltaMs: Long = 0)
    private class Una(val rid: String, val quien: String, val dia: String, var at: Long, var n: Int, var cancelada: Boolean)

    private class Hoja(texto: String, ms: Long) {
        var d = 0; var ult = 0L; val gente = LinkedHashSet<String>(); val l = ArrayList<Una>()
        init {
            try {
                val j = JSONObject(texto.ifEmpty { "{}" }); d = j.optInt("d"); ult = j.optLong("u")
                j.optJSONArray("g")?.let { g -> for (i in 0 until g.length()) gente.add(g.getString(i)) }
                j.optJSONArray("q")?.let { q -> for (i in 0 until q.length()) q.getJSONArray(i).let { l.add(Una(it.getString(0), it.getString(1), it.getString(2), it.getLong(3), it.getInt(4), it.getInt(5) == 1)) } }
            } catch (_: Exception) { d = 0; ult = 0L; gente.clear(); l.clear() } // roto: se empieza de cero; quien pueda romperlo también puede borrarlo
            l.forEach { it.at = minOf(it.at, ms) } // la hora estaba adelantada y se corrigió
            val hoy = utc(ms); l.removeAll { ms - it.at >= VIVE_MS || (it.cancelada && it.dia != hoy) }
        }
        fun texto(): String = JSONObject().put("d", d).put("u", ult).put("g", JSONArray(gente)).put("q", JSONArray().also { q -> l.forEach { q.put(JSONArray().put(it.rid).put(it.quien).put(it.dia).put(it.at).put(it.n).put(if (it.cancelada) 1 else 0)) } }).toString()
    }

    /**
     * Una búsqueda. [base]: la del mes (dice quién es, sin guardarla). [rid]: 16 bytes al azar, por si es nueva. [crea]: hace las llaves y el
     * comprobante y los deja en disco; false = no pudo, y no cuenta.
     */
    fun busca(clase: String, base: ByteArray, hoy: Int, ms: Long, rid: ByteArray, crea: (ByteArray) -> Boolean): Sale = synchronized(CANDADO) {
        require(rid.size == 16)
        val h = Hoja(lee(), ms); val dia = utc(ms); val quien = Secp256k1.hex(Secp256k1.sha256(BuscaFormato.lv("nexo-bp-1", clase, base))).substring(0, 32)
        h.l.firstOrNull { it.quien == quien && it.dia == dia }?.let {
            if (it.cancelada) { it.cancelada = false; if (!guarda(h.texto())) return Sale(NO_PUDO) }
            return Sale(YA, Secp256k1.unhex(it.rid))
        }
        if (otroDia(h.d, hoy)) { h.d = hoy; h.gente.clear() }
        if (quien !in h.gente && h.gente.size >= PERSONAS_DIA) return Sale(MANANA)
        if (ms - h.ult in 0 until ENTRE_MS) return Sale(PRONTO, faltaMs = ENTRE_MS - (ms - h.ult))
        if (!crea(rid)) return Sale(NO_PUDO)
        h.gente.add(quien); h.ult = ms; h.l.add(Una(Secp256k1.hex(rid), quien, dia, ms, 0, false))
        if (guarda(h.texto())) Sale(NUEVA, rid) else Sale(NO_PUDO)
    }
    /** Deja de buscar. La pregunta se guarda hasta acabar su día: si vuelve a buscar a esa persona sale la misma, y no le llegan dos. */
    fun cancela(rid: ByteArray, ms: Long): Boolean = synchronized(CANDADO) { val h = Hoja(lee(), ms); val x = h.una(rid) ?: return true; x.cancelada = true; guarda(h.texto()) }
    /** Las que se siguen publicando y escuchando. */
    fun abiertas(ms: Long): List<ByteArray> = synchronized(CANDADO) { Hoja(lee(), ms).l.filter { !it.cancelada }.map { Secp256k1.unhex(it.rid) } }
    /** Las que aún necesitan sus llaves: las de las demás se tiran. */
    fun guardadas(ms: Long): List<ByteArray> = synchronized(CANDADO) { Hoja(lee(), ms).l.map { Secp256k1.unhex(it.rid) } }
    /** Antes de comprobar los certificados de una respuesta: ¿queda para esa búsqueda? Y lo gasta. */
    fun comprueba(rid: ByteArray, ms: Long): Boolean = synchronized(CANDADO) {
        val h = Hoja(lee(), ms); val x = h.una(rid) ?: return false
        if (x.cancelada || x.n >= RESPUESTAS) return false
        x.n++; guarda(h.texto())
    }
    private fun Hoja.una(rid: ByteArray): Una? { val k = Secp256k1.hex(rid); return l.firstOrNull { it.rid == k } }

    companion object {
        const val NUEVA = "nueva"; const val YA = "ya"; const val PRONTO = "pronto"; const val MANANA = "mañana"; const val NO_PUDO = "no pudo"
        const val PERSONAS_DIA = 50; const val ENTRE_MS = 3000L; const val RESPUESTAS = 20
        const val VIVE_MS = 16 * 86_400_000L
        private val CANDADO = Any()
        internal fun utc(ms: Long): String = LocalDate.ofEpochDay(Math.floorDiv(ms, 86_400_000L)).toString()
        /** ¿Empieza otra cuenta? Uno o dos días atrás es cambiar de zona, no otro día; más, una fecha que estaba adelantada y se corrigió. */
        internal fun otroDia(d: Int, hoy: Int): Boolean = hoy > d || d - hoy > 2
    }
}
