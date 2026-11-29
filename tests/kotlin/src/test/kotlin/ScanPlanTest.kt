import com.nexo.ble.LinkConf
import com.nexo.ble.ScanPlan
import org.json.JSONObject
import java.io.File
import kotlin.test.*

/**
 * Fase 2 de Bluetooth, paso 4 (un solo escáner): el planificador de escaneos del nativo (ScanPlan.kt) da EXACTAMENTE lo mismo que el
 * gemelo del simulador (tests/sim/scan_plan.js) con los vectores comunes tests/vectores/scan_plan.json (los que corre
 * tests/sim/scanplanvec.js), y en la tanda larga de entradas al azar (la misma receta que allí) no rompe ninguna regla y saca el
 * mismo resumen. Si se cambia uno sin el otro, falla.
 */
class ScanPlanTest {
    private val v = JSONObject(File("../vectores/scan_plan.json").readText())

    private fun texto(a: ScanPlan.Action): String = when (a) {
        is ScanPlan.Action.Start -> "start:" + (if (a.filtrado) "filtrado" else "abierto") + ":" + a.duracionMs
        is ScanPlan.Action.Extend -> "extend:" + a.hasta
        is ScanPlan.Action.WakeAt -> "wake:" + a.hora
        ScanPlan.Action.Stop -> "stop"
    }

    private fun num(e: List<Any?>, i: Int): Long = (e.getOrNull(i) as? Number)?.toLong() ?: 0L

    /** Una entrada escrita como en los vectores: [nombre, argumentos…]. */
    private fun aplica(p: ScanPlan, e: List<Any?>): List<ScanPlan.Action> = when (e[0] as String) {
        "request" -> p.request(ScanPlan.Who.valueOf(e[1] as String), num(e, 2), num(e, 3), num(e, 4), e.getOrNull(5) == true)
        "cancel" -> p.cancel(ScanPlan.Who.valueOf(e[1] as String), num(e, 2))
        "started" -> p.started(num(e, 1))
        "stopped" -> p.stopped(num(e, 1))
        "failed" -> p.failed(num(e, 1).toInt(), num(e, 2))
        "transferencia" -> p.transferencia(e[1] == true, num(e, 2))
        "btOff" -> p.btOff(num(e, 1))
        "btOn" -> p.btOn(num(e, 1))
        "tick" -> p.tick(num(e, 1))
        else -> fail("entrada desconocida en los vectores: " + e[0])
    }

    private fun hora(e: List<Any?>): Long = when (e[0] as String) { "request" -> num(e, 3); "cancel", "failed", "transferencia" -> num(e, 2); else -> num(e, 1) }

    private fun campo(f: ScanPlan.Foto, k: String): Any = when (k) {
        "en30" -> f.en30; "max30" -> f.max30; "porHora" -> f.porHora; "ultimoQuien" -> f.ultimoQuien; "ultimoArranque" -> f.ultimoArranque
        "bloqueado" -> f.bloqueado; "bloqueadoHasta" -> f.bloqueadoHasta; "motivo" -> f.motivo; "escaneando" -> f.escaneando
        "filtrado" -> f.filtrado; "hasta" -> f.hasta; "piden" -> f.piden.joinToString(","); "deseos" -> f.deseos; "ocultos" -> f.ocultos
        "transferencia" -> f.transferencia
        else -> fail("campo desconocido en los vectores: $k")
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos"); var pasos = 0
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val ps = c.getJSONArray("pasos")
            var azar = 0.5
            val p = ScanPlan { azar }
            for (j in 0 until ps.length()) {
                val s = ps.getJSONObject(j); val e = s.getJSONArray("ev").toList(); val donde = c.getString("nombre") + " #" + (j + 1) + " " + e[0]
                if (s.has("azar")) azar = s.getDouble("azar")
                val out = aplica(p, e).map { texto(it) }
                val want = s.getJSONArray("act").let { a -> (0 until a.length()).map { a.getString(it) } }
                assertEquals(want, out, donde)
                val foto = s.optJSONObject("foto")
                if (foto != null) {
                    val f = p.foto(if (s.has("at")) s.getLong("at") else hora(e))
                    foto.keys().forEach { k -> assertEquals(foto.get(k).toString(), campo(f, k).toString(), "$donde: foto.$k") }
                }
                pasos++
            }
        }
        assertTrue(casos.length() >= 18 && pasos >= 240, "los vectores se quedaron cortos: ${casos.length()} casos, $pasos pasos")
    }

    /** Las constantes de LinkConf.kt son las de los vectores (y las del gemelo: lo comprueba scanplanvec.js). */
    @Test fun constantes() {
        val conf = v.getJSONObject("conf")
        assertTrue(conf.length() >= 18)
        conf.keys().forEach { k -> assertEquals(conf.getLong(k), (LinkConf::class.java.getField(k).get(null) as Number).toLong(), k) }
    }

    /**
     * Una tanda larga de entradas sacadas de una semilla: la MISMA receta que `alAzar` de tests/sim/scanplanvec.js (si se cambia allí,
     * aquí también). Comprueba las reglas que no deben romperse nunca y que el resumen de todo lo devuelto es el del gemelo.
     */
    @Test fun alAzar() {
        val z = v.getJSONObject("al_azar"); val semilla = z.getInt("semilla"); val pasos = z.getInt("pasos")
        var x = semilla; var y = semilla xor 0x5bd1e995
        fun rnd(): Int { x = x * 1664525 + 1013904223; return x ushr 8 }
        val p = ScanPlan { y = y * 1103515245 + 12345; (y ushr 8) / 16777216.0 }
        var h = 0x811c9dc5.toInt()
        fun mezcla(s: String) { for (ch in s) h = (h xor ch.code) * 16777619 }
        fun sinSigno(n: Int): Long = n.toLong() and 0xFFFFFFFFL
        val dur = longArrayOf(0, 3000, 90000, 900000); val hueco = longArrayOf(0, 20000, 40000, 120000); val cod = intArrayOf(1, 2, 3, 4, 5, 6, 7)
        val who = ScanPlan.Who.values()
        val fallos = ArrayList<String>(); val marcas = ArrayList<Long>()
        var now = 1000L; var wake = 0L; var esc = false; var bt = true; var sinConfirmar = false; var arranques = 0; var arr = ArrayList<Long>()
        fun fallo(i: Int, t: String) { if (fallos.size < 20) fallos.add("paso $i (hora $now): $t") }
        fun hace(i: Int, ev: List<Any>): Boolean {
            val name = ev[0] as String
            // lo que sabe quien llama (para comprobar): un arranque de fuera cuenta; parar o fallar deja de escanear
            if (name == "started") { if (sinConfirmar) sinConfirmar = false else arr.add(now) }
            if (name == "stopped" || (name == "failed" && ev[1] != 1)) { esc = false; sinConfirmar = false }
            if (name == "failed" && ev[1] == 1) sinConfirmar = false
            if (name == "btOff") bt = false
            if (name == "btOn") bt = true
            val acts = aplica(p, ev)
            var arranco = false; wake = 0L
            acts.forEachIndexed { j, a ->
                when (a) {
                    is ScanPlan.Action.Start -> {
                        val usuario = p.foto(now).ultimoQuien == "USUARIO"
                        val n = arr.count { now - it < 30000 }
                        if (esc) fallo(i, "arranca con un escaneo en marcha")
                        if (!bt) fallo(i, "arranca con el Bluetooth apagado")
                        if (n >= (if (usuario) 5 else 4)) fallo(i, "arranque nº ${n + 1} en 30 s" + if (usuario) "" else " sin ser del usuario")
                        arr.add(now); esc = true; sinConfirmar = true; arranques++; arranco = true
                    }
                    ScanPlan.Action.Stop -> { if (!esc) fallo(i, "para sin escaneo en marcha"); esc = false; sinConfirmar = false }
                    is ScanPlan.Action.Extend -> if (!esc || a.hasta <= now) fallo(i, "alarga sin escaneo en marcha o hacia atrás")
                    is ScanPlan.Action.WakeAt -> { if (a.hora <= now || j != acts.size - 1) fallo(i, "despertador en el pasado o no al final"); wake = a.hora }
                }
            }
            val f = p.foto(now)
            if (f.escaneando != esc) fallo(i, "la foto dice escaneando=${f.escaneando}")
            mezcla(ev.joinToString(",") + ">" + acts.joinToString(" ") { texto(it) } + "|" + listOf(f.en30, f.max30, f.porHora, f.ultimoQuien, f.ultimoArranque,
                if (f.bloqueado) 1 else 0, f.bloqueadoHasta, f.motivo, if (f.escaneando) 1 else 0, if (f.filtrado) 1 else 0, f.hasta, f.piden.joinToString(","),
                f.deseos, f.ocultos, if (f.transferencia) 1 else 0).joinToString(",") + "\n")
            return arranco
        }
        for (i in 0 until pasos) {
            val k = rnd() % 100; val antes = now
            now += 1 + (rnd() % 4000)
            val ev: List<Any> =
                if (k < 25) { if (k < 15 && wake > antes) now = wake; listOf("tick", now) }
                else if (k < 40) { val d = dur[rnd() % 4]; listOf("request", "USUARIO", d, now, 0, rnd() % 2 == 0) }
                else if (k < 47) listOf("request", "PRESENCIA", 0, now)
                else if (k < 57) listOf("request", "DESEO", 0, now)
                else if (k < 65) listOf("request", "OCULTO", 0, now, hueco[rnd() % 4])
                else if (k < 72) listOf("request", "PUENTE", 0, now)
                else if (k < 80) listOf("cancel", who[rnd() % 5].name, now)
                else if (k < 85) listOf("started", now)
                else if (k < 88) listOf("stopped", now)
                else if (k < 93) listOf("failed", cod[rnd() % 7], now)
                else if (k < 96) listOf("transferencia", rnd() % 2 == 0, now)
                else if (k < 97) listOf("btOff", now)
                else if (k < 99) listOf("btOn", now)
                else { // el reloj salta hacia atrás (quien comprueba corre sus horas igual)
                    val d = (rnd() % 120000).toLong()
                    if (now - d >= 1000) { now -= d; arr = ArrayList(arr.map { it - d }) }
                    listOf("tick", now)
                }
            if (hace(i, ev) && rnd() % 5 != 0) { now += rnd() % 20; hace(i, listOf("started", now)) } // casi siempre, Android confirma el arranque
            if ((i + 1) % maxOf(1, pasos / 10) == 0) marcas.add(sinSigno(h))
        }
        assertEquals(emptyList(), fallos, "reglas rotas en la tanda al azar")
        assertTrue(arranques > 500, "la tanda al azar casi no arrancó escaneos: $arranques")
        val want = z.getJSONArray("marcas").let { a -> (0 until a.length()).map { a.getLong(it) } }
        assertEquals(want, marcas, "el resumen por tramos no coincide con el del gemelo (el primer tramo distinto dice dónde se separan)")
        assertEquals(z.getLong("hash"), sinSigno(h), "el resumen de la tanda al azar no coincide con el del gemelo")
    }

    /** El azar por omisión (sin inyectar) deja la espera del deseo dentro de su tope, y sin nadie que pida no devuelve nada. */
    @Test fun azarPorOmision() {
        val p = ScanPlan()
        assertEquals(emptyList(), p.tick(1000))
        assertEquals(listOf(ScanPlan.Action.Start(true, LinkConf.SCAN_WANT_MS), ScanPlan.Action.WakeAt(7000)), p.request(ScanPlan.Who.DESEO, 0, 2000))
        val out = p.tick(7000)
        // para y espera (o, si el azar dio 0, sigue 5 s más): en los dos casos el despertador cae dentro del tope de 10 s
        assertEquals(2, out.size)
        assertTrue(out[0] == ScanPlan.Action.Stop || out[0] == ScanPlan.Action.Extend(12000), "ni para ni alarga: ${out[0]}")
        val w = (out[1] as ScanPlan.Action.WakeAt).hora
        assertTrue(w in 7001..7000 + LinkConf.SCAN_WANT_BASE_MS, "espera fuera del tope de 10 s: ${w - 7000}")
        assertEquals(listOf("DESEO"), p.foto(7000).piden)
    }
}
