package com.nexo.ble

import org.json.JSONObject
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * F-150: al preguntarse por internet, dos contactos cercanos se dicen su compañía y si por sus datos abre algún relé, para distinguir una
 * caída de quien no presta porque no quiere (GwCulpa). PORQUÉ cifrado: esos paquetes los ve el Bluetooth de cualquiera y la compañía es un
 * dato de la persona. Va con una llave sacada de la clave de la pareja (AES-256-GCM, número al azar cada vez, atado a quién y para quién).
 * Se guarda solo en memoria y un rato. Pura, sin Android (GwVecinosTest).
 */
object GwVecinos {
    const val DURA_MS = 15 * 60_000L
    private const val RELOJ_MS = 10 * 60_000L // lo dicho hace más no vale: podría ser uno viejo repetido
    private const val MAX = 50
    private const val LARGO_MAX = 400
    private val azar = java.security.SecureRandom()

    private fun llave(k: ByteArray): SecretKeySpec {
        val m = Mac.getInstance("HmacSHA256"); m.init(SecretKeySpec(k, "HmacSHA256"))
        return SecretKeySpec(m.doFinal("nexo-gw-vecinos-v1".toByteArray(Charsets.UTF_8)), "AES")
    }
    private fun ata(de: String, para: String) = "gw-red|${de.lowercase()}|${para.lowercase()}".toByteArray(Charsets.UTF_8)

    fun sella(k: ByteArray, de: String, para: String, compania: String, va: Boolean, ahora: Long): String {
        val iv = ByteArray(12).also { azar.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, llave(k), GCMParameterSpec(128, iv)); c.updateAAD(ata(de, para))
        val t = JSONObject().put("c", compania).put("v", if (va) 1 else 0).put("t", ahora).toString()
        return Base64.getEncoder().encodeToString(iv + c.doFinal(t.toByteArray(Charsets.UTF_8)))
    }

    /** (compañía, le abre algún relé por datos), o null si no es de esa persona, está tocado o es viejo. */
    fun abre(k: ByteArray, de: String, para: String, dicho: String, ahora: Long): Pair<String, Boolean>? {
        if (dicho.length > LARGO_MAX) return null
        return try {
            val b = Base64.getDecoder().decode(dicho); if (b.size < 29) return null
            val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, llave(k), GCMParameterSpec(128, b, 0, 12)); c.updateAAD(ata(de, para))
            val o = JSONObject(String(c.doFinal(b, 12, b.size - 12), Charsets.UTF_8)); val n = o.getString("c")
            if (Math.abs(ahora - o.getLong("t")) > RELOJ_MS || !Regex("\\d{5,6}").matches(n)) null else n to (o.getInt("v") == 1)
        } catch (_: Exception) { null }
    }

    /**
     * Lo que digo de mí: true = por mis datos abre algún relé; false = los tengo bien y no abre ninguno; null = no se sabe (voy por Wi-Fi) o es
     * cosa mía (apagados, sin saldo, sin señal), que no dice nada de la compañía.
     */
    fun va(abre: Boolean, porDatos: Boolean, wifi: Boolean, sano: Boolean): Boolean? = if (abre) (if (porDatos) true else null) else if (wifi || !sano) null else false

    private class Dicho(val v: GwCulpa.Vecino, val at: Long)
    private val dichos = LinkedHashMap<String, Dicho>()
    /** Uno por persona y uno por enlace: ni dos enlaces ni dos nombres hacen dos vecinos. [ms] = reloj que no se puede mover. */
    @Synchronized fun oye(nx: String, enlace: String, compania: String, va: Boolean, ms: Long) {
        dichos.values.removeAll { it.v.enlace == enlace }; dichos.remove(nx)
        dichos[nx] = Dicho(GwCulpa.Vecino(enlace, compania, va), ms)
        while (dichos.size > MAX) dichos.remove(dichos.keys.first())
    }
    @Synchronized fun lista(ms: Long): List<GwCulpa.Vecino> { dichos.values.removeAll { ms - it.at > DURA_MS }; return dichos.values.map { it.v } }
    @Synchronized fun olvida() = dichos.clear()
}
