package com.nexo.ble

import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

// 3336 (diag. vivo 24-11 22:27, adjunto de 23,5 MB atorado en 589/601 ~43 min): con la pantalla apagada el Vivo congela TODA la app
// (ni una línea de la página en 42 min) y la escucha nativa de internet (NetBg), que sí seguía viva, dejaba los trozos de archivo en
// una lista en memoria con tope (500 eventos / 4 MB: se perdían) y NO los confirmaba: el que envía se quedaba esperando su acuse de
// bloque ('ba') y el envío se paraba hasta que el otro encendía la pantalla. Ahora los trozos ('f') que llegan de un contacto se guardan
// en DISCO tal cual (el evento del relé, cifrado: el nativo no lo abre más allá del sobre de pareja) y se confirma SOLO lo guardado,
// con el mismo acuse que la app. La app los recoge al volver (netBgDrain) y los procesa como si llegaran; lo que faltara lo vuelve a
// pedir (NACK) como siempre. Sin la página no se arma el archivo: eso lo hace la app al volver (y manda la confirmación final).
class NetChunkSpool(private val dir: File, private val maxBytes: Long = 48L * 1024 * 1024) {
    data class Frame(val msgId: String, val idx: Int, val total: Int, val a: String = "") // a = marca del intento (F-65: cada uno va cifrado distinto)
    private class Tx(val nx: String, val msgId: String, val total: Int) {
        var aviso = false; var dado = false // F-65: ¿llegó el trozo con «n» (mensaje nuevo)?, ¿ya salió su ✓✓?
        val have = java.util.TreeSet<Int>()
        var unacked = 0
    }
    private val txs = HashMap<String, Tx>()
    // Grande 15 (cond. 5 del validador): el cerrojo es de la CARPETA (todo el proceso), no del objeto
    private val lock: Any get() = AtRestStore.fileLock(dir)
    private var bytes = -1L

    companion object {
        private const val AVISO = "aviso"       // F-65: marca «es un mensaje nuevo» (no es un trozo: su nombre no es un número)
        const val ACK_EVERY = 4                 // como la app (ble_ack_shared ACK_EVERY)
        const val MAX_TOTAL = 20000             // trozos por archivo como mucho (un 1 GB a 64 KB son ~16 000)
        private val MSG_ID = Regex("^[A-Za-z0-9_-]{4,80}$")
        private val NX = Regex("^nx[0-9a-z]{8}$")

        // Un trozo de archivo de la app: {"v":…,"t":"f","m":id,"i":n,"n":total,…}. Los textos largos ('c') no: son pocos y la app
        // los confirma al volver; solo archivos, que es lo que se atasca.
        private const val CAB = "#nxt1 "
        private val MARCAS = java.util.concurrent.atomic.AtomicLong() // F-73: de todo el proceso (la escucha puede rehacerse)
        private fun crc(b: ByteArray): String = java.lang.Long.toHexString(java.util.zip.CRC32().apply { update(b) }.value)
        /** Lo que se escribe en disco: cabecera (msgId, índice, total, largo y crc32 del evento) + el evento del relé tal cual. */
        fun envolver(f: Frame, ev: String): String { val b = ev.toByteArray(Charsets.UTF_8); return "$CAB${f.msgId} ${f.idx} ${f.total} ${b.size} ${crc(b)}\n$ev" }
        /** El evento si el trozo está ENTERO (y, con m, es de ese mensaje e índice); null si está dañado (vacío, corto, ceros al final).
         *  Sin cabecera (guardado por una build anterior): vale solo si es un JSON entero (el evento del relé lo es). */
        fun desenvolver(txt: String, m: String? = null, i: Int = -1, n: Int = -1): String? {
            if (!txt.startsWith(CAB)) return if (txt.isNotBlank() && (try { JSONObject(txt); true } catch (e: Exception) { false })) txt else null
            val nl = txt.indexOf('\n'); if (nl < 0) return null
            val p = txt.substring(CAB.length, nl).split(' '); if (p.size != 5) return null
            if (m != null && (p[0] != m || p[1].toIntOrNull() != i || p[2].toIntOrNull() != n)) return null
            val ev = txt.substring(nl + 1); val b = ev.toByteArray(Charsets.UTF_8)
            return if (b.size == p[3].toIntOrNull() && crc(b) == p[4]) ev else null
        }

        fun frameOf(p: String): Frame? {
            if (p.length < 20 || !p.startsWith("{") || !p.contains("\"t\":\"f\"")) return null
            return try {
                val o = JSONObject(p)
                if (o.optString("t") != "f") return null
                val m = o.optString("m"); val i = o.optInt("i", -1); val n = o.optInt("n", -1)
                if (!MSG_ID.matches(m) || n < 1 || n > MAX_TOTAL || i < 0 || i >= n) null else Frame(m, i, n, o.optString("a").take(12))
            } catch (e: Exception) { null }
        }

        // Los índices en tramos, igual que la app (_compressRanges): «0-5,7,9-10»
        fun ranges(s: Collection<Int>): String {
            val l = s.sorted(); if (l.isEmpty()) return ""
            val out = ArrayList<String>(); var a = l[0]; var b = l[0]
            for (k in 1..l.size) {
                if (k < l.size && l[k] == b + 1) { b = l[k]; continue }
                out.add(if (a == b) "$a" else "$a-$b")
                if (k < l.size) { a = l[k]; b = l[k] }
            }
            return out.joinToString(",")
        }

        fun ackJson(msgId: String, ranges: String, total: Int): String =
            JSONObject().put("v", 2).put("t", "ba").put("m", msgId).put("r", ranges).put("n", total).put("bf", 1).toString()

        // F-65: una carpeta por INTENTO (antes un trozo de otro intento contaba como «ya lo tengo» y se confirmaba sin guardarlo)
        private fun key(nx: String, m: String, a: String): String =
            MessageDigest.getInstance("SHA-256").digest((if (a.isEmpty()) "$nx|$m" else "$nx|$m|$a").toByteArray()).joinToString("") { "%02x".format(it) }.substring(0, 24)
    }

    // Grande 15 (cond. 1): lo guardado es el EVENTO del relé (cifrado: de él no se saca el índice), así que cada trozo va con una cabecera
    // «#nxt1 msgId idx total largo crc32»: al arrancar solo cuenta como «tengo» el trozo ENTERO y de ESE índice.
    private fun trozoEntero(file: File, m: String, i: Int, n: Int): Boolean =
        try { desenvolver(file.readText(), m, i, n) != null } catch (e: Exception) { false }

    private fun used(): Long {
        if (bytes < 0) bytes = try { dir.walkTopDown().filter { it.isFile }.sumOf { it.length() } } catch (e: Exception) { 0L }
        return bytes
    }

    // Guarda el evento del trozo. Devuelve el acuse a mandar (o "" si aún no toca), o null si NO se guardó (lleno, raro, de otro troceado):
    // entonces el evento sigue el camino de antes (lista en memoria) y no se confirma.
    fun add(nx: String, f: Frame, ev: String, now: Long = System.currentTimeMillis()): String? { synchronized(lock) {
        if (!NX.matches(nx)) return null
        val k = key(nx, f.msgId, f.a)
        var tx = txs[k]
        if (tx != null && tx.total != f.total) return null      // otro troceado del mismo mensaje (cambió de camino): lo ve la app
        val d = File(dir, k)
        if (tx == null) {
            tx = Tx(nx, f.msgId, f.total)
            // si ya había trozos guardados (proceso nuevo), se cuentan
            // Grande 15 (cond. 1 de la revisora): solo cuenta un trozo ENTERO y de este índice (una build anterior sin fsync pudo dejarlo
            // vacío o corto tras un corte de luz); el dañado se borra y se vuelve a pedir
            d.listFiles()?.forEach { it.name.toIntOrNull()?.let { i -> if (i in 0 until f.total) { if (trozoEntero(it, f.msgId, i, f.total)) tx.have.add(i) else { it.delete(); AtRestStore.danados.incrementAndGet() } } } }
            tx.aviso = File(d, AVISO).exists()
            txs[k] = tx
        }
        if (!tx.have.contains(f.idx)) {
            if (used() + ev.length > maxBytes) return null
            try {
                d.mkdirs()
                // Grande 15 E1: escribir → sync → mover → sync de la carpeta; solo lo guardado de verdad cuenta como «tengo»
                AtRestStore.replaceSynced(File(d, "${f.idx}")) { it.write(envolver(f, ev).toByteArray(Charsets.UTF_8)) }
            } catch (e: Exception) { return null }
            bytes = used() + ev.length
            tx.have.add(f.idx); tx.unacked++
        }
        // como la app: cada ACK_EVERY trozos nuevos, al llegar el último o si llega uno repetido (el que envía no vio el acuse)
        val due = tx.unacked >= ACK_EVERY || f.idx == f.total - 1 || tx.unacked == 0
        if (!due) return ""
        tx.unacked = 0
        return ackJson(f.msgId, ranges(tx.have), f.total)
    } }

    // F-65: ¿toca ya la ✓✓ de este archivo? Solo con TODOS los trozos de este intento en disco y si es un mensaje nuevo ([n], que trae uno
    // de sus trozos). Se decide con el disco: también si este proceso murió a medias. Repetido con «n»: el otro no vio la ✓✓, sale otra vez.
    fun listo(nx: String, f: Frame, n: String): Boolean = synchronized(lock) {
        val k = key(nx, f.msgId, f.a); val tx = txs[k] ?: return@synchronized false
        if (k in enLaApp) return@synchronized false // F-73
        if (n.isNotEmpty() && !tx.aviso) { tx.aviso = true; try { AtRestStore.replaceSynced(File(File(dir, k), AVISO)) { it.write(49) } } catch (e: Exception) { } }
        if (!tx.aviso || tx.have.size < tx.total || (tx.dado && n.isEmpty())) return@synchronized false
        tx.dado = true; true
    }

    // Lo pendiente de confirmar (trozos guardados sin acuse aún): para el repaso de la escucha, así no espera al siguiente trozo
    fun debeAcuse(): Boolean = synchronized(lock) { txs.values.any { it.unacked > 0 } }
    fun pendingAcks(): List<Pair<String, String>> = synchronized(lock) { txs.values.filter { it.unacked > 0 }.map { it.unacked = 0; it.nx to ackJson(it.msgId, ranges(it.have), it.total) } }

    // F-73: los archivos que se le dieron a la app, por marca: se borran cuando ella dice que lo guardó (guardado), no al dárselos
    private val dados = LinkedHashMap<Long, List<File>>()
    // …y sus carpetas: con parte del archivo ya en manos de la app (se borrará al confirmar), la ✓✓ la da ella, no este disco
    private val enLaApp = HashSet<String>()

    // Todo lo guardado para la app (eventos del relé tal cual, en orden de trozo) y su marca
    fun da(): Pair<List<String>, Long> { synchronized(lock) {
        // F-65: de varios intentos del mismo envío, uno solo (mezclados, la app descarta trozos): el completo o, si no hay, el último
        class Intento(val total: Int, val evs: List<String>)
        val porMsg = LinkedHashMap<String, Intento>(); val vistos = ArrayList<File>()
        val todos = dir.listFiles()?.filter { it.isDirectory }?.sortedBy { it.lastModified() } ?: emptyList()
        for (d in todos) {
            var m = d.name; var total = 0; val evs = ArrayList<String>()
            d.listFiles()?.mapNotNull { f -> f.name.toIntOrNull()?.let { it to f } }?.sortedBy { it.first }?.forEach { (_, f) ->
                vistos.add(f)
                try {
                    val txt = f.readText(); val ev = desenvolver(txt)
                    if (ev == null) AtRestStore.danados.incrementAndGet()
                    else { evs.add(ev); if (txt.startsWith(CAB)) txt.substring(CAB.length, txt.indexOf('\n')).split(' ').let { m = it[0]; total = it[2].toIntOrNull() ?: 0 } }
                } catch (e: Exception) { AtRestStore.danados.incrementAndGet() }
            }
            val prev = porMsg[m]
            if (evs.isNotEmpty() && !(prev != null && prev.total > 0 && prev.evs.size == prev.total)) { porMsg.remove(m); porMsg[m] = Intento(total, evs) }
        }
        val out = ArrayList<String>(); porMsg.values.forEach { out.addAll(it.evs) }
        if (vistos.isEmpty()) return Pair(out, 0L)
        val marca = MARCAS.incrementAndGet(); dados[marca] = vistos; vistos.forEach { v -> v.parentFile?.let { enLaApp.add(it.name) } }
        return Pair(out, marca)
    } }

    /** La app guardó lo que se le dio con [marca] (y antes). Un trozo llegado después se queda, y los de [quedan] (ids de evento: envío a medias, F-125). */
    fun guardado(marca: Long, quedan: Set<String> = emptySet()) { synchronized(lock) {
        val ms = dados.keys.filter { it <= marca }
        if (ms.isEmpty()) return
        val dirs = HashSet<File>()
        ms.forEach { m -> dados.remove(m)?.forEach { f -> if (quedan.isEmpty() || !(try { desenvolver(f.readText()) } catch (e: Exception) { null }).let { it != null && NetForApp.idDe(it) in quedan }) f.delete(); f.parentFile?.let { dirs.add(it) } } }
        dirs.forEach { d -> if (d.listFiles()?.none { it.name.toIntOrNull() != null } != false) d.deleteRecursively(); txs.remove(d.name); if (dados.values.none { l -> l.any { it.parentFile == d } }) enLaApp.remove(d.name) }
        bytes = -1
    } }

    fun count(): Int = synchronized(lock) { txs.values.sumOf { it.have.size } }
}
