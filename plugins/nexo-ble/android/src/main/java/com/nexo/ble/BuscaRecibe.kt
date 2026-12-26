package com.nexo.ble

/**
 * F-165/F-166, pieza 5: lo que hace el teléfono buscado con una pregunta, en orden, y la respuesta. Lo que no vale se tira en silencio; lo que aún no se
 * puede comprobar espera en disco. Sin Android: lo del teléfono entra por [Telefono]. De una en una: quien llama usa un solo hilo.
 */
class BuscaRecibe(private val cuenta: BuscaContesta, private val tel: Telefono) {
    /** Lo que se enseña. [fotos]: la misma, de mejor a peor; la última puede ser vacía. [cm] y [nm]: a medias; lo apagado, "". */
    class Ficha(val nombre: String, val fotos: List<ByteArray>, val cm: String, val nm: String)
    interface Telefono {
        /** La del mes de [dia], o null si no se tiene (o está apagado). */
        fun base(clase: String, dia: String): ByteArray?
        /** Las llaves de fábrica retiradas; null = la lista tiene más de 7 días. */
        fun retiradas(): Set<String>?
        /** GwPrueba.comprueba, con [tope]. */
        fun comprueba(cert: List<ByteArray>, reto: ByteArray, retiradas: Set<String>, tope: () -> Boolean): String
        fun guarda(id: String, contenido: String): Boolean
        fun lee(id: String): String?
        fun tira(id: String)
        /** Los nombres de lo guardado con [guarda]. */
        fun cajon(): List<String>
        /** null = apagó que lo encuentren por esa clase. */
        fun ficha(clase: String): Ficha?
        /** Los certificados del chip para ese reto; null = no pudo. */
        fun certifica(reto: ByteArray): List<ByteArray>?
        fun secreto(): ByteArray
        fun azar(n: Int): ByteArray
        /** true = algún relé la aceptó. */
        fun publica(buzon: ByteArray, contenido: String): Boolean
    }

    /** Llegó una pregunta a la etiqueta de ese día. */
    fun llega(contenido: String, clase: String, dia: String, ms: Long): String {
        val como = mira(contenido, clase, dia, ms); if (como != ESPERA) return como
        val id = Secp256k1.hex(Secp256k1.sha256(contenido.toByteArray()))
        if (cuenta.esperan(ms).any { it.id == id }) return ESPERA
        if (tel.guarda(id, contenido) && cuenta.espera(BuscaContesta.Espera(id, clase, dia), ms)) return ESPERA
        tel.tira(id); return FUERA // no cabe: volverá a llegar
    }

    private fun mira(contenido: String, clase: String, dia: String, ms: Long): String {
        val base = tel.base(clase, dia) ?: return FUERA
        val p = BuscaFormato.abrePregunta(contenido, BuscaFormato.llave(clase, base), BuscaFormato.etiqueta(clase, base, dia).second, dia, ms) ?: return FUERA
        if (cuenta.vista(p.rid, ms)) return FUERA
        val retiradas = tel.retiradas() ?: return ESPERA
        when (tel.comprueba(p.cert, p.reto, retiradas) { cuenta.tope(ms) }) { "" -> {}; GwPrueba.ESPERA -> return ESPERA; else -> return FUERA }
        return if (cuenta.apunta(BuscaContesta.Pendiente(p.rid, clase, dia, BuscaFormato.etiqueta(clase, base, dia).second, p.pkR, p.buzR), ms)) PENDIENTE else FUERA
    }

    /** Las que esperaban: cada hora, y al bajar la lista de retiradas. Se quitan de la espera después de mirarlas: si el proceso muere, siguen ahí. */
    fun repasa(ms: Long) {
        for (e in cuenta.esperan(ms)) {
            val c = tel.lee(e.id)
            if (c != null && mira(c, e.clase, e.dia, ms) == ESPERA) break
            cuenta.saca(e.id, ms); tel.tira(e.id)
        }
        val quedan = cuenta.esperan(ms).map { it.id }.toSet(); tel.cajon().filter { it !in quedan }.forEach { tel.tira(it) }
    }

    /** Contesta las que tocan ahora (BuscaContesta.toma) y dice cuántas salieron. A la primera que no sale se deja: no hay internet o el chip no puede. */
    fun contesta(ms: Long, hoy: Int, fase: Long, enLinea: Boolean): Int {
        var n = 0
        while (true) {
            val p = cuenta.toma(ms, hoy, fase, enLinea) ?: return n
            val f = tel.ficha(p.clase); if (f == null) { cuenta.olvida(p.clase, ms); continue }
            when (una(p, f, ms)) { true -> { cuenta.contestada(p.rid, ms); n++ }; false -> { cuenta.noSalio(p.rid, ms); return n }; null -> cuenta.contestada(p.rid, ms) }
        }
    }

    /** true = salió; false = ahora no se puede; null = no cabe ni sin foto. El día de la puerta y del boleto es el de contestar, leído una vez. */
    private fun una(p: BuscaContesta.Pendiente, f: Ficha, ms: Long): Boolean? {
        val dia = BuscaPide.utc(ms); val s = tel.secreto(); val u = BuscaFormato.puerta(s, p.clase, dia); val bol = BuscaFormato.boleto(s, p.clase, dia, p.rid)
        for (foto in f.fotos) {
            val r = BuscaFormato.Respuesta(p.rid, f.nombre, foto, f.cm, f.nm, u.pb, u.pk, bol)
            val cert = tel.certifica(BuscaFormato.reto(r, p.etiqueta, p.pkR, p.buzR)) ?: return false
            var e = tel.azar(32); while (!BuscaFormato.vale(e)) e = tel.azar(32)
            val c = BuscaFormato.cierraRespuesta(r, cert, p.pkR, p.buzR, e, tel.azar(12)) ?: continue
            return cuenta.abrePuerta(p.clase, dia, ms) && tel.publica(p.buzR, c)
        }
        return null
    }

    companion object { const val FUERA = "fuera"; const val ESPERA = "espera"; const val PENDIENTE = "pendiente" }
}
