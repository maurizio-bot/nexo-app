package com.nexo.ble

/**
 * F-100 (23-12): repetir el toque que NO salió (el servicio que despierta al otro está caído, sin cupo o sin alcance). Antes la bandeja
 * de salida sin la app daba uno por mensaje y, si fallaba, ninguno más hasta abrir la app. Mismos tiempos que la app (wake_post.js,
 * toqueRepite): 30 s, 1 min, 2 min y luego cada 5, ±20 % al azar para que al volver el servicio no le caigan todos a la vez.
 */
internal class ToqueRepite(private val rnd: () -> Double = { Math.random() }) {
    @Volatile var esperas: List<Long> = listOf(30_000L, 60_000L, 120_000L, 300_000L)
    private class Fallo(val n: Int, val en: Long)
    private val fallos = HashMap<String, Fallo>()

    /** Cómo acabó un toque. code = lo que contestó el servicio (0 = no se llegó a él). 403/404 son respuestas: no se insiste. */
    @Synchronized fun fin(token: String, code: Int, t: Long) {
        if (code != 0 && code != 429 && code < 500) { fallos.remove(token); return }
        val n = (fallos[token]?.n ?: 0) + 1
        fallos[token] = Fallo(n, t + (esperas[minOf(n, esperas.size) - 1] * (0.8 + 0.4 * rnd())).toLong())
    }
    @Synchronized fun toca(t: Long) = fallos.values.any { t >= it.en }
    /** Los que toca repetir ya. vivos = los de mensajes que siguen sin ✓✓: los demás se olvidan. Hasta saber cómo acaba, no vuelve a salir. */
    @Synchronized fun debidos(t: Long, vivos: () -> Set<String>): List<String> {
        if (fallos.isEmpty()) return emptyList()
        fallos.keys.retainAll(vivos())
        val ya = fallos.filterValues { t >= it.en }.keys.toList()
        ya.forEach { fallos[it] = Fallo(fallos[it]!!.n, Long.MAX_VALUE) }
        return ya
    }
}
