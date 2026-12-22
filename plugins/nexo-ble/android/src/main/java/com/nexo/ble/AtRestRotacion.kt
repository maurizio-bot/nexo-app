package com.nexo.ble

import java.io.File
import java.io.IOException

/**
 * V-2b: cambio de la clave de datos sin perder nada. Al arrancar, tras migrate(), en segundo plano:
 *  1. Si toca (una vez al año; la primera, al actualizar) y TODO se abre bien, se crea la clave nueva junto a la vieja (AtRestCaja.preparar).
 *  2. Cada archivo que aún va con la vieja se vuelve a escribir con la nueva (AtRestStore.recifrar: entero o nada). Un corte sigue donde iba.
 *  3. Con todo pasado se abre todo SOLO con la nueva; con las escrituras paradas se mira que nada cambió desde entonces y se quita la vieja.
 * Ante cualquier duda (uno que no abre, sin espacio, el Keystore que falla) se dejan las dos claves: todo se sigue leyendo.
 */
class AtRestRotacion(private val store: AtRestStore, private val caja: () -> AtRestCaja, private val refrescar: () -> Unit) {
    /** Pausa entre archivos (no acaparar el disco con la app en uso). */
    var pausa: (Long) -> Unit = { try { Thread.sleep(it) } catch (e: InterruptedException) { Thread.currentThread().interrupt() } }
    /** Solo pruebas: se llama con el nombre de cada paso. */
    var paso: (String) -> Unit = {}

    /** Devuelve lo que pasó, para el diagnóstico (sin nombres). No lanza. */
    fun rotar(ahora: Long): String = try { hacer(ahora) } catch (e: Throwable) { "clave: a medias, ${e.javaClass.simpleName}" + (e.message?.let { ": " + it.take(60) } ?: "") }

    private fun hacer(ahora: Long): String {
        if (!caja().aMedias()) {
            caja().limpiar()
            if (caja().nacida().let { it != 0L && ahora - it < AtRestCaja.ANIO }) return "clave: vigente"
            store.listaParaCambio()?.let { return "clave: aún no ($it)" }
            caja().preparar(ahora); paso("preparada")
            refrescar()
        }
        val nombres = store.cifrados(); var n = 0; var fallos = 0; var causa = ""
        for (f in nombres) {
            if (!caja().aMedias()) return "clave: cambio cancelado" // se borró la cuenta
            try { if (store.recifrar(f)) { n++; paso("archivo"); pausa(15) } } catch (e: Throwable) { fallos++; causa = e.javaClass.simpleName + ": " + (e.message ?: "").take(30) }
        }
        if (fallos > 0) return "clave: a medias, $n pasados, $fallos sin pasar ($causa)"
        store.manifiestoConLaVigente(); paso("manifiesto")
        val visto = store.comprobarTodo(null); paso("comprobado")
        store.conEscriturasParadas {
            val kid = store.comprobarTodo(visto).kid
            paso("antes_de_quitar")
            caja().terminar(kid, ahora)
            refrescar()
        }
        paso("quitada")
        return "clave: cambiada, $n archivo(s)"
    }

    /** Lo comprobado: qué clave y la huella (inodo, fecha, tamaño) de cada archivo abierto con ella. */
    class Visto(val kid: Int, val huellas: Map<String, String>)
}
