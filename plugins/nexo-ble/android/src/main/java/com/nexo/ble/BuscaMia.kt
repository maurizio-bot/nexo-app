package com.nexo.ble

import org.json.JSONArray
import java.util.Base64

/**
 * F-165/F-166: el lado de quien busca: hace la pregunta, la publica hasta que un relé la acepta, escucha su buzón y abre la respuesta. No lo usa nadie todavía.
 * Sin Android: BuscaMiaTest. Los topes son de BuscaPide; las llaves de cada búsqueda van cifradas en BuscaCaja.
 */
class BuscaMia(private val tel: Telefono, private val pide: BuscaPide) {
    interface Telefono {
        fun certifica(reto: ByteArray): List<ByteArray>?
        /** GwPrueba.comprueba a la hora [cuando] y con [tope]. */
        fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean): String
        /** null = la lista tiene más de 7 días. */
        fun retiradas(): Set<String>?
        fun azar(n: Int): ByteArray
        fun guarda(rid: ByteArray, t: String): Boolean
        /** null = no hay. Si ahora no se puede leer, excepción. */
        fun lee(rid: ByteArray): String?
        fun publica(clase: String, buzon: ByteArray, contenido: String): BuscaRecibe.Salida
    }
    class Buzon(val clase: String, val rid: ByteArray, val pub: ByteArray, val sk: ByteArray)
    /** [como]: ENCONTRADA (con [r]), LUEGO (ahora no se pudo: volverla a pedir) o FUERA. */
    class Llega(val como: String, val r: BuscaFormato.Respuesta? = null)

    /** [base]: la de este mes, de lo que se busca. Tarda (el chip): nunca en el hilo principal. */
    fun busca(clase: String, base: ByteArray, t: BuscaHora): BuscaPide.Sale = pide.busca(clase, base, t, tel.azar(16)) { rid ->
        try {
            val dia = BuscaPide.utc(t.ms); val ts = Math.floorDiv(t.ms, 1000L); val et = BuscaFormato.etiqueta(clase, base, dia).second
            val skR = nueva { BuscaFormato.vale(it) }; val skB = nueva { x -> java.math.BigInteger(1, x).let { it.signum() > 0 && it < N_K1 } }
            val pkR = BuscaFormato.publicaDe(skR); val buzR = Secp256k1.xOnly(skB)
            val cert = tel.certifica(BuscaFormato.retoPregunta(rid, ts, pkR, buzR, et, dia))?.takeIf { it.isNotEmpty() }
            val c = cert?.let { BuscaFormato.cierraPregunta(rid, ts, pkR, buzR, it, BuscaFormato.llave(clase, base), et, dia, tel.azar(12)) }
            c != null && tel.guarda(rid, Una(clase, ts, et, skR, skB, c).texto())
        } catch (_: Exception) { false }
    }
    private fun nueva(vale: (ByteArray) -> Boolean): ByteArray { while (true) { val x = tel.azar(32); if (vale(x)) return x } }

    /** Manda las que ningún relé ha aceptado aún. Una aceptada no se repite: allí dura lo mismo que la pregunta (3 días). false = queda alguna. */
    fun publica(t: BuscaHora): Boolean {
        var bien = true
        for (rid in pide.publicables(t)) try {
            val u = de(rid) ?: continue; if (u.pregunta.isEmpty()) continue
            if (tel.publica(u.clase, u.et, u.pregunta) != BuscaRecibe.Salida.SI || !tel.guarda(rid, Una(u.clase, u.ts, u.et, u.skR, u.skB, "").texto())) bien = false
        } catch (_: Exception) { bien = false }
        return bien
    }
    /** Los buzones que se escuchan, cada uno por la conexión de su clase. */
    fun buzones(t: BuscaHora): List<Buzon> = pide.abiertas(t).mapNotNull { rid -> de(rid)?.let { Buzon(it.clase, rid, Secp256k1.xOnly(it.skB), it.skB) } }

    fun llega(rid: ByteArray, contenido: String, t: BuscaHora): Llega = try {
        val u = if (pide.abiertas(t).any { it.contentEquals(rid) }) de(rid) else null
        val a = u?.let { BuscaFormato.abreRespuesta(contenido, rid, it.skR, Secp256k1.xOnly(it.skB), it.et) }; val retiradas = tel.retiradas()
        if (a == null) Llega(FUERA) else if (retiradas == null) Llega(LUEGO) else {
            // PORQUÉ varias horas: la respuesta no dice la suya, pudo esperar días en el relé y los certificados de en medio duran poco
            val horas = generateSequence(t.ms) { it - DIA_MS }.takeWhile { it > u.ts * 1000 } + (u.ts * 1000)
            val como = horas.take(DIAS).map { h -> tel.comprueba(a.cert, a.reto, h, retiradas) { pide.comprueba(rid, contenido, t) } }.firstOrNull { it == "" || it == GwPrueba.ESPERA }
            if (como == "") Llega(ENCONTRADA, a.r) else Llega(FUERA)
        }
    } catch (_: Exception) { Llega(LUEGO) }

    /** [pregunta]: lo que se publica; vacía = ya la tiene algún relé. */
    private class Una(val clase: String, val ts: Long, val et: ByteArray, val skR: ByteArray, val skB: ByteArray, val pregunta: String) {
        fun texto(): String = JSONArray().put(clase).put(ts).put(a64(et)).put(a64(skR)).put(a64(skB)).put(pregunta).toString()
    }
    private fun de(rid: ByteArray): Una? = tel.lee(rid)?.let { s -> val j = JSONArray(s); Una(j.getString(0), j.getLong(1), un(j.getString(2)), un(j.getString(3)), un(j.getString(4)), j.getString(5)) }

    companion object {
        const val ENCONTRADA = "encontrada"; const val LUEGO = "luego"; const val FUERA = "fuera"
        private const val DIA_MS = 86_400_000L; private const val DIAS = 13
        private val N_K1 = java.math.BigInteger("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141", 16)
        private fun a64(x: ByteArray) = Base64.getEncoder().encodeToString(x)
        private fun un(s: String) = Base64.getDecoder().decode(s)
    }
}
