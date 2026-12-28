package com.nexo.ble

import java.io.DataOutputStream
import java.io.InputStream
import java.io.OutputStream

/**
 * B.2.10 del contrato de los caminos (dueño 03-12: «todos los caminos, no algunos»; 07-12): lo común y PURO de los tres caminos nuevos
 * para lo MEDIANO (lo que la app tiene en memoria, ya cifrado de punta a punta):
 *  - "aw" Wi-Fi Aware (NAN, PluginAware.kt): más rápido que Wi-Fi Direct y sin grupo; Android 10+ con la función.
 *  - "hs" punto de acceso local de la app (LocalOnlyHotspot, PluginHotspot.kt): reserva de Wi-Fi Direct donde falla.
 *  - "rf" Bluetooth clásico (RFCOMM, PluginRfcomm.kt): 2–3× BLE; lo tienen hasta los teléfonos viejos/baratos.
 * Los tres RECIBEN con PayloadNet.serve (el mismo formato que Wi-Fi Direct y el canal rápido L2CAP: cabecera { id, tk, len } + contenido
 * + un byte de «recibido» que sale cuando la app lo pudo descifrar) y MANDAN con `enviar`. Sin Android: tests/kotlin CaminoNuevoTest.
 */
object CaminoNuevo {
    const val AWARE = "aw"
    const val HOTSPOT = "hs"
    const val DIRECTO = "wd"   // F-255: solo el enlace de una llamada; su turno es wdTurno
    const val RFCOMM = "rf"
    val KINDS = setOf(AWARE, HOTSPOT, RFCOMM)
    const val MAX_BYTES = 40_000_000L      // como Wi-Fi Direct (WD_MAX_BYTES): el contenido cifrado en base64
    const val ACCEPT_MS = 60_000L          // Aware y punto de acceso: quien envía tiene que encontrarnos / entrar (con el aviso de Android)
    const val RF_ACCEPT_MS = 20_000L       // RFCOMM: abrir el canal es rápido
    const val SVC_PREFIX = "nxb-"          // servicio Aware de UNA transferencia: nombre al azar (nadie más lo busca)

    // Nombre del servicio Aware: el prefijo y 6–28 letras o cifras (Aware admite hasta 255; los teléfonos pueden pedir menos)
    fun svcOk(s: String?): Boolean = s != null && s.length in 10..32 && s.startsWith(SVC_PREFIX) && s.substring(SVC_PREFIX.length).all { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' }
    // Contraseña (PSK de Aware o del punto de acceso): 8–63 caracteres ASCII imprimibles (lo que exigen WPA2 y Aware)
    fun passOk(p: String?): Boolean = p != null && p.length in 8..63 && p.all { it.code in 32..126 }
    fun uuidOk(u: String?): Boolean = try { u != null && java.util.UUID.fromString(u).toString() == u.lowercase() } catch (e: Exception) { false }
    fun tokenOk(t: String?): Boolean = t != null && t.length >= 16

    private const val CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
    fun rnd(n: Int, r: java.util.Random = java.security.SecureRandom()): String = (1..n).map { CHARS[r.nextInt(CHARS.length)] }.joinToString("")

    fun ipv4Ok(s: String?): Boolean = s != null && Regex("""^\d{1,3}(\.\d{1,3}){3}$""").matches(s) && s.split('.').all { it.toInt() in 0..255 }

    /**
     * La dirección de quien levantó el punto de acceso, vista desde quien entra: la puerta de la ruta de esa red; si no hay, el servidor
     * DHCP; si tampoco, la .1 de la red propia (/24, lo que dan los puntos de acceso de Android). PURA: recibe textos.
     */
    fun hsGateway(gateways: List<String>, dhcp: String?, propias: List<String>): String? {
        gateways.firstOrNull { ipv4Ok(it) && it != "0.0.0.0" }?.let { return it }
        if (ipv4Ok(dhcp) && dhcp != "0.0.0.0") return dhcp
        propias.firstOrNull { ipv4Ok(it) }?.let { val p = it.split('.'); return "${p[0]}.${p[1]}.${p[2]}.1" }
        return null
    }

    // Por qué no se levantó el punto de acceso (LocalOnlyHotspotCallback.onFailed: 1 sin canal, 2 error, 3 modo incompatible —p. ej. el
    // del sistema encendido—, 4 prohibido): códigos estables para la app (el castigo y el diagnóstico los leen)
    fun hsFallo(reason: Int): String = when (reason) { 1 -> "HS_NO_CHANNEL"; 3 -> "HS_INCOMPATIBLE"; 4 -> "HS_DISALLOWED"; else -> "HS_START" }

    /** Quien envía: cabecera + contenido; true si llegó el byte de «recibido» (quien recibe ya lo descifró). */
    fun enviar(input: InputStream, output: OutputStream, id: String, token: String, bytes: ByteArray): Boolean {
        val out = DataOutputStream(java.io.BufferedOutputStream(output))
        out.writeUTF(PayloadNet.headerJson(id, token, bytes.size))
        out.write(bytes)
        out.flush()
        return input.read() == 1
    }

    // Un solo turno por camino ("in"/"out" + transferencia): Aware y el punto de acceso no aguantan dos a la vez en muchos teléfonos
    private val turnos = java.util.concurrent.ConcurrentHashMap<String, WdTurno>()
    fun turno(k: String): WdTurno = turnos.getOrPut(k) { WdTurno() }
    // Quien recibe: cómo cerrar la espera de cada transferencia (la app lo pide con «cancelar»: quien envía se rindió)
    val cierres = java.util.concurrent.ConcurrentHashMap<String, () -> Unit>()
}

/**
 * F-38: el acuerdo por el aviso de Wi-Fi Aware antes de pedir la red. Si quien busca la pide antes que quien publica, Android rechaza la
 * petición al llegar («nadie la espera») y la red no se forma. Quien busca avisa («nx:»), quien publica pide su lado y contesta («ok:»), y solo
 * entonces la pide quien busca; si la respuesta no llega (se perdió, o el otro no contesta), la pide igual a los OK_MS. PURA.
 */
class AwareCita(val id: String) {
    private var pedida = false
    private var otraVez = false
    fun hola(): ByteArray = "nx:$id".toByteArray(Charsets.UTF_8)
    fun lista(): ByteArray = "ok:$id".toByteArray(Charsets.UTF_8)
    fun esHola(m: ByteArray): Boolean = String(m, Charsets.UTF_8) == "nx:$id"
    fun esLista(m: ByteArray): Boolean = String(m, Charsets.UTF_8) == "ok:$id"
    /** Quien busca: ¿pide ya la red? Una sola vez, venga de la respuesta o del plazo. */
    @Synchronized fun pide(): Boolean { if (pedida) return false; pedida = true; return true }
    /** La red no se formó: una vuelta más, una sola, y si queda tiempo para montarla. */
    @Synchronized fun repite(quedaMs: Long): Boolean { if (otraVez || quedaMs < REPITE_MIN_MS) return false; otraVez = true; return true }
    companion object { const val OK_MS = 2_500L; const val REPITE_MS = 700L; const val REPITE_MIN_MS = 8_000L }
}
