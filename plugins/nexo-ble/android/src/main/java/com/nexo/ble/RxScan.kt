package com.nexo.ble

import org.json.JSONObject

// Arreglos 3247 (zona 6): el reensamblado de lo que llega por Bluetooth volvía a recorrer TODO lo pendiente con cada trozo (O(n²):
// con el tope de 8 MB y trozos de ~20 bytes, un texto grande congelaba el hilo de Binder). Este escáner recuerda dónde se quedó
// (posición, profundidad de llaves, si está dentro de una cadena o tras «\») y solo mira lo nuevo. Mismo criterio que el de
// siempre: las llaves dentro de cadenas no cuentan, un candidato que no es JSON válido (o que SafeJson rechaza) se salta y se sigue
// desde el carácter siguiente a su «{». Puro: sin Android, probado en JVM (RxScanTest).
internal class RxScan {
    private var start = -1
    private var depth = 0
    private var inStr = false
    private var esc = false
    private var pos = 0

    fun reset() { start = -1; depth = 0; inStr = false; esc = false; pos = 0 }

    /** Saca del principio de [buf] el primer mensaje JSON completo y válido (y todo lo anterior a él) y lo devuelve; null si aún no hay. */
    fun take(buf: StringBuilder, valid: (String) -> Boolean = ::defaultValid): String? {
        if (pos > buf.length) reset()
        while (pos < buf.length) {
            val c = buf[pos]
            if (start < 0) {
                if (c == '{') { start = pos; depth = 1; inStr = false; esc = false }
                pos++; continue
            }
            if (esc) { esc = false; pos++; continue }
            if (c == '\\') { esc = true; pos++; continue }
            if (c == '"') { inStr = !inStr; pos++; continue }
            if (!inStr) {
                if (c == '{') depth++
                else if (c == '}') {
                    depth--
                    if (depth == 0) {
                        val s = start
                        val candidate = buf.substring(s, pos + 1)
                        if (valid(candidate)) {
                            buf.delete(0, pos + 1)
                            reset()
                            return candidate
                        }
                        // no es un mensaje: se resincroniza desde el carácter siguiente a su «{»
                        start = -1; depth = 0; inStr = false; esc = false; pos = s + 1
                        continue
                    }
                }
            }
            pos++
        }
        return null
    }

    companion object {
        fun defaultValid(candidate: String): Boolean {
            if (SafeJson.reject(candidate)) return false
            return try { JSONObject(candidate); true } catch (e: Throwable) { false }
        }
    }
}
