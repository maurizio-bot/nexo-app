package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64

/**
 * F-165/F-166, pieza 5: a quién se contesta y cuándo. Cada pregunta se contesta una vez aunque la app se cierre a mitad: se apunta como pendiente antes
 * de contestar. 20 al momento; desde ahí, cada hora las de la hora anterior, hasta 100 al día (dueño 26-12); lo que sobra, al día siguiente. 200
 * comprobaciones de certificados por hora; lo que no cabe espera en disco, con límite. Lo que no se guarda no se pierde: quien busca lo repite cada día.
 * Sin disco ni reloj: [lee] y [guarda] (true = quedó escrito); hoy = GwRecipHome.hoy y ms = GwRecipHome.ahora, que no se mueven cambiando la fecha.
 */
class BuscaContesta(private val lee: () -> String, private val guarda: (String) -> Boolean) {
    /** Lo necesario para contestar. [etiqueta] y [dia]: los de la pregunta. */
    class Pendiente(val rid: ByteArray, val clase: String, val dia: String, val etiqueta: ByteArray, val pkR: ByteArray, val buzR: ByteArray)
    /** Sin comprobar todavía. [id]: el resumen de su contenido. PORQUÉ no la rid: aún no se sabe si es de verdad, y otra con la misma no puede quitarle el sitio. */
    class Espera(val id: String, val clase: String, val dia: String)

    /** [n]: veces empezada sin acabar. [gastada]: ya cuenta en el día. */
    private class P(val p: Pendiente, var at: Long, var n: Int, var gastada: Boolean)
    private class Hoja(texto: String, val ms: Long) {
        var d = 0; var hoy = 0; var h0 = 0L; var h = 0
        val p = ArrayList<P>(); val c = LinkedHashMap<String, Long>(); val e = ArrayList<Pair<Espera, Long>>(); val u = LinkedHashMap<Pair<String, String>, Long>()
        init {
            try {
                val j = JSONObject(texto.ifEmpty { "{}" }); d = j.optInt("d"); hoy = j.optInt("n"); h0 = j.optLong("h0"); h = j.optInt("h")
                for (x in filas(j, "p")) p.add(P(Pendiente(un(x.getString(0)), x.getString(1), x.getString(2), un(x.getString(3)), un(x.getString(4)), un(x.getString(5))), viva(x.getLong(6)) ?: continue, x.getInt(7), x.getInt(8) == 1))
                for (x in filas(j, "c")) c[x.getString(0)] = viva(x.getLong(1)) ?: continue
                for (x in filas(j, "e")) e.add(Pair(Espera(x.getString(0), x.getString(1), x.getString(2)), viva(x.getLong(3)) ?: continue))
                for (x in filas(j, "u")) u[Pair(x.getString(0), x.getString(1))] = viva(x.getLong(2), PUERTA_MS) ?: continue
            } catch (_: Exception) { d = 0; hoy = 0; h0 = 0L; h = 0; p.clear(); c.clear(); e.clear(); u.clear() }
        }
        /** Cuándo llegó, o null si ya no cuenta. Si la hora estaba adelantada y se corrigió, desde ahora. */
        private fun viva(at: Long, vive: Long = VISTA_MS): Long? = minOf(at, ms).takeIf { ms - it < vive }
        private fun filas(j: JSONObject, k: String): List<JSONArray> = j.optJSONArray(k)?.let { l -> List(l.length()) { l.getJSONArray(it) } } ?: emptyList()
        fun texto(): String {
            val lp = JSONArray(); p.forEach { x -> x.p.let { lp.put(JSONArray().put(b64(it.rid)).put(it.clase).put(it.dia).put(b64(it.etiqueta)).put(b64(it.pkR)).put(b64(it.buzR)).put(x.at).put(x.n).put(if (x.gastada) 1 else 0)) } }
            val lc = JSONArray(); c.forEach { (k, at) -> lc.put(JSONArray().put(k).put(at)) }
            val le = JSONArray(); e.forEach { (x, at) -> le.put(JSONArray().put(x.id).put(x.clase).put(x.dia).put(at)) }
            val lu = JSONArray(); u.forEach { (k, at) -> lu.put(JSONArray().put(k.first).put(k.second).put(at)) }
            return JSONObject().put("d", d).put("n", hoy).put("h0", h0).put("h", h).put("p", lp).put("c", lc).put("e", le).put("u", lu).toString()
        }
        fun una(rid: ByteArray): P? = p.firstOrNull { it.p.rid.contentEquals(rid) }
        fun vista(rid: ByteArray) = c.containsKey(b64(rid)) || una(rid) != null
        fun acaba(x: P) { p.remove(x); c[b64(x.p.rid)] = x.at }
    }
    private inline fun <T> hoja(ms: Long, f: (Hoja) -> T): T = synchronized(CANDADO) { f(Hoja(lee(), ms)) }

    /** ¿Ya se contestó o está por contestar? */
    fun vista(rid: ByteArray, ms: Long): Boolean = hoja(ms) { it.vista(rid) }

    /** ¿Se puede comprobar otro certificado en esta hora? Y lo gasta. */
    fun tope(ms: Long): Boolean = hoja(ms) { x ->
        if (ms - x.h0 !in 0 until HORA_MS) { x.h0 = ms; x.h = 0 }
        if (x.h >= COMPRUEBA_HORA) false else { x.h++; guarda(x.texto()) }
    }

    /** Comprobada: queda por contestar. false = ya estaba, no caben más o no se pudo escribir. */
    fun apunta(p: Pendiente, ms: Long): Boolean = hoja(ms) { x ->
        if (x.vista(p.rid) || x.p.size >= PENDIENTES) false else { x.p.add(P(p, ms, 0, false)); guarda(x.texto()) }
    }

    /**
     * La siguiente que toca contestar ahora, o null. Al darla ya cuenta en el día; si el proceso muere, vuelve a salir sin contar otra vez, y a la tercera
     * se deja. Quien llama va de una en una y cierra cada una con [contestada] o [noSalio].
     * [enLinea]: false = tiene apagado «en línea»: nada al momento. [fase]: dónde empieza la hora de este teléfono, sin que nadie de fuera lo sepa:
     * si no, preguntando un minuto antes de la hora se vería si está conectado.
     */
    fun toma(ms: Long, hoy: Int, fase: Long, enLinea: Boolean): Pendiente? = hoja(ms) { x ->
        if (BuscaPide.otroDia(x.d, hoy)) { x.d = hoy; x.hoy = 0 }
        x.p.filter { it.n >= INTENTOS }.forEach { x.acaba(it) }
        val hora = Math.floorDiv(ms + fase, HORA_MS)
        val s = x.p.firstOrNull { it.gastada || (enLinea && x.hoy < CONTESTA_YA) || (x.hoy < CONTESTA_DIA && Math.floorDiv(it.at + fase, HORA_MS) < hora) }
        if (s != null) { s.n++; if (!s.gastada) { s.gastada = true; x.hoy++ } }
        if (s != null && guarda(x.texto())) s.p else null
    }
    fun contestada(rid: ByteArray, ms: Long): Boolean = hoja(ms) { x -> x.una(rid)?.let { x.acaba(it); guarda(x.texto()) } ?: true }
    /** No se pudo publicar (sin internet): sigue pendiente, detrás de las demás, y no cuenta como caída. */
    fun noSalio(rid: ByteArray, ms: Long): Boolean = hoja(ms) { x -> x.una(rid)?.let { it.n = maxOf(0, it.n - 1); x.p.remove(it); x.p.add(it); guarda(x.texto()) } ?: true }

    /** Antes de dar un boleto de la puerta de ese día: que quede dicho que hay que escucharla. */
    fun abrePuerta(clase: String, dia: String, ms: Long): Boolean = hoja(ms) { x -> x.u[Pair(clase, dia)] = ms; guarda(x.texto()) }
    /** Las puertas (clase y día) que se escuchan: 15 días desde su último boleto. */
    fun puertas(ms: Long): List<Pair<String, String>> = hoja(ms) { x -> x.u.keys.toList() }

    /** Se deja esperando (tope de la hora, o lista de retiradas vieja). true = quien llama guarda su contenido. */
    fun espera(q: Espera, ms: Long): Boolean = hoja(ms) { x ->
        if (x.e.any { it.first.id == q.id }) true else if (x.e.size >= ESPERAN) false else { x.e.add(Pair(q, ms)); guarda(x.texto()) }
    }
    /** Las que esperan, la más antigua primero. Lo guardado que no esté aquí se tira. */
    fun esperan(ms: Long): List<Espera> = hoja(ms) { x -> x.e.map { it.first } }
    fun saca(id: String, ms: Long): Boolean = hoja(ms) { x -> if (x.e.removeAll { it.first.id == id }) guarda(x.texto()) else true }

    /** Apagó que lo encuentren por esa clase: lo que faltaba no se contesta, tampoco si lo vuelve a encender. */
    fun olvida(clase: String, ms: Long): Boolean = hoja(ms) { x -> x.p.filter { it.p.clase == clase }.forEach { x.acaba(it) }; x.e.removeAll { it.first.clase == clase }; x.u.keys.removeAll { it.first == clase }; guarda(x.texto()) }

    companion object {
        const val CONTESTA_YA = 20; const val CONTESTA_DIA = 100; const val COMPRUEBA_HORA = 200
        const val PENDIENTES = 300; const val ESPERAN = 50; const val INTENTOS = 3
        const val VISTA_MS = 9 * 86_400_000L // una pregunta vale 7 días: más tarde ya no se abre
        const val PUERTA_MS = 15 * 86_400_000L
        private const val HORA_MS = 3_600_000L
        private val CANDADO = Any()
        private fun b64(b: ByteArray) = Base64.getEncoder().encodeToString(b)
        private fun un(s: String) = Base64.getDecoder().decode(s)
    }
}
