package com.nexo.ble

import java.io.File
import java.io.IOException
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/** V-2b: la clave de datos vigente (con ella se escribe) y, mientras dura un cambio de clave, también la anterior (solo para leer). El número
 *  (kid) va en la cabecera y en los datos asociados de cada archivo. Se usa donde antes iba la SecretKey sola (que es el número 1). */
class Llavero(val vigente: SecretKey, val kid: Int, private val anteriores: Map<Int, SecretKey> = emptyMap()) : SecretKey {
    override fun getAlgorithm(): String = "AES"
    override fun getFormat(): String = "RAW"
    override fun getEncoded(): ByteArray = vigente.encoded
    fun de(k: Int): SecretKey? = if (k == kid) vigente else anteriores[k]
    val aMedias: Boolean get() = anteriores.isNotEmpty()
    /** Solo la vigente: para comprobar que todo se lee sin la anterior. */
    fun sola() = Llavero(vigente, kid)
    override fun toString() = "Llavero($kid)" // nunca la clave
}

/**
 * V-2b (dueño 22-12: no perder datos): dónde se guarda la clave de datos y cómo se cambia. Puro, para probar cada corte: [prefs] son las
 * preferencias (guardar = un solo reemplazo, o lanza y no queda nada) y [chip] el Keystore.
 *  - Sin cambio en curso: «dek» (envuelta) + «kid» (falta = 1) + «wrap» (alias de la llave que la envuelve).
 *  - preparar(): la nueva se crea con OTRA llave de envoltura, se comprueba que abre y se guarda AL LADO («dek_n», «kid_n», «wrap_n»).
 *  - marcarLista(): todo se abrió solo con la nueva; desde ahí corre el plazo («lista», y el proceso que lo vio en «lista_p»).
 *  - terminar(): en un solo guardado la nueva pasa a ser «dek» y la anterior desaparece; «wrap_v» recuerda qué llave del Keystore falta borrar.
 *  - limpiar(): borra esa llave, solo en OTRO arranque: que las preferencias nuevas se hayan leído del disco prueba que llegaron a él.
 * [cerrojo]: el mismo de quien lee la clave y de quien borra la cuenta (si no, terminar() podría devolver una clave recién borrada).
 */
class AtRestCaja(private val prefs: Prefs, private val chip: Chip, private val dir: File, private val base: String, private val cerrojo: Any = Any(), private val proceso: String = PROCESO) {
    interface Prefs { fun leer(k: String): String?; /** null = quitar. Todo o nada; lanza si no quedó guardado. */ fun guardar(cambios: Map<String, String?>) }
    interface Chip { fun hay(alias: String): Boolean; fun crear(alias: String); fun envolver(alias: String, dek: ByteArray): String
        fun abrir(alias: String, blob: String): ByteArray; fun borrar(alias: String) }
    companion object {
        const val DIA = 86400_000L
        const val ANIO = 365L * DIA
        /** Días con todo ya en la nueva antes de quitar la vieja (y al menos otro arranque). */
        const val PLAZO = 7L * DIA
        const val KID_MAX = 126 // siete bits en la cabecera
        val PROCESO: String = java.util.UUID.randomUUID().toString()
        /** Lo que en las preferencias va con la clave; una clave nueva (cuenta nueva, «Empezar de nuevo») empieza sin ello. */
        val DE_LA_CLAVE = listOf("kid", "dek_ts", "dek_n", "kid_n", "wrap_n", "wrap_v", "wrap_p", "lista", "lista_p")
    }

    fun kid(): Int = (prefs.leer("kid") ?: "1").toIntOrNull()?.takeIf { it in 1..KID_MAX } ?: throw IOException("número de clave no válido")
    fun aMedias(): Boolean = prefs.leer("dek_n") != null
    /** Cuándo nació la clave vigente (0 = no se sabe: de antes de V-2b, o una fecha que aún no ha llegado). */
    fun nacida(ahora: Long): Long = (prefs.leer("dek_ts")?.toLongOrNull() ?: 0L).let { if (it > ahora + DIA) 0L else it }

    /** null = la llave ya no está o quedó invalidada para siempre; un fallo pasajero del Keystore lanza (se reintenta: no es una pérdida). */
    private fun abrirUna(alias: String, blob: String): SecretKey? {
        if (!AtRestStore.aliasEnvolturaValido(alias, base)) throw IOException("alias de envoltura no válido")
        if (!chip.hay(alias)) return null
        return try { SecretKeySpec(chip.abrir(alias, blob), "AES") } catch (e: Throwable) { if (AtRestStore.esPermanente(e)) null else throw e }
    }

    /** La clave guardada. A mitad de un cambio, las dos (la nueva es la vigente). Si una se perdió, se sigue con la otra: lo que abra, se lee. */
    fun abrir(): Llavero {
        val k = kid(); val dek = prefs.leer("dek") ?: throw IOException("sin clave guardada")
        val vieja = abrirUna(prefs.leer("wrap") ?: base, dek); val blob = prefs.leer("dek_n")
        val kn = if (blob == null) 0 else prefs.leer("kid_n")?.toIntOrNull()?.takeIf { it == k + 1 } ?: throw IOException("cambio de clave no válido")
        val nueva = blob?.let { abrirUna(prefs.leer("wrap_n") ?: "", it) }
        return when {
            nueva != null -> Llavero(nueva, kn, if (vieja != null) mapOf(k to vieja) else emptyMap())
            vieja != null -> Llavero(vieja, k)
            else -> throw Exception("DEK perdida: la llave del Keystore ya no está o ya no sirve")
        }
    }

    fun preparar(ahora: Long): Unit = synchronized(cerrojo) {
        if (aMedias()) return
        val k = kid(); if (k >= KID_MAX || prefs.leer("dek") == null) throw IOException("no se puede cambiar la clave")
        var n = ahora; while (chip.hay(base + "_" + n)) n++
        val alias = base + "_" + n
        val dek = ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }
        try {
            chip.crear(alias)
            val blob = chip.envolver(alias, dek)
            if (!chip.abrir(alias, blob).contentEquals(dek)) throw IOException("la clave nueva no se abre")
            prefs.guardar(mapOf("dek_n" to blob, "kid_n" to (k + 1).toString(), "wrap_n" to alias, "lista" to null, "lista_p" to null))
        } finally { dek.fill(0) } // si falló, la llave recién creada queda suelta: no abre nada y se va al borrar la cuenta
    }

    /** La nueva se perdió antes de que ningún archivo fuera con ella: se olvida y se sigue con la de siempre. */
    fun cancelar(): Unit = synchronized(cerrojo) { prefs.guardar(mapOf("dek_n" to null, "kid_n" to null, "wrap_n" to null, "lista" to null, "lista_p" to null)) }

    fun lista(): Boolean = prefs.leer("lista") != null
    fun marcarLista(ahora: Long): Unit = synchronized(cerrojo) { if (aMedias()) prefs.guardar(mapOf("lista" to ahora.toString(), "lista_p" to proceso)) }
    fun yaNoLista(): Unit = synchronized(cerrojo) { if (lista()) prefs.guardar(mapOf("lista" to null, "lista_p" to null)) }
    /** ¿Pasó el plazo, con otro arranque de por medio? Un reloj que fue hacia atrás no cuenta. */
    fun cumplido(ahora: Long): Boolean = prefs.leer("lista")?.toLongOrNull()?.let { ahora - it >= PLAZO } == true && prefs.leer("lista_p") != proceso

    /** Solo tras comprobar que TODO se lee con la clave [kid] (AtRestRotacion). */
    fun terminar(kid: Int, ahora: Long): Unit = synchronized(cerrojo) {
        val blob = prefs.leer("dek_n"); val alias = prefs.leer("wrap_n")
        if (blob == null || alias == null || prefs.leer("kid_n") != kid.toString() || !lista()) throw IOException("no hay cambio de clave que terminar")
        prefs.guardar(mapOf("dek" to blob, "kid" to kid.toString(), "wrap" to alias, "dek_ts" to ahora.toString(), "wrap_v" to (prefs.leer("wrap") ?: base), "wrap_p" to proceso,
            "dek_n" to null, "kid_n" to null, "wrap_n" to null, "lista" to null, "lista_p" to null))
    }

    fun limpiar(): Unit = synchronized(cerrojo) {
        val v = prefs.leer("wrap_v") ?: return
        if (prefs.leer("wrap_p") == proceso) return
        val enUso = v == (prefs.leer("wrap") ?: base) || v == prefs.leer("wrap_n") || !AtRestStore.aliasEnvolturaValido(v, base) || deApartado(v)
        if (!enUso) chip.borrar(v)
        prefs.guardar(mapOf("wrap_v" to null, "wrap_p" to null))
    }

    /** Lo apartado con «Empezar de nuevo» se abre con su llave (dek_vieja): esa no se borra; si no se sabe cuál es, tampoco. */
    private fun deApartado(alias: String): Boolean = (dir.listFiles() ?: emptyArray()).any { d -> d.isDirectory && d.name.startsWith("at_rest_perdido_") &&
        try { File(d, "dek_vieja").readLines().any { it.trim() == alias } } catch (e: Throwable) { true } }
}
