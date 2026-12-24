package com.nexo.ble

import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/**
 * F-91 (dueño 23-12): «Guardar como evidencia». De un BLOQUEADO cuya evidencia está encendida (MutedChats.evid), lo que llega de cerca con
 * la app cerrada o dormida se guarda aquí, tal como vino (cifrado de extremo a extremo): ni aviso, ni ✓✓, ni nada que él pueda notar. La app
 * lo recoge al abrirse (evidCaja), lo descifra y lo sella (src/ui/evidencia.js).
 *  - Archivo y tope propios: un bloqueado que mande sin parar no le quita sitio al buzón de los demás.
 *  - Solo mensajes y textos largos (trozos «c») 1 a 1 con su sello de pareja bueno; lo de un grupo sigue su camino; lo oculto (q:1), no.
 *  - Lo repetido (su teléfono reintenta, no tuvo ✓✓) se guarda una vez.
 *  - Empieza por «nexo_bg_inbox»: no viaja al pasar la cuenta y se borra con ella.
 * Sin Android: se prueba en JVM (EvidCajaTest).
 */
class EvidCaja(private val file: File, private val maxBytes: Long = 1_500_000L) {
    private val lock: Any get() = AtRestStore.fileLock(file)
    private fun lineas(): List<String> { AtRestStore.ensurePlain(file); return if (file.exists()) file.readLines().filter { it.isNotBlank() } else emptyList() }

    /** ¿Se guardó algo nuevo? */
    fun llega(dev: String, json: String, me: String, desde: (String) -> Long, sign: (String, String) -> String?, ahora: Long = System.currentTimeMillis()): Boolean {
        if (!MutedChats.hayEvid() || json.length > MAX_UNO || SafeJson.reject(json)) return false
        return try {
            val o = JSONObject(json); val k = clave(dev, o, json, me, desde, sign, ahora) ?: return false
            synchronized(lock) {
                val l = lineas()
                val de = if (k[0] == 'm') k.split('|')[1] else synchronized(abiertos) { abiertos[k.removePrefix("c|").substringBeforeLast('|')]?.second } ?: ""
                val linea = JSONObject().put("k", k).put("f", de).put("d", dev).put("c", json).put("ts", ahora).toString() + "\n"
                if ((if (file.exists()) file.length() else 0L) + linea.length > maxBytes) return false
                var suyo = 0L // uno que mande sin parar no deja sin sitio la evidencia de otro
                for (x in l) { val e = try { JSONObject(x) } catch (e: Exception) { continue }; if (e.optString("k") == k) return false; if (e.optString("f") == de) suyo += x.length }
                if (suyo + linea.length > maxBytes / 3) return false
                AtRestStore.appendSynced(file, linea.toByteArray(Charsets.UTF_8))
            }
            true
        } catch (e: Throwable) { false }
    }

    // Qué es (para no repetirlo), o null si no se guarda. Los trozos que no son el primero no dicen de quién son: valen por su enlace y su intento
    private fun clave(dev: String, o: JSONObject, json: String, me: String, desde: (String) -> Long, sign: (String, String) -> String?, ahora: Long): String? {
        val yo = me.lowercase(); val dn = o.optString("dn").lowercase()
        if (dn.isNotEmpty() && dn != yo) return null
        val from = o.optString("from").ifEmpty { o.optString("fr") }.lowercase(); val g = o.optString("g")
        if ((g.isNotEmpty() && !MutedChats.ignores(from, g)) || o.optInt("q") == 1) return null // lo de un grupo en común no es evidencia: se ve en el grupo
        fun suyo() = MutedChats.conEvid(from) && BgInbox.sealCheck(json, me, desde(from)) { sign(from, it) } == true
        if (o.optString("type") == "chat") {
            val to = o.optString("to").lowercase()
            return if ((to.isEmpty() || to == yo) && BgInbox.paqueteDe(o).isNotEmpty() && suyo()) "m|$from|${o.optString("msgId")}" else null
        }
        if (o.optString("t") != "c") return null
        val dt = o.optString("dt").lowercase(); val m = o.optString("m"); val i = o.optInt("i", -1); val n = o.optInt("n", -1)
        if ((dt.isNotEmpty() && dt != yo) || m.isEmpty() || n !in 1..MAX_TROZOS || i !in 0 until n) return null
        val env = "$dev|$m|${o.optString("a")}|$n"
        synchronized(abiertos) {
            abiertos.values.removeAll { ahora - it.first > ABIERTO_MS }
            if (i == 0) { if (!suyo()) return null; abiertos[env] = Pair(ahora, from); while (abiertos.size > 20) abiertos.remove(abiertos.keys.first()) }
            else if (env !in abiertos) return null
        }
        return "c|$env|$i"
    }

    /** Lo guardado y cuántas líneas son (la marca con la que la app dirá que ya lo tiene). */
    fun da(): Pair<List<BgInbox.Item>, Int> = synchronized(lock) {
        val l = lineas()
        Pair(l.mapNotNull { try { val o = JSONObject(it); BgInbox.Item(o.getString("d"), o.getString("c"), o.optLong("ts")) } catch (e: Exception) { null } }, l.size)
    }
    /** La app ya guardó las [n] primeras. */
    fun guardado(n: Int) { synchronized(lock) {
        val l = lineas(); if (n <= 0 || l.isEmpty()) return
        if (n >= l.size) { file.delete(); return }
        val tmp = File(file.path + ".nxtmp"); tmp.delete()
        AtRestStore.appendSynced(tmp, l.drop(n).joinToString("") { it + "\n" }.toByteArray(Charsets.UTF_8))
        if (!tmp.renameTo(file)) tmp.delete()
    } }
    fun json(): JSONObject = da().let { (l, n) -> JSONObject().put("n", n).put("l", JSONArray(l.map { JSONObject().put("d", it.deviceId).put("c", it.json).put("ts", it.ts) })) }

    companion object {
        const val FILE = "nexo_bg_inbox_evid.jsonl"
        const val MAX_UNO = 80_000
        const val MAX_TROZOS = 60
        private const val ABIERTO_MS = 10 * 60_000L
        private val abiertos = LinkedHashMap<String, Pair<Long, String>>()
        fun de(dir: File) = EvidCaja(File(dir, FILE))
    }
}
