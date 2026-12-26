package com.nexo.ble

/**
 * F-67 (22-12, dueño: «como un WhatsApp»): la llamada que suena en el aviso del teléfono y qué queda de ella. Si nadie la atiende (cuelga el
 * que llama, se acaba el timbre u otra llamada ocupa su aviso) queda «Llamada perdida»; contestada o rechazada, nunca. Una vez por oferta:
 * el nativo y la app (que se puede enterar mucho después, al descongelarse) hablan de la misma por el id de su mensaje, como CallDedupe.
 * F-29: suenan hasta DOS a la vez (las que admite la app), cada una en su aviso: la segunda no le quita el timbre a la primera.
 * Sin dependencias de Android: se prueba en JVM (CallMissTest).
 */
class CallMiss {
    class Call(from: String, val name: String, val video: Boolean, val offer: String, val at: Long = 0) { val from = from.lowercase() }
    companion object {
        const val RING_MS = 45_000L // lo que dura el aviso que suena (setTimeoutAfter)
        const val CABEN = 2 // llamadas que suenan a la vez
        /** Primer número de los cuatro botones (PendingIntent) del aviso de ese contacto. */
        fun botones(from: String): Int = 0x20000000 + (from.lowercase().hashCode() and 0x3ffffff) * 4
    }

    private val cur = arrayOfNulls<Call>(CABEN)
    private val closed = LinkedHashSet<String>() // ofertas ya cerradas: avisadas como perdidas, contestadas o rechazadas

    /** En qué aviso (0 o 1) suena la llamada de esa persona; -1 si no suena. */
    @Synchronized fun slot(from: String): Int { val f = from.lowercase(); return cur.indexOfFirst { it?.from == f } }
    /** ¿Suena alguna? (pasado el timbre ya no cuenta, aunque nadie la haya quitado) */
    @Synchronized fun alguna(now: Long): Boolean = cur.any { it != null && now - it.at < RING_MS }
    /** La oferta que suena de esa persona ("" = una build anterior no la decía); null si no suena. */
    @Synchronized fun offerOf(from: String): String? = slot(from).let { if (it < 0) null else cur[it]?.offer }

    private fun close(c: Call): Boolean {
        if (c.offer.isEmpty()) return true
        val first = closed.add(c.from + "|" + c.offer)
        if (closed.size > 100) closed.remove(closed.first())
        return first
    }

    // F-197: las que su dueño colgó, suenen o no: su aviso puede ir por detrás (espera a la app al volver, o el relé da lo nuevo antes)
    private val colgadas = LinkedHashSet<String>()
    @Synchronized fun colgo(from: String, offer: String) {
        if (offer.isEmpty()) return
        colgadas.add(from.lowercase() + "|" + offer); if (colgadas.size > 100) colgadas.remove(colgadas.first())
    }
    @Synchronized fun yaColgada(from: String, offer: String): Boolean = (from.lowercase() + "|" + offer) in colgadas

    /** Empieza a sonar: en su aviso, en uno libre o en el de la que lleva más tiempo. Devuelve la que lo pierde (perdida), si seguía sonando. */
    @Synchronized fun ring(from: String, name: String, video: Boolean, offer: String, now: Long): Call? {
        var i = slot(from)
        if (i < 0) i = cur.indexOfFirst { it == null || now - it.at >= RING_MS }
        if (i < 0) i = cur.indices.minByOrNull { cur[it]?.at ?: 0L } ?: 0
        val prev = cur[i]; cur[i] = Call(from, name, video, offer, now)
        return prev?.takeIf { it.from != from.lowercase() && now - it.at < RING_MS && close(it) }
    }
    /** Contestada o rechazada: nunca será «perdida», aunque la app se entere tarde de que el otro colgó. Sin [from], todas. */
    @Synchronized fun attended(from: String = "") {
        for (i in cur.indices) cur[i]?.let { if (from.isEmpty() || it.from == from.lowercase()) { close(it); cur[i] = null } }
    }

    /** Terminó sin atender. hidden: lo dice la app oculta (sonó a la vista, sin aviso del teléfono). null = nada que avisar. */
    @Synchronized fun missed(from: String, name: String = "", video: Boolean = false, offer: String = "", hidden: Boolean = false): Call? {
        val f = from.lowercase(); val i = slot(f)
        if (i >= 0) { val c = cur[i]; cur[i] = null; return c?.takeIf { close(it) } }
        return if (hidden && f.isNotEmpty()) Call(f, name, video, offer).takeIf { close(it) } else null
    }
    /** El sistema quitó el aviso a los [shownMs] de ponerlo: por tiempo = perdida; antes = lo quitó el usuario y sigue llamando. */
    @Synchronized fun expired(from: String, name: String, video: Boolean, offer: String, shownMs: Long): Call? {
        if (shownMs < RING_MS - 1000) return null
        val c = Call(from, name, video, offer); val i = slot(from)
        if (i >= 0 && cur[i]?.offer == offer) cur[i] = null
        return c.takeIf { close(it) }
    }
}
