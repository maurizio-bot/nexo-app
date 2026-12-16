package com.nexo.ble

import java.util.concurrent.ConcurrentHashMap

/**
 * S24 (P-33a, 3341): claves de los agregados de cerca EN CURSO con caducidad. Antes duraban hasta el siguiente setAddKeys o hasta borrar la
 * cuenta. Ahora cada vez que la app las da (reemplazo del conjunto) se sella la hora, y pasado [TTL_MS] sin que la app las renueve
 * caducan solas: [get] devuelve null y borra la entrada. La app las re-da cada 10 min mientras el agregado siga. Pura (reloj inyectable):
 * sin Android, probada en JVM (AddKeysTtlTest). No hace contacto a nadie: solo firma/comprueba la prueba de vida del enlace.
 */
class AddKeysTtl(private val ttlMs: Long = TTL_MS) {
    private val keys = ConcurrentHashMap<String, ByteArray>()
    private val ts = ConcurrentHashMap<String, Long>()

    /** Reemplaza el conjunto y renueva la hora de todo lo dado (lo que no viene se va). */
    fun replace(m: Map<String, ByteArray>, now: Long) {
        keys.keys.retainAll(m.keys); ts.keys.retainAll(m.keys)
        keys.putAll(m); m.keys.forEach { ts[it] = now }
    }
    fun get(nx: String, now: Long): ByteArray? {
        val k = keys[nx] ?: return null
        val t = ts[nx] ?: 0L
        if (now - t > ttlMs) { keys.remove(nx); ts.remove(nx); return null }
        return k
    }
    fun clear() { keys.clear(); ts.clear() }
    fun size(): Int = keys.size

    companion object { const val TTL_MS = 30L * 60_000L }
}
