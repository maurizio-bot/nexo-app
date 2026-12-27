package com.nexo.ble

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

// ID Bluetooth rotativo (ronda 2755): el mismo código que src/ui/ble_rid.js. La app da la clave (hex) y aquí se
// calcula el código de cada época, también con la app cerrada (BleService lo cambia al empezar cada época).
object RidToken {
    private const val B32 = "abcdefghijklmnopqrstuvwxyz234567"

    fun epoch(nowMs: Long, epochS: Long) = nowMs / 1000 / epochS

    fun token(keyHex: String, epoch: Long): String {
        val key = ByteArray(keyHex.length / 2) { keyHex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        val h = mac.doFinal("nexo-rid|$epoch".toByteArray(Charsets.UTF_8))
        val out = StringBuilder("R")
        var acc = 0
        var bits = 0
        var i = 0
        while (out.length < 10) {
            acc = (acc shl 8) or (h[i++].toInt() and 0xff); bits += 8
            while (bits >= 5 && out.length < 10) { bits -= 5; out.append(B32[(acc shr bits) and 31]) }
            acc = acc and ((1 shl bits) - 1)
        }
        return out.toString()
    }

    // Seguridad 07-12 (hueco 3): marca del Wi-Fi local con la llave v2 (16 hex; la misma que lan.js lanToken3)
    fun lanToken(keyHex: String, epoch: Long): String {
        val key = ByteArray(keyHex.length / 2) { keyHex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        return mac.doFinal("nexo-lan3|$epoch".toByteArray(Charsets.UTF_8)).take(8).joinToString("") { "%02x".format(it) }
    }

    // F-69: la marca del día sin llave v2 (la misma que lan.js lanToken: mi clave pública y la fecha UTC)
    fun lanDayToken(pk: String, nowMs: Long): String = java.security.MessageDigest.getInstance("SHA-256")
        .digest("nexo-lan2|$pk|${java.time.Instant.ofEpochMilli(nowMs).toString().substring(0, 10)}".toByteArray(Charsets.UTF_8)).take(8).joinToString("") { "%02x".format(it) }

    // Lo que se anuncia ahora: el NEXO ID mientras se es visible (o sin clave); si no, el código de la época
    fun advertised(nexoId: String, keyHex: String?, visibleUntil: Long, nowMs: Long, epochS: Long): String =
        if (keyHex.isNullOrEmpty() || keyHex.length != 64 || nowMs < visibleUntil) nexoId else token(keyHex, epoch(nowMs, epochS))

    // Cuándo hay que volver a anunciar (fin de la visibilidad o de la época)
    fun nextChangeMs(keyHex: String?, visibleUntil: Long, nowMs: Long, epochS: Long): Long {
        if (keyHex.isNullOrEmpty() || keyHex.length != 64) return -1
        if (nowMs < visibleUntil) return visibleUntil - nowMs
        return (epoch(nowMs, epochS) + 1) * epochS * 1000 - nowMs
    }

    /** F-206: ¿lo que hay en el aire ya no es lo que toca? (el reloj que lo cambia no corre con el teléfono dormido). Sin anuncio puesto, no. */
    fun viejo(enElAire: String?, nexoId: String, keyHex: String?, visibleUntil: Long, nowMs: Long, epochS: Long): Boolean =
        enElAire != null && enElAire != advertised(nexoId, keyHex, visibleUntil, nowMs, epochS)

    // Al cambiar de código se para el anuncio y se vuelve a poner tras esta pausa: el anuncio nuevo es un conjunto nuevo y Android le da
    // una DIRECCIÓN aleatoria nueva (y el temporizador de la dirección empieza con él). Así código y dirección cambian JUNTOS: un
    // observador no puede encadenar código viejo → dirección vieja → código nuevo. La pausa da tiempo a soltar el conjunto anterior
    // (re-registrarlo en el mismo instante puede reusarlo en algunas pilas).
    const val RESTART_GAP_MS = 250L
}
