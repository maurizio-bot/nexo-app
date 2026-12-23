package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * Fase 2 de Bluetooth, paso 3 (docs/PLAN_BLUETOOTH_28-11.md §5.3): la MEMORIA del reconector, por contacto.
 *
 * PORQUÉ (M7): hasta hoy cada reconexión empezaba de cero (las cuentas de fallos se borraban al conectar), así que un teléfono cuyo
 * proceso está congelado —acepta la conexión y no contesta— se rehacía y caía sin fin (tablet 27-11: cada ~30 s durante > 7 min).
 * Aquí se recuerda cuántas veces seguidas falló cada contacto y se decide CUÁNDO se puede volver a intentar:
 *  - `n` = fallos seguidos (conexión que falla, sin servicio, a medias, medio muerto, vida corta, identidad). Vuelve a 0 SOLO tras un
 *    enlace listo y estable 2 min (`stable`), no al conectar.
 *  - Espera Full Jitter tras cada fallo: azar(0, min(tope, 1 s · 2^n)); tope 60 s con prisa (hay mensajes esperando), 5 min si no.
 *    El azar reparte los reintentos (un vagón entero que se corta a la vez no vuelve a llamar a la vez).
 *  - «Sin servicio» (B16, igual que hacía la app): al 4.º seguido, pausa de 30 s que se dobla hasta 10 min; la racha caduca 10 min
 *    después del fin de la pausa.
 *  - CONGELADO: 3 «medio muerto» o 3 «vida corta» en 10 min → 2 min sin intentos. Al salir queda «a prueba» 30 min: si el primer
 *    intento vuelve a dar medio muerto o vida corta, se congela otra vez y más (5 y como mucho 10 min; dueño 28-11: «pausas de 2 a 10 min»), cada vez con azar ±20 %.
 *    Sale antes con evidencia de vida (`alive`: se le oyó por otro camino, o un enlace con él llegó a verificarse, también el de un
 *    intento a mano). Que siga anunciando NO es evidencia.
 *  - Al encender el Bluetooth (`btOn`) todo vuelve a 0: el problema podía ser nuestra radio.
 *  - Lo recordado de un contacto caduca a 1 h sin novedad, y se guarda pequeño como JSON (`toJson` / `fromJson`) para que un reinicio
 *    del proceso no olvide quién está congelado. Quién lo escribe en el teléfono es cosa del pegamento (LinkHost).
 *
 * Esta clase NO conecta ni corta: solo recuerda y contesta. El intento «a mano» (Agregar, abrir el chat) se salta la espera UNA vez
 * y eso lo lleva quien decide (no mira `nextAt`); aquí no borra nada.
 *
 * PURA (sin Android): el azar se inyecta. Se prueba en JVM (LinkMemoryTest) con los vectores tests/vectores/link_memory.json, los
 * MISMOS que corre el gemelo del simulador (tests/sim/link_memory.js, prueba linkmemvec.js). Si se cambia una sin la otra, fallan.
 * Todas las horas son del reloj de quien llama (el mismo en todas las llamadas), en milisegundos.
 */
class LinkMemory(private val azar: () -> Double = { Math.random() }) {

    /** Tipos de fallo (plan §5.1 y §7.0 punto 3). */
    enum class Fail(val key: String) {
        CONEXION("conexion"),           // el intento de cliente falló o venció (T_CONNECT)
        SIN_SERVICIO("sin_servicio"),   // conectó y no tiene el servicio NEXO
        A_MEDIAS("a_medias"),           // conectó y no completó la puesta en marcha (T_SETUP / HalfOpenPolicy)
        MEDIO_MUERTO("medio_muerto"),   // la radio acepta y su proceso no contesta el `lp`
        VIDA_CORTA("vida_corta"),       // llegó a listo y cayó antes de 1 min
        IDENTIDAD("identidad");         // contestó sin firma válida de ese contacto
        companion object { fun of(key: String?): Fail = values().firstOrNull { it.key == key } ?: CONEXION }
    }

    /** Lo que se sabe de un contacto a una hora dada (para decidir y para el diagnóstico). */
    data class View(
        val nx: String,
        val n: Int,               // fallos seguidos
        val why: String,          // tipo del último fallo («» = ninguno)
        val nextAt: Long,         // desde cuándo se puede reintentar (0 = sin espera): la mayor de espera sorteada, pausa «sin servicio» y congelado
        val frozen: Boolean,
        val frozenUntil: Long,    // 0 si no está congelado
        val frozenMs: Long,       // lo que dura (o duró, si salió antes) la congelación en curso o la última
        val frozenCount: Int,     // congelaciones encadenadas (1 = 10 min, 2 = 20, 3 = 40, 4 o más = 60); 0 = ninguna, o ya pasó la media hora «a prueba»
        val frozenWhy: String,    // «medio_muerto» o «vida_corta»
        val noService: Int,       // racha de «sin servicio»
        val noServiceUntil: Long  // pausa B16 en curso (0 si no)
    )

    private class M {
        var n = 0; var why = ""; var at = 0L                    // fallos seguidos, tipo y hora del último
        var prisa = false; var dHurry = 0L; var dCalm = 0L      // la espera sorteada tras ese fallo, con cada tope
        var ns = 0; var nsLast = 0L; var nsUntil = 0L           // sin servicio (B16)
        var hd = ArrayList<Long>(); var sl = ArrayList<Long>()  // horas de los «medio muerto» / «vida corta» de los últimos 10 min
        var lvl = 0; var frozenAt = 0L; var frozenUntil = 0L; var frozenWhy = ""
    }

    private val map = HashMap<String, M>()

    companion object {
        /** ¿Ese enlace listo vivió poco? (cayó antes de 1 min: cuenta como fallo «vida corta») */
        fun shortLived(readySince: Long, now: Long): Boolean = readySince > 0 && now - readySince < LinkConf.SHORT_LIFE_MS
    }

    // ── fallos ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /** Un fallo con ese contacto. `prisa` = alguien lo quiere con prioridad ≥ PENDIENTE (tope de espera 60 s en vez de 5 min). */
    @Synchronized fun fail(nx: String, tipo: Fail, now: Long, prisa: Boolean = false): View {
        val k = LinkFsm.normNx(nx); if (k.isEmpty()) return viewOf(k, null, now)
        val m = live(k, now) ?: create(k, now)
        m.n++; m.why = tipo.key; m.at = now; m.prisa = prisa
        // Full Jitter: UN sorteo, guardado con los dos topes (si la prisa llega durante la espera, `nextAt(nx, true)` la acorta)
        val r = r01()
        m.dHurry = (r * cap(m.n, LinkConf.BACKOFF_CAP_HURRY_MS)).toLong()
        m.dCalm = (r * cap(m.n, LinkConf.BACKOFF_CAP_CALM_MS)).toLong()
        if (tipo == Fail.SIN_SERVICIO) noServiceRule(m, now)
        if (tipo == Fail.MEDIO_MUERTO || tipo == Fail.VIDA_CORTA) freezeRule(m, tipo, now)
        return viewOf(k, m, now)
    }

    fun noService(nx: String, now: Long, prisa: Boolean = false): View = fail(nx, Fail.SIN_SERVICIO, now, prisa)
    fun halfDead(nx: String, now: Long, prisa: Boolean = false): View = fail(nx, Fail.MEDIO_MUERTO, now, prisa)
    fun shortLife(nx: String, now: Long, prisa: Boolean = false): View = fail(nx, Fail.VIDA_CORTA, now, prisa)

    // ── lo que borra ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /**
     * El enlace con ese contacto está listo desde `readySince`. Solo si lleva T_STABLE (2 min) se olvida todo lo suyo (fallos, racha de
     * sin servicio y congelaciones). Se puede llamar en cada vuelta del reloj: antes de los 2 min no hace nada. Devuelve si olvidó algo.
     * F-81 (diag. 3695, «no_service» ×26): `suServicio` = false si todos los enlaces listos los abrió ÉL. Eso no prueba que su servicio
     * se vea cuando llamo yo: la racha «sin servicio» y su pausa se quedan (antes se borraban y volvían los 4 intentos seguidos); lo demás se olvida.
     */
    @Synchronized fun stable(nx: String, readySince: Long, now: Long, suServicio: Boolean = true): Boolean {
        if (readySince <= 0 || now - readySince < LinkConf.T_STABLE_MS) return false
        val k = LinkFsm.normNx(nx); val m = live(k, now) ?: return false
        if (suServicio || m.ns <= 0) return map.remove(k) != null
        if (m.n <= 0 && m.lvl <= 0) return false
        m.n = 0; m.why = ""; m.dHurry = 0; m.dCalm = 0; m.hd.clear(); m.sl.clear(); m.lvl = 0; m.frozenAt = 0; m.frozenUntil = 0; m.frozenWhy = ""
        return true
    }

    /**
     * Evidencia de vida de ese contacto: se le oyó por otro camino (internet, Wi-Fi), llegó algo suyo por Bluetooth o un enlace con él
     * se verificó. Saca del congelado YA (devuelve true si estaba congelado). No borra los fallos ni la espera sorteada del último
     * fallo: PORQUÉ: si da señales de vida por internet y su Bluetooth sigue sin contestar, cada señal no debe valer un intento
     * inmediato (sería otra vez abrir y cerrar); la espera sorteada es el freno. Queda «a prueba» como al salir por tiempo.
     */
    @Synchronized fun alive(nx: String, now: Long): Boolean {
        val m = live(LinkFsm.normNx(nx), now) ?: return false
        if (m.frozenUntil <= now) return false
        m.frozenUntil = now
        return true
    }

    /** Se encendió el Bluetooth: toda la memoria a 0. */
    @Synchronized fun btOn() { map.clear() }

    // ── lectura ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /** Desde cuándo se puede reintentar con ese contacto (0 = sin espera), con la prisa que había al fallar. */
    @Synchronized fun nextAt(nx: String): Long { val m = map[LinkFsm.normNx(nx)] ?: return 0; return nextOf(m, m.prisa) }
    /** Lo mismo con la prisa de AHORA (un mensaje que llega durante una espera larga la acorta al tope de 60 s). */
    @Synchronized fun nextAt(nx: String, prisa: Boolean): Long { val m = map[LinkFsm.normNx(nx)] ?: return 0; return nextOf(m, prisa) }
    @Synchronized fun isFrozen(nx: String, now: Long): Boolean = (map[LinkFsm.normNx(nx)]?.frozenUntil ?: 0) > now
    /** Hasta cuándo está congelado (0 si no lo está). */
    @Synchronized fun frozenUntil(nx: String, now: Long): Long { val u = map[LinkFsm.normNx(nx)]?.frozenUntil ?: 0; return if (u > now) u else 0 }
    /** Tipo del último fallo («» si no hay). */
    @Synchronized fun why(nx: String): String = map[LinkFsm.normNx(nx)]?.why ?: ""
    @Synchronized fun view(nx: String, now: Long): View { val k = LinkFsm.normNx(nx); return viewOf(k, live(k, now), now) }
    /** Todo lo recordado, ordenado por contacto (diagnóstico: fallos, pausas y congelados con su duración). */
    @Synchronized fun snapshot(now: Long): List<View> { purge(now); return map.keys.sorted().map { viewOf(it, map[it], now) } }

    // ── guardar y cargar ─────────────────────────────────────────────────────────────────────────────────────────────────────────

    /**
     * Lo recordado, como texto JSON pequeño. Las horas van como distancia al momento de guardar y `wall` es la hora del sistema en ese
     * momento. PORQUÉ dos relojes: si quien llama mide con el reloj desde el arranque (`elapsedRealtime`), tras reiniciar el teléfono
     * ese reloj vuelve a cero y con él solo no se sabría cuánto pasó; con la hora del sistema al guardar y al cargar sí, y además se
     * nota el reinicio (lo guardado antes de este arranque no se carga). Si quien llama ya usa la hora del sistema para todo, basta
     * `toJson(now)` / `fromJson(texto, now)`.
     */
    @Synchronized fun toJson(now: Long, wall: Long = now): String {
        purge(now)
        val c = JSONObject()
        for (k in map.keys.sorted()) {
            val m = map[k]!!; val o = JSONObject()
            o.put("n", m.n); o.put("y", m.why); o.put("a", m.at - now); o.put("p", if (m.prisa) 1 else 0); o.put("dh", m.dHurry); o.put("dc", m.dCalm)
            if (m.ns > 0) { o.put("ns", m.ns); o.put("nl", m.nsLast - now); if (m.nsUntil != 0L) o.put("nu", m.nsUntil - now) }
            val hd = m.hd.filter { now - it <= LinkConf.FREEZE_WINDOW_MS }; if (hd.isNotEmpty()) o.put("hd", JSONArray(hd.map { it - now }))
            val sl = m.sl.filter { now - it <= LinkConf.FREEZE_WINDOW_MS }; if (sl.isNotEmpty()) o.put("sl", JSONArray(sl.map { it - now }))
            if (m.lvl > 0) { o.put("lv", m.lvl); o.put("fa", m.frozenAt - now); o.put("fu", m.frozenUntil - now); o.put("fy", m.frozenWhy) }
            c.put(k, o)
        }
        return JSONObject().put("v", 1).put("w", wall).put("c", c).toString()
    }

    /**
     * Sustituye la memoria por lo guardado. Lo guardado hace más de 1 h (o «en el futuro», o antes de reiniciar el teléfono, o
     * ilegible) no se carga; de lo demás, cada contacto cuya última novedad tiene más de 1 h tampoco. Devuelve cuántos contactos quedaron.
     */
    @Synchronized fun fromJson(text: String?, now: Long, wall: Long = now): Int {
        map.clear()
        try {
            val root = JSONObject(text ?: return 0)
            if (root.optInt("v") != 1) return 0
            val age = wall - root.getLong("w")
            if (age < 0 || age > LinkConf.MEM_TTL_MS) return 0
            val base = now - age                                   // la hora de guardar, en el reloj de quien carga
            // se guardó antes de que ese reloj arrancara = el teléfono se reinició desde entonces: no se carga (reiniciar el teléfono
            // reinicia el Bluetooth, y al encenderlo la memoria vuelve a 0)
            if (base < 0) return 0
            val c = root.getJSONObject("c")
            val keys = ArrayList<String>(); for (k in c.keys()) keys.add(k)
            for (raw in keys.sorted()) {
                if (map.size >= LinkConf.MEM_MAX) break
                val k = LinkFsm.normNx(raw); val o = c.optJSONObject(raw) ?: continue
                if (k.isEmpty() || !o.has("a")) continue
                fun t(name: String): Long = if (!o.has(name)) 0 else base + o.optLong(name)
                fun ts(name: String): ArrayList<Long> {
                    val a = o.optJSONArray(name); val out = ArrayList<Long>()
                    if (a != null) for (i in 0 until a.length()) { val v = base + a.optLong(i); if (now - v <= LinkConf.FREEZE_WINDOW_MS) out.add(v) }
                    out.sort(); return ArrayList(out.takeLast(LinkConf.FREEZE_COUNT - 1))
                }
                val m = M()
                m.n = maxOf(0, o.optInt("n")); m.why = o.optString("y"); m.at = t("a"); m.prisa = o.optInt("p") == 1
                m.dHurry = maxOf(0L, o.optLong("dh")); m.dCalm = maxOf(0L, o.optLong("dc"))
                m.ns = maxOf(0, o.optInt("ns")); m.nsLast = t("nl"); m.nsUntil = t("nu")
                m.hd = ts("hd"); m.sl = ts("sl")
                m.lvl = maxOf(0, o.optInt("lv")); if (m.lvl > 0) { m.frozenAt = t("fa"); m.frozenUntil = t("fu"); m.frozenWhy = o.optString("fy") }
                if (!expired(m, now)) map[k] = m
            }
        } catch (e: Exception) { map.clear() }
        return map.size
    }

    // ── por dentro ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

    /** El azar inyectado, siempre dentro de [0, 1]. */
    private fun r01(): Double { val r = azar(); return if (!(r >= 0.0)) 0.0 else if (r > 1.0) 1.0 else r }
    /** Tope de la espera sorteada tras `n` fallos seguidos: min(tope, 1 s · 2^n). */
    private fun cap(n: Int, max: Long): Long = minOf(max, LinkConf.BACKOFF_BASE_MS shl minOf(n, 30))
    private fun nextOf(m: M, prisa: Boolean): Long = maxOf(m.at + (if (prisa) m.dHurry else m.dCalm), m.nsUntil, m.frozenUntil)
    /** La última novedad de un contacto: su último fallo o el fin de su pausa o de su congelación. */
    private fun last(m: M): Long = maxOf(m.at, m.nsUntil, m.frozenUntil)
    private fun expired(m: M, now: Long): Boolean = now - last(m) > LinkConf.MEM_TTL_MS
    private fun live(k: String, now: Long): M? { val m = map[k] ?: return null; if (expired(m, now)) { map.remove(k); return null }; return m }
    private fun purge(now: Long) { map.entries.removeAll { expired(it.value, now) } }

    private fun create(k: String, now: Long): M {
        if (map.size >= LinkConf.MEM_MAX) {
            purge(now)
            // sigue llena: fuera el de novedad más vieja (a igualdad, el de clave menor: lo mismo en Kotlin y en el gemelo)
            while (map.size >= LinkConf.MEM_MAX) {
                var out: String? = null; var outAt = 0L
                for ((key, m) in map) { val l = last(m); val o = out; if (o == null || l < outAt || (l == outAt && key < o)) { out = key; outAt = l } }
                map.remove(out ?: break)
            }
        }
        val m = M(); map[k] = m; return m
    }

    /** B16 (ble_native_events.js, #87 / 3025 / 3063): los mismos números que tenía la app. */
    private fun noServiceRule(m: M, now: Long) {
        val since = maxOf(m.nsLast, m.nsUntil)                     // la caducidad cuenta desde el FIN de la pausa, no desde el último fallo
        val streak = (if (now - since > LinkConf.NS_DECAY_MS) 0 else m.ns) + 1
        m.ns = streak; m.nsLast = now
        if (streak >= LinkConf.NS_THRESHOLD) m.nsUntil = now + minOf(LinkConf.NS_MAX_MS, LinkConf.NS_BASE_MS shl minOf(streak - LinkConf.NS_THRESHOLD, 30))
    }

    private fun freezeRule(m: M, tipo: Fail, now: Long) {
        if (m.frozenUntil > now) return                            // ya congelado (falló un intento a mano o uno entrante): sigue igual
        val onTrial = m.lvl > 0 && now - m.frozenUntil <= LinkConf.FREEZE_RELAPSE_MS
        if (!onTrial) m.lvl = 0                                    // pasó la media hora sin recaer: se empieza de nuevo
        val list = if (tipo == Fail.MEDIO_MUERTO) m.hd else m.sl
        list.add(now); list.removeAll { now - it > LinkConf.FREEZE_WINDOW_MS }
        if (!onTrial && list.size < LinkConf.FREEZE_COUNT) return
        m.lvl = minOf(m.lvl + 1, 99)
        val base = when (m.lvl) { 1 -> LinkConf.FREEZE_BASE_MS; 2 -> LinkConf.FREEZE_MID_MS; else -> LinkConf.FREEZE_MAX_MS } // 2 → 5 → 10 min
        val part = base * LinkConf.FREEZE_JITTER_PCT / 100
        val ms = minOf(LinkConf.FREEZE_MAX_MS, base - part + (r01() * (2 * part)).toLong())
        m.frozenAt = now; m.frozenUntil = now + ms; m.frozenWhy = tipo.key
        m.hd.clear(); m.sl.clear()
    }

    private fun viewOf(k: String, m: M?, now: Long): View {
        if (m == null) return View(k, 0, "", 0, false, 0, 0, 0, "", 0, 0)
        val frozen = m.frozenUntil > now
        val count = if (m.lvl > 0 && (frozen || now - m.frozenUntil <= LinkConf.FREEZE_RELAPSE_MS)) m.lvl else 0
        val nsOn = m.ns > 0 && now - maxOf(m.nsLast, m.nsUntil) <= LinkConf.NS_DECAY_MS
        return View(
            nx = k, n = m.n, why = m.why, nextAt = nextOf(m, m.prisa), frozen = frozen, frozenUntil = if (frozen) m.frozenUntil else 0,
            frozenMs = if (count > 0) m.frozenUntil - m.frozenAt else 0, frozenCount = count, frozenWhy = if (count > 0) m.frozenWhy else "",
            noService = if (nsOn) m.ns else 0, noServiceUntil = if (m.nsUntil > now) m.nsUntil else 0
        )
    }
}
