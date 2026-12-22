package com.nexo.ble

import java.io.File
import java.io.IOException

/**
 * V-2b: cambio de la clave de datos sin perder nada. Al arrancar, tras migrate(), en segundo plano:
 *  1. Si toca (una vez al año; la primera, sin fecha) se crea la clave nueva junto a la vieja (AtRestCaja.preparar).
 *  2. Cada archivo que aún va con la vieja se vuelve a escribir con la nueva (AtRestStore.recifrar: entero o nada). Un corte sigue donde iba.
 *  3. Con todo pasado se abre TODO lo que hay en el disco solo con la nueva y empieza el plazo (AtRestCaja.PLAZO y otro arranque).
 *  4. Cumplido, se vuelve a abrir todo y, con las escrituras paradas y nada cambiado desde entonces, se quita la vieja; su llave del Keystore
 *     se borra en el arranque siguiente. Eso no tiene vuelta atrás.
 * Ante cualquier duda (uno que no abre o no se sabe qué es, sin espacio, el Keystore que falla) se dejan las dos claves: todo se sigue leyendo.
 */
class AtRestRotacion(private val store: AtRestStore, private val caja: () -> AtRestCaja, private val etapa: Int = ETAPA, private val refrescar: () -> Unit) {
    companion object {
        /** 1 = esta versión solo SABE leer con las dos claves (así volver a ella desde la siguiente no deja nada ilegible); 2 = pasos 1 a 3;
         *  3 = también quita la vieja. Subir a 3 es irreversible en cada teléfono: solo con el sí del dueño. */
        const val ETAPA = 1
    }
    /** ¿Se puede seguir ahora? No con llamada, transferencia, batería baja o pasando la cuenta: se aplaza a otro arranque. */
    var puede: () -> Boolean = { true }
    /** Pausa entre archivos (no acaparar el disco con la app en uso). */
    var pausa: (Long) -> Unit = { try { Thread.sleep(it) } catch (e: InterruptedException) { Thread.currentThread().interrupt() } }
    /** Solo pruebas: se llama con el nombre de cada paso. */
    var paso: (String) -> Unit = {}

    private class Aplazado : Exception()
    private fun sigue() { if (!puede()) throw Aplazado(); pausa(15) }

    /** Devuelve lo que pasó, para el diagnóstico (sin nombres). No lanza. */
    fun rotar(ahora: Long): String = try { hacer(ahora) } catch (e: Aplazado) { "clave: aplazado" }
        catch (e: Throwable) { "clave: a medias, ${e.javaClass.simpleName}" + (e.message?.let { ": " + it.take(60) } ?: "") }

    private fun hacer(ahora: Long): String {
        val c = caja()
        if (etapa < 2) return "clave: ${store.kidVigente()}"
        if (!puede()) return "clave: aplazado"
        if (!c.aMedias()) {
            c.limpiar()
            if (c.nacida(ahora).let { it != 0L && ahora - it < AtRestCaja.ANIO }) return "clave: vigente"
            store.listaParaCambio()?.let { return "clave: aún no ($it)" }
            c.preparar(ahora); paso("preparada")
            refrescar()
        }
        if (!store.conLasDos()) { // se perdió la llave de una de las dos
            if (store.kidVigente() == c.kid() && !store.algunoCon(c.kid() + 1)) { c.cancelar(); return "clave: cambio cancelado, la nueva se perdió sin usarse" }
            return "clave: a medias, falta una de las dos"
        }
        var n = 0; var fallos = 0; var causa = ""
        for (f in store.cifrados()) {
            if (!c.aMedias()) return "clave: cambio cancelado" // se borró la cuenta
            try { if (store.recifrar(f)) { n++; paso("archivo"); sigue() } }
            catch (e: Aplazado) { throw e } catch (e: Throwable) { fallos++; causa = e.javaClass.simpleName + ": " + (e.message ?: "").take(30) }
        }
        if (fallos > 0) { c.yaNoLista(); return "clave: a medias, $n pasados, $fallos sin pasar ($causa)" }
        if (n > 0) c.yaNoLista() // algo iba aún con la vieja: el plazo empieza otra vez
        if (!c.lista()) {
            store.manifiestoConLaVigente(); paso("manifiesto")
            store.comprobarTodo(null) { sigue() }
            c.marcarLista(ahora); paso("lista")
            return "clave: todo con la nueva, $n archivo(s)"
        }
        if (etapa < 3 || !c.cumplido(ahora)) return "clave: todo con la nueva, en plazo"
        val visto = try { store.comprobarTodo(null) { sigue() } } catch (e: Aplazado) { throw e } catch (e: Throwable) { c.yaNoLista(); throw e }
        paso("comprobado")
        store.conEscriturasParadas {
            c.terminar(store.comprobarTodo(visto) {}.kid, ahora)
        }
        refrescar(); paso("quitada")
        return "clave: cambiada"
    }

    /** Lo comprobado: qué clave y la huella (inodo, fecha, tamaño) de cada archivo abierto con ella. */
    class Visto(val kid: Int, val huellas: Map<String, String>)
}
