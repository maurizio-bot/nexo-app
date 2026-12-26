package com.nexo.ble

import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Registro nativo persistente (ronda 2785, #87). La parte nativa (NetBg por internet, Bluetooth con la app cerrada,
 * ciclo de vida, energía, WifiLock) deja constancia EN DISCO de lo que hace mientras la app está cerrada o en segundo
 * plano, cuando el WebView —y su registro de diagnóstico (diag.js)— ya no existe. Hasta ahora remLog solo iba a logcat
 * y, con la app abierta, cruzaba al WebView por el puente; con la app cerrada no había a quién avisar, así que el
 * diagnóstico del dueño no mostraba NADA del periodo cerrado y no se podía saber si NetBg siguió escuchando. Ahora sí.
 *
 * Al abrir la app, Perfil → Copiar diagnóstico lo incluye (NexoBlePlugin.readNativeLog + diag.js).
 *
 * Anillo por tamaño: se queda con las últimas líneas (tope de bytes) para no crecer sin fin. SOLO metadatos (igual que
 * remLog: nunca el contenido de un mensaje); el NEXO ID y el msgId que pueda aparecer ya salen en el diagnóstico que el
 * dueño copia. En el almacenamiento privado de la app (filesDir). Sin dependencias de Android: se prueba en JVM
 * (NativeLogTest).
 */
class NativeLog(private val file: File, private val maxBytes: Long = 48_000) {
    private val lock = Any()
    private val fmt = SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US)

    private val MAX_LINE = 600

    fun add(level: String, tag: String, message: String, now: Long = System.currentTimeMillis()) {
        synchronized(lock) {
            if (level == "INFO" && cuenta(message, now)) return
            // Un aviso o un fallo, o un cambio de la app: primero lo contado hasta ahí, para que se vea en su orden. Lo demás no corta la cuenta
            if (level != "INFO" || tag == "LIFECYCLE") sueltaCuenta()
            escribe(level, tag, message, now)
        }
    }

    // El trozo Bluetooth que sale bien (llega, está entero, se contesta) eran dos de cada tres líneas: se cuenta por dirección y sale en UNA, al
    // haber un fallo o un cambio de la app, al leer el registro o a los CUENTA_MS. Si mueren los procesos, se pierde como mucho esa cuenta
    private class Cuenta(val desde: Long) { var hasta = desde; var rx = 0; var enteros = 0; var tx = 0; var bytes = 0L }
    private val cuentas = LinkedHashMap<String, Cuenta>()
    private val rutina = Regex("^(RX chunk from|Received chunk \\([^)]{1,20}\\) from|JSON extraído de|GATT Server chunk sent to|GATT Client chunk sent \\([^)]{1,30}\\) to) ([0-9A-Fa-f:]{12,17}?):? len=(\\d{1,9})$")

    private fun cuenta(message: String, now: Long): Boolean {
        val m = rutina.find(message) ?: return false
        val mac = m.groupValues[2].replace(":", "").lowercase(Locale.US)
        val v = cuentas[mac]
        if (v != null && (now - v.desde >= CUENTA_MS || now < v.hasta) || v == null && cuentas.size >= CUENTAS_MAX) sueltaCuenta()
        val c = cuentas.getOrPut(mac) { Cuenta(now) }
        c.hasta = now
        when (message[0]) { 'R' -> { c.rx++; c.bytes += m.groupValues[3].toLong() }; 'J' -> c.enteros++; else -> { c.tx++; c.bytes += m.groupValues[3].toLong() } }
        return true
    }

    private fun sueltaCuenta() {
        val l = cuentas.toList(); cuentas.clear()
        l.forEach { (mac, c) -> escribe("INFO", "BT", "$mac: ${c.rx} recibidos, ${c.enteros} enteros, ${c.tx} enviados, ${c.bytes} B desde ${fmt.format(Date(c.desde)).substring(6)}", c.hasta) }
    }

    private fun escribe(level: String, tag: String, message: String, now: Long) {
            try {
                // Auditoría 23-11 (S-B6): una línea enorme (p. ej. un id elegido por otro) ya no puede vaciar el diagnóstico entero
                val msg1 = message.replace('\n', ' ').replace('\r', ' ').let { if (it.length > MAX_LINE) it.substring(0, MAX_LINE) + "…" else it }
                val line = fmt.format(Date(now)) + " [" + level + "][" + tag + "] " + msg1
                file.appendText(line + "\n")
                if (file.length() > maxBytes) trim()
            } catch (e: Exception) { }
    }

    // Deja ~75% del tope (las líneas más recientes); si una sola línea pasara del tope, se recorta.
    private fun trim() {
        val target = maxBytes * 3 / 4
        val lines = try { file.readLines() } catch (e: Exception) { try { file.delete() } catch (e2: Exception) { }; return } // ilegible: se empieza de nuevo
        val keep = ArrayDeque<String>()
        var bytes = 0L
        for (i in lines.indices.reversed()) {
            val l = lines[i]
            bytes += l.length + 1
            if (bytes > target && keep.isNotEmpty()) break
            keep.addFirst(l)
        }
        // Grande 15 E3 (15_i2_hermanos.md §3): antes `writeText` ENCIMA: un corte a mitad del recorte dejaba el registro vacío. Ahora
        // temporal → sync → mover (solo al recortar; cada línea sigue sin sync: es registro). Si falla, queda el registro entero y se
        // recorta con la línea siguiente.
        try { AtRestStore.replaceSynced(file, medir = false) { it.write(keep.joinToString("\n", postfix = "\n").toByteArray(Charsets.UTF_8)) } } catch (e: Throwable) { }
    }

    fun read(): String = synchronized(lock) { sueltaCuenta(); try { if (file.exists()) file.readText() else "" } catch (e: Exception) { "" } }

    fun clear() { synchronized(lock) { cuentas.clear(); try { file.delete() } catch (e: Exception) { } } }

    companion object { private const val CUENTA_MS = 300_000L; private const val CUENTAS_MAX = 20 }
}
