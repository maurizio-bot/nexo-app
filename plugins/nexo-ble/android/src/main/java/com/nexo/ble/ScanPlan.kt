package com.nexo.ble

/**
 * Fase 2 de Bluetooth, paso 4 (docs/PLAN_BLUETOOTH_28-11.md §5.4): UN SOLO ESCÁNER. Quién escanea, cuándo y cuánto, en un solo sitio.
 *
 * PORQUÉ: hasta hoy arrancaba escaneos cada uno por su cuenta (el bucle de re-búsqueda, la presencia al volver, «Agregar»,
 * «Buscar a…», el puente Jump, el reintento de `onScanFailed`, y en el nativo la bandeja con la app oculta, el servicio sin la app y
 * la búsqueda rápida de una dirección) y el límite de Android —5 `startScan` por 30 s y POR APP; al 6.º deja de dar resultados, a
 * veces SIN avisar— solo lo contaba la app, y solo los suyos. Este planificador recibe TODAS las peticiones y cuenta TODOS los
 * arranques del proceso.
 *
 * PURO (sin Android): no arranca nada. Recibe peticiones y avisos con su hora y devuelve ACCIONES que ejecuta quien habla con Android
 * (`LinkHost`/el plugin). Se prueba en JVM (ScanPlanTest) con los vectores tests/vectores/scan_plan.json, los MISMOS que corre el
 * gemelo del simulador (tests/sim/scan_plan.js, prueba scanplanvec.js). Si se cambia uno sin el otro, fallan.
 *
 * Reglas:
 *  - CUPO: como mucho [LinkConf.SCAN_PER_30S] (4) arranques en la ventana de 30 s; el 5.º hueco es solo para lo que pide el usuario;
 *    nunca un 6.º. Cuenta también los arranques que no pasaron por aquí (`started` sin `Start` previo).
 *  - COMPARTIDO: un escaneo en marcha sirve a todos los que lo piden; no se reinicia, se ALARGA hasta el mayor de los plazos.
 *  - USUARIO («Agregar», «Buscar a…»): se salta las esperas (ritmos, transferencia, reintento tras un fallo), pero no el cupo de Android.
 *  - FILTRO: siempre por fabricante NEXO, salvo «Agregar» con la app a la vista (`sinFiltro`); la acción `Start` dice cómo va.
 *  - TRANSFERENCIA Bluetooth en curso: lo que no pide el usuario, como mucho un escaneo cada 60 s (no se deja de buscar del todo).
 *  - Sin nadie que pida no se escanea. Con el Bluetooth apagado, nada.
 *  - FALLO de Android (`onScanFailed`): 6 o 2 → se espera 31 s (el cupo de Android: ni el usuario lo salta); 3 o 5 → 1,5 s doblando
 *    hasta 12 s; 4 → nunca más hasta `btOn`; 1 (ya había uno) no es fallo; otro código → 2 s.
 *
 * Quién pide ([Who]) y a qué ritmo:
 *  - USUARIO: de una vez; lo que pida (15 s si no dice; hasta 10 min). Inmediato.
 *  - PRESENCIA (vuelta a la app): 6 s, UNA vez (no se repite sola).
 *  - DESEO (contacto deseado sin enlace y no visto en 120 s, app a la vista): petición que DURA hasta `cancel`; 5 s cada vez; el
 *    primero ya y luego espera con Full Jitter: azar × 10 s, 20 s, 40 s, 60 s, 60 s… (el azar se inyecta).
 *  - OCULTO (lo mismo con la app oculta o cerrada): petición que DURA hasta `cancel`; 4 s cada vez; el primero ya y el siguiente
 *    `huecoMs` después de acabar el anterior. El hueco lo da quien llama (`OutboxDial.gapMs(n)` / `calmGapMs(n)`, con n = `foto().ocultos`).
 *  - PUENTE (Jump busca camino): 4 s; como mucho una petición atendida cada 30 s (las demás se ignoran, como hoy `SCAN_FRESH_MS`).
 *
 * Contrato con quien ejecuta: tras CADA llamada, aplicar las acciones en orden. `Start` → `startScan` y enseguida `started(now)` (o
 * `failed`); `Stop` → `stopScan`; `Extend(hasta)` → el escaneo en marcha sigue hasta esa hora; `WakeAt(hora)` → llamar a `tick` a esa
 * hora (un solo despertador: el último que llega sustituye al anterior; si no viene ninguno, no hay nada pendiente).
 * Quien para es el plan (`Stop`, al llegar `tick`): `Start.duracionMs` y `Extend.hasta` sirven para un tope de seguridad y para
 * pintar el botón, no hace falta parar con ellos. Si quien pedía se retira (`cancel`) el escaneo acaba antes sin más aviso que el `Stop`.
 * La hora (`now`) es la del reloj de pared en ms; si salta hacia atrás, el plan corre sus horas guardadas lo mismo.
 */
class ScanPlan(private val azar: () -> Double = { Math.random() }) {
    /**
     * M1c paso B (06-12): CALENDARIO, BANDEJA y RAPIDA son peticiones de UNA vez (como PRESENCIA): el CUÁNDO lo decide el calendario
     * del dueño (DECISIONES_30-11 §3: `scan_cal.js` con la app a la vista, `OutboxDial.scanDue` con la app oculta o cerrada), que
     * sustituyó al Full Jitter de DESEO y al hueco de OCULTO del plan de 28-11; aquí se decide todo lo demás (cupo de todo el proceso,
     * compartir el escaneo en marcha, ritmo con transferencia, recuperación de fallos). DESEO y OCULTO siguen (vectores) sin uso.
     *  - CALENDARIO: una vuelta del calendario de un contacto en falla (app a la vista), 6 s.
     *  - BANDEJA: un escaneo de la bandeja de salida con la app oculta o cerrada (PluginBackground / BleSinApp), 4 s.
     *  - RAPIDA: la búsqueda rápida de la dirección de un NEXO ID para conectar (PluginRx), 5 s.
     */
    enum class Who { USUARIO, PRESENCIA, DESEO, OCULTO, PUENTE, CALENDARIO, BANDEJA, RAPIDA }

    sealed class Action {
        /** Arrancar un escaneo: con el filtro de fabricante NEXO o abierto, y cuánto debe durar si nadie más lo alarga. */
        data class Start(val filtrado: Boolean, val duracionMs: Long) : Action()
        /** El escaneo en marcha debe seguir hasta esa hora (alguien más lo pidió): no se reinicia. */
        data class Extend(val hasta: Long) : Action()
        /** Parar el escaneo: ya no lo quiere nadie (o se apagó el Bluetooth). */
        object Stop : Action() { override fun toString() = "Stop" }
        /** Llamar a `tick` a esa hora. */
        data class WakeAt(val hora: Long) : Action()
    }

    /** La foto para el diagnóstico (§5.7: «escaneos por 30 s —máximo visto— y por hora»). */
    data class Foto(
        val en30: Int,              // arranques en los últimos 30 s
        val max30: Int,             // el máximo visto en una ventana (debe ser ≤ 5; ≤ 4 si el usuario no pidió)
        val porHora: Int,           // arranques en la última hora
        val ultimoQuien: String,    // quién pidió el último arranque («OTRO» = no pasó por el plan)
        val ultimoArranque: Long,
        val bloqueado: Boolean,     // no se puede arrancar ahora por un fallo de Android o por el Bluetooth
        val bloqueadoHasta: Long,   // hasta cuándo (-1 = hasta que se encienda el Bluetooth; 0 = no está bloqueado)
        val motivo: String,         // «bt_apagado», «sin_soporte» (código 4), «android» (6/2), «fallo» (3/5/otro) o vacío
        val escaneando: Boolean,
        val filtrado: Boolean,
        val hasta: Long,            // cuándo acaba el escaneo en marcha (0 = no hay)
        val piden: List<String>,    // quién pide ahora (esperando su turno o dentro del escaneo en marcha)
        val deseos: Int,            // escaneos ya hechos para el deseo a la vista (su racha)
        val ocultos: Int,           // ídem con la app oculta: es la n de OutboxDial.gapMs(n)
        val transferencia: Boolean
    )

    private class Req { var pide = false; var dur = 0L; var dueAt = 0L; var n = 0; var hueco = 0L; var finAt = 0L; var sinFiltro = false }

    private val req = Who.values().associateWith { Req() }
    private val sirve = java.util.EnumMap<Who, Long>(Who::class.java)   // escaneo en marcha: quién → hasta cuándo lo quiere
    private var enMarcha = false; private var confirmado = false; private var filtrado = true; private var anunciado = 0L
    private val stamps = ArrayList<Long>()                               // arranques de la última hora, en orden
    private var max30 = 0; private var ultimoArranque = 0L; private var ultimoQuien = ""; private var ultimoPuente = 0L
    private var bt = true; private var sinSoporte = false; private var transfer = false
    private var duroHasta = 0L; private var suaveHasta = 0L; private var backoff = 0L   // esperas tras un fallo: la del cupo (6/2) y las demás
    private var ultimoNow = 0L

    private companion object {
        const val VENTANA = LinkConf.SCAN_WINDOW_MS + LinkConf.SCAN_WINDOW_SLACK_MS
        const val HORA = 3_600_000L
        /** Peticiones que duran (mientras dure el deseo); las demás son de una vez. */
        fun fijo(q: Who) = q == Who.DESEO || q == Who.OCULTO
    }

    // ── entradas ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /**
     * Alguien pide escanear. `duracionMs` ≤ 0 = lo normal de quien pide. `huecoMs` solo cuenta para OCULTO (espera tras su escaneo
     * anterior). `sinFiltro` solo para USUARIO: «Agregar» con la app a la vista.
     * DESEO y OCULTO se piden UNA vez y duran hasta `cancel`; repetir la llamada no reinicia su racha (para buscar ya a alguien
     * nuevo: `cancel` y `request`). Las demás son de una vez: repetirla con el escaneo en marcha alarga su parte.
     */
    @Synchronized fun request(quien: Who, duracionMs: Long, now: Long, huecoMs: Long = 0L, sinFiltro: Boolean = false): List<Action> {
        reloj(now)
        val r = req.getValue(quien)
        if (fijo(quien)) {
            r.dur = dur(quien, duracionMs)
            if (quien == Who.OCULTO) r.hueco = maxOf(0L, huecoMs)
            if (!r.pide) { r.pide = true; r.n = 0; r.finAt = 0L; r.dueAt = now }
            if (quien == Who.OCULTO && r.n > 0 && quien !in sirve) r.dueAt = r.finAt + r.hueco
        } else if (bt && !sinSoporte) {
            val sirviendo = quien in sirve
            // el puente: si ya se le atendió hace menos de 30 s, lo que se vio entonces sigue valiendo y no se vuelve a escanear
            val reciente = quien == Who.PUENTE && ultimoPuente > 0 && now - ultimoPuente < LinkConf.SCAN_JUMP_EVERY_MS
            if (!(reciente && !r.pide)) {
                r.dur = dur(quien, duracionMs)
                // el usuario se salta la espera de un fallo pasajero (es un intento nuevo); la del cupo de Android, no
                if (quien == Who.USUARIO) { r.sinFiltro = sinFiltro; suaveHasta = 0L }
                if (!sirviendo) { r.pide = true; r.dueAt = 0L } else if (quien != Who.PUENTE) sirve[quien] = maxOf(sirve.getValue(quien), now + r.dur)
            }
        }
        return avanza(now)
    }

    /** Quien pedía ya no pide (se cerró «Agregar»/«Buscar a…», ya no hay deseos, la app cambió de estar a la vista a oculta…). */
    @Synchronized fun cancel(quien: Who, now: Long): List<Action> {
        reloj(now)
        val r = req.getValue(quien)
        r.pide = false; r.n = 0; r.dueAt = 0L; r.finAt = 0L
        sirve.remove(quien)
        return avanza(now)
    }

    /**
     * Android arrancó un escaneo. Tras un `Start` lo confirma (y deja apuntada la hora REAL del arranque, que es la que cuenta
     * Android); sin `Start` previo es un arranque que no pasó por el plan: se cuenta igual en el cupo.
     */
    @Synchronized fun started(now: Long): List<Action> {
        reloj(now)
        if (enMarcha && !confirmado) {
            confirmado = true
            val i = stamps.size - 1
            if (i >= 0 && now > stamps[i]) { stamps[i] = now; ultimoArranque = now }
        } else apunta(now, "OTRO")
        return avanza(now)
    }

    /** El escaneo se paró sin que lo pidiera el plan (Android, la cámara, quien sea). Tras un `Stop` del plan no hace falta llamarla. */
    @Synchronized fun stopped(now: Long): List<Action> {
        reloj(now)
        if (enMarcha) {
            for (q in Who.values()) if (q in sirve) fin(q, now)
            sirve.clear(); enMarcha = false; backoff = 0L
        }
        return avanza(now)
    }

    /** `onScanFailed(codigo)`: el escaneo NO está en marcha (salvo el código 1). Lo pedido vuelve a la espera y se reintenta solo. */
    @Synchronized fun failed(codigo: Int, now: Long): List<Action> {
        reloj(now)
        if (codigo == 1) { if (enMarcha) confirmado = true; return avanza(now) }   // ALREADY_STARTED: ya hay uno; sigue buscando
        if (enMarcha) {
            for (q in Who.values()) if (q in sirve && !fijo(q)) { val r = req.getValue(q); r.pide = true; r.dueAt = 0L }
            sirve.clear(); enMarcha = false
        }
        if (codigo == 4) {                                   // FEATURE_UNSUPPORTED: este teléfono no puede; no se insiste hasta btOn
            sinSoporte = true
            for (q in Who.values()) if (!fijo(q)) req.getValue(q).pide = false
        } else if (codigo == 6 || codigo == 2) {             // SCANNING_TOO_FREQUENTLY (a veces aflora como 2): vaciar la ventana de Android
            duroHasta = now + LinkConf.SCAN_FAIL_QUOTA_MS
        } else {
            var espera = LinkConf.SCAN_FAIL_OTHER_MS
            if (codigo == 3 || codigo == 5) {                // INTERNAL_ERROR / OUT_OF_HARDWARE_RESOURCES: corto y doblando
                backoff = if (backoff > 0) minOf(backoff * 2, LinkConf.SCAN_FAIL_CAP_MS) else LinkConf.SCAN_FAIL_BASE_MS
                espera = backoff
            }
            suaveHasta = now + espera
        }
        return avanza(now)
    }

    /** Hay (o ya no hay) una transferencia por Bluetooth que avanza: trozos de archivo en la cola de algún enlace. */
    @Synchronized fun transferencia(activa: Boolean, now: Long): List<Action> { reloj(now); transfer = activa; return avanza(now) }

    /** Bluetooth apagado: nada. Lo de una vez se olvida; los deseos siguen apuntados y se buscan en cuanto se encienda. */
    @Synchronized fun btOff(now: Long): List<Action> {
        reloj(now)
        val out = ArrayList<Action>()
        if (enMarcha) { enMarcha = false; sirve.clear(); out.add(Action.Stop) }
        bt = false
        for (q in Who.values()) { val r = req.getValue(q); if (fijo(q)) { r.n = 0; r.dueAt = 0L; r.finAt = 0L } else r.pide = false }
        return out
    }

    @Synchronized fun btOn(now: Long): List<Action> {
        reloj(now)
        bt = true; sinSoporte = false; backoff = 0L; suaveHasta = 0L
        return avanza(now)
    }

    /** El reloj: llamar a la hora del último `WakeAt` (antes o después no rompe nada). */
    @Synchronized fun tick(now: Long): List<Action> { reloj(now); return avanza(now) }

    // ── lectura ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Synchronized fun foto(now: Long): Foto {
        val parado = !bt || sinSoporte; val hasta = maxOf(duroHasta, suaveHasta); val espera = now < hasta
        return Foto(
            en30 = en30(now), max30 = max30, porHora = stamps.count { now - it < HORA },
            ultimoQuien = ultimoQuien, ultimoArranque = ultimoArranque,
            bloqueado = parado || espera, bloqueadoHasta = if (parado) -1L else if (espera) hasta else 0L,
            motivo = if (!bt) "bt_apagado" else if (sinSoporte) "sin_soporte" else if (espera) (if (now < duroHasta) "android" else "fallo") else "",
            escaneando = enMarcha, filtrado = !enMarcha || filtrado, hasta = if (enMarcha) hasta() else 0L,
            piden = Who.values().filter { req.getValue(it).pide || it in sirve }.map { it.name },
            deseos = req.getValue(Who.DESEO).n, ocultos = req.getValue(Who.OCULTO).n, transferencia = transfer
        )
    }

    /** M1c paso B: ¿está quien pide dentro del escaneo en marcha? (para contestarle a la app si ya busca o espera su turno). */
    @Synchronized fun dentro(quien: Who): Boolean = enMarcha && quien in sirve

    // ── por dentro ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

    private fun dur(quien: Who, durMs: Long): Long {
        val def = when (quien) {
            Who.USUARIO -> LinkConf.SCAN_USER_MS; Who.PRESENCIA -> LinkConf.SCAN_PRESENCE_MS; Who.DESEO -> LinkConf.SCAN_WANT_MS
            Who.OCULTO -> LinkConf.SCAN_HIDDEN_MS; Who.PUENTE -> LinkConf.SCAN_JUMP_MS
            Who.CALENDARIO -> LinkConf.SCAN_PRESENCE_MS; Who.BANDEJA -> LinkConf.SCAN_HIDDEN_MS; Who.RAPIDA -> LinkConf.SCAN_WANT_MS
        }
        return if (durMs <= 0) def else minOf(durMs, LinkConf.SCAN_MAX_MS)
    }
    private fun hasta(): Long { var h = 0L; for (v in sirve.values) if (v > h) h = v; return h }
    private fun en30(now: Long): Int = stamps.count { now - it < VENTANA }
    private fun apunta(now: Long, quien: String) {
        stamps.add(now); ultimoArranque = now; ultimoQuien = quien
        val n = en30(now); if (n > max30) max30 = n
    }

    /** El reloj saltó hacia atrás: todas las horas guardadas se corren lo mismo (si no, la ventana quedaría «llena» hasta alcanzarlas). */
    private fun reloj(now: Long) {
        val d = now - ultimoNow
        if (ultimoNow > 0 && d < 0) {
            for (i in stamps.indices) stamps[i] = stamps[i] + d
            for (q in Who.values()) {
                val r = req.getValue(q)
                if (r.dueAt > 0) r.dueAt += d
                if (r.finAt > 0) r.finAt += d
                val h = sirve[q]; if (h != null) sirve[q] = h + d
            }
            if (anunciado > 0) anunciado += d
            if (ultimoArranque > 0) ultimoArranque += d
            if (ultimoPuente > 0) ultimoPuente += d
            if (duroHasta > 0) duroHasta += d
            if (suaveHasta > 0) suaveHasta += d
        }
        ultimoNow = now
    }

    /** Full Jitter: azar × tope, con tope 10 s, 20 s, 40 s y de ahí 60 s. */
    private fun jitter(n: Int): Long {
        val tope = minOf(LinkConf.SCAN_WANT_CAP_MS, LinkConf.SCAN_WANT_BASE_MS shl minOf(n - 1, 3))
        var a = azar(); if (!(a >= 0.0)) a = 0.0; if (a > 1.0) a = 1.0
        return (a * tope).toLong()
    }

    /** A quien pedía de continuo se le acabó su parte del escaneo: cuándo le toca el siguiente. */
    private fun fin(q: Who, now: Long) {
        val r = req.getValue(q)
        if (q == Who.DESEO) { r.n++; r.dueAt = now + jitter(r.n) }
        else if (q == Who.OCULTO) { r.n++; r.finAt = now; r.dueAt = now + r.hueco }
    }

    /** Quién pide AHORA y aún no está dentro del escaneo en marcha (en el orden de [Who]). */
    private fun piden(now: Long): List<Who> = Who.values().filter { val r = req.getValue(it); r.pide && it !in sirve && r.dueAt <= now }

    /** Con una transferencia, lo que no es del usuario solo se suma a un escaneo en marcha si no lo alarga o si ya toca (60 s). */
    private fun puedeUnirse(q: Who, now: Long): Boolean =
        q == Who.USUARIO || !transfer || now - ultimoArranque >= LinkConf.SCAN_XFER_EVERY_MS || now + req.getValue(q).dur <= hasta()

    private fun une(q: Who, now: Long) {
        val r = req.getValue(q)
        sirve[q] = now + r.dur
        if (!fijo(q)) r.pide = false
        if (q == Who.PUENTE) ultimoPuente = now
    }

    /** Cuándo podría arrancar un escaneo pedido ahora (now = ya; -1 = nunca mientras siga así). */
    private fun cuando(usuario: Boolean, now: Long): Long {
        if (!bt || sinSoporte) return -1L
        var t = now
        if (duroHasta > t) t = duroHasta
        if (suaveHasta > t) t = suaveHasta
        if (!usuario && transfer && ultimoArranque > 0 && t - ultimoArranque < LinkConf.SCAN_XFER_EVERY_MS) t = ultimoArranque + LinkConf.SCAN_XFER_EVERY_MS
        val cupo = LinkConf.SCAN_PER_30S + if (usuario) LinkConf.SCAN_USER_EXTRA else 0
        val dentro = stamps.filter { t - it < VENTANA }
        if (dentro.size >= cupo) t = maxOf(t, dentro[dentro.size - cupo] + VENTANA)
        return t
    }

    private fun despertar(now: Long): Long {
        var w = 0L
        fun mira(t: Long) { if (t > now && (w == 0L || t < w)) w = t }
        if (enMarcha) for (h in sirve.values) mira(h)
        if (bt && !sinSoporte) {
            for (q in Who.values()) {
                val r = req.getValue(q)
                if (!r.pide || q in sirve) continue
                if (r.dueAt > now) mira(r.dueAt)
                else if (enMarcha) mira(ultimoArranque + LinkConf.SCAN_XFER_EVERY_MS)
                else mira(cuando(q == Who.USUARIO, now))
            }
        }
        return w
    }

    private fun avanza(now: Long): List<Action> {
        val out = ArrayList<Action>()
        while (stamps.isNotEmpty() && now - stamps[0] >= HORA) stamps.removeAt(0)
        // 1. plazos cumplidos dentro del escaneo en marcha
        if (enMarcha) for (q in Who.values()) { val h = sirve[q]; if (h != null && h <= now) { sirve.remove(q); fin(q, now) } }
        // 2. un escaneo en marcha sirve a quien lo pide ahora: no se reinicia, se alarga
        if (enMarcha) {
            for (q in piden(now)) if (puedeUnirse(q, now)) une(q, now)
            val h = hasta()
            if (h > anunciado) { anunciado = h; out.add(Action.Extend(h)) }
        }
        // 3. ya no lo quiere nadie: se para
        if (enMarcha && sirve.isEmpty()) { enMarcha = false; backoff = 0L; out.add(Action.Stop) }
        // 4. parado y alguien pide: arrancar, si el cupo y las esperas lo dejan
        if (!enMarcha && bt && !sinSoporte) {
            val p = piden(now)
            if (p.isNotEmpty() && cuando(p[0] == Who.USUARIO, now) == now) {
                apunta(now, p[0].name)
                filtrado = !(p[0] == Who.USUARIO && req.getValue(Who.USUARIO).sinFiltro)
                for (q in p) une(q, now)
                enMarcha = true; confirmado = false; anunciado = hasta()
                out.add(Action.Start(filtrado, anunciado - now))
            }
        }
        // 5. cuándo hay que volver a llamar a tick
        val w = despertar(now)
        if (w > 0) out.add(Action.WakeAt(w))
        return out
    }
}
