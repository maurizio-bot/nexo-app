package com.nexo.ble

import java.math.BigInteger
import java.security.MessageDigest
import java.security.Signature
import java.util.Base64

// Pasar la cuenta desde un teléfono que nunca tuvo huella (dueño 27-12): con el bloqueo de pantalla no basta; hace falta además que un contacto de
// confianza lo confirme desde el suyo. Aquí se decide, sin Android y sin fiarse de la página: la petición la numera este teléfono, va atada al código
// del teléfono nuevo que se leyó, vale CONTACTO_MS y una sola vez, y la firma se comprueba con la llave que ESE contacto tenía al empezar a contar.
// Un contacto recién puesto no cuenta hasta HUELLA_ESPERA_MS (con el mismo reloj de encendido que la huella): si no, con el teléfono y su PIN bastaría
// con agregarse a uno mismo. Las reglas, probadas en PasoContactoTest.kt; quien lo llama, PluginMove.kt; la página, src/fenix/fenix_pasar.js.
internal const val CONTACTO_MS = 10L * 60 * 1000

/** Desde cuándo se conoce la llave de este contacto como de confianza. */
internal data class ContactoCuenta(val pub: String, val c: HuellaCuenta)

/** Pone al día la lista: el nuevo o el que cambió de llave empieza de cero; el que ya no está, sale. */
internal fun contactosSuma(antes: Map<String, ContactoCuenta>, lista: Map<String, String>, encendido: Int, ahora: Long): Map<String, ContactoCuenta> =
    lista.mapValues { (g, pub) ->
        val a = antes[g]
        ContactoCuenta(pub, if (a != null && a.pub == pub) huellaSuma(a.c, encendido, ahora) else HuellaCuenta(encendido, ahora, 0L))
    }
internal fun contactoFalta(c: ContactoCuenta?): Long = if (c == null) HUELLA_ESPERA_MS else (HUELLA_ESPERA_MS - c.c.lleva).coerceAtLeast(0L)

internal fun pasoTexto(yo: String, g: String, n: String, h: String, ts: Long) = "NEXO-FE-PASAR|1|si|$yo|$g|$n|$h|$ts"

/** Firma P-256 r||s (la de WebCrypto) sobre el texto, con la pública sin comprimir en base64. */
internal fun pasoFirmaBuena(pub: String, sig: String, texto: String): Boolean = try {
    val s = Base64.getDecoder().decode(sig); require(s.size == 64)
    fun entero(d: Int): ByteArray { val b = BigInteger(1, s.copyOfRange(d, d + 32)).toByteArray(); return byteArrayOf(2, b.size.toByte()) + b }
    val c = entero(0) + entero(32)
    Signature.getInstance("SHA256withECDSA").run { initVerify(GwMarca.publica(Base64.getDecoder().decode(pub))); update(texto.toByteArray(Charsets.UTF_8)); verify(byteArrayOf(0x30, c.size.toByte()) + c) }
} catch (e: Exception) { false }

internal class PasoContacto(private val azar: () -> String) {
    private class Pide(val yo: String, val g: String, val pub: String, val n: String, val h: String, val desde: Long)
    private val listo = PermisoUnaVez()
    private var pinDesde = -1L; private var pide: Pide? = null; private var para = ""

    /** El sistema confirmó el bloqueo de pantalla: se puede pedir, no pasar. */
    @Synchronized fun pinBien(ahora: Long) { fuera(); pinDesde = ahora }

    /** → el número de la petición, o null: sin el bloqueo de pantalla reciente o con un contacto que aún no cuenta. Otra petición anula la anterior. */
    @Synchronized fun pide(yo: String, g: String, conf: ContactoCuenta?, codigo: String, ahora: Long): String? {
        pide = null; listo.gasta(ahora); para = ""
        if (pinDesde < 0 || ahora < pinDesde || ahora - pinDesde > CONTACTO_MS || conf == null || contactoFalta(conf) > 0 || yo.isEmpty() || g == yo) return null
        val p = Pide(yo, g, conf.pub, azar(), huellaDe(codigo), ahora); pide = p; return p.n
    }
    /** La confirmación del contacto. Buena: gasta la petición y deja pasar una vez, a ese código. Mala: no gasta nada (cualquiera puede mandar basura). */
    @Synchronized fun confirma(n: String, ts: Long, sig: String, ahora: Long): Boolean {
        val p = pide ?: return false
        if (n != p.n || ahora < p.desde || ahora - p.desde > CONTACTO_MS || !pasoFirmaBuena(p.pub, sig, pasoTexto(p.yo, p.g, p.n, p.h, ts))) return false
        pide = null; pinDesde = -1L; para = p.h; listo.da(ahora); return true
    }
    @Synchronized fun gasta(codigo: String, ahora: Long): Boolean { val h = para; para = ""; return listo.gasta(ahora) && h.isNotEmpty() && h == huellaDe(codigo) }
    @Synchronized fun fuera() { pinDesde = -1L; pide = null; para = ""; listo.gasta(0L) }
    companion object {
        fun codigo(ip: String, port: Int, id: String, token: String, key: String) = "$ip|$port|$id|$token|$key"
        fun huellaDe(codigo: String) = MessageDigest.getInstance("SHA-256").digest(codigo.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    }
}
