package com.nexo.ble

import java.io.File

// 03-12 (diag. S24 09:26, «perdido_recuperado»: Alex dio ✓✓ a 2 textos y luego no los tenía): con la app cerrada la escucha nativa de
// internet (NetBg) confirma la ENTREGA (✓✓) de cada mensaje nuevo, pero lo guardaba para la app solo en MEMORIA (lista forApp). Si el
// proceso moría antes de que la app volviera (forzar cierre, el ahorro de batería, una actualización), el mensaje se perdía con su ✓✓ ya
// dada: el otro lo daba por entregado. Como lo que llega por Bluetooth sin la app (BgInbox) y los trozos de archivo (NetChunkSpool), lo
// que se guarda para la app va a DISCO antes de confirmar: el evento del relé tal cual (cifrado de pareja; el nativo no lo abre más).
// Una línea por evento; con tope (lo más viejo sale primero, como antes en memoria). La app lo recoge al volver (netBgDrain), también
// tras un arranque en frío sin escucha viva (drainFile).
class NetForApp(private val file: File, private val maxCount: Int = NetBg.FOR_APP_MAX, private val maxChars: Long = NetBg.FOR_APP_MAX_CHARS) {
    companion object {
        const val FILE = "nexo_netbg_forapp.jsonl"
        /** Lo guardado en [dir] sin necesidad de una escucha viva (la app arranca tras morir el proceso). */
        fun daFile(dir: File): Tanda = try { NetForApp(File(dir, FILE)).da() } catch (e: Throwable) { Tanda(emptyList()) }
        fun guardadoFile(dir: File, marca: Long, quedan: Set<String> = emptySet()) { try { NetForApp(File(dir, FILE)).guardado(marca, quedan) } catch (e: Throwable) { } }
        fun idDe(ev: String): String = try { org.json.JSONObject(ev).optString("id") } catch (e: Exception) { "" }
        /** F-201: el evento con la hora en que lo recibió el TELÉFONO (la app puede abrirse mucho después). Fuera de lo firmado: el id no cambia. */
        fun conHora(ev: org.json.JSONObject, ms: Long): org.json.JSONObject = ev.put("_rx", ms) // la nuestra manda sobre una que traiga
        /** F-292: trae un mensaje que da aviso: la app lo abre antes que lo demás (net_bgtanda.js). Tampoco va en lo firmado. */
        fun conAviso(ev: org.json.JSONObject, da: Boolean): org.json.JSONObject = ev.also { if (da) it.put("_av", 1) else it.remove("_av") }
        /** Grande 15 (cond. 2): recortes que no se pudieron guardar (el evento quedó en el archivo sin recortar): para el diagnóstico. */
        @Volatile var trimFallos = 0
    }
    /** F-73: lo que se le da a la app y las marcas con las que dirá que ya lo guardó ([red] = este archivo, [trozos] = NetChunkSpool). */
    class Tanda(val evs: List<String>, val red: Long = 0, val trozos: Long = 0)
    // Grande 15 (cond. 5 del validador): el cerrojo es del ARCHIVO, no del objeto: drainFile abre otra instancia sobre el mismo archivo
    private val lock: Any get() = AtRestStore.fileLock(file)

    /** Guarda el evento (una línea). Devuelve false si no se pudo escribir (entonces queda en memoria, como antes). */
    fun add(ev: String): Boolean { synchronized(lock) {
        if (ev.isEmpty() || ev.contains('\n') || ev.length > maxChars) return false
        AtRestStore.ensurePlain(file)   // diag. nx126df3f4: nunca se escribe en claro detrás de lo cifrado
        return try {
            // Grande 15 E2 (cond. 7 del validador): fsync antes de devolver true (con ese true sale la ✓✓); si falla, false
            AtRestStore.appendSynced(file, (ev + "\n").toByteArray(Charsets.UTF_8))
            if (file.length() > maxChars || lines().size > maxCount) trim()
            true
        } catch (e: Throwable) { false }
    } }

    /** F-65: ¿no cabe [ev]? Guardarlo sacaría lo más viejo, que ya tiene su ✓✓ dada (se perdía): la escucha no lo guarda ni lo confirma. */
    fun lleno(ev: String): Boolean = synchronized(lock) {
        try { AtRestStore.ensurePlain(file); file.length() + ev.toByteArray(Charsets.UTF_8).size + 1 > maxChars || lines().size >= maxCount } catch (e: Throwable) { true }
    }

    /** Todo lo guardado, en orden. F-73: sigue en disco hasta que la app diga que lo guardó (guardado). */
    fun da(): Tanda = synchronized(lock) {
        AtRestStore.ensurePlain(file)   // diag. nx126df3f4: cifrado por una build anterior → se descifra (o se aparta), no se borra
        val out = try { lines() } catch (e: Throwable) { emptyList() }
        Tanda(out, red = LoDado.marca(file, out.size))
    }
    /** [quedan]: ids de eventos que la app aún no tiene completos (F-125): esos siguen aquí. */
    fun guardado(marca: Long, quedan: Set<String> = emptySet()) = synchronized(lock) { LoDado.guardado(file, marca, salvo = { quedan.isNotEmpty() && idDe(it) in quedan }) { lines() } }

    fun size(): Int = synchronized(lock) { try { AtRestStore.ensurePlain(file); lines().size } catch (e: Throwable) { 0 } }

    private fun lines(): List<String> = if (!file.exists()) emptyList() else file.readLines().filter { it.startsWith("{") }

    private fun trim() {
        val l = ArrayList(lines()); val antes = l.size; var chars = l.sumOf { it.length.toLong() + 1 }
        while (l.isNotEmpty() && (l.size > maxCount || chars > maxChars)) chars -= l.removeAt(0).length + 1
        // Grande 15 E1: escribir → sync → mover → sync de la carpeta; si falla, el archivo sin recortar queda entero (con el evento
        // que llegaba) y se cuenta. Nunca se escribe encima (el «plan B» de antes podía dejarlo a medias con un corte).
        val txt = if (l.isEmpty()) "" else l.joinToString("\n", postfix = "\n")
        try { AtRestStore.replaceSynced(file) { it.write(txt.toByteArray(Charsets.UTF_8)) }; LoDado.quitadas(file, antes - l.size) } catch (e: Throwable) { trimFallos++ }
    }
}
