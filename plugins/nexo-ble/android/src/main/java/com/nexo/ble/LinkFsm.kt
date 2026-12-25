package com.nexo.ble

/**
 * Fase 2 de Bluetooth (docs/PLAN_BLUETOOTH_28-11.md §5.1 y §5.2): el estado del Bluetooth POR CONTACTO, en un solo sitio.
 *
 * PORQUÉ: hasta hoy «¿hay enlace con X y cuál?» lo contestaban tres registros distintos (el JS por dirección, el plugin y el servicio
 * sin la app), cada uno con sus claves. Esta clase es la única que lo sabe: recibe los avisos de Android ya traducidos a eventos y
 * dice, por contacto, en qué estado está y por qué enlace se le habla.
 *
 * PURA (sin Android): se prueba en JVM (LinkFsmTest) con los vectores tests/vectores/link_fsm.json, los MISMOS que corre el gemelo del
 * simulador (tests/sim/link_fsm.js, prueba linkvec.js). Si se cambia una sin la otra, fallan.
 *
 * Claves (una sola forma): contacto «nx…» en minúsculas (o «a:<mac>» mientras no se sabe quién es); dirección = 12 hexadecimales en
 * minúsculas; enlace = «c:<mac>» (lo abrí yo) o «s:<mac>» (lo abrió el otro).
 *
 * PASO 1: SABER. «Puesto en marcha» = conectado + suscripción confirmada en el sentido que toca, con el MTU apuntado.
 * PASO 2: «LISTO» es además VERIFICADO, y el enlace listo se vigila aquí (ya no en la app):
 *  - enlace de un contacto: listo solo cuando una pregunta `lp` fue y volvió por esa dirección (LinkLp; con firma de pareja si hay
 *    clave). Hasta entonces, VERIFICANDO: nadie escribe por él.
 *  - enlace sin identificar («Agregar», «quién es», de paso): listo con la puesta en marcha, tras T_ANON (da tiempo a que la pregunta
 *    firmada del otro diga quién es y no se avise primero un «anónimo listo» que al instante deja de serlo).
 *  - enlace listo y CALLADO T_QUIET → se le pregunta; LP_FAILS preguntas seguidas sin oír NADA entre medias → medio muerto: se cortan
 *    los dos papeles de esa dirección y se avisa con el motivo. Lo que cuenta es oír (no hay regla de «transferencia activa»).
 *  - reloj que salta (3340): un plazo que vence con más de T_JUMP de retraso es que NOSOTROS estuvimos congelados: no cuenta, se
 *    pregunta otra vez.
 *  - la respuesta no prueba ser del contacto (firma mala o ausente habiendo clave): el enlace deja de ser SUYO (queda anónimo, sirve
 *    para rehacer las claves) y no se corta (no se cierran caminos).
 * La máquina DECIDE y devuelve acciones; quien habla con Android las ejecuta (LinkHost → plugin).
 * PASO 3: quién llama, cuándo y a quién se corta por tope lo decide el reconector (LinkDial, con la memoria de fallos). Esta clase le
 * APUNTA lo que le pasa a cada enlace (`Note`: no conectó, sin servicio, a medias, vida corta, caída, medio muerto, sin respuesta,
 * identidad, listo), corta a petición suya (`cutReq`: eso no es un fallo del otro y no se apunta) y le enseña sus tablas (`dialView`).
 */
class LinkFsm(myNx: String, private val seed: Long = 0L) {
    enum class State { SIN_ENLACE, CONECTANDO, PREPARANDO, VERIFICANDO, LISTO }

    sealed class Action {
        /** El estado visible del contacto cambió (estado, enlace en uso, MTU, despierto, pérdida): avisar a quien mire (`onContactLink`). */
        data class Emit(val nx: String) : Action()
        /** Mandar la pregunta `lp` a esa dirección, delante de los trozos de archivo. `nx` vacío = sin identificar (va sin `fr`). */
        data class SendLp(val mac: String, val nx: String, val id: String) : Action()
        /** Cortar LOS DOS papeles de esa dirección. `why`: «medio_muerto» (estaba listo) o «sin_respuesta» (no llegó a verificarse). */
        data class Cut(val mac: String, val why: String) : Action()
        /** Paso 3: lo que le pasó a un enlace de ese contacto, para la memoria del reconector: «conexion», «sin_servicio», «a_medias»,
         *  «vida_corta», «caida», «medio_muerto», «sin_respuesta», «identidad» o «listo». */
        data class Note(val nx: String, val mac: String, val what: String) : Action()
    }

    /** Lo que ve el reconector (paso 3): un contacto conocido (cerca o no, y por qué dirección llamarlo) … */
    data class DialContact(val nx: String, val near: Boolean, val mac: String, val coded: Boolean, val seenAt: Long)
    /** … y un enlace de las tablas. `at` = cuándo empezó el intento; `cutting` = ya se mandó cortar. */
    data class DialLink(val key: String, val role: Char, val mac: String, val nx: String, val connected: Boolean, val setUp: Boolean, val ok: Boolean,
        val noService: Boolean, val at: Long, val connAt: Long, val okAt: Long, val heardAt: Long, val mtu: Int, val cutting: Boolean,
        /** La dirección PROBÓ ser de ese contacto (respuesta con firma de pareja); false = solo se cree (aún sin clave suya). */
        val proven: Boolean = false,
        /** F-189: cuándo contestó por última vez una pregunta (ida y vuelta: nos oye y le oímos). Es de la dirección. */
        val ackAt: Long = 0L,
        /** … y cuánto tardó esa respuesta. */
        val ackMs: Long = 0L,
        /** … y cuándo nos preguntó él por última vez por esa dirección. */
        val askAt: Long = 0L)
    data class DialView(val on: Boolean, val my: String, val contacts: List<DialContact>, val links: List<DialLink>)

    /** Lo que se cuenta de un contacto (§5.6). */
    data class Snap(
        val nx: String, val state: State, val ready: Boolean, val link: String?, val role: String?, val mac: String?,
        val mtu: Int, val mtuExplicit: Boolean, val coded: Boolean, val near: Boolean, val seenAt: Long, val rssi: Int,
        val readySince: Long, val heardAt: Long, val links: Int,
        /** TODOS sus enlaces, uno por texto «enlace|estado|MTU|listo desde» (MTU y hora solo si está listo). La app lleva con esto
         *  el estado de cada dirección, no solo el del enlace elegido. */
        val all: List<String> = emptyList(),
        /** La app del otro está despierta (lo dijo su última respuesta) y cuándo se supo. */
        val awake: Boolean = false, val awakeAt: Long = 0,
        /** Ida y vuelta de la pregunta (mediana de las últimas), −1 si aún no hay ninguna. */
        val rttMs: Int = -1,
        /** La última pérdida decidida AQUÍ («medio_muerto», «sin_respuesta», «identidad») y cuándo; vacío si no hubo. */
        val lostWhy: String = "", val lostAt: Long = 0,
        /** Solo en un «a:<mac>»: el contacto que ese enlace decía ser y no probó. */
        val idFail: String = ""
    )

    /** M9c (plan §5.7): las medidas del diagnóstico, contadas aquí (también con la app cerrada) desde que arrancó el proceso o empezó el día (`since`;
     *  F-92 C33: `dia` = su número, −1 si nadie puso `diaDe`; lo de procesos anteriores del mismo día lo suma LinkDia).
     *  Solo cuentan: no cambian ninguna decisión. `readyMs` = de CONECTADO a LISTO de las últimas veces (la más nueva al final);
     *  `reconn` = por contacto, veces que volvió a quedar listo tras haberlo estado hace < 10 min, y el máximo en un minuto;
     *  `cuts` = cortes NUESTROS de enlaces listos, por motivo; `dupMs` = por contacto, tiempo con dos enlaces listos a la vez. */
    data class Stats(val since: Long, val readyMs: List<Long>, val reconn: Map<String, IntArray>, val cuts: Map<String, Int>, val dupMs: Map<String, Long>, val dia: Long = -1L)

    /** Un enlace tal como lo tiene AHORA quien habla con Android (para `sync`). `mtu` 0 = sin negociar; `nx` vacío = no se sabe. */
    data class In(val mac: String, val connected: Boolean, val subscribed: Boolean, val mtu: Int, val coded: Boolean = false, val nx: String = "")

    private class Link(val key: String, val role: Char, val mac: String) {
        var dialAt = 0L; var connected = false; var connAt = 0L
        var subscribed = false; var mtu = 0; var setupAt = 0L; var heardAt = 0L
        var coded = false; var noService = false
        /** Listo de verdad (verificado, o anónimo pasada su espera) y desde cuándo. */
        var ok = false; var okAt = 0L
        /** Mandado cortar (por la máquina o por el reconector): ya no cuenta y, cuando desaparezca, no se apunta como fallo. */
        var cut = false
        val setUp get() = connected && subscribed
        /** El MTU que se usa: el negociado o, si el otro no contestó el intercambio, 23 dicho en claro. */
        val mtuUse get() = if (mtu > 0) mtu else LinkConf.MTU_MIN
    }
    private class Contact {
        var seenAt = 0L; var seenMac: String? = null; var rssi = 0; var seenCoded = false; var seen1MAt = 0L; var dropAt = 0L
        var lostWhy = ""; var lostAt = 0L
        var lastMac: String? = null      // la última dirección por la que YO lo llamé y conectó (para volver a llamarlo si no se le ha visto)
    }
    /** Lo que es de la DIRECCIÓN (sus dos papeles comparten radio y el plugin escribe por dirección): la pregunta en vuelo y lo que dijo la última respuesta. */
    private class Peer {
        var lpId = ""; var lpAt = 0L; var lpNx = ""; var fails = 0; var jumps = 0   // jumps: gracias seguidas por salto de reloj sin oír nada (tope JUMP_MAX, #48)
        var aliveAt = 0L                    // última señal de vida por esa dirección (algo oído o una respuesta)
        var askAt = 0L; var ackAt = 0L; var ackMs = 0L                      // última respuesta a una pregunta nuestra
        val rtts = ArrayList<Long>(); var awake = false; var awakeAt = 0L
        var idFailNx = ""; var idFailAt = 0L
        var cutAt = 0L
        var keyless = false; var reprove = false   // verificado sin clave de pareja; al llegar claves se vuelve a preguntar
        var proven = false                          // la última respuesta PROBÓ (firma de pareja) que la dirección es del contacto que se cree
    }

    private var my = normNx(myNx)
    private val links = LinkedHashMap<String, Link>()
    private val macRssi = HashMap<String, Int>()         // dirección → última señal vista (S8: el repetido no puede ser peor)
    private val macNx = HashMap<String, String>()        // dirección → contacto (vale para los dos papeles: misma dirección = mismo teléfono)
    private val contacts = HashMap<String, Contact>()
    private val peers = HashMap<String, Peer>()
    private val lastSig = HashMap<String, String>()      // lo último avisado por contacto
    private var btOn = true
    private var lpN = 0L
    private val out = ArrayList<Action>()                // acciones del evento en curso (además de los avisos)
    // M9c: medidas (solo cuentan)
    private var stSince = 0L
    private var stDia = -1L
    /** De la hora de la máquina al número del día (lo pone LinkHost). */
    @Volatile var diaDe: (Long) -> Long = { -1L }
    private val stReady = ArrayList<Long>()
    private val stWasReady = HashSet<String>()
    private val stLastReady = HashMap<String, Long>()       // contacto → última vez que estuvo listo
    private val stReconn = HashMap<String, IntArray>()      // contacto → [veces, máximo en un minuto]
    private val stReconnAt = HashMap<String, ArrayList<Long>>()
    private val stCuts = HashMap<String, Int>()
    private val stDupSince = HashMap<String, Long>()
    private val stDup = HashMap<String, Long>()

    companion object {
        fun normMac(mac: String?): String { val s = StringBuilder(); for (ch in (mac ?: "").lowercase()) if (ch in '0'..'9' || ch in 'a'..'f') s.append(ch); return s.toString() }
        fun normNx(nx: String?): String = (nx ?: "").trim().lowercase()
        fun linkKey(role: String, mac: String?): String = (if (role.startsWith("s")) "s:" else "c:") + normMac(mac)
        private const val SIG0 = "SIN_ENLACE||0||0||0"
        private const val STATS_N = 50                 // M9c: tiempos hasta listo que se guardan
        private const val STATS_RECONN_MS = 600_000L   // M9c: «reconexión» = listo otra vez antes de 10 min
    }

    // ── eventos ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /** Anuncio visto y ya resuelto a un contacto (escaneo). */
    @Synchronized fun seen(nx: String, mac: String, rssi: Int, coded: Boolean, now: Long): List<Action> {
        val n = normNx(nx); val m = normMac(mac); if (n.isEmpty() || m.isEmpty()) return emptyList()
        val c = contact(n); c.seenAt = now; c.rssi = rssi; if (rssi < 0) macRssi[m] = rssi
        // la copia de largo alcance (LE Coded) de alguien a quien se acaba de ver por la normal está cerca: no se le llama por ahí (3009)
        if (!(coded && c.seenMac != null && c.seen1MAt > 0 && now - c.seen1MAt < LinkConf.CODED_NEAR_MS)) { c.seenMac = m; c.seenCoded = coded; setNx(m, n, now) }
        if (!coded) c.seen1MAt = now
        return step(now)
    }

    /** Empieza un intento de cliente (alguien llamó a connectGatt). `nx` si ya se sabe a quién. */
    @Synchronized fun dial(mac: String, nx: String?, coded: Boolean, now: Long): List<Action> {
        if (!btOn) return emptyList()
        val m = normMac(mac); if (m.isEmpty()) return emptyList()
        val n = normNx(nx); if (n.isNotEmpty()) setNx(m, n, now)
        val l = link('c', m); if (!l.connected) { l.dialAt = now; l.coded = coded }
        return step(now)
    }

    @Synchronized fun connected(role: String, mac: String, now: Long): List<Action> {
        if (!btOn) return emptyList()
        val m = normMac(mac); if (m.isEmpty()) return emptyList()
        val l = link(role[0], m)
        if (!l.connected) { l.connected = true; l.connAt = now; l.subscribed = false; l.mtu = 0; l.noService = false; unset(l) }
        return step(now)
    }

    /** El enlace cayó, o el intento de cliente falló o se abandonó. */
    @Synchronized fun dropped(role: String, mac: String, now: Long): List<Action> {
        val l = links.remove(linkKey(role, mac)) ?: return emptyList()
        gone(l, now)
        return step(now)
    }

    /** Cliente: servicios descubiertos; `ok` = está el servicio NEXO. */
    @Synchronized fun services(mac: String, ok: Boolean, now: Long): List<Action> {
        val l = links[linkKey("c", mac)] ?: return emptyList()
        l.noService = !ok
        return step(now)
    }

    @Synchronized fun mtu(role: String, mac: String, mtu: Int, now: Long): List<Action> {
        val l = links[linkKey(role, mac)] ?: return emptyList()
        if (mtu >= LinkConf.MTU_MIN) l.mtu = mtu
        return step(now)
    }

    /** Cliente: NUESTRA suscripción confirmada. Servidor: el otro escribió el CCCD (`on` = false si lo apagó). */
    @Synchronized fun subscribed(role: String, mac: String, on: Boolean, now: Long): List<Action> {
        val l = links[linkKey(role, mac)] ?: return emptyList()
        if (!l.connected) return emptyList()
        if (on && !l.subscribed) l.setupAt = now
        if (!on) unset(l)
        l.subscribed = on
        return step(now)
    }

    /** Se supo de quién es esa dirección (`kx`, código rotativo, o la app lo sabía). Es lo que se CREE: lo prueba la pregunta `lp`. */
    @Synchronized fun identified(mac: String, nx: String, now: Long): List<Action> {
        val m = normMac(mac); val n = normNx(nx); if (m.isEmpty() || n.isEmpty()) return emptyList()
        setNx(m, n, now)
        return step(now)
    }

    /** F1 E2b: ¿hay alguna pregunta `lp` esperando respuesta? Mientras la haya, el anfitrión mantiene la CPU despierta (plazo duro) para
     *  que su plazo venza A TIEMPO en el mismo despertar (con la CPU dormida el reloj del Handler no avanza y el corte no llegaba, #48). */
    @Synchronized fun lpInFlight(): Boolean = peers.values.any { it.lpId.isNotEmpty() }

    /** Llegó un mensaje completo por ese enlace: vive. No avisa (sería ruido): queda en la foto. */
    @Synchronized fun heard(role: String, mac: String, now: Long): List<Action> {
        val m = normMac(mac)
        links[linkKey(role, m)]?.heardAt = now
        peers[m]?.let { it.aliveAt = now; it.fails = 0; it.jumps = 0 }   // la vida es de la dirección: sus dos papeles comparten radio
        return emptyList()
    }

    /** Llegó por esa dirección una pregunta `lp` FIRMADA por ese contacto: es él (vale más que lo que se creía), vive y dice si su
     *  app está despierta (`aw`). */
    @Synchronized fun lpIn(role: String, mac: String, nx: String, aw: Boolean, now: Long): List<Action> {
        val m = normMac(mac); val n = normNx(nx); if (m.isEmpty() || n.isEmpty()) return emptyList()
        heard(role, m, now)
        peers[m]?.let { if (it.idFailNx == n) it.idFailNx = "" }
        setNx(m, n, now)
        peers[m]?.let { it.awake = aw; it.awakeAt = now }
        return step(now)
    }

    /** F-189: llegó por esa dirección una pregunta del otro, firmada o no: con la respuesta puede quedar probada para él (y cortar otra). */
    @Synchronized fun asked(mac: String, now: Long) { peers[normMac(mac)]?.askAt = now }
    /** F-189: por una dirección que se está cortando no se contesta: el otro no debe quedarse con ella y cortar la que queda. */
    @Synchronized fun contesta(mac: String): Boolean = !cutting(normMac(mac))

    /** El contacto al que iba la pregunta `id` en vuelo por esa dirección («» = sin identificar); null si no hay tal pregunta. */
    @Synchronized fun lpTarget(mac: String, id: String): String? {
        val p = peers[normMac(mac)] ?: return null
        return if (p.lpId.isNotEmpty() && p.lpId == id && p.cutAt == 0L) p.lpNx else null
    }

    /** Llegó la respuesta a la pregunta `id`. `check`: «ok» (probado), «sinclave» (aún no hay clave de pareja: basta la ida y vuelta) o
     *  «mala» (hay clave y la respuesta no prueba ser del contacto). `aw` = la app del otro está despierta. */
    @Synchronized fun lpAck(mac: String, id: String, check: String, aw: Boolean, now: Long): List<Action> {
        val m = normMac(mac); val p = peers[m] ?: return emptyList()
        if (p.lpId.isEmpty() || p.lpId != id || p.cutAt > 0L) return emptyList()
        val rtt = now - p.lpAt; val asked = p.lpNx
        p.lpId = ""; p.fails = 0; p.jumps = 0; p.aliveAt = now; p.ackAt = now; p.ackMs = rtt
        if (check == "mala" && asked.isNotEmpty()) {
            if (macNx[m] == asked) idFail(m, asked, now)
            return step(now)
        }
        p.rtts.add(if (rtt < 0) 0 else rtt); while (p.rtts.size > LinkConf.LP_RTT_N) p.rtts.removeAt(0)
        p.awake = aw; p.awakeAt = now; p.keyless = asked.isNotEmpty() && check == "sinclave"; p.proven = asked.isNotEmpty() && check == "ok"
        // listos, si la dirección sigue siendo de quien se preguntó (si entre tanto se supo otra cosa, `advance` vuelve a preguntar)
        if ((macNx[m] ?: "") == asked) {
            var nuevo = false
            for (l in links.values) if (l.mac == m && l.setUp && !l.ok) { l.ok = true; l.okAt = now; nuevo = true }
            if (nuevo && asked.isNotEmpty()) out.add(Action.Note(asked, m, "listo"))
        }
        return step(now)
    }

    /** Las claves de pareja cambiaron (la app las cargó o hay un contacto nuevo): lo que falló por identidad se vuelve a probar y lo
     *  verificado sin clave se pregunta otra vez, ya firmado. */
    @Synchronized fun keys(now: Long): List<Action> {
        for (m in peers.keys.sorted()) {
            val p = peers[m] ?: continue
            if (p.idFailNx.isNotEmpty()) { val n = p.idFailNx; p.idFailNx = ""; setNx(m, n, now) }
            if (p.keyless) { p.keyless = false; p.reprove = true }
            // chico 8 (14-12, N4): lo ya probado se vuelve a probar con las claves nuevas: si su contacto se BORRÓ, falla y queda sin dueño en el acto
            else if (p.proven && p.lpId.isEmpty()) p.reprove = true
        }
        return step(now)
    }

    /** El reloj: fin de la espera de los anónimos, enlaces callados, preguntas sin respuesta y cortes que no llegaron. */
    @Synchronized fun tick(now: Long): List<Action> {
        for (m in macs()) {
            val p = peers[m] ?: continue
            val ls = links.values.filter { it.mac == m }
            if (p.cutAt > 0L) {
                // se mandó cortar y sigue en las tablas: se vuelve a comprobar desde cero
                if (now - p.cutAt >= LinkConf.T_CUT_RETRY_MS && ls.any { it.connected || it.cut }) { p.cutAt = 0L; p.aliveAt = now; for (l in ls) { unsetOk(l); l.cut = false } }
                continue
            }
            val up = ls.filter { it.setUp }
            if (up.isEmpty()) continue
            if (!macNx.containsKey(m)) for (l in up) if (!l.ok && now - l.setupAt >= LinkConf.T_ANON_MS) { l.ok = true; l.okAt = now }
            if (p.lpId.isNotEmpty()) {
                val due = p.lpAt + verifyMs(up)
                if (now < due) continue
                val anyOk = up.any { it.ok }
                when {
                    // el plazo venció con mucho retraso: los congelados fuimos nosotros (3340). No cuenta (ni lo que se llevaba contado:
                    // mientras estuvimos parados no pudimos oír nada); se pregunta otra vez
                    now - due > LinkConf.T_JUMP_MS && p.jumps < LinkConf.JUMP_MAX -> { p.jumps++; p.fails = 0; sendLp(m, p, now) }
                    // no contestó ESTA pregunta pero se le oyó otra cosa: vive. Si faltaba verificar, `advance` vuelve a preguntar
                    p.aliveAt > p.lpAt -> { p.lpId = ""; p.fails = 0; p.jumps = 0 }
                    else -> {
                        p.fails++
                        // S8 (traspaso 30-11): con OTRO enlace del mismo contacto ya montado, una pregunta sin respuesta basta: el viejo callado
                        // se corta ya y se queda el nuevo (antes se cortaba el nuevo «por repetido» hasta 4 veces y el viejo caía a los ~24 s)
                        if (!anyOk || p.fails >= LinkConf.LP_FAILS || dupOf(m)) cut(m, p, if (anyOk) "medio_muerto" else "sin_respuesta", now)
                        else sendLp(m, p, now)
                    }
                }
            } else if (up.any { it.ok } && now >= quietAt(p, dupOf(m))) sendLp(m, p, now)
        }
        return step(now)
    }

    /** Cuándo hay que volver a llamar a `tick` (0 = no hay nada esperando). */
    @Synchronized fun nextWake(): Long {
        var w = 0L
        fun at(t: Long) { if (t > 0 && (w == 0L || t < w)) w = t }
        for (m in macs()) {
            val p = peers[m] ?: continue
            val ls = links.values.filter { it.mac == m }
            if (p.cutAt > 0L) { if (ls.any { it.connected || it.cut }) at(p.cutAt + LinkConf.T_CUT_RETRY_MS); continue }
            val up = ls.filter { it.setUp }
            if (up.isEmpty()) continue
            if (!macNx.containsKey(m)) for (l in up) if (!l.ok) at(l.setupAt + LinkConf.T_ANON_MS)
            if (p.lpId.isNotEmpty()) at(p.lpAt + verifyMs(up))
            else if (up.any { it.ok }) at(quietAt(p, dupOf(m)))
        }
        return w
    }

    @Synchronized fun btOff(now: Long): List<Action> {
        btOn = false; links.clear(); peers.clear(); macRssi.clear()
        for (c in contacts.values) { c.seenAt = 0; c.dropAt = 0 }
        return step(now)
    }

    @Synchronized fun btOn(now: Long): List<Action> { btOn = true; return emptyList() }

    /** Mi NEXO ID (la app lo dice al arrancar; hasta entonces, vacío). Cambia qué enlace manda cuando hay dos iguales. */
    @Synchronized fun setMy(nx: String): List<Action> {
        val was = my; my = normNx(nx)
        // hasta ahora no se sabía quién soy: lo que se verificó así no pudo ir firmado → se vuelve a preguntar (en el siguiente repaso)
        if (was.isEmpty() && my.isNotEmpty()) for (p in peers.values) if (p.keyless) { p.keyless = false; p.reprove = true }
        return changes()
    }
    /** Mi NEXO ID tal como lo sabe la máquina («» si aún no). */
    @Synchronized fun my(): String = my

    /**
     * La verdad entera de una vez: TODOS los enlaces de cliente y de servidor que hay ahora. PORQUÉ: los enlaces se abren y se cierran
     * todavía desde una veintena de sitios del plugin; en vez de avisar desde cada uno (y que un sitio nuevo se olvide), el plugin
     * pasa sus tablas y aquí se saca la diferencia. Lo que no viene, cayó.
     */
    @Synchronized fun sync(clients: List<In>, servers: List<In>, now: Long): List<Action> {
        val want = LinkedHashMap<String, In>()
        for (i in clients) { val m = normMac(i.mac); if (m.isNotEmpty()) want["c:$m"] = i }
        for (i in servers) { val m = normMac(i.mac); if (m.isNotEmpty()) want["s:$m"] = i }
        for (k in links.keys.toList()) if (k !in want) { val l = links.remove(k)!!; gone(l, now) }
        for ((k, i) in want) {
            val m = k.substring(2)
            val n = normNx(i.nx); if (n.isNotEmpty()) setNx(m, n, now)
            val l = link(k[0], m)
            if (!i.connected) {
                if (l.connected) { gone(l, now); l.connected = false; l.subscribed = false; l.mtu = 0; l.noService = false; l.cut = false; unset(l); l.dialAt = now }
                if (l.dialAt == 0L) l.dialAt = now
                l.coded = i.coded
            } else {
                if (!l.connected) { l.connected = true; l.connAt = now; l.subscribed = false; l.noService = false; unset(l) }
                l.mtu = if (i.mtu >= LinkConf.MTU_MIN) i.mtu else 0
                if (i.subscribed && !l.subscribed) l.setupAt = now
                if (!i.subscribed) unset(l)
                l.subscribed = i.subscribed
            }
        }
        return step(now)
    }

    /** Limpieza con el reloj: contactos sin enlace que ya no están cerca y direcciones sin uso. */
    @Synchronized fun clock(now: Long): List<Action> {
        val gone = contacts.filter { (nx, c) -> links.values.none { nxOf(it.mac) == nx } && !near(c, now) }.keys
        for (nx in gone) { contacts.remove(nx); lastSig.remove(nx) }
        val used = links.values.map { it.mac }.toSet()
        macNx.entries.removeAll { it.key !in used && !contacts.containsKey(it.value) }
        return step(now)
    }

    /** F-189: el reconector necesita saber si esa dirección contesta AHORA. Con una pregunta ya en vuelo no manda otra. */
    @Synchronized fun ask(mac: String, now: Long): List<Action> {
        val m = normMac(mac); val p = peers[m] ?: return emptyList()
        if (p.lpId.isEmpty() && p.cutAt == 0L && macNx.containsKey(m) && links.values.any { it.mac == m && it.setUp }) sendLp(m, p, now)
        return step(now)
    }

    /** Paso 3: el reconector pide cortar los dos papeles de una dirección (tope, cede el paso, plazo vencido, repetido, suelta). No es
     *  un fallo del otro: lo que caiga por esto no se apunta. */
    @Synchronized fun cutReq(mac: String, why: String, now: Long): List<Action> {
        val m = normMac(mac); val ls = links.values.filter { it.mac == m }
        if (ls.isEmpty() || cutting(m) || ls.all { it.cut }) return emptyList()
        val p = peers.getOrPut(m) { Peer() }
        countCut(m, why, now)
        p.cutAt = now; p.lpId = ""; p.fails = 0; p.jumps = 0
        for (l in ls) { unsetOk(l); l.cut = true }
        out.add(Action.Cut(m, why))
        return step(now)
    }

    /** Paso 3: lo que el reconector necesita ver: los contactos (cerca o no, por dónde llamarlos) y TODOS los enlaces. */
    @Synchronized fun dialView(now: Long): DialView = DialView(btOn, my,
        contacts.entries.map { (nx, c) -> DialContact(nx, near(c, now), c.seenMac ?: c.lastMac ?: "", c.seenMac != null && c.seenCoded, c.seenAt) }.sortedBy { it.nx },
        links.values.map { DialLink(it.key, it.role, it.mac, nxOf(it.mac), it.connected, it.setUp, it.setUp && it.ok, it.noService, it.dialAt, it.connAt, it.okAt, it.heardAt, it.mtuUse, it.cut || cutting(it.mac), peers[it.mac]?.proven == true, peers[it.mac]?.ackAt ?: 0L, peers[it.mac]?.ackMs ?: 0L, peers[it.mac]?.askAt ?: 0L) }.sortedBy { it.key })

    // ── lectura ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Synchronized fun snapshot(now: Long): List<Snap> = allNx().sorted().map { snapOf(it, now) }
    @Synchronized fun snap(nx: String, now: Long): Snap = snapOf(normNx(nx), now)
    /** El contacto de una dirección («a:<mac>» si aún no se sabe). */
    @Synchronized fun contactOf(mac: String): String = nxOf(normMac(mac))

    // ── por dentro ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

    private fun nxOf(mac: String) = macNx[mac] ?: "a:$mac"
    private fun contact(nx: String) = contacts.getOrPut(nx) { Contact() }
    private fun link(role: Char, mac: String): Link { val r = if (role == 's') 's' else 'c'; return links.getOrPut("$r:$mac") { Link("$r:$mac", r, mac) } }
    private fun near(c: Contact, now: Long) = (c.seenAt > 0 && now - c.seenAt < LinkConf.NEAR_SEEN_MS) || (c.dropAt > 0 && now - c.dropAt < LinkConf.NEAR_DROP_MS)
    private fun allNx(): Set<String> { val s = HashSet(contacts.keys); for (l in links.values) s.add(nxOf(l.mac)); s.addAll(lastSig.keys); return s }
    private fun macs(): List<String> = links.values.map { it.mac }.distinct().sorted()
    private fun cutting(mac: String) = (peers[mac]?.cutAt ?: 0L) > 0L
    /** Un enlace que se está cortando ya no cuenta para nada (sigue aquí solo hasta que las tablas del plugin lo sueltan). */
    private fun live(l: Link) = !l.cut && !cutting(l.mac)
    private fun unsetOk(l: Link) { l.ok = false; l.okAt = 0 }
    /** Cuándo toca preguntar a un enlace listo: a los T_QUIET de no oírle nada o, aunque se le oiga (su nativo confirma lo que
     *  recibe con la app dormida), cuando lo que se sabe de si su app está despierta se queda viejo. */
    private fun quietAt(p: Peer, dup: Boolean = false): Long {
        // S8: si llegó otro enlace del mismo contacto, se pregunta YA al callado (a los T_DUP_QUIET sin oírle), no a los T_QUIET
        val q = p.aliveAt + if (dup) LinkConf.T_DUP_QUIET_MS else LinkConf.T_QUIET_MS
        if (p.awakeAt <= 0L) return q
        // (desde lo último que se supo o desde la última pregunta: una pregunta sin contestar no se repite antes de otro tanto)
        val stale = maxOf(p.awakeAt, p.lpAt) + LinkConf.T_AWAKE_STALE_MS
        return if (stale < q) stale else q
    }
    /** S8: ¿hay OTRA dirección del mismo contacto con un enlace montado, vivo, que YA PROBÓ (contestó su `lp` con la firma de pareja) y
     *  que no es peor (MTU y señal)? Solo entonces este, callado, es el «repetido». Hacer antes de romper (traspaso de LTE, MPTCP;
     *  APROBACIONES 13-12 10:38): no se corta un enlace bueno por uno sin probar o peor (vaivén c283↔c95d: el 2.º con MTU 23 cortaba al de 517). */
    private fun dupOf(mac: String): Boolean {
        val nx = macNx[mac] ?: return false
        val mtu = links.values.filter { it.mac == mac && it.setUp }.maxOfOrNull { it.mtuUse } ?: 0
        val rs = macRssi[mac]
        return links.values.any {
            it.mac != mac && macNx[it.mac] == nx && it.setUp && it.ok && live(it) && peers[it.mac]?.proven == true && it.mtuUse >= mtu &&
                !(rs != null && macRssi[it.mac] != null && macRssi[it.mac]!! < rs - LinkConf.DUP_RSSI_DB)
        }
    }
    private fun unset(l: Link) { l.setupAt = 0; unsetOk(l) }

    /** Lo que se cree de una dirección. false = no se admite: esa identidad falló su prueba hace poco. */
    private fun setNx(mac: String, nx: String, now: Long): Boolean {
        if (macNx[mac] == nx) return true
        val p = peers[mac]
        if (p != null && p.idFailNx == nx) { if (now - p.idFailAt < LinkConf.T_ID_RETRY_MS) return false; p.idFailNx = "" }
        macNx[mac] = nx
        // lo que se sabía del anónimo de esa dirección pasa al contacto
        contacts.remove("a:$mac")?.let { a -> val c = contact(nx); if (a.dropAt > c.dropAt) c.dropAt = a.dropAt }
        // otra identidad = otra prueba: lo verificado era de quien se creía antes
        for (l in links.values) if (l.mac == mac) unsetOk(l)
        if (p != null) { p.lpId = ""; p.keyless = false; p.reprove = false; p.proven = false; p.awake = false; p.awakeAt = 0; p.rtts.clear() }
        return true
    }

    /** La respuesta no probó ser de `nx`: la dirección deja de ser suya. Vive (contestó): queda como enlace sin identificar, listo. */
    private fun idFail(mac: String, nx: String, now: Long) {
        val p = peers[mac] ?: return
        p.idFailNx = nx; p.idFailAt = now; p.keyless = false; p.reprove = false; p.proven = false; p.awake = false; p.awakeAt = 0
        macNx.remove(mac)
        contact(nx).let { it.lostWhy = "identidad"; it.lostAt = now }
        out.add(Action.Note(nx, mac, "identidad"))
        // Diag. 04-12 13:07 (vivo reinstalado ↔ S24, «esperas eternas» punto 5): al agregar quedaban dos enlaces del mismo teléfono y el que
        // no probaba ser él seguía «sin dueño» (MTU 23, ~6 s de identidad sin probar, ble→ninguno→net). Si ese contacto YA tiene otro
        // enlace que sí lo probó (firma de pareja), este sobra: se corta al momento. Sin otro probado sigue como antes (sin dueño: puede ser
        // una conexión de paso legítima, o el único camino mientras llegan las claves).
        if (links.values.any { it.mac != mac && macNx[it.mac] == nx && it.setUp && it.ok && live(it) && peers[it.mac]?.proven == true }) {
            countCut(mac, "identidad", now)
            p.cutAt = now; p.lpId = ""; p.fails = 0; p.jumps = 0
            for (l in links.values) if (l.mac == mac) { unsetOk(l); l.cut = true }
            out.add(Action.Cut(mac, "identidad"))
            return
        }
        for (l in links.values) if (l.mac == mac && l.setUp) { l.ok = true; l.okAt = now }
    }

    /** 03-12 (btcopias.js): con el MTU mínimo CONFIRMADO (23: 20 bytes por escritura) la respuesta al `lp` puede esperar detrás de un
     *  mensaje entero en cada lado (~2 KB = ~115 escrituras, ~9 s): 6 s cortaba enlaces vivos a mitad de «Agregar». Con MTU desconocido
     *  (0) o mayor, el plazo de siempre. */
    private fun verifyMs(up: List<Link>): Long = if (up.any { it.mtu == LinkConf.MTU_MIN }) LinkConf.T_VERIFY_SLOW_MS else LinkConf.T_VERIFY_MS

    private fun sendLp(mac: String, p: Peer, now: Long) {
        lpN++
        p.lpId = ((seed + lpN) and 0xffffffffL).toString(16).padStart(8, '0'); p.lpAt = now; p.lpNx = macNx[mac] ?: ""; p.reprove = false
        out.add(Action.SendLp(mac, p.lpNx, p.lpId))
    }

    private fun cut(mac: String, p: Peer, why: String, now: Long) {
        countCut(mac, why, now)
        val c = contact(nxOf(mac)); c.dropAt = now; c.lostWhy = why; c.lostAt = now
        p.cutAt = now; p.lpId = ""; p.fails = 0; p.jumps = 0
        for (l in links.values) if (l.mac == mac) { unsetOk(l); l.cut = true; if (l.role == 'c') c.lastMac = mac }
        out.add(Action.Note(nxOf(mac), mac, why))
        out.add(Action.Cut(mac, why))
    }

    /** Un enlace desapareció de las tablas (o volvió a «llamando»): se apunta qué le pasó. Lo que cortamos nosotros no es un fallo. */
    private fun gone(l: Link, now: Long) {
        val nx = nxOf(l.mac)
        if (l.cut || cutting(l.mac)) return
        if (l.connected) { val c = contact(nx); c.dropAt = now; if (l.role == 'c') c.lastMac = l.mac }
        // si al contacto le queda otro enlace listo, no perdió nada
        if (links.values.any { it !== l && it.setUp && it.ok && live(it) && nxOf(it.mac) == nx }) return
        val what = if (l.setUp && l.ok) (if (now - l.okAt < LinkConf.SHORT_LIFE_MS) "vida_corta" else "caida")
            else if (l.role != 'c') return // el que abrió el otro y no llegó a listo: el intento era suyo
            else if (l.noService) "sin_servicio" else if (!l.connected) "conexion" else "a_medias"
        out.add(Action.Note(nx, l.mac, what))
    }

    /** Tras cada evento: direcciones sin enlaces fuera; cortes ya hechos; y la pregunta a quien le toca probar su identidad. */
    private fun advance(now: Long) {
        val ms = macs()
        peers.keys.retainAll(ms.toSet())
        for (m in ms) {
            val ls = links.values.filter { it.mac == m }
            val p = peers.getOrPut(m) { Peer() }
            if (p.cutAt > 0L) { if (ls.none { it.connected || it.cut }) p.cutAt = 0L else continue }
            val up = ls.filter { it.setUp }
            if (up.isEmpty()) { p.lpId = ""; p.fails = 0; p.jumps = 0; continue }
            if (p.aliveAt < up.minOf { it.setupAt }) p.aliveAt = up.minOf { it.setupAt }
            if (macNx.containsKey(m) && p.lpId.isEmpty() && (p.reprove || up.any { !it.ok })) sendLp(m, p, now)
        }
    }

    private fun step(now: Long): List<Action> {
        advance(now)
        measure(now)
        val res = ArrayList<Action>(changes()); res.addAll(out); out.clear()
        return res
    }

    /** El enlace por el que se habla al contacto: de los listos, el de MTU mayor (como eligió siempre `_bleReadyFor`); a igualdad,
     *  aquel cuyo CLIENTE es el teléfono de NEXO ID menor (los dos teléfonos calculan lo mismo); luego el más reciente. */
    private fun best(nx: String): Link? {
        val wantClient = nx.startsWith("a:") || my.isEmpty() || my < nx
        return links.values.filter { it.setUp && it.ok && live(it) && nxOf(it.mac) == nx }.sortedWith(
            compareByDescending<Link> { it.mtuUse }.thenByDescending { (it.role == 'c') == wantClient }.thenByDescending { it.okAt }.thenBy { it.key }
        ).firstOrNull()
    }

    private fun stOf(l: Link): State = if (l.setUp && l.ok) State.LISTO else if (l.setUp) State.VERIFICANDO else if (l.connected) State.PREPARANDO else State.CONECTANDO

    private fun stateOf(nx: String): State {
        var st = State.SIN_ENLACE
        for (l in links.values) if (live(l) && nxOf(l.mac) == nx) { val s = stOf(l); if (s.ordinal > st.ordinal) st = s }
        return st
    }

    private fun allOf(nx: String): List<String> = links.values.filter { live(it) && nxOf(it.mac) == nx }.map {
        val listo = stOf(it) == State.LISTO
        // S4 (seguridad 3341, N10/P-5): 5.º campo = esa dirección PROBÓ ser del contacto (lpa con firma de pareja). La app solo apunta
        // una dirección a un contacto con esta prueba: un kx o un anuncio solo DICEN ser él (cualquiera conoce su clave pública).
        it.key + "|" + stOf(it).name + "|" + (if (listo) it.mtuUse else 0) + "|" + (if (listo) it.okAt else 0) + "|" + (if (peers[it.mac]?.proven == true) 1 else 0)
    }.sorted()

    private fun idFailOf(nx: String): String = if (nx.startsWith("a:")) (peers[nx.substring(2)]?.idFailNx ?: "") else ""

    private fun sigOf(nx: String): String {
        val b = best(nx)
        return stateOf(nx).name + "|" + (b?.key ?: "") + "|" + (b?.mtuUse ?: 0) + "|" + allOf(nx).joinToString(",") + "|" +
            (if (b != null && peers[b.mac]?.awake == true) 1 else 0) + "|" + idFailOf(nx) + "|" + (contacts[nx]?.lostAt ?: 0)
    }

    private fun changes(): List<Action> {
        val res = ArrayList<Action>()
        for (nx in allNx().sorted()) {
            val sig = sigOf(nx)
            if (sig != (lastSig[nx] ?: SIG0)) res.add(Action.Emit(nx))
            if (sig == SIG0) lastSig.remove(nx) else lastSig[nx] = sig
        }
        return res
    }

    // ── M9c: medidas ──

    /** Día nuevo: la cuenta empieza de cero (el enlace repetido que sigue abierto, desde ahora). */
    private fun rueda(now: Long) {
        val d = diaDe(now)
        if (d == stDia) return
        val habia = stDia >= 0; stDia = d
        if (!habia) return
        stSince = now; stReady.clear(); stReconn.clear(); stReconnAt.clear(); stCuts.clear(); stDup.clear()
        for (nx in stDupSince.keys.toList()) stDupSince[nx] = now
    }

    private fun countCut(mac: String, why: String, now: Long) {
        rueda(now)
        if (links.values.any { it.mac == mac && it.setUp && it.ok && live(it) }) stCuts[why] = (stCuts[why] ?: 0) + 1
    }

    /** Tras cada evento: quién pasó a listo (cuánto tardó, ¿es una reconexión?), quién dejó de estarlo y quién tiene dos enlaces listos. */
    private fun measure(now: Long) {
        rueda(now)
        if (stSince == 0L) stSince = now
        val ready = HashMap<String, MutableList<Link>>()
        for (l in links.values) if (l.setUp && l.ok && live(l)) { val nx = nxOf(l.mac); if (!nx.startsWith("a:")) ready.getOrPut(nx) { ArrayList() }.add(l) }
        for ((nx, ls) in ready) {
            if (nx !in stWasReady) {
                val b = ls.minByOrNull { it.okAt }!!
                if (b.connAt > 0 && b.okAt >= b.connAt) { stReady.add(b.okAt - b.connAt); while (stReady.size > STATS_N) stReady.removeAt(0) }
                val last = stLastReady[nx] ?: 0L
                if (last > 0 && now - last < STATS_RECONN_MS) {
                    val ts = stReconnAt.getOrPut(nx) { ArrayList() }; ts.removeAll { now - it >= 60_000L }; ts.add(now)
                    val r = stReconn.getOrPut(nx) { IntArray(2) }; r[0]++; if (ts.size > r[1]) r[1] = ts.size
                }
                stWasReady.add(nx)
            }
            stLastReady[nx] = now
            // F-189: los dos papeles por la misma dirección son UNA conexión; antes contaban como repetido
            if (ls.map { it.mac }.distinct().size >= 2) { if (nx !in stDupSince) stDupSince[nx] = now } else dupEnd(nx, now)
        }
        for (nx in stWasReady.toList()) if (nx !in ready) { stWasReady.remove(nx); stLastReady[nx] = now; dupEnd(nx, now) }
    }
    private fun dupEnd(nx: String, now: Long) { val t = stDupSince.remove(nx) ?: return; stDup[nx] = (stDup[nx] ?: 0L) + (now - t) }

    @Synchronized fun stats(now: Long): Stats {
        rueda(now)
        val dup = HashMap(stDup); for ((nx, t) in stDupSince) dup[nx] = (dup[nx] ?: 0L) + (now - t)
        return Stats(stSince, ArrayList(stReady), stReconn.mapValues { it.value.copyOf() }, HashMap(stCuts), dup, stDia)
    }

    private fun snapOf(nx: String, now: Long): Snap {
        val c = contacts[nx]; val b = best(nx); val mine = links.values.filter { live(it) && nxOf(it.mac) == nx }
        // sin enlace listo se cuenta el que más avanzado va (para saber con quién se está conectando)
        val shown = b ?: mine.maxWithOrNull(compareBy<Link> { it.connected }.thenBy { it.connAt }.thenBy { it.dialAt })
        val p = b?.let { peers[it.mac] }
        val rtt = p?.rtts?.sorted()?.let { if (it.isEmpty()) -1 else it[it.size / 2].toInt() } ?: -1
        return Snap(
            nx = nx, state = stateOf(nx), ready = b != null, link = shown?.key, role = shown?.role?.toString(), mac = shown?.mac ?: c?.seenMac,
            mtu = b?.mtuUse ?: 0, mtuExplicit = b != null && b.mtu == 0, coded = shown?.coded ?: (c?.seenCoded ?: false),
            near = c != null && near(c, now), seenAt = c?.seenAt ?: 0, rssi = c?.rssi ?: 0,
            readySince = b?.okAt ?: 0, heardAt = mine.maxOfOrNull { it.heardAt } ?: 0, links = mine.size, all = allOf(nx),
            awake = p?.awake == true, awakeAt = p?.awakeAt ?: 0, rttMs = rtt,
            lostWhy = c?.lostWhy ?: "", lostAt = c?.lostAt ?: 0, idFail = idFailOf(nx)
        )
    }
}
