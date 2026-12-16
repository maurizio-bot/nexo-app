package com.nexo.ble

import java.util.concurrent.ConcurrentHashMap

/**
 * S24 (P-33a, 3341): claves de los agregados de cerca EN CURSO con caducidad. Antes duraban hasta el siguiente setAddKeys o hasta borrar la
 * cuenta. Ahora cada vez que la app las da (reemplazo del conjunto) se sella la hora, y pasado [TTL_MS] sin que la app las renueve
 * caducan solas: [get] devuelve null y borra la entrada. La app las re-da cada 10 min mientras el agregado siga. Pura (reloj inyectable):
 * sin Android, probada en JVM (AddKeysTtlTest). No hace contacto a nadie: solo firma/comprueba la prueba de vida del enlace.
 */
class AddKeysTtl(private val ttlMs: Long = TTL_MS) {
    // Un solo mapa clave→(bytes, sello): replace y get nunca ven una clave sin su sello (antes dos mapas: una carrera dejaba sello 0 y borraba una vigente).
    private class Ent(val key: ByteArray, val at: Long)
    private val m = ConcurrentHashMap<String, Ent>()

    /** Reemplaza el conjunto y renueva la hora de todo lo dado (lo que no viene se va). [now] debe ser monótono (elapsedRealtime). */
    fun replace(nuevas: Map<String, ByteArray>, now: Long) {
        nuevas.forEach { (nx, k) -> m[nx] = Ent(k, now) }
        m.keys.retainAll(nuevas.keys)
    }
    /** La clave vigente (now - sello <= TTL) o null; la caducada se borra SOLO si sigue siendo esa misma entrada (no pisa una renovada a la vez). */
    fun get(nx: String, now: Long): ByteArray? {
        val e = m[nx] ?: return null
        if (now - e.at > ttlMs) { m.remove(nx, e); return null }
        return e.key
    }
    fun clear() { m.clear() }
    fun size(): Int = m.size

    companion object { const val TTL_MS = 30L * 60_000L }
}
