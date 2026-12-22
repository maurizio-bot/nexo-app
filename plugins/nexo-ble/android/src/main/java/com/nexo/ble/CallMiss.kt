package com.nexo.ble

/**
 * F-67 (22-12, dueño: «como un WhatsApp»): la llamada que suena en el aviso del teléfono y qué queda de ella. Si nadie la atiende (cuelga el
 * que llama, se acaba el timbre u otra llamada ocupa su aviso) queda «Llamada perdida»; contestada o rechazada, nunca. Una vez por oferta:
 * el nativo y la app (que se puede enterar mucho después, al descongelarse) hablan de la misma por el id de su mensaje, como CallDedupe.
 * Sin dependencias de Android: se prueba en JVM (CallMissTest).
 */
class CallMiss {
    class Call(from: String, val name: String, val video: Boolean, val offer: String, val at: Long = 0) { val from = from.lowercase() }
    companion object { const val RING_MS = 45_000L } // lo que dura el aviso que suena (setTimeoutAfter)

    private var cur: Call? = null
    private val closed = LinkedHashSet<String>() // ofertas ya cerradas: avisadas como perdidas, contestadas o rechazadas
    val from: String @Synchronized get() = cur?.from ?: ""
    val offer: String @Synchronized get() = cur?.offer ?: ""

    private fun close(c: Call): Boolean {
        if (c.offer.isEmpty()) return true
        val first = closed.add(c.from + "|" + c.offer)
        if (closed.size > 100) closed.remove(closed.first())
        return first
    }

    /** Empieza a sonar. Devuelve la de OTRA persona a la que le quita el aviso (perdida), si seguía sonando. */
    @Synchronized fun ring(from: String, name: String, video: Boolean, offer: String, now: Long): Call? {
        val prev = cur; cur = Call(from, name, video, offer, now)
        return prev?.takeIf { it.from != from.lowercase() && now - it.at < RING_MS && close(it) }
    }
    /** Contestada o rechazada: nunca será «perdida», aunque la app se entere tarde de que el otro colgó. */
    @Synchronized fun attended() { cur?.let { close(it) }; cur = null }

    /** Terminó sin atender. hidden: lo dice la app oculta (sonó a la vista, sin aviso del teléfono). null = nada que avisar. */
    @Synchronized fun missed(from: String, name: String = "", video: Boolean = false, offer: String = "", hidden: Boolean = false): Call? {
        val f = from.lowercase(); val c = cur
        if (c != null && c.from == f) { cur = null; return c.takeIf { close(it) } }
        return if (hidden && f.isNotEmpty()) Call(f, name, video, offer).takeIf { close(it) } else null
    }
    /** El sistema quitó el aviso a los [shownMs] de ponerlo: por tiempo = perdida; antes = lo quitó el usuario y sigue llamando. */
    @Synchronized fun expired(from: String, name: String, video: Boolean, offer: String, shownMs: Long): Call? {
        if (shownMs < RING_MS - 1000) return null
        val c = Call(from, name, video, offer)
        if (cur?.from == c.from && cur?.offer == offer) cur = null
        return c.takeIf { close(it) }
    }
}
