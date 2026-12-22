package com.nexo.ble

/**
 * Un relé de la escucha nativa (sacado de NetBg.kt el 22-12) con SU marca (F-25) y su límite de identificación (F-33).
 * lo (fase 1): relé de reserva que solo se ESCUCHA (no se publica en él salvo que un contacto lea ahí); pause: su pausa para publicar tras
 * un «no» (RelayPolicy.note), compartida con la app; sentT/okT/cupo: tope aprendido (RelayPolicy.cupoRele).
 *
 * MARCA (F-25): el `since` común sube con lo que entrega CUALQUIER relé; el que estuvo caído (o aún no abrió) guardaba cosas más viejas y
 * no se le pedían. gapSince = desde cuándo hay que pedirle lo suyo (-1 = va en vivo, al día); se fija antes de conectar y al caerse, y se
 * borra con su EOSE. gapAsked = ya se le pidió por esta conexión y se espera ese EOSE.
 *
 * IDENTIFICARSE (F-33): un «too many auth attempts» no es un límite de publicar: ni AUTH ni conexión nueva en ese relé hasta que pase.
 */
internal class NetBgRele(val url: String) {
    @Volatile var ws: WsClient? = null; var retryAt = 0L; var fails = 0; var authed = false; var openedAt = 0L; var closedAt = 0L
    @Volatile var lo = false; @Volatile var pause: RelayPolicy.Pause? = null
    val sentT = ArrayDeque<Long>(); val okT = ArrayDeque<Long>(); @Volatile var cupo: RelayPolicy.Cupo? = null

    @Volatile var gapSince = -1L; @Volatile var gapAsked = false
    private var gapConn = -1L // la marca con la que empezó esta conexión: un EOSE de antes de identificarse no vale
    /** Se cayó o se soltó: lo suyo queda por pedir. Con margen, porque otro relé pudo entregar algo más nuevo antes de que él diera lo suyo. */
    @Synchronized fun deja(since: Long, piso: Long) { if (gapSince < 0) gapSince = maxOf(since - MARGEN_MS, minOf(piso, since)); gapAsked = false }
    @Synchronized fun conecta(since: Long) {
        if (gapSince < 0) gapSince = since
        gapAsked = false; gapConn = gapSince; authed = false; openedAt = 0L
        reto = ""; repide = false; firmadas.clear(); authIds.clear()
    }
    @Synchronized fun debe(desde: Long) { gapSince = if (gapSince < 0) desde else minOf(gapSince, desde); gapAsked = false }
    @Synchronized fun eose() { if (gapAsked && ws != null) { gapAsked = false; gapSince = -1L } }
    @Synchronized fun olvida() { gapSince = -1L; gapAsked = false }

    /** Toca firmarle lo que falte y volver a pedirle (cambiaron las etiquetas o hubo un límite); con un límite en marcha, espera. */
    @Volatile var repide = false
    var reto = ""; private set
    private val firmadas = HashSet<String>(); private val authIds = HashMap<String, String>() // sin contestar: id del AUTH → etiqueta
    /** Un reto distinto deja sin valor lo firmado con el anterior. */
    @Synchronized fun nuevoReto(c: String) { if (c != reto) { reto = c; firmadas.clear(); authIds.clear() } }
    private var authLim: RelayPolicy.Pause? = null
    fun authHasta(now: Long): Long = authLim?.hasta?.takeIf { it > now } ?: 0L
    /** De estas etiquetas, las que aún no se firmaron en esta conexión (con un límite en marcha, ninguna). */
    @Synchronized fun porFirmar(pubs: Collection<String>, now: Long): List<String> =
        if (reto.isEmpty() || authHasta(now) > 0) emptyList() else pubs.filter { it !in firmadas }.take(MAX_AUTH)
    @Synchronized fun firmada(pub: String, evId: String, now: Long) { firmadas.add(pub); authIds[evId] = pub; authAt = now }
    private var authAt = 0L
    /** Aceptó alguna y no contesta a las demás: se le pide ya con las que valen. */
    @Synchronized fun authTarda(now: Long): Boolean = (authed && authIds.isNotEmpty() && now - authAt > 3000).also { if (it) { authVistos.addAll(authIds.keys); authIds.clear() } }
    @Synchronized fun esAuth(evId: String) = evId in authIds || evId in authVistos
    /** Respuesta a una identificación mía. true = ya contestó a todas y alguna valió: toca (volver a) pedirle lo suyo. */
    @Synchronized fun authContesta(evId: String, ok: Boolean): Boolean {
        if (authIds.remove(evId) == null) return false
        authVistos.add(evId); if (authVistos.size > 200) authVistos.remove(authVistos.first())
        if (ok && !authed) { authed = true; if (gapConn >= 0) { gapSince = if (gapSince < 0) gapConn else minOf(gapSince, gapConn); gapAsked = false } }
        return authIds.isEmpty() && authed
    }
    private val authVistos = LinkedHashSet<String>()
    /** El relé limita la identificación. evId = el AUTH que rechazó: esa etiqueta se vuelve a firmar cuando pase. true = límite nuevo. */
    @Synchronized fun authLimita(msg: String, now: Long, evId: String = ""): Boolean {
        authIds[evId]?.let { firmadas.remove(it); repide = true }
        if (authHasta(now) > 0) return false
        authLim = RelayPolicy.note(authLim, msg, now) ?: return false
        return true
    }

    companion object {
        const val MARGEN_MS = 60_000L
        const val MAX_AUTH = 40
        private val AUTH_LIM = Regex("too many auth", RegexOption.IGNORE_CASE) // el mismo que la app (net_relays.js AUTH_LIM)
        fun esLimiteAuth(msg: String): Boolean = AUTH_LIM.containsMatchIn(msg)
    }
}
