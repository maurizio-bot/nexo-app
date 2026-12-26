package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-150: UN solo sitio guardado para la cuenta del internet recíproco. PORQUÉ: el puente nativo vive en dos instancias (el plugin y BleSinApp)
 * y la app cuenta lo suyo aparte; cada una con su memoria contaría una parte. Aquí nada se queda en memoria: cada operación lee, aplica la
 * regla (GwRecip) y guarda solo si cambió, bajo un candado de todo el proceso. Así, además, borrar la cuenta lo borra de verdad.
 */
class GwRecipCaja(private val lee: () -> String, private val guarda: (String) -> Unit, private val dia: () -> Int,
    private val leeGente: () -> String = { "" }, private val guardaGente: (String) -> Unit = { },
    private val leeDatos: () -> Int = { 0 }, private val guardaDatos: (Int) -> Unit = { },
    private val leeRele: () -> String = { "" }, private val guardaRele: (String) -> Unit = { },
    private val leePrueba: () -> String = { "" }, private val guardaPrueba: (String) -> Unit = { },
    /** ¿La hora con la que sale el día está comprobada? (GwHora) */
    private val segura: () -> Boolean = { true },
    /** F-178: la cuenta de archivos (GwCuenta), en el mismo candado; el mes como año×12+mes y si su hora la dijo alguien más que este teléfono. */
    private val leeCuenta: () -> String = { "" }, private val guardaCuenta: (String) -> Unit = { },
    private val mes: () -> Pair<Int, Boolean> = { Pair(1, true) }) {
    private fun <T> con(f: (GwRecip, Int) -> T): T = synchronized(CANDADO) {
        val antes = lee(); val r = GwRecip(antes); val nuevo = r.texto(); val hoy = dia(); if (segura()) r.fija(hoy); val out = f(r, hoy)
        val t = r.texto()
        if (t != (if (antes.isEmpty()) nuevo else antes)) guarda(t)
        out
    }

    private fun <T> archivos(f: (GwCuenta) -> T): T = synchronized(CANDADO) {
        val antes = leeCuenta(); val c = GwCuenta(antes); val (m, seguro) = mes(); c.mes(m, seguro)
        val out = f(c); val t = c.texto(); if (t != antes) guardaCuenta(t)
        out
    }
    /** En bytes: lo que tengo, lo que he prestado y lo que me han prestado este mes; y de quien presta, lo gastado de mis datos este mes y de la bolsa hoy. */
    fun cuenta(): JSONObject = archivos { JSONObject().put("tiene", it.tiene()).put("prestado", it.prestado()).put("usado", it.usado()).put("datos", it.datosMes()).put("bolsa", it.bolsaHoy(dia())) }
    fun archivoAbre(id: String, bytes: Long): Boolean = archivos { it.abre(id, bytes) }
    fun archivoUsa(id: String, bytes: Long): Long = archivos { it.usa(id, bytes) }
    fun archivoCierra(id: String) = archivos { it.cierra(id) }
    fun archivoQuedan(ids: Collection<String>) = archivos { it.quedan(ids) }
    fun archivoAviso(): Boolean = archivos { it.aviso() }
    /** Quien presta: un trozo de otro que un relé aceptó; ¿cabe en mis datos del mes?; ¿y en la bolsa de hoy de quien no dio el comprobante? */
    fun presta(bytes: Long) = archivos { it.presta(bytes) }
    fun datos(bytes: Long): Boolean = archivos { it.datos(bytes) }
    fun bolsa(bytes: Long): Boolean = archivos { it.bolsa(dia(), bytes) }
    fun bolsaHoy(): Long = archivos { it.bolsaHoy(dia()) }
    fun datosQuedan(): Long = archivos { GwCuenta.DATOS_MES - it.datosMes() }

    /** Me pidieron y no presté pudiendo (GwCulpa). true = empieza un recorte. */
    fun falla(): Boolean = con { r, hoy -> r.falla(hoy, hoy) }
    fun presto(de: String = "") = con { r, hoy -> r.presto(hoy, de) }
    fun pidio(): Boolean = con { r, hoy -> r.pidio(hoy) }
    fun abre(): Boolean = con { r, hoy -> r.abre(hoy) }
    fun bt(encendido: Boolean, baja: Boolean, aLaVista: Boolean) = con { r, _ -> r.bt(encendido, baja, aLaVista) }
    fun cierre(dia: Int): Boolean = con { r, hoy -> r.cierre(dia, hoy) }
    fun gasta(id: String, bytes: Int): Int = con { r, hoy -> r.gasta(hoy, id, bytes) }
    fun nace(id: String) = con { r, hoy -> r.nace(hoy, id, segura()) }
    fun visto() = con { r, _ -> r.visto() }

    fun usoHoy(): Boolean = con { r, hoy -> r.usoHoy(hoy) }

    /** Los datos móviles funcionan hoy. Se guarda el día, una vez por día. */
    fun datosVan() { synchronized(CANDADO) { val hoy = dia(); if (leeDatos() != hoy) guardaDatos(hoy) } }
    /** Días desde entonces; si nunca se vio, se empieza a contar hoy. */
    fun diasSinDatos(): Int = synchronized(CANDADO) {
        val v = leeDatos(); val hoy = dia()
        if (v in 1..hoy) hoy - v else { guardaDatos(hoy); 0 }
    }

    // [desde cuándo la red funciona y por datos no abre ningún relé, último día que abrió uno por datos, último por Wi-Fi]
    private fun rele(): IntArray { val x = leeRele().split(","); return IntArray(3) { x.getOrNull(it)?.toIntOrNull() ?: 0 } }
    private fun pon(r: IntArray) { val t = r.joinToString(","); if (t != leeRele()) guardaRele(t) }
    /** Abrió un relé con internet propio. */
    fun rele(porDatos: Boolean) { synchronized(CANDADO) { val r = rele(); r[if (porDatos) 1 else 2] = dia(); pon(r) } }
    /** La red del teléfono funciona y por datos no abre ninguno: cuántos días van, y si en ese tiempo por Wi-Fi sí. */
    fun sinRele(): Pair<Int, Boolean> = synchronized(CANDADO) {
        val r = rele(); val hoy = dia()
        if (r[0] !in 1..hoy || r[1] >= r[0]) { r[0] = hoy; r[1] = 0; if (r[2] > hoy) r[2] = 0; pon(r) }
        Pair(hoy - r[0], r[2] >= r[0])
    }

    /** Lo que esa persona ha subido HOY por mi internet, sumando estos bytes (0 = solo leer). De cada día no queda nada al siguiente. */
    fun sube(de: String, bytes: Int): Int = synchronized(CANDADO) {
        val hoy = dia(); val j = try { JSONObject(leeGente()) } catch (_: Exception) { JSONObject() }
        val m = if (j.optInt("d") == hoy) j.optJSONObject("m") ?: JSONObject() else JSONObject()
        val n = m.optInt(de, 0).coerceAtLeast(0) + bytes.coerceIn(0, 1_000_000)
        if (bytes > 0) {
            m.put(de, n)
            if (m.length() > GENTE_MAX) m.keys().asSequence().filter { it != de && it != SIN_MARCA }.minByOrNull { m.optInt(it) }?.let { m.remove(it) }
            guardaGente(JSONObject().put("d", hoy).put("m", m).toString())
        }
        n
    }

    // Comprobante de app oficial (GwPrueba): de cada contacto, [día en que lo probó, último día que se le pidió, cuántas veces ese día]
    private fun <T> prueba(de: String, f: (JSONArray, Int) -> T): T = synchronized(CANDADO) {
        val j = try { JSONObject(leePrueba()) } catch (_: Exception) { JSONObject() }
        val a = j.optJSONArray(de) ?: JSONArray(listOf(0, 0, 0)); val antes = a.toString(); val out = f(a, dia())
        if (a.toString() != antes) {
            j.put(de, a)
            if (j.length() > GENTE_MAX) j.keys().asSequence().filter { it != de }.minByOrNull { k -> j.optJSONArray(k)?.let { maxOf(it.optInt(0), it.optInt(1)) } ?: 0 }?.let { j.remove(it) }
            guardaPrueba(j.toString())
        }
        out
    }
    fun comprobado(de: String): Boolean = prueba(de) { a, hoy -> a.optInt(0) > 0 && hoy - a.optInt(0) in 0 until GwPrueba.DIAS }
    fun prueba(de: String) { prueba(de) { a, hoy -> a.put(0, hoy) } }
    /** ¿Se le pide ya? Con el primer archivo (F-178) o cuando va por la mitad de los textos de hoy, y hasta tres veces al día: la pregunta o la
     *  respuesta se pueden perder. */
    fun tocaPedir(de: String, archivo: Boolean = false): Boolean = synchronized(CANDADO) {
        (archivo || sube(de, 0) >= GwPrueba.PIDE_DESDE) && !comprobado(de) && prueba(de) { a, hoy -> a.optInt(1) != hoy || a.optInt(2) < 3 }
    }
    fun pedido(de: String) { prueba(de) { a, hoy -> a.put(2, if (a.optInt(1) == hoy) a.optInt(2) + 1 else 1).put(1, hoy) } }

    /** Lo que la app necesita saber: queda = bytes de textos suyos por internet prestado hoy (-1 = sin tope). */
    fun foto(yo: String = ""): JSONObject = con { r, hoy ->
        r.soy(yo)
        JSONObject().put("recortado", r.limitado(hoy)).put("nueva", r.nueva(hoy)).put("sinArchivos", r.recortado(hoy)).put("queda", r.queda(hoy)).put("semanas", r.semanas()).put("aviso", r.aviso(hoy))
    }

    companion object {
        private val CANDADO = Any(); private const val GENTE_MAX = 300
        const val SIN_MARCA = "sin" // F-192: la casilla común de quien está de paso y no da marca; las demás son un NEXO ID o "m|" y la marca
    }
}
