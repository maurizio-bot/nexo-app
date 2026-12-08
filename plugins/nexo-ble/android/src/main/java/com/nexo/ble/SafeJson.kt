package com.nexo.ble

// Auditoría (ronda 2774): antes de analizar un JSON que llega de fuera (Bluetooth, Wi-Fi, relés de internet) se mira
// que no sea descomunal ni esté demasiado anidado. El analizador de JSON de Android (org.json del sistema) es
// recursivo y no tiene tope de profundidad: un paquete con miles de "[[[[…" provoca un StackOverflowError, que NO es
// una Exception y se escapa de los try/catch normales → el sistema mata la app (DoS a distancia con un solo paquete).
// Este cribado es O(n), sin recursión y sin dependencias de Android (se prueba en JVM, SafeJsonTest).
object SafeJson {
    const val MAX_LEN = 16 * 1024 * 1024 // ningún control/aviso legítimo se acerca a esto
    const val MAX_DEPTH = 48             // el JSON de NEXO anida como mucho ~6 niveles; 48 es muchísimo margen

    // true = hay que rechazarlo antes de analizarlo (demasiado grande o demasiado anidado)
    fun reject(s: String, maxLen: Int = MAX_LEN, maxDepth: Int = MAX_DEPTH): Boolean {
        if (s.length > maxLen) return true
        var depth = 0
        var inStr = false
        var esc = false
        for (c in s) {
            if (inStr) {
                when {
                    esc -> esc = false
                    c == '\\' -> esc = true
                    c == '"' -> inStr = false
                }
                continue
            }
            when (c) {
                '"' -> inStr = true
                '{', '[' -> { depth++; if (depth > maxDepth) return true }
                '}', ']' -> if (depth > 0) depth--
            }
        }
        return false
    }

    // 3059 (diagnóstico automático del Motorola 13-11 07:50): ¿este trozo EMPIEZA un mensaje de NEXO? Cada mensaje se parte en
    // trozos por su cuenta, así que un mensaje nuevo siempre empieza al principio de un trozo, y empieza así: {"v": / {"t":" /
    // {"type":" (un trozo del medio de otro mensaje casi nunca: tendría que cortar justo antes de un objeto interno que empiece
    // igual). Sirve para resincronizar al momento cuando un mensaje quedó cortado (se perdió un trozo): antes ese resto se tragaba
    // todo lo que llegaba detrás durante 5–10 s (pings sin respuesta → «zombi» → enlace cortado).
    fun startsMessage(chunk: String): Boolean = startsMessageAt(chunk, 0)

    fun startsMessageAt(s: String, i: Int): Boolean =
        s.startsWith("{\"v\":", i) || s.startsWith("{\"t\":\"", i) || s.startsWith("{\"type\":\"", i)

    // 08-12 (APK 3246 en rojo, ridsecreto.js): ese «casi nunca» era SIEMPRE para el saludo (kx) de un teléfono con nombre de 1 letra y
    // MTU 247: su paquete interno "b2":{"v":2,…} empieza igual que un mensaje y el corte del trozo caía justo delante. El receptor
    // tiraba la cabeza del saludo como «mensaje cortado» y subía el b2 suelto: el saludo completo no llegaba nunca. Dos arreglos:
    //  · quien manda (Utf8Split) ya no deja que un trozo que no es el primero empiece como un mensaje (corta un carácter antes);
    //  · quien recibe (aquí; vale también para quien manda con una build anterior) solo resincroniza si lo pendiente NO puede
    //    seguir con un objeto. Si lo pendiente acaba donde toca un valor (tras «:», «[» o la coma de una lista), el trozo puede ser
    //    un objeto interno: se espera. Un resto cortado de verdad que acabe justo ahí (raro) se va con el siguiente mensaje.
    fun expectsValue(pend: CharSequence): Boolean {
        var inStr = false
        var esc = false
        var last = ' '              // último carácter con significado fuera de un texto
        val open = StringBuilder()  // '{' o '[' por cada nivel abierto
        for (c in pend) {
            if (inStr) {
                when {
                    esc -> esc = false
                    c == '\\' -> esc = true
                    c == '"' -> { inStr = false; last = '"' }
                }
                continue
            }
            when (c) {
                '"' -> inStr = true
                '{', '[' -> { open.append(c); last = c }
                '}', ']' -> { if (open.isNotEmpty()) open.setLength(open.length - 1); last = c }
                ' ', '\n', '\r', '\t' -> {}
                else -> last = c
            }
        }
        if (inStr) return false
        return last == ':' || last == '[' || (last == ',' && open.isNotEmpty() && open[open.length - 1] == '[')
    }
}
