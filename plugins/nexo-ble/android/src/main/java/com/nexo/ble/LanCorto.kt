package com.nexo.ble

/**
 * F-210 (dueño: la videollamada gasta de más): la voz y la imagen de una llamada por el Wi-Fi local, en binario en el cable. La app las da en
 * JSON con lo cifrado en base64: un tercio más de datos y, en cada imagen, un paquete de más. Aquí solo cambia cómo viaja: al otro lado sale EL
 * MISMO texto, letra por letra (lo cifrado, su sello y su número no se tocan). Solo a quien lo dice en su saludo ("b":1); a los demás, texto.
 *   [0] 0xFF (ningún texto UTF-8 empieza así) · [1..2] largo de lo de antes · [3..4] largo de lo de después · antes · lo cifrado · después
 */
object LanCorto {
    private const val MARCA = 0xFF.toByte()
    private const val CAB = 5
    private const val MIN = 64 // más corto no ahorra nada que valga
    private const val EMPIEZA = "{\"type\":\"vf\","
    private const val DATO = "\"d\":\""

    /** El marco en binario, o null si va como texto: no es de una llamada, o no volvería a salir idéntico. */
    fun mete(t: String): ByteArray? {
        if (!t.startsWith(EMPIEZA)) return null
        val i = t.indexOf(DATO).let { if (it < 0) return null else it + DATO.length }; val j = t.indexOf('"', i)
        if (j - i < MIN || (j - i) % 4 != 0) return null
        val raw = try { java.util.Base64.getDecoder().decode(t.substring(i, j)) } catch (e: IllegalArgumentException) { return null }
        // el relleno del final admite varias escrituras de lo mismo: solo la que dará el otro
        if (t[j - 1] == '=' && java.util.Base64.getEncoder().encodeToString(raw.copyOfRange((raw.size - 1) / 3 * 3, raw.size)) != t.substring(j - 4, j)) return null
        val a = t.substring(0, i).toByteArray(Charsets.UTF_8); val z = t.substring(j).toByteArray(Charsets.UTF_8)
        if (a.size > 0xFFFF || z.size > 0xFFFF) return null
        val o = ByteArray(CAB + a.size + raw.size + z.size)
        o[0] = MARCA; o[1] = (a.size shr 8).toByte(); o[2] = a.size.toByte(); o[3] = (z.size shr 8).toByte(); o[4] = z.size.toByte()
        a.copyInto(o, CAB); raw.copyInto(o, CAB + a.size); z.copyInto(o, CAB + a.size + raw.size)
        return o
    }

    /** El texto de un marco, venga como venga. Uno mal hecho lanza (se cierra esa conexión, como cualquier marco no válido). */
    fun saca(b: ByteArray): String {
        if (b.isEmpty() || b[0] != MARCA) return String(b, Charsets.UTF_8)
        if (b.size < CAB) throw Exception("marco corto mal hecho")
        val a = (b[1].toInt() and 255 shl 8) or (b[2].toInt() and 255); val z = (b[3].toInt() and 255 shl 8) or (b[4].toInt() and 255)
        val f = b.size - z
        if (CAB + a > f) throw Exception("marco corto mal hecho")
        return String(b, CAB, a, Charsets.UTF_8) + java.util.Base64.getEncoder().encodeToString(b.copyOfRange(CAB + a, f)) + String(b, f, z, Charsets.UTF_8)
    }
}
