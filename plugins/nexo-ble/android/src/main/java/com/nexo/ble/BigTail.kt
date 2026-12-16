package com.nexo.ble

import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * F13a-2 (L3, F3.2; diseño v2 726c372, APR 06:20 + CONF 06:25): «tubería» del archivo grande. El .enc se envía MIENTRAS se cifra:
 * el escritor (BigWriter) publica aquí cuántos bytes del .enc ya están escritos y vaciados al archivo (`written`), y el lector
 * (BigNet.send) nunca lee más allá. Clase pura (sin Android): se prueba en JVM (BigTailTest, K1–K7).
 * - K6/K7: `written` solo avanza en límites de registro completo (múltiplo de `recEnc` o el final `len`): nunca se lee un registro a medias.
 * - Silencio del escritor más de `silenceMs` → error con causa (no se cuelga); fallo del escritor → error con su causa.
 * - `len` = largo previsto del .enc (BigFile.encLen), sellado en la oferta E2E: el escritor no puede pasarse ni quedarse corto.
 */
class BigTail(val len: Long, private val recEnc: Long = BigFile.REC_ENC) {
    private val lock = ReentrantLock()
    private val cond = lock.newCondition()
    @Volatile var written = 0L; private set
    @Volatile var done = false; private set
    @Volatile var error: String? = null; private set

    init { require(len > 0) { "largo no válido" } }

    /** El escritor vació a disco un registro completo: el .enc vale hasta `w`. */
    fun publish(w: Long) = lock.withLock {
        require(w > written && w <= len) { "avance no válido ($w; ya $written de $len)" }
        require(w == len || w % recEnc == 0L) { "registro a medias ($w)" }
        written = w; if (w == len) done = true
        cond.signalAll()
    }

    fun fail(why: String) = lock.withLock { if (!done && error == null) { error = why; cond.signalAll() } }

    /**
     * Cuántos bytes se pueden leer YA desde `off` (> 0), o 0 si el .enc está entero y `off` llegó al final. Espera (sin ocupar CPU)
     * mientras el escritor no avance; más de `silenceMs` sin avance → excepción con causa.
     */
    fun available(off: Long, silenceMs: Long = SILENCE_MS): Long = lock.withLock {
        var left = TimeUnit.MILLISECONDS.toNanos(silenceMs)
        while (true) {
            error?.let { throw Exception("cifrado falló: $it") }
            if (off < written) return written - off
            if (done) return 0L
            if (left <= 0L) throw Exception("cifrado callado ${silenceMs / 1000} s en $written de $len bytes")
            left = cond.awaitNanos(left)
        }
        @Suppress("UNREACHABLE_CODE") 0L
    }

    companion object { const val SILENCE_MS = 30_000L }
}
