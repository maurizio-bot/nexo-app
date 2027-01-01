package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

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

    private var fueraAt = 0L
    /** ¿Cuenta como «dónde leo»? F-85, como la app (_leoAbiertos): abierto, o abriendo o caído hace menos de 30 s; si no, los demás recibían
     *  todas mis etiquetas, y una identificación con cada una, por un relé que volvía a los segundos. */
    @Synchronized fun cuenta(now: Long = System.currentTimeMillis()): Boolean {
        if (ws?.open == true) { fueraAt = 0L; return true }
        if (fueraAt == 0L || now < fueraAt) fueraAt = now
        return now - fueraAt < FUERA_MS
    }

    /** La conexión deja de ser la de este relé (por: MedidaRed.cierra), sin contar como caída. La cierra quien llama. */
    fun suelta(por: String): WsClient? { val w = ws ?: return null; MedidaRed.cierra(url, por); ws = null; authed = false; openedAt = 0L; closedAt = 0L; return w }

    // F-88: la conexión de antes (por datos, al pasar a un Wi-Fi estable) sigue recibiendo hasta que la nueva entrega lo suyo (EOSE), VIEJA_MS como mucho
    @Volatile var vieja: WsClient? = null; private set
    private var viejaAt = 0L
    fun releva(w: WsClient) { sinVieja(); mismaRed = false; synchronized(this) { vieja = w }; viejaAt = System.currentTimeMillis() }
    /** [solo]: si aún es esa. */
    fun sinVieja(solo: WsClient? = null) { val w = synchronized(this) { vieja?.takeIf { solo == null || it === solo }?.also { vieja = null } } ?: return; hereda(w); w.corta(); ws?.let { saca(it) } }
    fun viejaTarda(now: Long) { if (vieja != null && now - viejaAt !in 0..VIEJA_MS && !viejaSube(now) && !unica()) sinVieja(); ws?.let { saca(it) } }
    // F-102: por la misma red y ya contestó lo que subía: vive. Si el relé no admite otra, es la única que oye: se queda hasta que la nueva entregue.
    @Volatile private var mismaRed = false
    private fun unica() = mismaRed && ws?.open != true && vieja?.let { it.open && !it.ocupada } == true
    /** La nueva ya entregó lo suyo: la de antes sobra, salvo que aún suba algo grande (F-102): entonces solo deja de recibir. */
    fun viejaEose(now: Long, sub: String) { if (viejaSube(now)) vieja?.send("[\"CLOSE\",\"$sub\"]") else sinVieja() }
    private fun viejaSube(now: Long) = vieja?.sube(now) == true
    // F-102: calla con algo grande a medias: no se sabe si va lenta o está muerta. No se elige: se abre otra al lado (por ella se oye y salen los
    // textos, también los que hacían cola aquí) y esta acaba lo que ya iba saliendo, con el tope de WsCarga. Una sola: si ya había otra, false.
    // Lo que hacía cola en una conexión que se deja, por lo que sea, vuelve aquí hasta que haya otra: el rechazo de una llamada y la ✓✓ no están en
    // la bandeja, y quien llama seguía oyendo el tono.
    private class Falta(val f: String, val t: Long)
    private val falta = ArrayDeque<Falta>()
    @Synchronized private fun guarda(l: List<String>, t: Long) { l.forEach { f -> if (falta.none { it.f == f }) falta.addLast(Falta(f, t)) }; while (falta.size > WsCola.MAX_CHICO) falta.removeFirst() }
    fun hereda(w: WsClient, cierra: Boolean = true) = guarda(w.sueltaCola(cierra), System.currentTimeMillis())
    /** El relé ya lo tiene (lo acabó la de antes): no sale otra vez. */
    @Synchronized fun llego(evId: String) { if (evId.isNotEmpty()) falta.removeAll { evId in it.f } }
    fun alLado(w: WsClient, now: Long): Boolean { if (vieja != null || !w.sube(now)) { hereda(w); return false }; hereda(w, false); releva(w); mismaRed = true; return true }
    /** Sale por [w]; lo que no admita se queda para la siguiente, y si el relé pidió parar, para cuando acabe (cada vuelta: viejaTarda). */
    fun saca(w: WsClient) {
        if (!w.open || (pause?.hasta ?: 0L) > reloj()) return
        val now = System.currentTimeMillis(); val l = synchronized(this) { if (falta.isEmpty()) return; falta.filter { now - it.t in 0..FALTA_MS }.also { falta.clear() } }
        l.forEach { if (!w.send(it.f)) guarda(listOf(it.f), it.t) }
    }

    @Volatile var gapSince = -1L; @Volatile var gapAsked = false
    // La marca con la que empezó esta conexión (o este cambio de etiquetas): vale hasta que se le pidió con TODAS aceptadas. Un relé que
    // contesta «no hay más» sin decir que falta identificarse borraba gapSince antes de tiempo.
    private var gapConn = -1L
    /** Se cayó, se soltó o cambiaron sus etiquetas: lo suyo queda por pedir. Con margen, porque otro relé pudo entregar algo más nuevo antes. */
    @Synchronized fun deja(since: Long, piso: Long) {
        oye()
        // F-215: una conexión que murió callada no oyó nada desde su última trama, aunque otro relé entregara después
        if (gapSince < 0) { val b = minOf(since, ws?.vida ?: since); gapSince = maxOf(b - margen, minOf(if (base > 0) base else piso, b)) }
        gapConn = if (gapConn < 0) gapSince else minOf(gapConn, gapSince); gapAsked = false
    }
    // F-240: con la app a la vista, la conexión ya identificada con cada etiqueta espera sin nada pedido (NetBgDescansa)
    val descansa = NetBgDescansa(); @Volatile private var callaba = false
    /** Se cortó porque, al despertarla, no contestaba: no es un relé que falla, se abre otra ya. */
    fun estabaMuerta() = callaba.also { callaba = false }
    /** La app vuelve: ¿se queda [w] esperando? Solo si de verdad ahorra firmas y no le falta nada por contestar. */
    fun aDescansar(w: WsClient, sub: String, now: Long): Boolean {
        val usa = descansa.usada(w) && w.open; val vale = limpia(w, now) && (usa || !w.ocupada); if (!vale && !usa) return false
        descansa.guarda(w, sub, !vale); return true
    }
    @Synchronized private fun limpia(w: WsClient, now: Long) = w.open && !una && !cerrada && !soloAceptadas && !porLotes && !repide && pend.isEmpty() && porEose == 0 && aceptadas.size >= NetBgDescansa.MINIMO && authHasta(now) == 0L
    /** La app la quiere usar: la de la escucha o la que descansa, si está limpia. null = que abra la suya. La respuesta: su reto y lo ya firmado en ella. */
    fun presta(dice: (String?) -> Unit): Pair<NetBgDescansa.Prestada, JSONObject>? {
        val w = ws ?: descansa.ws ?: return null; if (!descansa.viva(w)) return null
        val x = synchronized(this) { if (!limpia(w, System.currentTimeMillis()) || reto.isEmpty() || !aceptadas.containsAll(firmadas)) return null; JSONObject().put("reto", reto).put("pubs", JSONArray(firmadas)) }
        val p = descansa.Prestada(w, dice, x.getString("reto"), { pub, id -> firmada(pub, id, System.currentTimeMillis()) }, { id, ok, por ->
            if (!ok && esLimiteAuth(por)) authLimita(por, System.currentTimeMillis(), id) else authContesta(id, ok, por)
        }, { if (ws === w) callaba = true })
        descansa.presta(p); return p to x
    }
    /** La app se oculta: true = la que descansaba vuelve a ser la de este relé, ya identificada; falta pedirle. [pubs] = lo que le puede tocar
     *  (también mi buzón de solicitudes de días atrás, que es de todos los relés aunque hoy no se pida). */
    fun despierta(since: Long, pubs: Collection<String>): Boolean {
        val w = descansa.toma() ?: return false; val s = pubs.toSet()
        synchronized(this) {
            if (!una && reto.isNotEmpty() && s.containsAll(firmadas)) { // SEG-3: si sobra una de las firmadas, conexión nueva
                if (gapSince < 0) gapSince = since
                gapAsked = false; gapConn = gapSince; authed = true; repide = false; porLotes = false; cerrada = false
                oyo = false; viejasPed = false; viejasOk = false; pedidas = emptySet(); alPedir = emptySet(); porEose = 0
                openedAt = System.currentTimeMillis(); closedAt = 0L; ws = w
                if (w.open) { callaba = false; NetBgDescansa.vigila(w, openedAt) { callaba = true }; return true }
                ws = null
            }
        }
        w.close(); return false
    }
    @Synchronized fun conecta(since: Long) {
        if (gapSince < 0) gapSince = since
        gapAsked = false; gapConn = gapSince; authed = false; openedAt = 0L
        reto = ""; repide = false; porLotes = false; soloAceptadas = false; unaN = 0; aceptadas.clear(); firmadas.clear(); pend.clear(); pubDe.clear(); deAntes.clear()
        oyo = false; viejasPed = false; viejasOk = false; pedidas = emptySet(); porEose = 0; if (mas) { mas = false; loteAt = 0L }
    }
    // F-215 (NetBgOido): lo que se puede dar por oído. base = desde dónde se le pidió en esta escucha (la marca de la app); -1 = sin marca suya
    @Volatile var margen = MARGEN_MS; @Volatile var base = -1L; private var tocado = false; private var quiere: Set<String>? = null; private var quiereDia = 0L; private var pedidoAt = 0L
    @Synchronized fun pedidasSi(f: (String) -> Boolean): List<String> = pedidas.toList().filter(f)
    @Volatile var soloVivo: Set<String> = emptySet(); @Volatile var desdeMin = -1L // lo más atrás que se le pidió en esta escucha (NetBgAtraso)
    /** Ya dio lo guardado: lo que llegue ahora es en vivo. */
    @Synchronized fun enVivo() = porEose == 0 && gapSince < 0
    // F-266: al ocultarse, la app seguía viva y oyendo, y aun así se bajaban otra vez los 2 min de margen de cada relé. Ahora se pide desde lo último
    // que ella oyó ([corto]); el trozo de antes ([largo] a [corto]), aparte y una vez, si en [largoMs] desde que esta ya va en vivo no demuestra que su
    // conexión seguía viva ([vale]). Hasta tenerlo, lo oído aquí no pasa de [largo] ([hasta]).
    private var largo = -1L; private var corto = -1L; private var largoAt = 0L; private var largoPed = false
    @Synchronized fun desdeLaApp(entero: Long, co: Long?) { val c = co ?: 0L; base = entero; largoAt = 0L; largoPed = false; corto = c; largo = if (c > entero) entero else -1L; debe(maxOf(c, entero)) }
    @Synchronized fun vale() { if (enVivo() && ws?.open == true) largo = -1L }
    @Synchronized fun debeLargo() = largo >= 0 && ws?.open == true
    @Synchronized fun largoFin() { if (largoPed) largo = -1L }
    /** La petición de ese trozo, cuando toca (una por conexión). */
    @Synchronized fun pideLargo(kind: Int, now: Long): String? {
        if (largo < 0) return null
        if (ws?.open != true || !enVivo() || cerrada || porLotes || repide || pend.isNotEmpty() || pedidas.isEmpty()) { largoAt = 0L; largoPed = false; return null }
        if (largoAt == 0L || now < largoAt) largoAt = now
        if (largoPed || now - largoAt < largoMs) return null
        largoPed = true
        return JSONArray(listOf("REQ", LARGO_SUB, JSONObject().put("kinds", JSONArray(listOf(kind))).put("#p", JSONArray(pedidas.toList())).put("since", largo / 1000).put("until", corto / 1000 + 1))).toString()
    }
    @Synchronized fun empieza() { largo = -1L; desdeMin = -1L; base = -1L; tocado = false; quiere = null }
    @Synchronized fun toca() { if (quiere != null) tocado = true }
    /** Las etiquetas que le tocan. Una que gana a medias (cambió el reparto, un contacto nuevo) solo se le pide desde hace poco: no se da por oída.
     *  Las del día nuevo, sí: nada suyo es anterior a la medianoche, y desde ahí se le pide. */
    @Synchronized fun quiere(pubs: Collection<String>, now: Long) {
        val q = quiere; val dia = now / 86_400_000L; val s = pubs.toSet()
        if (q != null && !q.containsAll(s)) { if (dia == quiereDia) tocado = true else debe(dia * 86_400_000L - margen) }
        quiere = if (q == null) s else q + s; quiereDia = dia
    }
    /** Hasta cuándo se oyó (ms), o -1 si aún no se sabe. */
    @Synchronized fun hasta(since: Long, now: Long): Long = oidoHasta(since, now).let { if (largo in 1 until it) largo else it }
    private fun oidoHasta(since: Long, now: Long): Long = when {
        base <= 0 -> -1L
        tocado -> base
        gapConn >= 0 && reto.isNotEmpty() && !leeSinFirma() -> if (gapSince >= 0) minOf(gapConn, gapSince) else gapConn
        gapSince >= 0 -> gapSince
        porEose > 0 && now - pedidoAt in 0..60_000L -> -1L // un fin de lo guardado que puede ser de la petición anterior
        else -> ws?.let { minOf(since, it.vida) } ?: -1L
    }
    /** F-226: los de una clave por conexión (F-170) dejan leer sin identificarse: su fin de lo guardado vale aunque rechacen las demás firmas. Sin esto
     *  su marca se quedaba en la de la app y, al volver ella, mandaban otra vez todo lo de la noche. */
    private fun leeSinFirma() = una && !cerrada && !soloAceptadas
    @Synchronized fun debe(desde: Long) { gapSince = if (gapSince < 0) desde else minOf(gapSince, desde); gapAsked = false }
    @Synchronized fun eose() {
        if (porEose > 0) porEose--
        if (porEose == 0 && viejasPed && !viejasOk && !cerrada && viejas.isNotEmpty() && (una || viejas.all { vale(it) })) { viejasOk = true; NetBgViejas.hecho(url, System.currentTimeMillis()) }
        if (!gapAsked || ws == null) return
        gapAsked = false; gapSince = -1L
        if (reto.isNotEmpty() && authed && pend.isEmpty() && !repide && !porLotes && !soloAceptadas) gapConn = -1L
    }
    /** F-213: abierto y con todo lo guardado ya entregado (si pide identificarse, también lo de después). */
    @Synchronized fun alDia() = ws?.open == true && gapSince < 0 && !repide && porEose == 0 && (reto.isEmpty() || gapConn < 0)
    // F-212: ya oyó todo en esta conexión. Pedirle otra vez con ella abierta (lo de ayer, cada hora) no la deja sorda: el relé sigue dando lo nuevo
    private var oyo = false
    /** Lo oye todo: abierto, con algo pedido, lo guardado ya entregado, sin cerrar la petición y sin etiquetas por firmar. */
    @Synchronized fun oyeTodo(): Boolean {
        if (pedidas.isEmpty() || cerrada || porLotes || ws?.open != true || gapSince >= 0) { oyo = false; return false }
        if (!oyo) oyo = alDia()
        return oyo
    }
    /** F-226: por qué no lo oye todo ('' = lo oye), para el diagnóstico de la app: es lo que le impide soltar ese relé. */
    @Synchronized fun porQueNo(): String = when {
        oyeTodo() -> ""
        ws?.open != true -> "sin abrir"
        cerrada -> "cerró la petición"
        porLotes -> "firma por partes"
        pedidas.isEmpty() -> "sin pedir"
        gapSince >= 0 || porEose > 0 -> "falta lo guardado"
        repide -> "toca pedirle otra vez"
        else -> "sin identificar del todo"
    }
    @Synchronized fun olvida() { largo = -1L; gapSince = -1L; gapConn = -1L; gapAsked = false }

    /** Toca firmarle lo que falte y volver a pedirle (cambiaron las etiquetas, hubo un límite o contestó tarde); con un límite en marcha, espera. */
    @Volatile var repide = false
    var reto = ""; private set
    private val firmadas = HashSet<String>()               // etiquetas firmadas aquí (sin las que el relé rechazó por límite)
    private val pend = HashSet<String>()                   // AUTH sin contestar
    private val pubDe = LinkedHashMap<String, String>()    // cada AUTH de esta conexión → su etiqueta
    private val deAntes = HashSet<String>()                // las del reto anterior: su respuesta ya no cuenta (ni es de algo que publiqué)
    private var authAt = 0L
    private var authLim: RelayPolicy.Pause? = null
    /** Un reto distinto deja sin valor lo firmado con el anterior. */
    @Synchronized fun nuevoReto(c: String) { if (c != reto) { reto = c; unaN = 0; authed = false; soloAceptadas = false; firmadas.clear(); aceptadas.clear(); pend.clear(); deAntes.addAll(pubDe.keys); pubDe.clear(); alPedir = emptySet(); if (deAntes.size > 400) deAntes.clear() } }
    @Synchronized fun authHasta(now: Long): Long = authLim?.hasta?.takeIf { it > now } ?: 0L
    /** De estas etiquetas, las que aún no se firmaron en esta conexión (con un límite en marcha, ninguna). */
    @Synchronized fun porFirmar(pubs: Collection<String>, now: Long): List<String> {
        if (reto.isEmpty() || authHasta(now) > 0) return emptyList() // (porLotes sigue como estaba)
        if (una) { porLotes = false; return pubs.filter { it !in firmadas && it !in pubDe.values }.take(maxOf(0, 2 - unaN)).also { unaN += it.size } }
        // F-152: con más de MAX_AUTH, también por lotes (las primeras, las de los chats recientes); antes, de la 41 en adelante no se firmaba ninguna
        val faltan = pubs.filter { it !in firmadas }; val frena = lote(authLim, now); val lote = if (frena > 0) frena else MAX_AUTH
        if (frena == 0 && !mas && faltan.size <= lote) { porLotes = false; return faltan }
        if (faltan.isNotEmpty() && now >= loteAt && now - loteAt < LOTE_MS) { porLotes = true; return emptyList() }
        if (faltan.isNotEmpty()) loteAt = now
        porLotes = faltan.size > lote; mas = porLotes && frena == 0
        return faltan.take(lote)
    }
    // F-85: tras un límite, identificarse poco a poco (media hora desde que pasó, también en conexiones nuevas). Todas de golpe volvían a
    // toparlo y la pausa se doblaba, sin salir nunca. Con cada límite seguido, menos por vez. Igual que la app (net_relays._authLote)
    private var loteAt = 0L; private var mas = false
    /** Aún quedan etiquetas por firmar en los siguientes lotes. */
    @Volatile var porLotes = false; private set
    private val aceptadas = HashSet<String>()
    @Synchronized fun sePide(pub: String) = !(porLotes || soloAceptadas) || pub in aceptadas
    /** F-170: cerró la petición pese a las que aceptó: en esta conexión, solo esas. */
    @Volatile var soloAceptadas = false; private set
    @Synchronized fun firmada(pub: String, evId: String, now: Long) { firmadas.add(pub); pend.add(evId); pubDe[evId] = pub; authAt = now; if (pubDe.size > 400) pubDe.remove(pubDe.keys.first()) }
    /** Aceptó alguna y no contesta a las demás: se le pide ya con las que valen (las que lleguen tarde, vuelven a pedir). */
    @Synchronized fun authTarda(now: Long): Boolean = (authed && pend.isNotEmpty() && now - authAt > 3000).also { if (it) pend.clear() }
    @Synchronized fun esAuth(evId: String) = evId in pubDe || evId in deAntes
    // F-170: relés (nos.lol, nostr.mom: strfry) que aceptan UNA clave por conexión y, desde la 21.ª de esa conexión, «too many auth attempts»
    // hasta que se cierre; leer no lo piden. Ninguna pausa servía. Como la app (net_una.js): una por conexión y otra de sonda (si la acepta,
    // vuelve a ser como los demás).
    private var una = false; private var unaN = 0
    @Synchronized fun esUna() { if (una) return; una = true; if (authLim?.hasta == retryAt) retryAt = 0L /* esperaba solo por ese límite */; authLim = null; mas = false; loteAt = 0L; if (porLotes || repide) { porLotes = false; repide = true } }
    /** Las que toca firmar ahora van poco a poco (tras un límite, o porque eran más de MAX_AUTH), no por etiquetas nuevas. */
    fun porTandas(now: Long) = synchronized(this) { mas || lote(authLim, now) > 0 }
    /** Respuesta a una identificación mía. true = ya contestó a todas y alguna valió: toca (volver a) pedirle lo suyo. */
    @Synchronized fun authContesta(evId: String, ok: Boolean, por: String = ""): Boolean {
        val pub = pubDe[evId] ?: return false
        if (!ok && aceptadas.isNotEmpty() && AUTH_UNA.containsMatchIn(por)) { unaN = 2; esUna() }
        if (ok && una && aceptadas.isNotEmpty() && pub !in aceptadas) { una = false; repide = true }
        val aTiempo = pend.remove(evId)
        if (ok) { authed = true; firmadas.add(pub); aceptadas.add(pub); if (gapConn >= 0) debe(gapConn) }
        if (!aTiempo) { if (ok) repide = true; return false } // el bucle junta las tardías en una sola petición
        return pend.isEmpty() && authed
    }
    /** El relé limita la identificación (evId = el AUTH que rechazó; "" = NOTICE o CLOSED): esa y las que no contestó se firman otra vez
     *  cuando pase. true = límite nuevo. */
    @Synchronized fun authLimita(msg: String, now: Long, evId: String = ""): Boolean {
        if (una && evId.isNotEmpty()) return false // F-170: ese límite es de la conexión y no hacen falta más
        val otra = (if (evId.isEmpty()) pend.toList() else listOf(evId)).mapNotNull { pubDe[it] }
        if (otra.isNotEmpty()) { firmadas.removeAll(otra.toSet()); repide = true }
        if (evId.isEmpty()) pend.clear()
        if (authHasta(now) > 0) return false
        // con cualquier prefijo («error: too many auth…» no lo reconoce la política): sin espera sería un AUTH en cada vuelta
        authLim = RelayPolicy.note(authLim, msg, now) ?: RelayPolicy.note(authLim, "rate-limited: too many auth attempts", now) ?: return false
        return true
    }

    // F-152: LO DE AYER, UNA VEZ POR HORA (como la app: net_relays._ayerVence). La etiqueta de ayer de cada contacto solo trae ya lo de quien tiene
    // el reloj atrasado: firmarla en cada reconexión era la mitad de las identificaciones. oido = hasta cuándo oí DE VERDAD aquí cada etiqueta
    // (en vivo y, si el relé pide identificarse, aceptada). La de ayer toca si no consta, si no se oyó pasado el cambio de día o hace 1 h.
    private val oido = HashMap<String, Long>(); private var pedidas: Set<String> = emptySet(); private var porEose = 0
    // Las que ya estaban aceptadas AL PEDIRLAS: hay relés que a las demás contestan «no hay más» sin decir que falta identificarse
    private var alPedir: Set<String> = emptySet(); private var cerrada = false
    private fun vale(pub: String) = !cerrada && pub in pedidas && (reto.isEmpty() || pub in alPedir)
    /** El relé cerró la suscripción: ese REQ no tendrá su fin de lo guardado y nada de lo pedido cuenta como oído. Devuelve el límite que hay que
     *  apuntar (y volver a pedirle al pasar) o null. F-170: el que aceptó alguna y la quiere de todas, igual (la app: net_relays.js); con un texto
     *  fijo, porque lo que escriba el relé alargaba la pausa. */
    @Synchronized fun cerro(por: String = ""): String? { if (porEose > 0) porEose--; cerrada = true; if (esLimiteAuth(por)) return por
        if (aceptadas.isEmpty() || pend.isNotEmpty() || !por.startsWith("auth-required")) return null
        soloAceptadas = true; return "rate-limited: auth" }
    @Synchronized fun oye(now: Long = System.currentTimeMillis()) {
        val at = minOf(ws?.vida ?: return, now); if (porEose > 0 || at <= 0) return
        pedidas.forEach { if (vale(it) && at > (oido[it] ?: 0L)) oido[it] = at }
    }
    @Synchronized fun pidio(pubs: Collection<String>) { pedidas = pubs.toSet(); alPedir = aceptadas.toSet(); cerrada = false; porEose++; pedidoAt = System.currentTimeMillis() }
    /** F-226: sin reto y con la petición en pie, un OK a lo que publico no cambia nada: volver a pedir le hacía mandar todo lo guardado otra vez. */
    @Synchronized fun yaPidio() = reto.isEmpty() && pedidas.isNotEmpty() && !cerrada
    /** En una conexión que sigue abierta: ya toca pedir alguna de ayer que no se le pidió. */
    @Synchronized fun tocaAyer(pubs: Collection<String>, ayer: Set<String>) = pubs.any { it in ayer && it !in pedidas }
    /** Una etiqueta de ayer que a este relé no le toca aún (la que ya se le firmó o se le pidió en esta conexión se queda). */
    @Synchronized fun sobra(pub: String, now: Long): Boolean = pub !in firmadas && pub !in pedidas && !vence(oido[pub] ?: 0L, now)
    /** De estas, las de ayer que ya oí antes, y desde cuándo pedirlas (con una hora de margen); null = ninguna. */
    @Synchronized fun desdeAyer(pubs: Collection<String>, ayer: Set<String>): Pair<List<String>, Long>? {
        val l = pubs.filter { it in ayer && it in oido && !(porEose == 0 && vale(it)) }
        return if (l.isEmpty()) null else Pair(l, l.minOf { oido.getValue(it) } - AYER_CADA_MS)
    }
    /** El REQ de estas etiquetas desde [desde]; las de ayer que ya oí, además en su filtro, desde entonces. Quedan apuntadas como pedidas. */
    fun pide(sub: String, kind: Int, pubs: List<String>, desde: Long, ayer: Set<String>, deAntesDeAyer: Set<String> = emptySet(), mas: (List<String>) -> List<JSONObject> = { emptyList() }): String {
        fun filtro(l: List<String>, ms: Long) = JSONObject().put("kinds", JSONArray(listOf(kind))).put("#p", JSONArray(l)).put("since", ms / 1000)
        val ay = desdeAyer(pubs, ayer)?.let { (l, d) -> filtro(l, maxOf(d, System.currentTimeMillis() - NetBg.TTL_MSG_MS)) }
        val vj = pubs.filter { it in deAntesDeAyer }.takeIf { it.isNotEmpty() && !viejasOk }?.let { filtro(it, NetBgViejas.desde(System.currentTimeMillis())) }
        oye(); pidio(pubs); if (vj != null) synchronized(this) { viejas = deAntesDeAyer; viejasPed = true }
        return JSONArray(listOfNotNull("REQ", sub, filtro(pubs, desde), ay, vj) + mas(pubs.filter { it !in ayer && it !in deAntesDeAyer })).toString() // F-215: quien va atrasado
    }
    // F-176: mi buzón de los días de antes de ayer (NetBgViejas): pedido en esta conexión, y contestado
    private var viejas: Set<String> = emptySet(); private var viejasPed = false; private var viejasOk = false
    /** ¿Le tocan? Las que ya se le pidieron en esta conexión se siguen oyendo mientras dure. */
    @Synchronized fun tocanViejas(now: Long): Boolean = viejasPed || NetBgViejas.toca(url, now)
    @Synchronized fun olvidaEtiquetas(valen: Set<String>) { oido.keys.retainAll(valen) }

    companion object {
        const val AYER_CADA_MS = 3_600_000L
        const val AYER_CAMBIO_MS = 600_000L
        fun vence(at: Long, now: Long): Boolean = at <= 0 || at > now || now - at >= AYER_CADA_MS || at < now / 86_400_000L * 86_400_000L + AYER_CAMBIO_MS
        const val MARGEN_MS = 60_000L
        @Volatile internal var largoMs = 8_000L /* las pruebas */; const val LARGO_SUB = NetBgAtraso.SUB + "L"
        internal var reloj: () -> Long = { System.currentTimeMillis() } // las pruebas
        const val FALTA_MS = 30_000L // F-102: pasado esto, los manda la bandeja
        const val VIEJA_MS = 12_000L // menos que NetDatos.SOLAPA_MS
        const val MAX_AUTH = 40
        const val FUERA_MS = 30_000L
        const val LOTE_MS = 8_000L
        fun lote(l: RelayPolicy.Pause?, now: Long): Int = if (l == null || now - l.hasta > RelayPolicy.LIMIT_FORGET_MS) 0 else maxOf(2, 16 shr l.n.coerceIn(1, 4))
        private val AUTH_UNA = Regex("already authenticated as (a )?different", RegexOption.IGNORE_CASE) // el mismo que la app (net_una.js)
        private val AUTH_LIM = Regex("too many auth", RegexOption.IGNORE_CASE) // el mismo que la app (net_relays.js AUTH_LIM)
        fun esLimiteAuth(msg: String): Boolean = AUTH_LIM.containsMatchIn(msg)
    }
}
