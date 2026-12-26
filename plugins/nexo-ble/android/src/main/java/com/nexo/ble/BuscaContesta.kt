package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64

/**
 * F-165/F-166, pieza 5: a quién se contesta y cuándo. Cada pregunta se contesta una vez aunque la app se cierre a mitad: se apunta como pendiente antes
 * de contestar. 20 al momento; desde ahí, cada hora las de la hora anterior, hasta 100 al día (dueño 26-12); lo que sobra, al día siguiente. 200
 * comprobaciones de certificados por hora; lo que no cabe espera en disco, con límite. Lo que no se guarda no se pierde: quien busca lo repite cada día.
 * Lo caducado se esconde y tarda en borrarse (BuscaDia.cuenta). Sin disco ni reloj: [lee] y [guarda] (true = quedó escrito); la hora, en [BuscaHora].
 */
class BuscaContesta(lee: () -> String, guarda: (String) -> Boolean) {
    private val disco = BuscaDisco(lee, guarda)
    /** Lo necesario para contestar. [id]: su reto, en hexadecimal. PORQUÉ no la rid: otro puede copiarla en una suya; el reto lo firma un chip y ata la
     *  pregunta entera. [etiqueta] y [dia]: los de la pregunta. */
    class Pendiente(val id: String, val rid: ByteArray, val clase: String, val dia: String, val etiqueta: ByteArray, val pkR: ByteArray, val buzR: ByteArray)
    /** Buena, menos lo que aún no se puede mirar. [id]: su reto, como en [Pendiente]: la misma, vuelta a cerrar, no ocupa otro sitio.
     *  [hasta]: desde cuándo ya no se abre, por la hora que trae ella: la de aquí pudo estar mal al llegar. */
    class Espera(val id: String, val clase: String, val dia: String, val hasta: Long)

    /** [edad]: cuándo llegó. [desde]: cuándo llegó o se intentó por última vez. [n]: veces empezada sin acabar. [cuenta]: cuándo se contó (BuscaDia.total),
     *  o -1. [env]: veces enviada sin que ningún relé contestara. */
    private class P(val p: Pendiente, val edad: BuscaEdad, var desde: Long, var n: Int, var cuenta: Long, var env: Int)
    private class Hoja(texto: String, t: BuscaHora) {
        val ms = t.ms
        var d = BuscaDia(null); val hoy = ArrayList<Long>(); var h0 = 0L; var h = 0
        val p = ArrayList<P>(); val c = LinkedHashMap<String, BuscaEdad>(); val e = ArrayList<Pair<Espera, BuscaEdad>>(); val u = LinkedHashMap<Pair<String, String>, BuscaEdad>()
        init {
            try {
                val j = JSONObject(texto.ifEmpty { "{}" }); d = BuscaDia(j.optJSONObject("d")); d.pasa(t); j.optJSONArray("n")?.let { n -> for (i in 0 until n.length()) hoy.add(n.getLong(i)) }; h0 = j.optLong("h0"); h = j.optInt("h")
                for (x in filas(j, "p")) p.add(P(Pendiente(x.getString(0), un(x.getString(1)), x.getString(2), x.getString(3), un(x.getString(4)), un(x.getString(5)), un(x.getString(6))), edad(x, 7) ?: continue, x.getLong(9).let { if (it > ms) { d.apunta = true; ms } else it }, x.getInt(10), x.getLong(11), x.getInt(12)))
                for (x in filas(j, "c")) c[x.getString(0)] = edad(x, 1) ?: continue
                for (x in filas(j, "e")) { val q = Espera(x.getString(0), x.getString(1), x.getString(2), x.getLong(3)); val v = BuscaEdad(0L, x.getLong(4)); if (d.cuenta(v, ms >= q.hasta, ms, llego = false)) e.add(Pair(q, v)) }
                for (x in filas(j, "u")) u[Pair(x.getString(0), x.getString(1))] = edad(x, 2, PUERTA_MS) ?: continue
            } catch (_: Exception) { d = BuscaDia(null); d.pasa(t); hoy.clear(); h0 = 0L; h = 0; p.clear(); c.clear(); e.clear(); u.clear() }
        }
        /** Cuándo llegó, o null si ya se borra. */
        private fun edad(x: JSONArray, i: Int, vive: Long = VISTA_MS): BuscaEdad? { val v = BuscaEdad(x.getLong(i), x.getLong(i + 1)); return v.takeIf { d.cuenta(v, ms - v.at >= vive, ms) } }
        private fun filas(j: JSONObject, k: String): List<JSONArray> = j.optJSONArray(k)?.let { l -> List(l.length()) { l.getJSONArray(it) } } ?: emptyList()
        fun texto(): String {
            val lp = JSONArray(); p.forEach { x -> x.p.let { lp.put(JSONArray().put(it.id).put(b64(it.rid)).put(it.clase).put(it.dia).put(b64(it.etiqueta)).put(b64(it.pkR)).put(b64(it.buzR)).put(x.edad.at).put(x.edad.raro).put(x.desde).put(x.n).put(x.cuenta).put(x.env)) } }
            val lc = JSONArray(); c.forEach { (k, v) -> lc.put(JSONArray().put(k).put(v.at).put(v.raro)) }
            val le = JSONArray(); e.forEach { (x, v) -> le.put(JSONArray().put(x.id).put(x.clase).put(x.dia).put(x.hasta).put(v.raro)) }
            val lu = JSONArray(); u.forEach { (k, v) -> lu.put(JSONArray().put(k.first).put(k.second).put(v.at).put(v.raro)) }
            return JSONObject().put("d", d.json()).put("n", JSONArray(hoy)).put("h0", h0).put("h", h).put("p", lp).put("c", lc).put("e", le).put("u", lu).toString()
        }
        fun una(id: String): P? = p.firstOrNull { it.p.id == id }
        fun vista(id: String) = c.containsKey(id) || una(id) != null
        fun acaba(x: P) { p.remove(x); c[x.p.id] = x.edad }
        fun llena() = p.count { it.edad.viva } >= PENDIENTES
        fun gastadas() = if (ms - h0 in 0 until HORA_MS) h else 0
    }
    private inline fun <T> hoja(t: BuscaHora, f: (Hoja) -> T): T = synchronized(CANDADO) { val x = Hoja(disco.lee(), t); if (x.d.apunta) disco.guarda(x.texto()); f(x) }

    /** ¿Ya se contestó o está por contestar? También lo escondido: no se contesta dos veces. */
    fun vista(id: String, t: BuscaHora): Boolean = hoja(t) { it.vista(id) }
    /** ¿Cabe otra por contestar y queda del tope de la hora? Si no, comprobarla no sirve de nada todavía. */
    fun puede(t: BuscaHora): Boolean = hoja(t) { x -> !x.llena() && x.gastadas() < COMPRUEBA_HORA }

    /** ¿Se puede comprobar otro certificado en esta hora? Y lo gasta. */
    fun tope(t: BuscaHora): Boolean = hoja(t) { x ->
        val van = x.gastadas(); if (van == 0) x.h0 = t.ms
        if (van >= COMPRUEBA_HORA) false else { x.h = van + 1; disco.guarda(x.texto()) }
    }

    /** Comprobada: queda por contestar. false = ya estaba, no caben más o no se pudo escribir. */
    fun apunta(p: Pendiente, t: BuscaHora): Boolean = hoja(t) { x ->
        if (x.vista(p.id) || x.llena()) false else {
            if (x.p.size >= PENDIENTES) x.p.remove(x.p.first { !it.edad.viva }) // lo escondido no quita sitio
            x.p.add(P(p, BuscaEdad(t.ms), t.ms, 0, -1, 0)); disco.guarda(x.texto()) }
    }

    /**
     * La siguiente que toca contestar ahora, o null. Al darla ya cuenta en el día; si el proceso muere o no sale, vuelve a salir ese día sin contar otra
     * vez (otro día sí: cuenta el día en que sale), y a la tercera caída se deja. Quien llama va de una en una y cierra cada una con [contestada] o [noSalio].
     * [enLinea]: false = tiene apagado «en línea»: nada al momento, tampoco lo que se quedó a medias. [fase]: dónde empieza la hora de este teléfono, sin que nadie de fuera lo sepa:
     * [red]: desde cuándo está conectado; con «en línea» apagado, lo que cambió de hora sin conexión espera a la siguiente: se vería cuándo vuelve.
     * Si no se moviera, preguntando un minuto antes de la hora se vería si está conectado.
     */
    fun toma(t: BuscaHora, fase: Long, enLinea: Boolean, red: Long = 0): Pendiente? = hoja(t) { x ->
        val ms = t.ms; val apunta = x.d.mira(t); val desde = x.d.desde; x.hoy.removeAll { it < x.d.viejas }; val van = x.hoy.count { it >= desde }
        x.p.filter { it.n >= INTENTOS }.forEach { x.acaba(it) }
        val hora = Math.floorDiv(ms + fase, HORA_MS)
        val s = x.p.firstOrNull {
            val paso = Math.floorDiv((if (enLinea) it.desde else maxOf(it.desde, red)) + fase, HORA_MS) < hora
            if (!it.edad.viva) false else if (it.cuenta >= desde) enLinea || paso else (enLinea && van < CONTESTA_YA) || (paso && van < CONTESTA_DIA)
        }
        if (s == null) { if (apunta) disco.guarda(x.texto()); return@hoja null }
        s.n++; s.desde = ms; if (s.cuenta < desde) { s.cuenta = x.d.total; x.hoy.add(x.d.total) }
        if (disco.guarda(x.texto())) s.p else null
    }
    fun contestada(id: String, t: BuscaHora): Boolean = hoja(t) { x -> x.una(id)?.let { x.acaba(it); disco.guarda(x.texto()) } ?: true }
    /** No se pudo publicar: sigue pendiente, detrás de las demás, y no cuenta como caída. [enviada]: salió, pero ningún relé dijo que sí; a la quinta se da
     *  por contestada: lo normal es que la tengan. */
    fun noSalio(id: String, enviada: Boolean, t: BuscaHora): Boolean = hoja(t) { x -> x.una(id)?.let { it.n = maxOf(0, it.n - 1); if (enviada) it.env++; x.p.remove(it); if (it.env >= ENVIOS) x.acaba(it) else x.p.add(it); disco.guarda(x.texto()) } ?: true }

    /** Las que están por contestar (su id). [todas]: también lo escondido, que aún necesita lo suyo en disco. */
    fun pendientes(t: BuscaHora, todas: Boolean = false): List<String> = hoja(t) { x -> x.p.filter { todas || it.edad.viva }.map { it.p.id } }

    /** Antes de dar un boleto de la puerta de ese día: que quede dicho que hay que escucharla. */
    fun abrePuerta(clase: String, dia: String, t: BuscaHora): Boolean = hoja(t) { x -> val k = Pair(clase, dia); x.u[k] = BuscaEdad(maxOf(t.ms, x.u[k]?.at ?: 0L)); disco.guarda(x.texto()) }
    /** Las puertas (clase y día) que se escuchan: 9 días desde su último boleto. */
    fun puertas(t: BuscaHora): List<Pair<String, String>> = hoja(t) { x -> x.u.filterValues { it.viva }.keys.toList() }

    /** Se deja esperando (tope de la hora, no caben más por contestar, lista de retiradas vieja o la hora de aquí atrasada). true = quien llama guarda su contenido. */
    fun espera(q: Espera, t: BuscaHora): Boolean = hoja(t) { x ->
        if (x.e.any { it.first.id == q.id }) true else if (x.e.count { it.second.viva } >= ESPERAN) false else {
            if (x.e.size >= ESPERAN) x.e.remove(x.e.first { !it.second.viva })
            x.e.add(Pair(q, BuscaEdad(0L))); disco.guarda(x.texto()) }
    }
    /** Las que esperan, la más antigua primero. [todas]: también lo escondido; lo guardado que no esté ahí se tira. */
    fun esperan(t: BuscaHora, todas: Boolean = false): List<Espera> = hoja(t) { x -> x.e.filter { todas || it.second.viva }.map { it.first } }
    fun saca(id: String, t: BuscaHora): Boolean = hoja(t) { x -> if (x.e.removeAll { it.first.id == id }) disco.guarda(x.texto()) else true }

    /** Apagó que lo encuentren por esa clase: lo que faltaba no se contesta, tampoco si lo vuelve a encender. */
    fun olvida(clase: String, t: BuscaHora): Boolean = hoja(t) { x -> x.p.filter { it.p.clase == clase }.forEach { x.acaba(it) }; x.e.removeAll { (q, _) -> (q.clase == clase).also { if (it) x.c[q.id] = BuscaEdad(t.ms) } }; x.u.keys.removeAll { it.first == clase }; disco.guarda(x.texto()) }

    companion object {
        const val CONTESTA_YA = 20; const val CONTESTA_DIA = 100; const val COMPRUEBA_HORA = 200
        const val PENDIENTES = 300; const val ESPERAN = 50; const val INTENTOS = 3; const val ENVIOS = 5
        const val VISTA_MS = 5 * 86_400_000L // una pregunta vale 3 días: más tarde ya no se abre
        const val PUERTA_MS = 9 * 86_400_000L // 3 días la respuesta, 3 para tocar a esa persona y 3 la solicitud
        private const val HORA_MS = 3_600_000L
        private val CANDADO = Any()
        private fun b64(b: ByteArray) = Base64.getEncoder().encodeToString(b)
        private fun un(s: String) = Base64.getDecoder().decode(s)
    }
}
