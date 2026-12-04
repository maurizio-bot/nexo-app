package com.nexo.ble

/**
 * M5b (03-12; CALIDAD_CAMINOS «notar que el otro calla con MI app CERRADA»): la PRUEBA DE VIDA de los enlaces del servicio sin la app
 * (BleSinApp). Con la app abierta la hace LinkHost (`lp` → `lpa`, paso 2); sin la app el servicio solo CONTESTABA, nunca preguntaba:
 * un enlace zombi (el otro se fue o reinició su Bluetooth sin que Android avisara) retenía lo pendiente hasta que el sistema lo tumbaba
 * (minutos), y la bandeja no buscaba otro camino porque «había enlace».
 * Mismas reglas que LinkHost: callado T_QUIET_MS → `lp`; sin respuesta en T_VERIFY_MS (T_VERIFY_SLOW_MS con MTU 23) cuenta un fallo;
 * LP_FAILS seguidos = medio muerto → se corta (quien llama lo cierra y la bandeja vuelve a buscarlo). Oír CUALQUIER cosa por el enlace,
 * o una respuesta buena, borra los fallos. Una respuesta que dice ser de otro (firma mala) no vale.
 * PURA (sin Android): SinAppVidaTest.
 */
class SinAppVida(private val now: () -> Long = { System.currentTimeMillis() }, private val newId: () -> String = { randId() }) {
    private class S(var heard: Long, var askId: String = "", var askAt: Long = 0L, var fails: Int = 0)
    private val m = HashMap<String, S>()
    var cuts = 0; private set

    @Synchronized fun heard(link: String) { val t = now(); val s = m[link]; if (s == null) m[link] = S(t) else { s.heard = t; s.fails = 0; s.askId = "" } }
    @Synchronized fun closed(link: String) { m.remove(link) }
    /** Llegó un `lpa` por ese enlace: `ok` = LinkLp.check no dio MALA. */
    @Synchronized fun answered(link: String, id: String, ok: Boolean) {
        val s = m[link] ?: return
        if (!ok || id != s.askId) return
        s.askId = ""; s.fails = 0; s.heard = now()
    }

    /**
     * El repaso (cada ~5 s). `live` = los enlaces que hay ahora (listos); `slow` = con MTU 23 confirmado. Devuelve las preguntas a mandar
     * (enlace → id) y los enlaces que cortar por medio muertos.
     */
    @Synchronized fun tick(live: Collection<String>, slow: (String) -> Boolean): Pair<List<Pair<String, String>>, List<String>> {
        val t = now(); val ask = ArrayList<Pair<String, String>>(); val cut = ArrayList<String>()
        m.keys.retainAll(live.toSet())
        for (link in live) {
            val s = m.getOrPut(link) { S(t) }
            if (s.askId.isNotEmpty()) {
                val plazo = if (slow(link)) LinkConf.T_VERIFY_SLOW_MS else LinkConf.T_VERIFY_MS
                if (t - s.askAt < plazo) continue
                s.fails++; s.askId = ""
                if (s.fails >= LinkConf.LP_FAILS) { cut.add(link); m.remove(link); cuts++; continue }
                val id = newId(); s.askId = id; s.askAt = t; ask.add(link to id)   // el siguiente, ya
            } else if (t - s.heard >= LinkConf.T_QUIET_MS) {
                val id = newId(); s.askId = id; s.askAt = t; ask.add(link to id)
            }
        }
        return ask to cut
    }

    companion object {
        fun randId(): String { val r = java.security.SecureRandom(); return (0 until 4).joinToString("") { "%02x".format(r.nextInt(256)) } }
    }
}
