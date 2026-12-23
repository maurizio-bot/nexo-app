package com.nexo.ble

import org.json.JSONObject

/**
 * D-8b (dueño 22-12): un mensaje que llega en trozos «c» (por Bluetooth, todo el de más de 180 letras y todos los de grupo) también dice su
 * texto en el aviso: aquí se juntan sus trozos, aún cifrados, para AvisoLector. No guarda ni confirma nada: eso lo hacen el buzón (TrozosBt)
 * y la escucha de internet (NetBg). Sin Android: se prueba en JVM (AvisoTrozosTest).
 */
class AvisoTrozos(private val now: () -> Long = { System.currentTimeMillis() }) {
    companion object {
        const val MAX_ABIERTOS = 8
        const val MAX_TROZOS = 2000
        const val OLVIDA_MS = 10 * 60_000L

        /** El texto cifrado, con todos los trozos de un mismo intento; null si falta alguno, no es un texto o es demasiado largo. */
        fun junta(trozos: List<String>): String? {
            val g = LinkedHashMap<String, HashMap<Int, String>>()
            for (j in trozos) try {
                val o = JSONObject(j); val n = o.optInt("n"); val i = o.optInt("i", -1)
                if (o.optString("t") != "c" || o.optInt("ro") != 0 || n !in 1..TrozosBt.MAX_TROZOS || i !in 0 until n) continue
                g.getOrPut(o.optString("a") + "|" + n) { HashMap() }[i] = o.optString("d")
            } catch (e: Exception) { }
            for ((k, m) in g) { val n = k.substringAfterLast('|').toInt(); if (m.size == n && m.values.sumOf { it.length } <= AvisoDescifra.MAX_PACKED) return (0 until n).joinToString("") { m[it]!! } }
            return null
        }
    }

    // Por internet: los trozos vienen sueltos y quedan cifrados para la app; aquí, en memoria y con tope, hasta tenerlos todos
    private class Abierto(val n: Int) { val l = HashMap<Int, String>(); var letras = 0; var grupo = ""; var at = 0L }
    private val abiertos = LinkedHashMap<String, Abierto>()
    class Entero(val msgId: String, val grupo: String, val paquete: String)

    /** Un paquete de [nx] que llega por internet: el mensaje entero si este era el trozo que faltaba; si no, null. */
    @Synchronized fun llega(nx: String, p: String): Entero? {
        if (p.length < 20 || p.length > TrozosBt.MAX_TROZO + 4000 || !p.startsWith("{") || !p.contains("\"t\":\"c\"") || SafeJson.reject(p)) return null
        val o = try { JSONObject(p) } catch (e: Exception) { return null }
        val m = o.optString("m"); val n = o.optInt("n"); val i = o.optInt("i", -1)
        if (o.optString("t") != "c" || m.isEmpty() || m.length > 80 || n !in 1..MAX_TROZOS || i !in 0 until n) return null
        abiertos.values.removeAll { now() - it.at > OLVIDA_MS }
        val k = nx + "|" + m + "|" + o.optString("a").take(40) + "|" + n
        val e = abiertos.remove(k) ?: Abierto(n)
        e.at = now(); if (i == 0) e.grupo = NetBg.groupOf(p)
        if (e.l.put(i, p) == null) e.letras += p.length
        if (e.l.size == n) return junta(e.l.values.toList())?.let { Entero(m, e.grupo, it) }
        if (e.letras > AvisoDescifra.MAX_PACKED) return null // demasiado largo: su aviso se queda como está
        abiertos[k] = e; while (abiertos.size > MAX_ABIERTOS) abiertos.remove(abiertos.keys.first())
        return null
    }
}

/**
 * D-8b (lectura en frío): el texto de un mensaje en trozos se abre UNA vez, cuando está entero y su aviso puesto, en cualquier orden. Sin esto,
 * repetir su primer trozo (se ve en el aire, y su sello no caduca) hacía leer el buzón y descifrar otra vez con cada copia.
 */
class AvisoUnaVez(private val max: Int = 200) {
    private val m = object : LinkedHashMap<String, Boolean>() { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Boolean>?) = size > max } // → ¿ya se abrió?
    private fun k(from: String, msgId: String) = from.lowercase() + "|" + msgId
    @Synchronized fun entero(from: String, msgId: String) { if (k(from, msgId) !in m) m[k(from, msgId)] = false }
    /** Con el aviso ya puesto: true la primera vez que además está entero. */
    @Synchronized fun toca(from: String, msgId: String): Boolean { if (m[k(from, msgId)] != false) return false; m[k(from, msgId)] = true; return true }
}
