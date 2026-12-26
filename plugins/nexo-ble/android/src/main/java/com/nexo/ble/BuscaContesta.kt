package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64

/**
 * F-165/F-166, pieza 5: a quién se contesta y cuándo. Cada pregunta se contesta una vez aunque la app se cierre a mitad: se apunta como pendiente antes
 * de contestar. 20 al momento; desde ahí, cada hora las de la hora anterior, hasta 100 al día (dueño 26-12); lo que sobra, al día siguiente. 200
 * comprobaciones de certificados por hora; lo que no cabe espera en disco, con límite. Lo que no se guarda no se pierde: quien busca lo repite cada día.
 * Sin disco ni reloj: [lee] y [guarda] (true = quedó escrito); la hora, en [BuscaHora], y ms = GwRecipHome.ahora.
 */
class BuscaContesta(lee: () -> String, guarda: (String) -> Boolean) {
    private val disco = BuscaDisco(lee, guarda)
    /** Lo necesario para contestar. [id]: su reto, en hexadecimal. PORQUÉ no la rid: otro puede copiarla en una suya; el reto lo firma un chip y ata la
     *  pregunta entera. [etiqueta] y [dia]: los de la pregunta. */
    class Pendiente(val id: String, val rid: ByteArray, val clase: String, val dia: String, val etiqueta: ByteArray, val pkR: ByteArray, val buzR: ByteArray)
    /** Buena, menos lo que aún no se puede mirar. [id]: su reto, como en [Pendiente]: la misma, vuelta a cerrar, no ocupa otro sitio. */
    class Espera(val id: String, val clase: String, val dia: String)

    /** [at]: cuándo llegó. [desde]: cuándo llegó o se intentó por última vez. [n]: veces empezada sin acabar. [cuenta]: cuándo se contó (BuscaDia.total),
     *  o -1. [env]: veces enviada sin que ningún relé contestara. */
    private class P(val p: Pendiente, val at: Long, var desde: Long, var n: Int, var cuenta: Long, var env: Int)
    private class Hoja(texto: String, val ms: Long) {
        var d = BuscaDia(null); val hoy = ArrayList<Long>(); var h0 = 0L; var h = 0
        val p = ArrayList<P>(); val c = LinkedHashMap<String, Long>(); val e = ArrayList<Pair<Espera, Long>>(); val u = LinkedHashMap<Pair<String, String>, Long>()
        init {
            try {
                val j = JSONObject(texto.ifEmpty { "{}" }); d = BuscaDia(j.optJSONObject("d")); j.optJSONArray("n")?.let { n -> for (i in 0 until n.length()) hoy.add(n.getLong(i)) }; h0 = j.optLong("h0"); h = j.optInt("h")
                for (x in filas(j, "p")) p.add(P(Pendiente(x.getString(0), un(x.getString(1)), x.getString(2), x.getString(3), un(x.getString(4)), un(x.getString(5)), un(x.getString(6))), viva(x.getLong(7)) ?: continue, minOf(x.getLong(8), ms), x.getInt(9), x.getLong(10), x.getInt(11)))
                for (x in filas(j, "c")) c[x.getString(0)] = viva(x.getLong(1)) ?: continue
                for (x in filas(j, "e")) e.add(Pair(Espera(x.getString(0), x.getString(1), x.getString(2)), viva(x.getLong(3)) ?: continue))
                for (x in filas(j, "u")) u[Pair(x.getString(0), x.getString(1))] = viva(x.getLong(2), PUERTA_MS) ?: continue
            } catch (_: Exception) { d = BuscaDia(null); hoy.clear(); h0 = 0L; h = 0; p.clear(); c.clear(); e.clear(); u.clear() }
        }
        /** Cuándo llegó, o null si ya no cuenta. Si la hora estaba adelantada y se corrigió, desde ahora. */
        private fun viva(at: Long, vive: Long = VISTA_MS): Long? = minOf(at, ms).takeIf { ms - it < vive }
        private fun filas(j: JSONObject, k: String): List<JSONArray> = j.optJSONArray(k)?.let { l -> List(l.length()) { l.getJSONArray(it) } } ?: emptyList()
        fun texto(): String {
            val lp = JSONArray(); p.forEach { x -> x.p.let { lp.put(JSONArray().put(it.id).put(b64(it.rid)).put(it.clase).put(it.dia).put(b64(it.etiqueta)).put(b64(it.pkR)).put(b64(it.buzR)).put(x.at).put(x.desde).put(x.n).put(x.cuenta).put(x.env)) } }
            val lc = JSONArray(); c.forEach { (k, at) -> lc.put(JSONArray().put(k).put(at)) }
            val le = JSONArray(); e.forEach { (x, at) -> le.put(JSONArray().put(x.id).put(x.clase).put(x.dia).put(at)) }
            val lu = JSONArray(); u.forEach { (k, at) -> lu.put(JSONArray().put(k.first).put(k.second).put(at)) }
            return JSONObject().put("d", d.json()).put("n", JSONArray(hoy)).put("h0", h0).put("h", h).put("p", lp).put("c", lc).put("e", le).put("u", lu).toString()
        }
        fun una(id: String): P? = p.firstOrNull { it.p.id == id }
        fun vista(id: String) = c.containsKey(id) || una(id) != null
        fun acaba(x: P) { p.remove(x); c[x.p.id] = x.at }
        fun gastadas() = if (ms - h0 in 0 until HORA_MS) h else 0
    }
    private inline fun <T> hoja(ms: Long, f: (Hoja) -> T): T = synchronized(CANDADO) { f(Hoja(disco.lee(), ms)) }

    /** ¿Ya se contestó o está por contestar? */
    fun vista(id: String, ms: Long): Boolean = hoja(ms) { it.vista(id) }
    /** ¿Cabe otra por contestar y queda del tope de la hora? Si no, comprobarla no sirve de nada todavía. */
    fun puede(ms: Long): Boolean = hoja(ms) { x -> x.p.size < PENDIENTES && x.gastadas() < COMPRUEBA_HORA }

    /** ¿Se puede comprobar otro certificado en esta hora? Y lo gasta. */
    fun tope(ms: Long): Boolean = hoja(ms) { x ->
        val van = x.gastadas(); if (van == 0) x.h0 = ms
        if (van >= COMPRUEBA_HORA) false else { x.h = van + 1; disco.guarda(x.texto()) }
    }

    /** Comprobada: queda por contestar. false = ya estaba, no caben más o no se pudo escribir. */
    fun apunta(p: Pendiente, ms: Long): Boolean = hoja(ms) { x ->
        if (x.vista(p.id) || x.p.size >= PENDIENTES) false else { x.p.add(P(p, ms, ms, 0, -1, 0)); disco.guarda(x.texto()) }
    }

    /**
     * La siguiente que toca contestar ahora, o null. Al darla ya cuenta en el día; si el proceso muere o no sale, vuelve a salir ese día sin contar otra
     * vez (otro día sí: cuenta el día en que sale), y a la tercera caída se deja. Quien llama va de una en una y cierra cada una con [contestada] o [noSalio].
     * [enLinea]: false = tiene apagado «en línea»: nada al momento, tampoco lo que se quedó a medias. [fase]: dónde empieza la hora de este teléfono, sin que nadie de fuera lo sepa:
     * [red]: desde cuándo está conectado; con «en línea» apagado, lo que cambió de hora sin conexión espera a la siguiente: se vería cuándo vuelve.
     * Si no se moviera, preguntando un minuto antes de la hora se vería si está conectado.
     */
    fun toma(t: BuscaHora, fase: Long, enLinea: Boolean, red: Long = 0): Pendiente? = hoja(t.ms) { x ->
        val ms = t.ms; val apunta = x.d.mira(t); val desde = x.d.desde; x.hoy.removeAll { it < x.d.viejas }; val van = x.hoy.count { it >= desde }
        x.p.filter { it.n >= INTENTOS }.forEach { x.acaba(it) }
        val hora = Math.floorDiv(ms + fase, HORA_MS)
        val s = x.p.firstOrNull {
            val paso = Math.floorDiv((if (enLinea) it.desde else maxOf(it.desde, red)) + fase, HORA_MS) < hora
            if (it.cuenta >= desde) enLinea || paso else (enLinea && van < CONTESTA_YA) || (paso && van < CONTESTA_DIA)
        }
        if (s == null) { if (apunta) disco.guarda(x.texto()); return@hoja null }
        s.n++; s.desde = ms; if (s.cuenta < desde) { s.cuenta = x.d.total; x.hoy.add(x.d.total) }
        if (disco.guarda(x.texto())) s.p else null
    }
    fun contestada(id: String, ms: Long): Boolean = hoja(ms) { x -> x.una(id)?.let { x.acaba(it); disco.guarda(x.texto()) } ?: true }
    /** No se pudo publicar: sigue pendiente, detrás de las demás, y no cuenta como caída. [enviada]: salió, pero ningún relé dijo que sí; a la quinta se da
     *  por contestada: lo normal es que la tengan. */
    fun noSalio(id: String, enviada: Boolean, ms: Long): Boolean = hoja(ms) { x -> x.una(id)?.let { it.n = maxOf(0, it.n - 1); if (enviada) it.env++; x.p.remove(it); if (it.env >= ENVIOS) x.acaba(it) else x.p.add(it); disco.guarda(x.texto()) } ?: true }

    /** Las que están por contestar (su id). */
    fun pendientes(ms: Long): List<String> = hoja(ms) { x -> x.p.map { it.p.id } }

    /** Antes de dar un boleto de la puerta de ese día: que quede dicho que hay que escucharla. */
    fun abrePuerta(clase: String, dia: String, ms: Long): Boolean = hoja(ms) { x -> x.u[Pair(clase, dia)] = ms; disco.guarda(x.texto()) }
    /** Las puertas (clase y día) que se escuchan: 15 días desde su último boleto. */
    fun puertas(ms: Long): List<Pair<String, String>> = hoja(ms) { x -> x.u.keys.toList() }

    /** Se deja esperando (tope de la hora, no caben más por contestar, lista de retiradas vieja o la hora de aquí atrasada). true = quien llama guarda su contenido. */
    fun espera(q: Espera, ms: Long): Boolean = hoja(ms) { x ->
        if (x.e.any { it.first.id == q.id }) true else if (x.e.size >= ESPERAN) false else { x.e.add(Pair(q, ms)); disco.guarda(x.texto()) }
    }
    /** Las que esperan, la más antigua primero. Lo guardado que no esté aquí se tira. */
    fun esperan(ms: Long): List<Espera> = hoja(ms) { x -> x.e.map { it.first } }
    fun saca(id: String, ms: Long): Boolean = hoja(ms) { x -> if (x.e.removeAll { it.first.id == id }) disco.guarda(x.texto()) else true }

    /** Apagó que lo encuentren por esa clase: lo que faltaba no se contesta, tampoco si lo vuelve a encender. */
    fun olvida(clase: String, ms: Long): Boolean = hoja(ms) { x -> x.p.filter { it.p.clase == clase }.forEach { x.acaba(it) }; x.e.removeAll { it.first.clase == clase }; x.u.keys.removeAll { it.first == clase }; disco.guarda(x.texto()) }

    companion object {
        const val CONTESTA_YA = 20; const val CONTESTA_DIA = 100; const val COMPRUEBA_HORA = 200
        const val PENDIENTES = 300; const val ESPERAN = 50; const val INTENTOS = 3; const val ENVIOS = 5
        const val VISTA_MS = 9 * 86_400_000L // una pregunta vale 7 días: más tarde ya no se abre
        const val PUERTA_MS = 15 * 86_400_000L
        private const val HORA_MS = 3_600_000L
        private val CANDADO = Any()
        private fun b64(b: ByteArray) = Base64.getEncoder().encodeToString(b)
        private fun un(s: String) = Base64.getDecoder().decode(s)
    }
}
