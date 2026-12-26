package com.nexo.ble

/**
 * F-165/F-166, pieza 6: lo que las búsquedas guardan en el teléfono (cifrado: el disco de verdad es AtRestStore). Aún no lo usa nadie. Aquí solo
 * los nombres y qué pasa cuando el disco falla: no existir es vacío; no poder abrirlo es un fallo (darlo por vacío borraría las cuentas y lo
 * que espera). Sin Android: BuscaCajaTest.
 */
class BuscaCaja(private val d: Disco) {
    interface Disco {
        /** null = no existe. Si no se puede abrir, excepción. */
        fun lee(n: String): String?
        fun escribe(n: String, t: String)
        fun borra(n: String)
        fun archivos(): List<String>
    }
    /** El `lee` y el `guarda` de BuscaPide ([PIDE]) y de BuscaContesta ([CONTESTA]). */
    fun lee(n: String): String = d.lee(n) ?: ""
    fun guarda(n: String, t: String): Boolean = try { d.escribe(n, t); true } catch (_: Exception) { false }

    // ---------- el cajón de BuscaRecibe.Telefono (guarda, lee, tira, cajon) ----------
    fun pon(id: String, t: String): Boolean = ID.matches(id) && guarda("$CAJON$id.json", t)
    fun de(id: String): String? = if (ID.matches(id)) d.lee("$CAJON$id.json") else null
    /** Si no se puede borrar se queda: BuscaRecibe.repasa vuelve a tirarlo. */
    fun tira(id: String) { if (ID.matches(id)) fuera("$CAJON$id.json") }
    fun cajon(): List<String> = nombres(CAJON)

    // ---------- las llaves de cada búsqueda ----------
    fun ponLlaves(rid: ByteArray, t: String): Boolean = guarda(llave(rid), t)
    fun llaves(rid: ByteArray): String? = d.lee(llave(rid))
    /** Tira las de búsquedas que ya no existen. Con el candado de BuscaPide: si no, se llevaría las de una que se está creando. */
    fun limpiaLlaves(p: BuscaPide, t: BuscaHora) = p.conGuardadas(t) { quedan -> val q = quedan.map { Secp256k1.hex(it) }.toSet(); nombres(LLAVES).filter { it !in q }.forEach { fuera("$LLAVES$it.json") } }

    /** La cuenta se borra. false = algo no se dejó borrar. */
    fun olvida(): Boolean { var todo = true; d.archivos().filter { it.startsWith(PREF) }.forEach { if (!fuera(it)) todo = false }; return todo }

    private fun llave(rid: ByteArray): String { require(rid.size == 16); return "$LLAVES${Secp256k1.hex(rid)}.json" }
    private fun fuera(n: String): Boolean = try { d.borra(n); true } catch (_: Exception) { false }
    private fun nombres(pref: String): List<String> = d.archivos().filter { it.startsWith(pref) && it.endsWith(".json") }.map { it.removePrefix(pref).removeSuffix(".json") }.filter { ID.matches(it) }

    companion object {
        private const val PREF = "nexo_busca_"
        const val PIDE = PREF + "pide.json"; const val CONTESTA = PREF + "contesta.json"
        const val CAJON = PREF + "e_"; const val LLAVES = PREF + "k_"
        private val ID = Regex("[A-Za-z0-9_-]{1,100}")
    }
}

/** Qué etiquetas escucha quien es buscado: hoy y los 7 días de antes (una pregunta más vieja ya no la abre nadie), por cada clase encendida. */
object BuscaEscucha {
    data class Etiqueta(val clase: String, val dia: String, val pub: String)
    private const val DIA_MS = 86_400_000L; private const val DIAS = 8; private val CLASES = listOf("correo", "numero")
    /** [base]: la del mes de ese día; null = apagada. Si ahora no se puede saber, excepción (sale tal cual): apagarla dejaría de escuchar sin decirlo. */
    fun etiquetas(ms: Long, base: (String, String) -> ByteArray?): List<Etiqueta> = CLASES.flatMap { c -> (0 until DIAS).mapNotNull { n ->
        val dia = BuscaPide.utc(ms - n * DIA_MS); base(c, dia)?.let { Etiqueta(c, dia, Secp256k1.hex(BuscaFormato.etiqueta(c, it, dia).second)) } } }
    /** Cuánto falta para que cambien (el día es UTC; un respiro para caer ya en el nuevo). */
    fun cambiaEn(ms: Long): Long = DIA_MS - Math.floorMod(ms, DIA_MS) + 1
    /** De cuál es lo que llegó a esa etiqueta; null = de ninguna de las que se escuchan. */
    fun de(l: List<Etiqueta>, pub: String): Etiqueta? = l.firstOrNull { it.pub.equals(pub, true) }
}
