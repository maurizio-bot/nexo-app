package com.nexo.ble

import org.json.JSONObject
import java.security.MessageDigest

/**
 * S10 z1 (15-12, validador 18:10): con la app cerrada, «es contacto» no se decide por el NEXO ID que dice el pedido (`from` lo conoce
 * cualquiera que haya visto el ID de un contacto). El pedido kx trae `kt` = HMAC con la llave de la pareja sobre "kx|from|nn|ts"
 * (la misma «nexo-ack|» del resto de confirmaciones); solo con `kt` válida, ts reciente (±10 min) y nonce no repetido se da el nombre.
 */
internal object KxProof {
    private const val SKEW_MS = 10 * 60 * 1000L
    private val vistos = LinkedHashMap<String, Long>()

    /** [tag] calcula el HMAC de los campos con la llave de `from` (null si no hay llave). Pura salvo el cache de nonces. */
    fun ok(json: String, now: Long, tag: (String, String) -> String?): Boolean = try {
        val o = JSONObject(json)
        val from = o.optString("from").trim().lowercase(); val nn = o.optString("nn"); val kt = o.optString("kt"); val ts = o.optLong("ts", 0L)
        if (from.isEmpty() || nn.isEmpty() || kt.isEmpty() || ts <= 0L || Math.abs(now - ts) > SKEW_MS) false
        else {
            val esperado = tag(from, "kx|$from|$nn|$ts")
            if (esperado == null || !MessageDigest.isEqual(esperado.toByteArray(), kt.toByteArray())) false
            else synchronized(vistos) {
                val k = "$from|$nn"
                if (vistos.containsKey(k)) false
                else { vistos[k] = now; while (vistos.size > 64) vistos.remove(vistos.keys.first()); true }
            }
        }
    } catch (e: Exception) { false }

    /** La tarjeta sin el nombre del teléfono ni la build. La firma cubre from|pk|ts|nonce: quitarlos no la rompe. */
    fun sinNombre(card: String): String = try { JSONObject(card).apply { remove("nm"); remove("bd") }.toString() } catch (e: Exception) { card }

    fun reset() { synchronized(vistos) { vistos.clear() } }
}
