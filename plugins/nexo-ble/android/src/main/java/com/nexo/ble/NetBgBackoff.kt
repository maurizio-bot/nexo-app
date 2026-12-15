package com.nexo.ble

/** Esperas y reintentos de los relés de NetBg (sacado de NetBg.kt el 07-12 para que no pase de 1000 líneas; sin cambios). */
object NetBgBackoff {
    // 3069 (diagnóstico automático del Motorola 13-11 14:42, app en segundo plano): relay.damus.io se cerraba cada 25–100 s
    // durante casi una hora y se volvía a abrir a los ~10 s. Abrir la conexión ponía los fallos a cero, aunque el relé la
    // cortara enseguida: la espera nunca crecía (batería). Como en la app (net_link P5): solo una conexión que DURÓ al menos
    // RELAY_STABLE_MS cuenta como buena; una que se cae antes suma un fallo y la espera crece (10 s, 20 s, 40 s… hasta 5 min).
    const val RELAY_STABLE_MS = 60_000L
    // Fallos tras cerrarse una conexión que duró `livedMs` (0 = no llegó a abrir)
    fun failsAfterClose(fails: Int, livedMs: Long): Int = (if (livedMs >= RELAY_STABLE_MS) 0 else fails) + 1
    // 30-11 (diag. S24 29-11 noche: nostr.oxtr.dev abría y cerraba cada 5 min durante horas, intento nº 72): un relé que lleva ~40 min
    // fallando (12 seguidos) pasa a 15 min y, tras 24, a 30 min. Si vuelve la red del teléfono los fallos se olvidan (setNet).
    fun retryDelayMs(fails: Int): Long = when {
        fails >= 24 -> 1_800_000L
        fails >= 12 -> 900_000L
        else -> minOf(300000L, 5000L * (1L shl minOf(fails, 6)))
    }
    // 3188 (diagnóstico automático S24 3082 17-11 04:04): de noche se cerraron 3 de los 4 relés (00:14, 00:14, 01:43) y el registro
    // no decía si volvían: solo se anotaba el cierre (abrir de nuevo y los intentos fallidos eran mudos). Ahora se anota la vuelta
    // («abierta otra vez tras N min») y los intentos fallidos 1, 2, 4, 8, 16… (una noche con la red caída: ~7 líneas por relé).
    // F6 r1 (15-12): «equal jitter» (AWS): la espera queda al azar entre la mitad y el total, así dos teléfonos (o dos relés) que
    // fallaron a la vez no reintentan en ráfaga en el mismo instante; sigue creciendo como antes. `rnd` en [0, 1).
    fun conJitter(delayMs: Long, rnd: Double): Long = delayMs / 2 + (delayMs / 2 * rnd.coerceIn(0.0, 0.999999)).toLong()
    fun logFailedTry(fails: Int): Boolean = fails > 0 && (fails <= 2 || (fails and (fails - 1)) == 0)
    fun reopenNote(closedAt: Long, now: Long): String? {
        if (closedAt <= 0L || now < closedAt) return null
        val s = (now - closedAt) / 1000
        return if (s < 120) "abierta otra vez tras $s s" else "abierta otra vez tras ${s / 60} min"
    }
}
