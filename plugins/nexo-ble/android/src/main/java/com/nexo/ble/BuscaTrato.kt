package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64

/**
 * F-165/F-166: la solicitud a alguien encontrado y su aceptación, en los dos lados (§3 y §4 del formato). La firma la pone la app, que tiene la llave de la
 * cuenta: aquí se arma lo que hay que firmar ([manda], [acepta]) y, ya firmado ([firma]), se cierra, se guarda y se manda hasta que un relé lo tenga, también
 * con la app cerrada. Lo que llega se comprueba aquí, se avisa y espera en disco hasta que la app diga que lo guardó ([recogido]).
 * Sin Android: BuscaTratoTest. Los relés, fuera del candado: mandar tarda. Si el disco no se puede abrir, excepción.
 */
class BuscaTrato(private val tel: Telefono) {
    interface Telefono {
        fun azar(n: Int): ByteArray
        fun secreto(): ByteArray
        fun guardaTrato(id: String, t: String): Boolean
        /** null = no hay. Si ahora no se puede leer, excepción; igual en [tratos]. */
        fun trato(id: String): String?
        fun tiraTrato(id: String)
        fun tratos(): List<String>
        /** El correo comprobado por Google para esa llave; null = ahora no se tiene. Solo por correo. */
        fun testigo(k: ByteArray): String?
        /** [mia]: por la conexión de mis búsquedas o por la de mi etiqueta. Lo demás, como BuscaMia.Telefono.publica. */
        fun publicaTrato(mia: Boolean, clase: String, buzon: ByteArray, contenido: String, ya: Set<String>, hasta: Long): Set<String>?
        /** Aviso del teléfono: [acepta] = aceptó la mía. */
        fun avisa(acepta: Boolean, id: String, nombre: String)
    }
    class Buzon(val clase: String, val que: String, val pub: ByteArray, val sk: ByteArray)
    /** Lo que la app firma con la llave de la cuenta. */
    class Firma(val ref: String, val dato: ByteArray)
    /** [clase]: por dónde se buscó. [valor]: el correo o número buscado (solo si [acepta]). */
    class Llegada(val ref: String, val acepta: Boolean, val clase: String, val valor: String, val id: String, val k: ByteArray, val nombre: String, val foto: ByteArray, val jwt: String, val ts: Long)

    private class Borrador(val o: JSONObject, val dato: ByteArray, val k: ByteArray, val cierra: (ByteArray) -> Pair<String, String>?)
    private val candado = Any(); private val borradores = LinkedHashMap<String, Borrador>(); private val luego = HashMap<String, Long>(); private val nadas = HashMap<String, Int>()

    private fun de(ref: String): JSONObject? = tel.trato(ref)?.let { try { JSONObject(it) } catch (_: Exception) { null } }
    private fun pon(ref: String, o: JSONObject) = tel.guardaTrato(ref, o.toString())
    private fun llaveNueva(vale: (ByteArray) -> Boolean): ByteArray { while (true) { val x = tel.azar(32); if (vale(x)) return x } }
    private fun s(t: BuscaHora) = Math.floorDiv(t.ms, 1000L)
    private fun borra(ref: String) { luego.remove(ref); nadas.remove(ref); tel.tiraTrato(ref) }
    private fun borrador(ref: String, b: Borrador): Firma { while (borradores.size >= 20) borradores.remove(borradores.keys.first()); borradores[ref] = b; return Firma(ref, b.dato) }

    // ---------- quien busca ----------
    private fun mia(rid: ByteArray, n: Int) = "m-${Secp256k1.hex(rid)}-$n"
    /** ¿Ya se le mandó? */
    fun enviada(rid: ByteArray, n: Int): Boolean = synchronized(candado) { mia(rid, n) in tel.tratos() }
    /** La solicitud para [h], por firmar. null = ya se mandó. */
    fun manda(rid: ByteArray, clase: String, valor: String, h: BuscaMia.Hallada, k: ByteArray, nombre: String, foto: ByteArray, t: BuscaHora): Firma? = synchronized(candado) {
        val ref = mia(rid, h.n); if (ref in tel.tratos()) return null
        val skA = llaveNueva { BuscaFormato.vale(it) }; val skB = llaveNueva { x -> java.math.BigInteger(1, x).let { it.signum() > 0 && it < N_K1 } }
        val x = BuscaFormato.Solicitud(rid, h.bol, s(t), BuscaFormato.idDe(k), k, BuscaFormato.corta(nombre, 120), foto, BuscaFormato.publicaDe(skA), Secp256k1.xOnly(skB))
        val o = JSONObject().put("clase", clase).put("valor", valor).put("ts", x.ts).put("skA", a64(skA)).put("skB", a64(skB)).put("buz", a64(h.pb))
        borrador(ref, Borrador(o, x.firma(h.pb, h.pk), k) { sg -> val c = x.texto(sg); BuscaFormato.cierraSolicitud(c, h.pb, h.pk, llaveNueva { BuscaFormato.vale(it) }, tel.azar(12))?.let { Pair(c, it) } })
    }

    // ---------- quien es buscado ----------
    /** Llegó algo a la puerta de ese día. false = ahora no se pudo guardar: volverá a llegar. */
    fun solicitud(contenido: String, clase: String, dia: String, t: BuscaHora): Boolean {
        val (x, claro) = BuscaFormato.abreSolicitud(contenido, tel.secreto(), clase, dia, t.ms) ?: return true
        synchronized(candado) {
            // El boleto se gasta guardando su sitio: el mismo otra vez encuentra que ya está, también después de rechazarla
            val ref = "o-" + Secp256k1.hex(x.bol); val hay = tel.tratos(); if (ref in hay) return true
            if (hay.count { it.startsWith("o-") } >= OTROS) return false
            if (!pon(ref, JSONObject().put("clase", clase).put("ts", x.ts).put("claro", claro).put("at", t.ms))) return false
        }
        tel.avisa(false, x.id, x.nombre); return true
    }
    /** Por qué no se puede aceptar: 'solicitud' (ya caducó) o 'testigo' (aún no se tiene el de Google). */
    class Falta(val que: String) : Exception(que)
    /** El sí a la última solicitud de esa llave, por firmar. null = ya se le dio (la app pudo morir antes de apuntarlo). */
    fun acepta(suK: ByteArray, k: ByteArray, nombre: String, t: BuscaHora): Firma? = synchronized(candado) {
        for (ref in tel.tratos().filter { it.startsWith("o-") }.asReversed()) {
            val o = de(ref) ?: continue; if (t.ms - o.getLong("at") >= PANTALLA_MS) continue
            if (o.has("contenido")) { if (o.optString("k") == a64(suK)) return null; continue }
            val claro = o.optString("claro"); val x = BuscaFormato.leeSolicitud(claro)?.first ?: continue; if (!x.k.contentEquals(suK)) continue
            val a = BuscaFormato.Aceptacion(s(t), BuscaFormato.idDe(k), k, BuscaFormato.corta(nombre, 120), if (o.getString("clase") == "correo") tel.testigo(k) ?: throw Falta("testigo") else "")
            o.put("ts", a.ts).put("buz", a64(x.buzA)).put("k", a64(suK)); o.remove("claro")
            return borrador(ref, Borrador(o, a.firma(x, claro), k) { sg -> BuscaFormato.cierraAceptacion(a.texto(sg), x, llaveNueva { BuscaFormato.vale(it) }, tel.azar(12))?.let { Pair("", it) } })
        }
        throw Falta("solicitud")
    }
    /** Las clases con un sí firmado que ningún relé tiene aún. */
    fun porSalir(t: BuscaHora): Set<String> = synchronized(candado) { tel.tratos().filter { it.startsWith("o-") }.mapNotNull { ref -> try { de(ref) } catch (_: Exception) { null } }
        .filter { it.has("contenido") && it.getJSONArray("van").length() == 0 && s(t) < it.getLong("ts") + VIVE_S }.map { it.getString("clase") }.toSet() }

    // ---------- los dos ----------
    /** Ya firmado: desde que da true sale aunque la app se cierre. */
    fun firma(ref: String, sg: ByteArray): Boolean = synchronized(candado) {
        val b = borradores[ref] ?: return false; if (!BuscaFormato.firmaVale(sg, b.dato, b.k)) return false
        val (claro, cerrado) = b.cierra(sg) ?: return false
        if (claro.isNotEmpty()) b.o.put("claro", claro)
        pon(ref, b.o.put("contenido", cerrado).put("van", JSONArray())).also { if (it) borradores.remove(ref) }
    }
    /** Lo firmado, hasta que algún relé lo tenga y como mucho 3 días. La misma siempre. Tarda: fuera del candado. */
    fun publica(t: BuscaHora) {
        val l = synchronized(candado) { tel.tratos().filter { t.el >= (luego[it] ?: 0L) } }
        for (ref in l) try {
            val o = synchronized(candado) { de(ref) } ?: continue; val c = o.optString("contenido"); val hasta = o.getLong("ts") + VIVE_S; if (c.isEmpty() || s(t) >= hasta) continue
            val van = o.getJSONArray("van").let { v -> (0 until v.length()).map { v.getString(it) }.toSet() }
            val si = tel.publicaTrato(ref.startsWith("m-"), o.getString("clase"), un(o.getString("buz")), c, van, hasta) ?: continue // sin relés: ni cuenta ni espera
            synchronized(candado) {
                val nadie = van.isEmpty() && si.isEmpty(); if (nadie) nadas.merge(ref, 1, Int::plus) else nadas.remove(ref)
                luego[ref] = t.el + minOf(OTROS_MS, nadas[ref]?.let { NADIE_MS shl minOf(it - 1, 6) } ?: OTROS_MS)
                if (si.isNotEmpty()) de(ref)?.let { pon(ref, it.put("van", JSONArray(van + si))) }
            }
        } catch (_: Exception) {}
    }
    /** Dónde se espera el sí de cada solicitud mía. */
    fun buzones(t: BuscaHora): List<Buzon> = synchronized(candado) { tel.tratos().filter { it.startsWith("m-") }.mapNotNull { ref ->
        val o = de(ref)?.takeIf { it.has("skB") && s(t) - it.getLong("ts") < ESPERA_S } ?: return@mapNotNull null; val sk = un(o.getString("skB")); Buzon(o.getString("clase"), ref, Secp256k1.xOnly(sk), sk) } }
    /** Llegó algo al buzón de esa solicitud. false = ahora no se pudo guardar. */
    fun aceptacion(ref: String, contenido: String, t: BuscaHora): Boolean {
        val a = synchronized(candado) {
            val o = de(ref) ?: return true; if (!o.has("skA") || o.has("si")) return true
            val a = BuscaFormato.abreAceptacion(contenido, o.getString("claro"), un(o.getString("skA")), t.ms) ?: return true; if (a.jwt.isEmpty() && o.getString("clase") == "correo") return true // por correo, sin testigo no es un sí
            if (!pon(ref, o.put("si", JSONObject().put("id", a.id).put("k", a64(a.k)).put("nombre", a.nombre).put("jwt", a.jwt).put("ts", a.ts)))) return false; a
        }
        tel.avisa(true, a.id, a.nombre); return true
    }
    /** Lo que la app aún no ha guardado. */
    fun llegadas(t: BuscaHora): List<Llegada> = synchronized(candado) { tel.tratos().mapNotNull { ref ->
        val o = try { de(ref) } catch (_: Exception) { null } ?: return@mapNotNull null; val si = o.optJSONObject("si")
        if (si != null) Llegada(ref, true, o.getString("clase"), o.getString("valor"), si.getString("id"), un(si.getString("k")), si.getString("nombre"), ByteArray(0), si.getString("jwt"), si.getLong("ts"))
        else if (ref.startsWith("m-") || o.has("vista") || t.ms - o.optLong("at") >= PANTALLA_MS) null
        else BuscaFormato.leeSolicitud(o.optString("claro"))?.first?.let { Llegada(ref, false, o.getString("clase"), "", it.id, it.k, it.nombre, it.foto, "", it.ts) } } }
    /** La app ya lo guardó. De una aceptación no queda más que la marca de enviada; el testigo se tira. La solicitud se queda para poder aceptarla. */
    fun recogido(ref: String): Boolean = synchronized(candado) { val o = de(ref) ?: return true
        pon(ref, if (o.has("si")) JSONObject().put("clase", o.getString("clase")).put("ts", o.getLong("ts")) else o.put("vista", 1)) }
    /** Tira lo caducado. Lo gastado de un boleto se queda sin su contenido hasta que su puerta ya no se escucha. */
    fun limpia(t: BuscaHora) = synchronized(candado) { for (ref in tel.tratos()) { val o = de(ref)
        if (o == null) { borra(ref); continue }
        if (ref.startsWith("m-")) { if (s(t) - o.getLong("ts") >= ESPERA_S) borra(ref) }
        else if (t.ms - o.getLong("at") >= GASTADO_MS) borra(ref)
        else if (o.has("claro") && t.ms - o.getLong("at") >= PANTALLA_MS) pon(ref, o.apply { remove("claro") }) } }

    companion object {
        /** Lo que tarda como mucho: 3 días en llegar, 3 en pantalla y 3 en volver. */
        const val ESPERA_S = 9 * 86_400L; const val PANTALLA_MS = 3 * 86_400_000L
        private const val VIVE_S = 3 * 86_400L; private const val GASTADO_MS = 10 * 86_400_000L; private const val OTROS = 1000; private const val NADIE_MS = 60_000L; private const val OTROS_MS = 3_600_000L
        private val N_K1 = java.math.BigInteger("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141", 16)
        private fun a64(x: ByteArray) = Base64.getEncoder().encodeToString(x)
        private fun un(s: String) = Base64.getDecoder().decode(s)
    }
}
