package com.nexo.ble

import org.json.JSONObject

/**
 * F-28 (dueño 22-12): «Rechazar» con la app cerrada o congelada le llega al que llama al momento (antes, «Llamando…» hasta «No contesta»).
 * La señal de rechazo de la app va cifrada de punta a punta y el nativo no la puede hacer; lo que sí tiene es la clave con la que firma las ✓✓.
 * El rechazo es la ✓✓ de SU oferta con `cr` = firma de «call_no|oferta|yo|él»: una app anterior ve una ✓✓ normal y la nueva deja de
 * llamar. Va atado a esa oferta: nadie sin la clave lo puede hacer, y repetido no sirve para otra llamada.
 * Sale por el enlace por donde llegó la oferta (cameFrom) y por internet (NetBg.rejectCall); el que llama se queda con el primero.
 * Sin Android: se prueba en JVM (CallRejectTest).
 */
object CallReject {
    const val MAX_LINKS = 4 // enlaces por oferta: la misma puede llegar por Bluetooth y Wi-Fi (o repetida por un tercero: no desplaza al primero)
    private const val MAX_OFFERS = 8
    private const val TOPE_MS = 20_000L
    private class Via(val me: String) { val links = LinkedHashMap<String, (String) -> Unit>() }
    private val vias = LinkedHashMap<String, Via>()

    /** Suena una oferta que llegó por un enlace (Bluetooth o Wi-Fi): por ahí se contesta. */
    @Synchronized fun cameFrom(from: String, offer: String, me: String, link: String, send: (String) -> Unit) {
        val v = vias.getOrPut(from.lowercase() + "|" + offer) { Via(me.lowercase()) }
        if (link in v.links || v.links.size < MAX_LINKS) v.links[link] = send
        while (vias.size > MAX_OFFERS) vias.remove(vias.keys.first())
    }

    /** sign(campos) = la firma corta de la pareja, o null sin su clave (entonces no se dice nada). */
    fun payload(me: String, from: String, offer: String, now: Long, sign: (String) -> String?): String? {
        if (me.isEmpty() || from.isEmpty() || offer.isEmpty()) return null
        val a = sign("ack|$offer|$me|$from") ?: return null
        val cr = sign("call_no|$offer|$me|$from") ?: return null
        return JSONObject().put("v", 1).put("type", "ack").put("msgId", offer).put("from", me).put("ts", now).put("a", a).put("cr", cr).toString()
    }

    fun send(from: String, offer: String, sign: (String, String) -> String?) {
        val f = from.lowercase()
        val v = synchronized(this) { vias.remove("$f|$offer") } ?: return
        val json = payload(v.me, f, offer, System.currentTimeMillis()) { sign(f, it) } ?: return
        v.links.values.forEach { s -> try { s(json) } catch (e: Exception) { } } // un enlace caído no quita los demás
    }

    /** Sin un relé abierto ahora (o el proceso acaba de volver): se insiste unos 20 s, lo que aún puede estar llamando el otro. */
    fun insist(sleep: (Long) -> Unit = { Thread.sleep(it) }, ahora: () -> Long = { System.nanoTime() / 1_000_000 }, once: () -> Boolean): Boolean {
        val t0 = ahora() // lo que tarde cada intento también cuenta
        for (i in 0..10) { if (i > 0) { if (ahora() - t0 >= TOPE_MS) break; sleep(2000) }; if (once()) return true }
        return false
    }
}

/**
 * El rechazo por internet hasta que un relé diga que lo tiene: escrito en una conexión que ya estaba muerta se perdía, y quien llama seguía
 * oyendo el tono. CallReject.insist pregunta cada 2 s: sin respuesta en ESPERA_MS se rehacen las conexiones que no contestan y sale otra vez,
 * [VECES] como mucho. Es siempre el MISMO sobre: ni el relé ni quien llama lo cuentan dos veces.
 */
internal class RechazoNet {
    private class R(val ev: JSONObject) { @Volatile var ok = false; var n = 0; var at = 0L }
    private val m = LinkedHashMap<String, R>()
    @Synchronized private fun de(k: String, sobre: () -> JSONObject?): R? = m[k] ?: sobre()?.let { ev -> R(ev).also { m[k] = it; while (m.size > 8) m.remove(m.keys.first()) } }
    @Synchronized fun llego(evId: String) { if (m.isNotEmpty()) m.values.forEach { if (it.ev.optString("id") == evId) it.ok = true } }

    /** Un paso (en su hilo: puede esperar). ¿Ya lo tiene algún relé? */
    fun paso(bg: NetBg, k: String, sobre: () -> JSONObject?, manda: (JSONObject) -> Boolean): Boolean {
        val r = de(k, sobre) ?: return false
        if (r.ok) return true
        if (!bg.hayRed()) return false // sin red no se gasta una vez ni se rehace lo que puede seguir vivo al volver
        if (r.n >= VECES || (r.n > 0 && reloj() - r.at in 0 until ESPERA_MS)) return false
        if (r.n > 0) { // 1 ms callada: se pregunta a todas; la que contesta no se toca
            NetBgVida.repasa(bg, 0, 2_000L); var i = 0; while (i++ < 20 && bg.openUrls().isEmpty()) Thread.sleep(100)
            if (r.ok) return true
        }
        if (manda(r.ev)) { r.n++; r.at = reloj() }
        return r.ok
    }
    companion object { @Volatile var reloj: () -> Long = { System.currentTimeMillis() }; const val VECES = 3; const val ESPERA_MS = 3_000L }
}
