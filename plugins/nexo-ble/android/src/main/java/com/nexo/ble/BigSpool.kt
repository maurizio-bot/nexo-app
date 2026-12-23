package com.nexo.ble

/**
 * F-36 (bloque «TRES ESTADOS»): los trozos de un archivo de MÁS de 1 MB de la bandeja de salida, en el disco del teléfono. La app los da por
 * tandas, ya cifrados y firmados (no caben juntos en memoria ni por el puente al ocultarse), y NetOutbox los lee de uno en uno al subirlos.
 * Siempre son los MISMOS trozos: aquí no se cifra ni se firma nada. Cada trozo es un archivo cifrado en reposo (AtRestStore), con el prefijo de
 * la escucha: se borra con la cuenta y no viaja a otro teléfono. Sin Android (se prueba en JVM: BigSpoolTest).
 */
class BigSpool(private val disk: Disk) {
    interface Disk {
        fun write(name: String, text: String)
        fun read(name: String): String?
        fun delete(name: String)
        /** Los nombres guardados que empiezan así. */
        fun names(prefix: String): List<String>
    }

    companion object {
        const val MAX_BIG = 2                  // archivos grandes a la vez: ~7 MB en disco cada uno
        const val MAX_BT = 2_600_000           // F-70: 1 MB cifrado y en letras (dos veces base64)
        const val MAX_BT_CAB = 60_000          // su cabecera (con la miniatura)
        const val MAX_BATCH = 16               // trozos por tanda (una llamada del puente)
        /** Una entrega que la app dejó a medias (se cerró) se olvida pasado este rato y deja sitio. */
        const val HALF_MS = 600_000L
        // Despierto mientras avanza: como mucho AWAKE_MS seguidos por tanda de AWAKE_EVERY_MS (el resto, al ritmo de los avisos del relé)
        const val AWAKE_MS = 180_000L
        const val AWAKE_EVERY_MS = 900_000L

        fun prefix(id: String): String = NetBgSaved.blobFile(id).removeSuffix(".json") + "_"
        fun file(id: String, k: Int): String = prefix(id) + k + ".json"
    }

    private val at = HashMap<String, Long>()   // archivo en entrega → última tanda

    /** Una tanda. false = no cabe o algo no cuadra (la app se queda con ese archivo). [busy] = los grandes que ya están en la bandeja. */
    @Synchronized fun put(id: String, i: Int, n: Int, evs: List<String>, busy: Set<String>, t: Long): Boolean {
        if (!NetOutbox.idOk(id) || n !in 1..NetOutbox.MAX_CHUNKS_BIG || i < 0 || evs.isEmpty() || evs.size > MAX_BATCH || i + evs.size > n) return false
        if (id in busy) return false           // ya está completo y a cargo de la bandeja: sus trozos no se tocan
        at.entries.removeAll { t - it.value > HALF_MS }
        if (id !in at && (busy + at.keys).size >= MAX_BIG) return false
        val ok = evs.map { NetOutbox.chunkOf(it) ?: return false }
        at[id] = t
        return try { ok.forEachIndexed { j, c -> disk.write(file(id, i + j), c.ev!!) }; true } catch (e: Exception) { false }
    }

    // ---- F-70: lo mismo para Bluetooth y Wi-Fi local (TrozosSalida): la cabecera del primer trozo y el contenido, ya cifrado por la app ----
    private val atBt = HashMap<String, Long>()
    private fun fileBt(id: String) = prefix(id) + "bt.json"
    @Synchronized fun putBt(id: String, h: String, d: String, t: Long): Boolean {
        if (!NetOutbox.idOk(id) || d.isEmpty() || d.length > MAX_BT || h.length > MAX_BT_CAB || h.contains('\n')) return false
        val o = try { org.json.JSONObject(h) } catch (e: Exception) { return false }
        if (o.optString("t") !in setOf("f", "c") || o.optString("m") != id || o.has("dt")) return false
        return try { disk.write(fileBt(id), h + "\n" + d); atBt[id] = t; true } catch (e: Exception) { false }
    }
    fun hasBt(id: String): Boolean = try { fileBt(id) in disk.names(prefix(id)) } catch (e: Exception) { false }
    fun readBt(id: String): Pair<String, String>? = try { disk.read(fileBt(id))?.let { s -> s.indexOf('\n').takeIf { it > 0 }?.let { s.substring(0, it) to s.substring(it + 1) } } } catch (e: Exception) { null }

    /** El trozo k, tal como lo dio la app; null si no está o no es el que se espera. */
    fun read(id: String, k: Int, expect: String): String? = try { NetOutbox.chunkOf(disk.read(file(id, k)))?.takeIf { it.id == expect }?.ev } catch (e: Exception) { null }

    /** ¿Están TODOS? (se leen y se comparan de uno en uno: el aviso no puede salir de un archivo que no se puede terminar) */
    fun complete(id: String, ids: List<String>): Boolean = ids.withIndex().all { (k, x) -> read(id, k, x) != null }

    /** Entrega terminada: pasa a la bandeja. */
    @Synchronized fun taken(id: String) { at.remove(id); atBt.remove(id) }

    @Synchronized fun delete(id: String) { at.remove(id); atBt.remove(id); try { disk.names(prefix(id)).forEach { disk.delete(it) } } catch (e: Exception) { } }

    /** Los que se están entregando ahora (no se barren). */
    @Synchronized fun arriving(t: Long): Set<String> = (at.filterValues { t - it <= HALF_MS }.keys + atBt.filterValues { t - it <= HALF_MS }.keys).toSet()

    private var awakeFrom = 0L
    /** ¿Se mantiene despierto el teléfono por este avance? */
    @Synchronized fun awake(t: Long): Boolean { if (t - awakeFrom >= AWAKE_EVERY_MS || t < awakeFrom) awakeFrom = t; return t - awakeFrom < AWAKE_MS }
}
