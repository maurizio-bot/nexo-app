package com.nexo.ble

import org.json.JSONArray
import java.util.Base64

/**
 * F-165/F-166: el lado de quien busca: hace la pregunta, la repite cada día en los relés, escucha su buzón, abre la respuesta y guarda a quién encontró.
 * Sin Android: BuscaMiaTest; con el teléfono, BuscaHome (apagado). Los topes son de BuscaPide; lo de cada búsqueda va cifrado en BuscaCaja.
 * Todo por UN solo hilo, nunca el principal: crear la pregunta usa el chip y tarda con el candado de BuscaPide cogido, y cancelar lo espera.
 */
class BuscaMia(private val tel: Telefono, private val pide: BuscaPide) {
    interface Telefono {
        fun certifica(reto: ByteArray): List<ByteArray>?
        /** GwPrueba.comprueba a la hora [cuando] y con [tope]. */
        fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean): String
        /** null = la lista tiene más de 7 días. */
        fun retiradas(): Set<String>?
        fun azar(n: Int): ByteArray
        /** Un toque a quien busco, para que su teléfono despierte y conteste. Uno por búsqueda. */
        fun timbra(h: String) {}
        fun guarda(rid: ByteArray, t: String): Boolean
        /** null = no hay. Si ahora no se puede leer, excepción. */
        fun lee(rid: ByteArray): String?
        fun guardaHalladas(rid: ByteArray, t: String): Boolean
        /** Como [lee]. */
        fun halladas(rid: ByteArray): String?
        /** A los relés abiertos menos los de [ya], hasta [hasta] (segundos): los que dijeron que sí. null = ninguno abierto. */
        fun publica(clase: String, buzon: ByteArray, contenido: String, ya: Set<String>, hasta: Long): Set<String>?
    }
    class Buzon(val clase: String, val rid: ByteArray, val pub: ByteArray, val sk: ByteArray)
    /** [como]: ENCONTRADA (con [r], y ya guardada), LUEGO (ahora no se pudo: volverla a pedir) o FUERA. */
    class Llega(val como: String, val r: BuscaFormato.Respuesta? = null)
    /** Alguien que contestó. [n]: su número dentro de la búsqueda. [at]: cuándo se supo. */
    class Hallada(val n: Int, val at: Long, val nombre: String, val foto: ByteArray, val cm: String, val nm: String, val pb: ByteArray, val pk: ByteArray, val bol: ByteArray)
    class Abierta(val rid: ByteArray, val clase: String, val valor: String, val hay: List<Hallada>)

    private val malas = LinkedHashSet<String>()
    /** Cuándo volver a intentar cada una (elapsedRealtime), en el día [luegoDe]. */
    private val luego = HashMap<String, Long>(); private var luegoDe = ""; private val nadas = HashMap<String, Int>()

    /** [base]: la de [mes] ('AAAA-MM'), de lo que se busca. [valor]: lo tecleado, en su forma única, para enseñarlo. */
    fun busca(clase: String, base: ByteArray, mes: String, valor: String, t: BuscaHora): BuscaPide.Sale {
        if (mes != BuscaPide.utc(t.ms).substring(0, 7)) return BuscaPide.Sale(BuscaPide.OTRO_MES)
        val una = { pide.busca(clase, base, t, tel.azar(16)) { rid -> crea(clase, base, valor, rid, t) } }
        val s = una(); if (s.como != BuscaPide.YA) return s
        // Dañadas: esa búsqueda no abriría ninguna respuesta. Si solo es que ahora no se puede leer, se queda
        val muerta = try { de(s.rid!!) == null } catch (_: Exception) { false }
        return if (!muerta) s else if (pide.quita(s.rid!!, t)) una() else BuscaPide.Sale(BuscaPide.NO_PUDO)
    }
    private fun crea(clase: String, base: ByteArray, valor: String, rid: ByteArray, t: BuscaHora): Boolean = try {
        val dia = BuscaPide.utc(t.ms); val ts = Math.floorDiv(t.ms, 1000L); val et = BuscaFormato.etiqueta(clase, base, dia).second
        val skR = nueva { BuscaFormato.vale(it) }; val skB = nueva { x -> java.math.BigInteger(1, x).let { it.signum() > 0 && it < N_K1 } }
        val pkR = BuscaFormato.publicaDe(skR); val buzR = Secp256k1.xOnly(skB)
        val cert = tel.certifica(BuscaFormato.retoPregunta(rid, ts, pkR, buzR, et, dia))?.takeIf { it.isNotEmpty() }
        val c = cert?.let { BuscaFormato.cierraPregunta(rid, ts, pkR, buzR, it, BuscaFormato.llave(clase, base), et, dia, tel.azar(12)) }
        c != null && tel.guarda(rid, Una(clase, ts, et, skR, skB, c, valor, "", emptySet(), BuscaFormato.timbre(clase, base)).texto())
    } catch (_: Exception) { false }
    private fun nueva(vale: (ByteArray) -> Boolean): ByteArray { while (true) { val x = tel.azar(32); if (vale(x)) return x } }

    /** La MISMA pregunta, cada día y en todos los relés que se pueda, hasta los 3 días: quien sepa el correo puede pedir que la borren. true = hoy cada una la tiene ya alguno. */
    fun publica(t: BuscaHora): Boolean {
        if (pronto) { pronto = false; luego.clear(); if (cero) { cero = false; nadas.clear() } }
        var faltan = 0; var van = 0; val hoy = BuscaPide.utc(t.ms); if (luegoDe != hoy) { luego.clear(); nadas.clear(); luegoDe = hoy }
        // La que espera menos, primero: si no, una que ningún relé quiere no dejaría salir a las demás
        for (rid in pide.publicables(t).sortedBy { luego[Secp256k1.hex(it)] ?: 0L }) try {
            val k = Secp256k1.hex(rid); if (t.el < (luego[k] ?: 0L)) { if (k in nadas) faltan++; continue } // antes de leerla: son 33 KB que descifrar
            val u = de(rid) ?: continue; val ya = if (u.dia == hoy) u.van else emptySet()
            if (ya.isEmpty()) faltan++
            if (van >= TANDA) continue
            val si = tel.publica(u.clase, u.et, u.pregunta, ya, u.ts + BuscaPide.PUBLICA_MS / 1000) ?: continue // sin relés: ni cuenta ni espera
            van++; val nadie = ya.isEmpty() && si.isEmpty(); if (nadie) nadas.merge(k, 1, Int::plus) else nadas.remove(k)
            luego[k] = t.el + minOf(OTROS_MS, nadas[k]?.let { NADIE_MS shl minOf(it - 1, 10) } ?: OTROS_MS)
            if (nadie) { van = TANDA; continue } // cada una puede tardar segundos: las demás, a la siguiente
            if (si.isNotEmpty() && !tel.guarda(rid, Una(u.clase, u.ts, u.et, u.skR, u.skB, u.pregunta, u.valor, hoy, ya + si, "").texto())) continue
            if (si.isNotEmpty() && u.timbre.isNotEmpty()) tel.timbra(u.timbre) // ya hay algo que leer en el buzón; guardado antes: la misma búsqueda no suena dos veces
            if (ya.isEmpty()) faltan--
        } catch (_: Exception) { faltan++ }
        return faltan == 0
    }

    /** Se abrió un relé: lo que no tiene le sale ya; antes esperaba una hora, y si quien se busca solo lee ahí no se encontraban (dueño 2-01). */
    fun abrio() { pronto = true }
    /** Volvió internet: lo que se llevaba contado ya no vale. */
    fun deCero() { cero = true; pronto = true }
    @Volatile private var cero = false
    @Volatile private var pronto = false
    fun falta(el: Long): Long? = nadas.keys.mapNotNull { luego[it] }.minOrNull()?.let { it - el }

    /** Los buzones que se escuchan, cada uno por la conexión de su clase. [faltan]: de alguna no se pudo leer la llave ahora; volver a mirar pronto. */
    fun buzones(t: BuscaHora, faltan: () -> Unit = {}): List<Buzon> = pide.abiertas(t).mapNotNull { rid ->
        try { de(rid)?.let { Buzon(it.clase, rid, Secp256k1.xOnly(it.skB), it.skB) } } catch (_: Exception) { faltan(); null } }

    fun llega(rid: ByteArray, contenido: String, t: BuscaHora): Llega = try {
        val k = Secp256k1.hex(Secp256k1.sha256(rid + contenido.toByteArray()))
        val u = if (k !in malas && pide.abiertas(t).any { it.contentEquals(rid) }) de(rid) else null
        val a = u?.let { BuscaFormato.abreRespuesta(contenido, rid, it.skR, Secp256k1.xOnly(it.skB), it.et) }
        if (a == null) Llega(if (k !in malas && pide.cancelada(rid, t)) LUEGO else FUERA) else tel.retiradas()?.let { mira(rid, contenido, t, u.ts * 1000, a, it, k) } ?: Llega(LUEGO)
    } catch (_: Exception) { Llega(LUEGO) }

    private fun mira(rid: ByteArray, contenido: String, t: BuscaHora, desde: Long, a: BuscaFormato.Abierta, retiradas: Set<String>, k: String): Llega {
        // GwPrueba.comprueba convierte cualquier fallo en «no vale»: el de no poder apuntar el tope se recuerda aparte, o se perdería una respuesta buena
        var sinApuntar = false; val tope = { try { pide.comprueba(rid, contenido, t) { sinApuntar = true } } catch (_: Exception) { sinApuntar = true; false } }
        // PORQUÉ varias horas: la respuesta no dice la suya, pudo esperar días en el relé y los certificados de en medio duran poco. Solo eso cambia con la hora
        val horas = generateSequence(t.ms) { it - DIA_MS }.takeWhile { it > desde } + desde
        val como = horas.take(DIAS).map { tel.comprueba(a.cert, a.reto, it, retiradas, tope) }.firstOrNull { it != GwPrueba.VENCIDA } ?: GwPrueba.VENCIDA
        if (sinApuntar) return Llega(LUEGO)
        if (como == "") return when (apunta(rid, a.r, t)) { null -> Llega(LUEGO); true -> Llega(ENCONTRADA, a.r); false -> Llega(FUERA) }
        if (como != GwPrueba.ESPERA) { malas.add(k); while (malas.size > MALAS) malas.remove(malas.first()) }
        return Llega(FUERA)
    }

    /** null = no se pudo guardar; false = ya hay [HAY]. La misma puerta con la misma ficha es la misma persona. */
    private fun apunta(rid: ByteArray, r: BuscaFormato.Respuesta, t: BuscaHora): Boolean? {
        val l = hay(rid, t)
        if (l.any { it.pb.contentEquals(r.pb) && it.nombre == r.nombre && it.foto.contentEquals(r.foto) && it.cm == r.cm && it.nm == r.nm }) return true
        if (l.size >= HAY) return false
        val n = Hallada((l.maxOfOrNull { it.n } ?: 0) + 1, t.ms, r.nombre, r.foto, r.cm, r.nm, r.pb, r.pk, r.bol)
        return if (tel.guardaHalladas(rid, JSONArray((l + n).map { JSONArray(listOf(it.n, it.at, it.nombre, a64(it.foto), it.cm, it.nm, a64(it.pb), a64(it.pk), a64(it.bol))) }).toString())) true else null
    }
    /** Las de 3 días o menos: después su puerta puede no escucharse y la solicitud se perdería. */
    private fun hay(rid: ByteArray, t: BuscaHora): List<Hallada> {
        val s = tel.halladas(rid) ?: return emptyList()
        return try { JSONArray(s).let { l -> (0 until l.length()).map { l.getJSONArray(it) } }.map { j -> Hallada(j.getInt(0), j.getLong(1), j.getString(2), un(j.getString(3)), j.getString(4), j.getString(5), un(j.getString(6)), un(j.getString(7)), un(j.getString(8))) }.filter { t.ms - it.at < BuscaPide.PUBLICA_MS } }
        catch (_: Exception) { emptyList() }
    }

    /** Lo que se enseña: las búsquedas abiertas, la última primero, y a quién encontró cada una. */
    fun lista(t: BuscaHora): List<Abierta> = pide.abiertas(t).asReversed().mapNotNull { rid -> try { de(rid)?.let { Abierta(rid, it.clase, it.valor, hay(rid, t)) } } catch (_: Exception) { null } }
    /** Deja de buscar. A quién encontró no se borra: volver a buscar el mismo día da la misma pregunta, y nadie contesta dos veces. */
    fun cancela(rid: ByteArray, t: BuscaHora): Boolean = pide.cancela(rid, t)

    /** [van]: los relés que ya la tienen el día [dia]. */
    private class Una(val clase: String, val ts: Long, val et: ByteArray, val skR: ByteArray, val skB: ByteArray, val pregunta: String, val valor: String, val dia: String, val van: Set<String>, val timbre: String) {
        fun texto(): String = JSONArray().put(clase).put(ts).put(a64(et)).put(a64(skR)).put(a64(skB)).put(pregunta).put(valor).put(dia).put(JSONArray(van)).put(timbre).toString()
    }
    /** null = no hay o está dañada. */
    private fun de(rid: ByteArray): Una? = tel.lee(rid)?.let { s -> try { val j = JSONArray(s); val v = j.getJSONArray(8); Una(j.getString(0), j.getLong(1), un(j.getString(2)), un(j.getString(3)), un(j.getString(4)), j.getString(5), j.getString(6), j.getString(7), (0 until v.length()).map { v.getString(it) }.toSet(), j.optString(9)) } catch (_: Exception) { null } }

    companion object {
        const val ENCONTRADA = "encontrada"; const val LUEGO = "luego"; const val FUERA = "fuera"; const val HAY = 5
        private const val DIA_MS = 86_400_000L; private const val DIAS = 13; private const val MALAS = 500
        /** Preguntas por vuelta; cuánto se espera si ningún relé la quiso (cada vez el doble), y para probar en los que faltan. */
        private const val TANDA = 5; private const val NADIE_MS = 5_000L; private const val OTROS_MS = 3_600_000L
        private val N_K1 = java.math.BigInteger("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141", 16)
        private fun a64(x: ByteArray) = Base64.getEncoder().encodeToString(x)
        private fun un(s: String) = Base64.getDecoder().decode(s)
    }
}
