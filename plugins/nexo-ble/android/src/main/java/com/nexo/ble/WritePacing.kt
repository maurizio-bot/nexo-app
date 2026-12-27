package com.nexo.ble

// Pacing de la cola de escritura BLE — pacing 2b (#141 / #129, dueño 01-11).
//
// Problema real (diagnóstico del dueño, Galaxy Tab A7 Lite con MTU 23): al mandar un archivo por un enlace lento, sus
// trozos LLENAN la cola de escritura nativa; un texto / ACK / mensaje de control que llega justo después quedaba ATRÁS
// de todos esos trozos → el texto tarda y las burbujas se quedan en ○, los ACKs llegan tarde. (La concurrencia por enlace
// ya se acotó en JS —1 archivo a la vez, build 2872—; esto es el último tramo: el orden DENTRO de la cola nativa.)
//
// Idea: marcar cada item como ALTA prioridad (texto / control / ACK, vía sendMessage) o BAJA (trozo de archivo, vía
// sendBinary). `insertIndex` dice DÓNDE meter un item nuevo para que lo ALTA salte por delante de los trozos de archivo
// ya encolados, SIN tocar el item en vuelo (índice 0 nunca se desplaza) y respetando el orden FIFO entre items de la
// misma prioridad. Pura (sin Android): se prueba en JVM (WritePacingTest). No cambia QUÉ se envía, solo el ORDEN.
object WritePacing {
    // highFlags: el isHigh de cada item ya en la cola, en orden. newIsHigh: prioridad del item a insertar.
    // Devuelve el índice de inserción (0..n):
    //  - BAJA (archivo) → al final (n): no adelanta a nadie.
    //  - ALTA (texto/control/ack) → tras el item en vuelo (índice 0) y tras los ALTA que ya lo preceden, pero DELANTE
    //    del primer BAJA → el texto no espera a que terminen los trozos de archivo. Si todos son ALTA, va al final (FIFO).
    fun insertIndex(highFlags: List<Boolean>, newIsHigh: Boolean): Int {
        val n = highFlags.size
        if (n == 0) return 0
        if (!newIsHigh) return n              // archivo: al final de la cola
        var i = 1                             // nunca desplazar el índice 0 (puede estar «en vuelo», esperando el callback)
        while (i < n && highFlags[i]) i++     // saltar los ALTA que ya están encolados (mantener FIFO entre ALTA)
        return i                              // delante del primer BAJA (o al final si no hay ninguno BAJA)
    }

    // Llamada por Bluetooth: cuánto lleva esperando lo primero que no es de un archivo (los trozos de archivo van detrás y no cuentan). Se le
    // dice a la app en cada envío: si crece, el enlace no da para la voz y la app junta o suelta (voz_bt.js). t0 = cuándo se encoló.
    fun atraso(highFlags: List<Boolean>, t0s: List<Long>, now: Long): Long {
        val i = highFlags.indexOf(true)
        return if (i < 0 || t0s[i] <= 0L) 0L else (now - t0s[i]).coerceAtLeast(0L)
    }

    // Fase 2 de Bluetooth, paso 2: la pregunta de la prueba de vida (`lp`) es URGENTE: si espera detrás de un texto largo o de un
    // archivo, el enlace parecería muerto justo cuando más se usa. Va delante de TODO lo encolado, pero nunca en medio de un mensaje
    // (los trozos de un mensaje llegan seguidos: algo metido entre ellos lo rompería): justo detrás de los trozos que le quedan al
    // mensaje que está saliendo. msgIds: el mensaje de cada item de la cola, en orden (el índice 0 puede estar «en vuelo»).
    fun urgentIndex(msgIds: List<Long>): Int {
        if (msgIds.isEmpty()) return 0
        var i = 1
        while (i < msgIds.size && msgIds[i] == msgIds[0]) i++
        return i
    }

    // Esperas eternas, punto 4 (diag. S24 04-12: ~30 acuses al S23 en 1 ms atascaron el enlace): con urgentIndex a secas cada acuse se
    // metía DELANTE de los urgentes ya encolados (el último, el primero: al revés) y una ráfaga de acuses no dejaba pasar nada. Ahora lo
    // urgente tiene rango: la prueba de vida (RANK_LP) va delante de los acuses (RANK_RECEIPT); entre iguales, en orden de llegada (como
    // el nativo simulado). ranks: el rango de cada item de la cola (0 = lo demás), en orden.
    const val RANK_RECEIPT = 1
    const val RANK_LP = 2
    fun rankedIndex(msgIds: List<Long>, ranks: List<Int>, rank: Int): Int {
        var i = urgentIndex(msgIds)
        while (i < ranks.size && ranks[i] >= rank) i++
        return i
    }

    // 02-12 (diag. vivo 23:38 y S24 00:27: casi todo texto por Bluetooth necesitaba 3 reintentos, «entregado en 4,5–5,7 s reintentos 3»):
    // sendMessage dice «enviado» al ENCOLAR, y la app espera el acuse 1 s desde ahí; si el texto tarda más en salir (cola delante, MTU
    // bajo, sobre cifrado de ~2 KB), la app lo vuelve a mandar y cada copia entera se pone detrás en la misma cola: el enlace se llena de
    // copias y el acuse llega aún más tarde. La llave de un TEXTO (sobre v1 «chat» con su msgId) sirve para no encolar otra copia mientras
    // la anterior no terminó de salir. Solo textos: los trozos de archivo, acuses y controles no se tocan. null = no es un texto.
    private val CHAT_TYPE = Regex("^\\{\"v\":1,\"type\":\"chat\"")
    private val MSG_ID = Regex("\"msgId\":\"([^\"]{1,80})\"")
    fun textKey(message: String): String? {
        if (message.length < 30 || !CHAT_TYPE.containsMatchIn(message)) return null
        val head = if (message.length > 600) message.substring(0, 600) else message
        return MSG_ID.find(head)?.groupValues?.get(1)?.let { "chat|$it" }
    }

    // 15-12 (rojo btcopias rev/e171d00 y NEXOCHAT 1 de 4: el temporizador venció 0,4 s antes del acuse y salió otra copia de 2233 B que
    // tapó ~10 s los acuses de los textos siguientes): al llegar el acuse de un texto, sus copias aún NO empezadas se sueltan de la cola.
    // Devuelve los ids de escritura que se pueden quitar: los de esa llave con TODOS sus trozos aún en la cola y que no son el que está
    // saliendo (índice 0); un mensaje nunca se parte (o salen todos sus trozos o ninguno).
    fun unstartedCopies(wids: List<Long>, keys: List<String?>, ns: List<Int>, key: String): Set<Long> {
        val out = mutableSetOf<Long>()
        for (i in wids.indices) {
            val w = wids[i]
            if (keys[i] != key || w in out || (wids.isNotEmpty() && wids[0] == w)) continue
            if (wids.count { it == w } >= ns[i]) out.add(w)
        }
        return out
    }

    // 02-12 (misma causa): el ACUSE (✓✓ o leído) de un texto esperaba en la cola detrás de los textos enteros que ya había (con MTU 23,
    // ~110 escrituras cada uno): el otro no lo veía a tiempo y volvía a mandar. Un acuse es chico y va delante, como la prueba de vida
    // (urgentIndex: sin partir el mensaje que está saliendo).
    private val RECEIPT = Regex("^\\{\"v\":1,\"type\":\"(ack|acks|read_receipt)\"") // acks: varios juntos (esperas eternas, punto 4)
    fun isReceipt(message: String): Boolean = message.length < 1500 && RECEIPT.containsMatchIn(message)
}
