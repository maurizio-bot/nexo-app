package com.nexo.ble

/**
 * F-165/F-166, pieza 6: lo que las búsquedas guardan en el teléfono, cifrado (el disco de verdad: BuscaHome). Aquí solo los nombres y qué pasa cuando el
 * disco falla: no existir es vacío; no poder abrirlo es un fallo (darlo por vacío borraría las cuentas y lo que espera). Sin Android: BuscaCajaTest.
 *
 * PORQUÉ casillas y no un archivo por búsqueda: cada archivo borrado deja para siempre una marca en el manifiesto del cifrado, que tiene tope y es de toda
 * la app, y morir a mitad de borrarlo deja uno que no abre e impide pasar la cuenta a otro teléfono. Una casilla se vacía y se vuelve a usar; de quién es
 * cada una lo dice un índice cifrado, no el nombre del archivo.
 */
class BuscaCaja(private val d: Disco, private val el: () -> Long = { 0L }) {
    interface Disco {
        /** null = no existe. Si no se puede abrir, excepción. */
        fun lee(n: String): String?
        fun escribe(n: String, t: String)
        /** ¿Está la llave del cifrado? Sin ella, no poder abrir algo es pasajero. */
        fun llave(): Boolean
    }
    /** Un solo candado, siempre dentro del de BuscaPide o BuscaContesta y nunca al revés. */
    private val candado = Any()
    @Volatile private var olvidada = false
    private val mal = HashMap<String, Long>()

    /** El `lee` y el `guarda` de BuscaPide ([PIDE]) y de BuscaContesta ([CONTESTA]). */
    fun lee(n: String): String = abre(n) ?: ""
    fun guarda(n: String, t: String): Boolean = synchronized(candado) { try { if (olvidada) false else { d.escribe(n, t); true } } catch (_: Exception) { false } }

    /** Lo que con la llave puesta lleva una hora sin abrir está dañado: se empieza de cero. Si no, no habría búsquedas nunca más. */
    private fun abre(n: String): String? = synchronized(candado) {
        if (olvidada) throw java.io.IOException("la cuenta se borró")
        try { d.lee(n).also { mal.remove(n) } } catch (e: Exception) {
            if (!d.llave()) { mal.remove(n); throw e }
            if (el() - mal.getOrPut(n) { el() } < PERDIDO_MS) throw e
            d.escribe(n, ""); mal.remove(n); ""
        }
    }

    // ---------- el cajón de BuscaRecibe.Telefono (guarda, lee, tira, cajon) ----------
    fun pon(id: String, t: String): Boolean = CAJON.pon(id, t)
    fun de(id: String): String? = CAJON.de(id)
    /** Si no se puede tirar se queda: BuscaRecibe.repasa vuelve a tirarlo. */
    fun tira(id: String) = CAJON.tira(id)
    fun cajon(): List<String> = CAJON.ids()

    // ---------- las llaves de cada búsqueda ----------
    fun ponLlaves(rid: ByteArray, t: String): Boolean = LLAVES.pon(llave(rid), t)
    fun llaves(rid: ByteArray): String? = LLAVES.de(llave(rid))
    /** Las personas encontradas en cada búsqueda. */
    fun ponHalladas(rid: ByteArray, t: String): Boolean = HALLADAS.pon(llave(rid), t)
    fun halladas(rid: ByteArray): String? = HALLADAS.de(llave(rid))
    // ---------- las solicitudes y sus síes (BuscaTrato.Telefono) ----------
    fun ponTrato(id: String, t: String): Boolean = TRATOS.pon(id, t)
    fun trato(id: String): String? = TRATOS.de(id)
    fun tiraTrato(id: String) = TRATOS.tira(id)
    fun tratos(): List<String> = TRATOS.ids()

    /** Tira lo de búsquedas que ya no existen, unas pocas cada vez. Con el candado de BuscaPide: si no, se llevaría las de una que se está creando. Nunca en el hilo principal. */
    fun limpiaLlaves(p: BuscaPide, t: BuscaHora) = p.conGuardadas(t) { quedan -> val q = quedan.map { Secp256k1.hex(it) }.toSet(); for (c in listOf(LLAVES, HALLADAS)) c.ids().filter { it !in q }.take(LIMPIA).forEach { c.tira(it) } }
    private fun llave(rid: ByteArray): String { require(rid.size == 16); return Secp256k1.hex(rid) }

    /** De aquí salen las puertas y los boletos. Se crea una vez, y no se da si no quedó escrito: con otro, lo ya contestado dejaría de valer. */
    fun secreto(azar: (Int) -> ByteArray): ByteArray = synchronized(candado) {
        lee(SECRETO).takeIf { it.length == 64 }?.let { return Secp256k1.unhex(it) }
        azar(32).also { if (!guarda(SECRETO, Secp256k1.hex(it))) throw java.io.IOException("no se pudo guardar") }
    }

    /** La cuenta se borra: desde aquí este objeto no lee ni escribe (los archivos los quita AccountMove.wipe). PORQUÉ: una búsqueda a medio crear los volvería a escribir después. */
    fun olvida() { synchronized(candado) { olvidada = true } }

    /** Casillas con nombre fijo. En cada una, de quién es (primera línea) y lo suyo; el índice dice cuál es la de cada uno. */
    private inner class Casillas(private val pref: String) {
        private val indice = pref + "i.json"; private var en: LinkedHashMap<String, Int>? = null
        /** El índice es de una cuenta y un solo proceso lo escribe: se lee una vez. */
        private fun lista(): LinkedHashMap<String, Int> { if (olvidada) throw java.io.IOException("la cuenta se borró"); return en ?: LinkedHashMap<String, Int>().also { m ->
            lee(indice).split('\n').forEach { l -> val x = l.split(' '); if (x.size == 2 && ID.matches(x[0])) x[1].toIntOrNull()?.let { m[x[0]] = it } }; en = m } }
        private fun apunta(m: LinkedHashMap<String, Int>): Boolean = guarda(indice, m.entries.joinToString("\n") { "${it.key} ${it.value}" }).also { en = if (it) m else null } // si falló, se relee: pudo quedar escrito
        fun pon(id: String, t: String): Boolean = synchronized(candado) { if (!ID.matches(id)) return false; try {
            val m = lista(); val ya = m[id]; val usadas = m.values.toSet(); val n = ya ?: generateSequence(0) { it + 1 }.first { it !in usadas }
            guarda("$pref$n.json", "$id\n$t") && (ya != null || apunta(LinkedHashMap(m).also { it[id] = n }))
        } catch (_: Exception) { false } }
        fun de(id: String): String? = synchronized(candado) {
            val n = (if (ID.matches(id)) lista()[id] else null) ?: return null; val t = abre("$pref$n.json") ?: return null
            if (t.startsWith("$id\n")) t.substring(id.length + 1) else null
        }
        /** Primero lo de dentro: si muere en medio, el índice aún dice que queda por quitar. */
        fun tira(id: String) { synchronized(candado) { try { val m = lista(); val n = m[id] ?: return; if (guarda("$pref$n.json", "")) apunta(LinkedHashMap(m).also { it.remove(id) }) } catch (_: Exception) {} } }
        fun ids(): List<String> = synchronized(candado) { lista().keys.toList() }
    }
    private val CAJON = Casillas(PREF + "e_"); private val LLAVES = Casillas(PREF + "k_"); private val HALLADAS = Casillas(PREF + "h_"); private val TRATOS = Casillas(PREF + "t_")

    companion object {
        private const val PREF = "nexo_busca_"
        const val SECRETO = PREF + "secreto.json"; const val RETIRADAS = PREF + "retiradas.json"
        const val PIDE = PREF + "pide.json"; const val CONTESTA = PREF + "contesta.json"; const val AJUSTES = PREF + "ajustes.json"
        private const val PERDIDO_MS = 3_600_000L; private const val LIMPIA = 20
        private val ID = Regex("[A-Za-z0-9_-]{1,100}")
    }
}

/** Qué etiquetas escucha quien es buscado: hoy y los 3 días de antes (una pregunta más vieja ya no la abre nadie), por cada clase encendida. */
object BuscaEscucha {
    data class Etiqueta(val clase: String, val dia: String, val pub: String, val sk: ByteArray)
    /** [faltan]: las clases encendidas de las que ahora no se pudo saber alguna etiqueta: hay que volver a mirar pronto, y no darlas por apagadas. */
    class Escucha(val oye: List<Etiqueta>, val faltan: List<String>)
    private const val DIA_MS = 86_400_000L; private const val DIAS = 4
    /** [base]: la del mes de ese día; null o excepción = ahora no se tiene. */
    fun etiquetas(ms: Long, encendidas: List<String>, base: (String, String) -> ByteArray?): Escucha {
        val faltan = LinkedHashSet<String>()
        val oye = encendidas.flatMap { c -> (0 until DIAS).mapNotNull { n ->
            val dia = BuscaPide.utc(ms - n * DIA_MS); val b = try { base(c, dia) } catch (_: Exception) { null }
            if (b == null) { faltan.add(c); null } else BuscaFormato.etiqueta(c, b, dia).let { Etiqueta(c, dia, Secp256k1.hex(it.second), it.first) } } }
        return Escucha(oye, faltan.toList())
    }
    /** Cuánto falta para que cambien (el día es UTC; un respiro para caer ya en el nuevo). */
    fun cambiaEn(ms: Long): Long = DIA_MS - Math.floorMod(ms, DIA_MS) + 1
    /** De cuál es lo que llegó a esa etiqueta; null = de ninguna de las que se escuchan. */
    fun de(l: List<Etiqueta>, pub: String): Etiqueta? = l.firstOrNull { it.pub.equals(pub, true) }
}
