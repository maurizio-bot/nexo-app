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
 * preferencias (guardar = un solo reemplazo atómico, o lanza) y [chip] el Keystore.
 *  - Sin cambio en curso: «dek» (envuelta) + «kid» (falta = 1) + «wrap» (alias de la llave que la envuelve).
 *  - preparar(): la nueva se crea con OTRA llave de envoltura, se comprueba que abre y se guarda AL LADO («dek_n», «kid_n», «wrap_n»).
 *  - terminar(): en un solo guardado la nueva pasa a ser «dek» y la anterior desaparece; «wrap_v» recuerda qué llave del Keystore falta borrar.
 *  [cerrojo]: el mismo de quien lee la clave y de quien borra la cuenta (si no, terminar() podría devolver una clave recién borrada).
 *  - limpiar(): borra esa llave. Sin ella, una copia antigua de las preferencias tampoco abre (los bytes viejos ya no sirven a nadie).
 */
class AtRestCaja(private val prefs: Prefs, private val chip: Chip, private val dir: File, private val base: String, private val cerrojo: Any = Any()) {
    interface Prefs { fun leer(k: String): String?; /** null = quitar. Todo o nada; lanza si no quedó guardado. */ fun guardar(cambios: Map<String, String?>) }
    interface Chip { fun hay(alias: String): Boolean; fun crear(alias: String); fun envolver(alias: String, dek: ByteArray): String
        fun abrir(alias: String, blob: String): ByteArray; fun borrar(alias: String) }
    companion object {
        const val ANIO = 365L * 86400_000L
        const val KID_MAX = 126 // siete bits en la cabecera
    }

    fun kid(): Int = (prefs.leer("kid") ?: "1").toIntOrNull()?.takeIf { it in 1..KID_MAX } ?: throw IOException("número de clave no válido")
    fun aMedias(): Boolean = prefs.leer("dek_n") != null
    /** Cuándo nació la clave vigente (0 = no se sabe: de antes de V-2b). */
    fun nacida(): Long = prefs.leer("dek_ts")?.toLongOrNull() ?: 0L

    /** El llavero con la clave ya abierta [dek] (la de «dek»); si hay un cambio en curso, la nueva es la vigente y [dek] solo lee. */
    fun llavero(dek: ByteArray): Llavero {
        val k = kid(); val vieja = SecretKeySpec(dek, "AES")
        val blob = prefs.leer("dek_n") ?: return Llavero(vieja, k)
        val kn = prefs.leer("kid_n")?.toIntOrNull(); val alias = prefs.leer("wrap_n") ?: ""
        if (kn == null || kn != k + 1 || !AtRestStore.aliasEnvolturaValido(alias, base)) throw IOException("cambio de clave no válido")
        // falta la llave que envuelve la nueva: parte de lo guardado ya va con ella; no se sigue como si nada
        if (!chip.hay(alias)) throw Exception("DEK perdida: falta la llave del Keystore de la clave nueva")
        return Llavero(SecretKeySpec(chip.abrir(alias, blob), "AES"), kn, mapOf(k to vieja))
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
            prefs.guardar(mapOf("dek_n" to blob, "kid_n" to (k + 1).toString(), "wrap_n" to alias))
        } catch (e: Throwable) {
            if (!aMedias()) try { chip.borrar(alias) } catch (x: Throwable) { }
            throw e
        } finally { dek.fill(0) }
    }

    /** Solo tras comprobar que TODO se lee con la clave [kid] (AtRestRotacion). */
    fun terminar(kid: Int, ahora: Long): Unit = synchronized(cerrojo) {
        val blob = prefs.leer("dek_n"); val alias = prefs.leer("wrap_n")
        if (blob == null || alias == null || prefs.leer("kid_n") != kid.toString()) throw IOException("no hay cambio de clave que terminar")
        prefs.guardar(mapOf("dek" to blob, "kid" to kid.toString(), "wrap" to alias, "dek_ts" to ahora.toString(), "wrap_v" to (prefs.leer("wrap") ?: base),
            "dek_n" to null, "kid_n" to null, "wrap_n" to null))
        try { limpiar() } catch (e: Throwable) { } // si no se pudo, al siguiente arranque
    }

    fun limpiar(): Unit = synchronized(cerrojo) {
        val v = prefs.leer("wrap_v") ?: return
        val enUso = v == (prefs.leer("wrap") ?: base) || v == prefs.leer("wrap_n") || !AtRestStore.aliasEnvolturaValido(v, base) || deApartado(v)
        if (!enUso) chip.borrar(v)
        prefs.guardar(mapOf("wrap_v" to null))
    }

    /** Lo apartado con «Empezar de nuevo» se abre con su llave (dek_vieja): esa no se borra; si no se sabe cuál es, tampoco. */
    private fun deApartado(alias: String): Boolean = (dir.listFiles() ?: emptyArray()).any { d -> d.isDirectory && d.name.startsWith("at_rest_perdido_") &&
        try { File(d, "dek_vieja").readLines().any { it.trim() == alias } } catch (e: Throwable) { true } }
}
