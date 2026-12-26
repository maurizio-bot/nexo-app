package com.nexo.ble

/**
 * F-165/F-166, pieza 5: lo que hace el teléfono buscado con una pregunta, en orden, y la respuesta. Lo que no vale se tira en silencio; lo que es bueno pero
 * aún no se puede terminar de mirar espera en disco. Sin Android: lo del teléfono entra por [Telefono]. De una en una: quien llama usa un solo hilo, y nunca
 * el principal (crear la llave del chip tarda). Si el disco no se puede abrir, [repasa] y [contesta] pueden dar excepción: se deja para luego.
 */
class BuscaRecibe(private val cuenta: BuscaContesta, private val tel: Telefono) {
    /** Lo que se enseña. [fotos]: la misma, de mejor a peor; la última puede ser vacía. [cm] y [nm]: a medias; lo apagado, "". */
    class Ficha(val nombre: String, val fotos: List<ByteArray>, val cm: String, val nm: String)
    /** SI = algún relé la aceptó. SIN_OK = salió, pero ninguno contestó. NO = no llegó a salir. */
    enum class Salida { SI, SIN_OK, NO }
    interface Telefono {
        /** La del mes de [dia], o null si no se tiene (o está apagado). Aquí y en [lee], si ahora no se puede saber (llaves o disco sin abrir), excepción: null tira lo que espera. */
        fun base(clase: String, dia: String): ByteArray?
        /** Las llaves de fábrica retiradas; null = la lista tiene más de 7 días. */
        fun retiradas(): Set<String>?
        /** GwPrueba.comprueba a la hora [cuando] y con [tope]. */
        fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean): String
        fun guarda(id: String, contenido: String): Boolean
        fun lee(id: String): String?
        fun tira(id: String)
        /** Los nombres de lo guardado con [guarda]. */
        fun cajon(): List<String>
        /** null = apagó que lo encuentren por esa clase. */
        fun ficha(clase: String): Ficha?
        /** Los certificados del chip para ese reto; null o vacía = no pudo. */
        fun certifica(reto: ByteArray): List<ByteArray>?
        fun secreto(): ByteArray
        fun azar(n: Int): ByteArray
        /** Desde cuándo hay algún relé abierto (elapsedRealtime de entonces: la hora pudo corregirse después), o null si no hay. Sin él no se empieza: crear la llave del chip cuesta. */
        fun conectado(): Long?
        /** Por la conexión de esa clase: por otra, el relé uniría el correo con el número. */
        fun publica(clase: String, buzon: ByteArray, contenido: String): Salida
    }

    /** Lo que ya se miró y no vale: repetirlo no cuesta otra vez las firmas. */
    private val malas = LinkedHashSet<String>()
    private val etiquetas = LinkedHashMap<String, ByteArray>()
    private fun etiqueta(clase: String, base: ByteArray, dia: String): ByteArray {
        val k = "$clase|$dia|${Secp256k1.hex(base)}"; etiquetas[k]?.let { return it }
        while (etiquetas.size >= 40) etiquetas.remove(etiquetas.keys.first())
        return BuscaFormato.etiqueta(clase, base, dia).second.also { etiquetas[k] = it }
    }

    /** Llegó una pregunta a la etiqueta de ese día. [LUEGO] = ahora no se pudo ni guardar: quien llama la vuelve a pedir. */
    fun llega(contenido: String, clase: String, dia: String, t: BuscaHora): String {
        val (como, id, hasta) = try { mira(contenido, clase, dia, t, true) } catch (_: Exception) { return LUEGO }; if (como != ESPERA) return como
        val e = cuenta.esperan(t); if (e.any { it.id == id }) return ESPERA
        if (e.size >= BuscaContesta.ESPERAN) return LUEGO // no cabe: volverá a llegar
        if (tel.guarda(id, contenido) && cuenta.espera(BuscaContesta.Espera(id, clase, dia, hasta), t)) return ESPERA
        tel.tira(id); return LUEGO
    }

    /** Qué hacer con ella, su id y hasta cuándo se abre. Lo que espera ya ha pasado todo lo que se podía mirar: la basura no ocupa sitio. */
    private fun mira(contenido: String, clase: String, dia: String, t: BuscaHora, nueva: Boolean): Triple<String, String, Long> {
        val ms = t.ms; val nada = Triple(FUERA, "", 0L); if (contenido.length != BuscaFormato.LARGO) return nada
        val base = tel.base(clase, dia) ?: return nada
        val que = Secp256k1.hex(Secp256k1.sha256(contenido.toByteArray())); if (que in malas) return nada
        val et = etiqueta(clase, base, dia); val p = BuscaFormato.abrePregunta(contenido, BuscaFormato.llave(clase, base), et, dia, ms, futuras = true) ?: return nada
        val id = Secp256k1.hex(p.reto); val hasta = BuscaFormato.hasta(p.ts); if (cuenta.vista(id, t)) return nada
        if (nueva && cuenta.esperan(t).any { it.id == id }) return Triple(ESPERA, id, hasta)
        val retiradas = tel.retiradas(); val ya = retiradas != null && !p.futura && cuenta.puede(t)
        // A la hora de la pregunta, no a la de aquí: pudo esperar días, y los certificados de en medio duran poco
        when (tel.comprueba(p.cert, p.reto, p.ts * 1000, retiradas ?: emptySet()) { ya && try { cuenta.tope(t) } catch (_: Exception) { false } }) {
            "" -> {}
            GwPrueba.ESPERA -> return Triple(ESPERA, id, hasta)
            else -> { while (malas.size >= MALAS) malas.remove(malas.first()); malas.add(que); return nada }
        }
        return Triple(if (cuenta.apunta(BuscaContesta.Pendiente(id, p.rid, clase, dia, et, p.pkR, p.buzR), t)) PENDIENTE else ESPERA, id, hasta)
    }

    /** Las que esperaban: cada hora, al bajar la lista de retiradas y al ponerse en hora. Se quitan de la espera después de mirarlas: si el proceso muere, siguen ahí. */
    fun repasa(t: BuscaHora) {
        for (e in if (tel.retiradas() == null) emptyList() else cuenta.esperan(t)) {
            if (!cuenta.puede(t)) break // a las demás tampoco les tocaría
            val sigue = try { tel.lee(e.id)?.let { mira(it, e.clase, e.dia, t, false).first == ESPERA } ?: false } catch (_: Exception) { true }
            if (sigue) continue
            cuenta.saca(e.id, t); tel.tira(e.id)
        }
        val quedan = cuenta.esperan(t, todas = true).map { it.id }.toSet() + cuenta.pendientes(t, todas = true).map { CERRADA + it }; tel.cajon().filter { it !in quedan }.forEach { x -> tel.tira(x) }
    }

    /** Contesta las que tocan ahora (BuscaContesta.toma) y dice cuántas salieron. A la primera que no sale se deja: no hay internet o el chip no puede. */
    fun contesta(t: BuscaHora, enLinea: Boolean): Int {
        val ms = t.ms; val fase = try { BuscaFormato.fase(tel.secreto(), BuscaPide.utc(ms)) } catch (_: Exception) { return 0 }
        var n = 0
        while (true) {
            val red = ms - maxOf(0L, t.el - (tel.conectado() ?: break)); val p = cuenta.toma(t, fase, enLinea, red) ?: break
            // Un fallo del teléfono (llaves o disco sin abrir) no es culpa de la pregunta: se deja para luego
            val s = try { val f = tel.ficha(p.clase); if (f == null) { cuenta.olvida(p.clase, t); continue }; una(p, f, t) } catch (_: Exception) { Salida.NO }
            if (s != null && s != Salida.SI) { cuenta.noSalio(p.id, s == Salida.SIN_OK, t); return n }
            if (s != null) n++
            // Sin apuntarlo volverá a salir: con la copia cerrada, la misma
            if (cuenta.contestada(p.id, t)) tel.tira(CERRADA + p.id) else return n
        }
        return n
    }

    /** Cómo salió; null = no cabe ni sin foto. */
    private fun una(p: BuscaContesta.Pendiente, f: Ficha, t: BuscaHora): Salida? {
        val s = tel.secreto(); val caja = CERRADA + p.id
        // La que ya se cerró y quizá salió se manda igual: otra distinta le gastaría a quien busca de lo que comprueba. Si la ficha cambió, no vale
        tel.lee(caja)?.split('\n')?.takeIf { it.size == 3 && it[1] == marca(f, s, it[0]) }?.let { (dia, _, c) -> return if (cuenta.abrePuerta(p.clase, dia, t)) tel.publica(p.clase, p.buzR, c) else Salida.NO }
        val dia = BuscaPide.utc(t.ms); val u = BuscaFormato.puerta(s, p.clase, dia); val bol = BuscaFormato.boleto(s, p.clase, dia, p.rid) // el día, leído una vez para los dos
        for (foto in f.fotos.filter { it.size in 1..8192 }.plusElement(ByteArray(0))) {
            val r = BuscaFormato.Respuesta(p.rid, BuscaFormato.corta(f.nombre, 120), foto, BuscaFormato.corta(f.cm, 320), BuscaFormato.corta(f.nm, 64), u.pb, u.pk, bol)
            val cert = tel.certifica(BuscaFormato.reto(r, p.etiqueta, p.pkR, p.buzR))?.takeIf { l -> l.size in 1..10 && l.all { it.isNotEmpty() } } ?: return Salida.NO
            var e = tel.azar(32); while (!BuscaFormato.vale(e)) e = tel.azar(32)
            val c = BuscaFormato.cierraRespuesta(r, cert, p.pkR, p.buzR, e, tel.azar(12)) ?: continue
            return if (tel.guarda(caja, "$dia\n${marca(f, s, dia)}\n$c") && cuenta.abrePuerta(p.clase, dia, t)) tel.publica(p.clase, p.buzR, c) else Salida.NO
        }
        return null
    }
    /** De qué ficha, secreto y día salió una respuesta cerrada. */
    private fun marca(f: Ficha, secreto: ByteArray, dia: String): String =
        Secp256k1.hex(Secp256k1.sha256(BuscaFormato.lv("nexo-cerrada-1", secreto, dia, f.nombre, f.cm, f.nm, *f.fotos.toTypedArray())))

    companion object {
        const val FUERA = "fuera"; const val LUEGO = "luego"; const val ESPERA = "espera"; const val PENDIENTE = "pendiente"
        private const val CERRADA = "r-"; private const val MALAS = 2000
    }
}
