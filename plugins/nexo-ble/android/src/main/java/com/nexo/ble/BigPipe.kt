package com.nexo.ble

import java.io.File
import javax.crypto.Cipher

/**
 * F13a-2 (diseño v2 726c372, APR 06:20 + CONF 06:25 n1–n4): lo que el receptor sabe de un archivo de tubería, TODO sacado de la oferta
 * E2E sellada (nunca de la cabecera en claro de BigNet, que solo se compara): clave, largo del .enc (`len`), nº de registros, token de
 * corrida del emisor (≥ 128 bits al azar por cada preparación: un .enc a medias tras reiniciar obliga a preparar de nuevo, con clave y corrida nuevas) y el `h` (SHA-256 del .enc) si ya llegó en la meta de actualización.
 */
class BigPipe(val key: ByteArray, val len: Long, val recs: Long, val run: String, val sha: () -> String?) {
    init {
        require(len > 0 && recs in 1..BigFile.MAX_BYTES / BigFile.REC_PLAIN + 1) { "oferta de tubería no válida" }
        require(len >= (recs - 1) * BigFile.REC_ENC + BigFile.REC_OVER && len <= recs * BigFile.REC_ENC) { "largo y registros no cuadran" }
        require(run.length >= 32) { "token de corrida corto" }
    }

    enum class Pone { PUESTO, DISTINTO, NADA }

    companion object {
        fun runFile(part: File) = File(part.path + ".run")
        /** `.part` entero y válido registro por registro, pero sin `h` aún: no se abre ni se marca «listo» (no-entrega, c2 del APR). */
        fun hPendFile(part: File) = File(part.path + ".hpend")
        fun esperaH(part: File) = hPendFile(part).exists()

        /**
         * Llegó el `h` (meta E2E de actualización) de un `.part` que quedó entero esperándolo: coincide → pasa a `dest` y devuelve true;
         * distinto → se borra todo y devuelve false (el emisor tendrá que mandarlo de nuevo).
         */
        fun ponerH(part: File, dest: File, h: String): Boolean {
            if (!part.exists() || !esperaH(part)) return false
            if (!BigFile.sha256Archivo(part).equals(h, ignoreCase = true)) { borrar(part); return false }
            mover(part, dest)
            return true
        }

        /**
         * F-7c (6): como [ponerH], pero el SHA-256 (segundos en un archivo de 1 GB) se calcula SIN [lock]: con él cogido esperaban los h de los demás
         * archivos. Al volver a cogerlo se mira que el `.part` siga siendo el mismo; si es otro, se calcula de nuevo. NADA = ya no espera h (lo puso
         * otra oferta a la vez) o no lo hay. `quitar`: olvidar el h guardado, con el candado cogido.
         */
        fun ponerFuera(lock: Any, part: File, dest: File, leerH: () -> String?, quitar: () -> Unit = {}, sha: (File) -> String = { BigFile.sha256Archivo(it) }): Pone {
            while (true) {
                val antes = synchronized(lock) { huella(part) } ?: return Pone.NADA
                val s = try { sha(part) } catch (e: Exception) { if (synchronized(lock) { huella(part) } == antes) throw e else null }
                val r = synchronized(lock) {
                    val h = leerH(); val ahora = huella(part)
                    if (ahora == null || h == null) Pone.NADA
                    else if (ahora != antes || s == null) null
                    else if (!s.equals(h, ignoreCase = true)) { borrar(part); quitar(); Pone.DISTINTO }
                    else { mover(part, dest); quitar(); Pone.PUESTO }
                }
                if (r != null) return r
            }
        }
        private fun huella(part: File): String? = if (!part.exists() || !esperaH(part)) null
            else "${part.length()}|${part.lastModified()}|${try { runFile(part).readText() } catch (e: Exception) { "" }}"
        private fun mover(part: File, dest: File) {
            AtRestStore.moveSynced(part, dest)
            BigFile.okFile(part).delete(); runFile(part).delete(); hPendFile(part).delete()
        }

        fun borrar(part: File) { part.delete(); BigFile.okFile(part).delete(); runFile(part).delete(); hPendFile(part).delete() }
    }
}

/**
 * n3 + t1 (CONF F13 05:08 y F13a-2 06:25): revisa los registros MIENTRAS llegan. Rechaza (excepción, no se escribe más y se corta) un
 * registro con n ≥ nº sellado, «último» fuera de n = nº−1, largo que no es el fijo, tag GCM que no verifica o cualquier byte más allá de
 * `len`. `verified` = hasta dónde (bytes absolutos del .enc) todo está verificado: solo eso cuenta como recibido para reanudar.
 */
class BigRecCheck(private val p: BigPipe, private val id: String, from: Long) {
    var verified = from; private set
    val done get() = verified == p.len
    private var n = (from / BigFile.REC_ENC).toInt()
    private val buf = ByteArray(BigFile.REC_ENC.toInt())
    private var have = 0

    init { require(from >= 0 && from % BigFile.REC_ENC == 0L && from < p.len) { "reanudar fuera de un límite de registro" } }

    private fun need(): Int = if (n.toLong() == p.recs - 1) (p.len - verified).toInt() else BigFile.REC_ENC.toInt()

    fun feed(b: ByteArray, off: Int, cnt: Int) {
        var i = off; var left = cnt
        while (left > 0) {
            if (done) throw Exception("datos de más tras el último registro")
            val k = minOf(left, need() - have)
            System.arraycopy(b, i, buf, have, k); have += k; i += k; left -= k
            if (have == need()) check()
        }
    }

    private fun check() {
        val size = have
        val recLen = ((buf[0].toInt() and 0xff) shl 24) or ((buf[1].toInt() and 0xff) shl 16) or ((buf[2].toInt() and 0xff) shl 8) or (buf[3].toInt() and 0xff)
        val last = buf[4].toInt() == 1
        if (n.toLong() >= p.recs) throw Exception("registro $n de más (sellados ${p.recs})")
        if (last != (n.toLong() == p.recs - 1)) throw Exception("«último» en el registro $n de ${p.recs}")
        if (recLen != size - 4 || recLen < 1 + 12 + 16) throw Exception("registro $n de largo no válido")
        try {
            BigFile.gcm(Cipher.DECRYPT_MODE, p.key, buf.copyOfRange(5, 17), BigFile.ad(id, n, last, p.len)).doFinal(buf, 17, size - 17)
        } catch (e: Exception) { throw Exception("registro $n dañado o de otra clave") }
        verified += size; n++; have = 0
    }
}

/** CAMBIOS m3: lo que decide el final del receptor y «tengo el .enc», sin el plugin (pruebas JVM). */
object BigFin {
    enum class Fin { NADA, INSTALAR, ESPERA_H, PONER_H }
    /** Marca «.enc de tubería a medias»: tras morir el proceso no se da por bueno y la app prepara de nuevo (clave y corrida nuevas, n4). */
    fun marca(enc: File) = File(enc.path + ".pipe")
    fun tengo(enc: File, escribiendo: Boolean) = enc.exists() && !escribiendo && !marca(enc).exists()
    /** Tras recibir (trasRecibir) o al llegar el h: sin h pendiente → instalar solo tras recibir; con h pendiente → ponerlo o esperarlo. */
    fun decidir(esperaH: Boolean, h: String?, trasRecibir: Boolean): Fin = when {
        esperaH && h != null -> Fin.PONER_H
        esperaH -> if (trasRecibir) Fin.ESPERA_H else Fin.NADA
        trasRecibir -> Fin.INSTALAR
        else -> Fin.NADA
    }
    enum class Servir { SEGUIR, FALTA_H, PONER_H }
    /** Frío F-7a #3: al servir otra vez con el `.part` entero esperando su h: con h (oferta/meta o guardado) se pone; sin él, «falta h». */
    fun alServir(esperaH: Boolean, h: String?): Servir = when { !esperaH -> Servir.SEGUIR; h != null -> Servir.PONER_H; else -> Servir.FALTA_H }
    enum class Puesto { INSTALADO, SHA, ERROR }
    /** F-7c (1): tras PONER_H al servir: sin instalar aquí, si el destino ya cuadra con el h lo instaló otra oferta a la vez; un fallo sale
     *  con su error real; solo es «h distinto» (BIG_SHA) si no se instaló y el destino no cuadra. `existente` = BigFile.revisarExistente. */
    fun trasPoner(ok: Boolean, error: String?, existente: Int): Puesto = when {
        ok || existente == BigFile.EXISTE_OK -> Puesto.INSTALADO
        error != null -> Puesto.ERROR
        else -> Puesto.SHA
    }
}

/**
 * Frío F-7a #2: el h que llega por la acción E2E 'bh' (de ese emisor e id) se guarda en disco junto al archivo de destino (`.enc.h`), no
 * solo en memoria: si el proceso muere entre el 'bh' y el final de la recepción, no se pierde (la acción no se repite). Lo viejo lo barre
 * BigFile.barrer a las 24 h, como los `.part`.
 */
class BigHs(private val dir: File) {
    private fun f(from: String, id: String) = File(BigFile.recvFile(dir, from, id).path + ".h")
    fun poner(from: String, id: String, h: String) {
        require(HEX64.matches(h)) { "h no válido" }
        AtRestStore.replaceSynced(f(from, id)) { it.write(h.lowercase().toByteArray(Charsets.US_ASCII)) }
    }
    fun leer(from: String, id: String): String? = try { f(from, id).readText().trim().takeIf { HEX64.matches(it) } } catch (e: Exception) { null }
    fun quitar(from: String, id: String) { f(from, id).delete() }
    private companion object { val HEX64 = Regex("^[0-9a-fA-F]{64}$") }
}
