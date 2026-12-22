package com.nexo.ble

import org.json.JSONObject
import java.util.BitSet

/**
 * F-37 (bloque «tres estados»): recibir SIN la app lo que llega por Bluetooth en trozos (foto, nota de voz, archivo, texto largo).
 * Antes el nativo solo avisaba y el otro tenía que esperar a que se abriera la app. Ahora cada trozo va tal cual llega (cifrado de punta a
 * punta) al buzón (BgInbox) y se contesta como lo hace la app (ble_ack_incoming.js): «tengo estos» (ba), «me faltan estos» (n) y, con todo
 * en disco, la confirmación final (f:1) y la ✓✓ firmada. Al abrir, la app recoge los trozos en orden como si acabaran de llegar.
 *  - Nada se confirma antes de estar en disco: se guarda por lotes (LOTE trozos o ESPERA_MS) con una sola sincronización.
 *  - Solo de un contacto con su sello de pareja bueno en el primer trozo; los demás, por el mismo enlace y con la misma marca de intento.
 *  - Topes: MAX_UNO por envío, MAX_ABIERTOS a medias y MAX_REMITENTE por remitente, y el del buzón (se mira antes de empezar). Lo que no cabe entero no se empieza (solo aviso).
 *  - Con el proceso muerto a medias se sigue por lo que quedó en el buzón ([guardados]).
 * Sin Android: se prueba en JVM (SinAppCoreTest). Lo usan el servicio sin la app (SinAppCore) y la app cerrada (closedReceive).
 */
class TrozosBt(
    private val guarda: (link: String, from: String, trozos: List<String>) -> Boolean,
    private val guardados: (msgId: String, from: String) -> List<String>,
    private val cabe: (from: String, msgId: String, suyo: Long, total: Long) -> Boolean,
    private val manda: (link: String, json: String) -> Unit,
    private val entero: (link: String, info: BgInbox.Info) -> Unit,
    private val luego: (ms: Long, f: () -> Unit) -> Unit,
    private val log: (level: String, msg: String) -> Unit,
    private val now: () -> Long = { System.currentTimeMillis() }
) {
    companion object {
        const val LOTE = 4                 // como ACK_EVERY de la app
        const val ESPERA_MS = 150L         // como ACK_DEBOUNCE_MS
        const val HUECOS_MS = 1500L        // como NACK_INTERVAL_MS
        const val MAX_TROZOS = 60_000
        const val MAX_TROZO = 65_536
        const val MAX_UNO = 6_000_000L     // el tope de la app por Bluetooth es 3,1 M de caracteres más la cabecera de cada trozo
        const val MAX_ABIERTOS = 4
        const val MAX_EN_BUZON = 8_000_000L
        const val MAX_REMITENTE = 6_000_000L // de uno solo: al resto siempre le queda sitio
        const val CABECERA = 260L // de más por trozo en el buzón

        /** ¿Es un trozo de la app ('c' texto largo, 'f' archivo)? Barato: antes de analizar el JSON. */
        fun parece(json: String): Boolean = json.length < MAX_TROZO + 40_000 && (json.contains("\"t\":\"f\"") || json.contains("\"t\":\"c\""))

        /** Trozo binario (BinFrame): la cabecera con sus datos en base64, como lo junta la app. */
        fun conDatos(cabecera: String, datos: ByteArray): String =
            if (datos.isEmpty() || !cabecera.endsWith("}") || !parece(cabecera)) cabecera
            else cabecera.dropLast(1) + ",\"d\":\"" + java.util.Base64.getEncoder().encodeToString(datos) + "\"}"

        /** La comprobación del trozo (_chunkCheck de ble_ack_shared.js). */
        fun suma(o: JSONObject): String {
            val s = StringBuilder().append(o.optString("m")).append('|').append(o.optInt("i")).append('|').append(o.optInt("n")).append('|')
                .append(o.optString("d")).append('|').append(o.optString("th")).append('|').append(o.optString("fn"))
            if (o.optInt("ro") != 0) s.append('|').append(o.optInt("ro")).append('|').append(o.optString("ra"))
            var h = 0x811c9dc5L
            for (c in s) h = ((h xor c.code.toLong()) * 0x01000193L) and 0xffffffffL
            return h.toString(36)
        }
        fun rangos(b: BitSet, hasta: Int, puestos: Boolean): String {
            val sb = StringBuilder(); var i = if (puestos) b.nextSetBit(0) else b.nextClearBit(0)
            while (i in 0 until hasta) {
                var fin = if (puestos) b.nextClearBit(i) else b.nextSetBit(i)
                if (fin < 0 || fin > hasta) fin = hasta
                if (sb.isNotEmpty()) sb.append(',')
                sb.append(i); if (fin - 1 > i) sb.append('-').append(fin - 1)
                i = if (puestos) b.nextSetBit(fin) else b.nextClearBit(fin)
            }
            return sb.toString()
        }
    }

    private class Envio(val m: String, val a: String, val n: Int, var link: String, val info: BgInbox.Info) {
        val hay = BitSet(n)                       // en disco
        val cola = LinkedHashMap<Int, String>()   // recibido, aún sin guardar
        var huecosAt = 0L; var oido = 0L; var espera = false; var porTrozo = 0L
        fun falta() = (n - hay.cardinality()) * porTrozo
        fun tiene(i: Int) = hay.get(i) || cola.containsKey(i)
    }
    private val abiertos = LinkedHashMap<String, Envio>()
    private val hechos = LinkedHashMap<String, Int>()   // msgId → trozos: repetidos de algo ya entero
    private val mirados = LinkedHashMap<String, Boolean>() // msgId ya buscado en el buzón
    private val fuera = LinkedHashMap<String, Boolean>()
    private val pedidoAt = LinkedHashMap<String, Long>()   // cuándo se pidió su primer trozo

    private fun <V> acota(m: LinkedHashMap<String, V>, max: Int) { while (m.size > max) m.remove(m.keys.first()) }

    private var cerrado = false
    /** La app va a recoger el buzón: espera a lo que se esté guardando y desde aquí ni guarda ni confirma nada (se quedaría en disco sin que nadie lo recoja). */
    @Synchronized fun cierra() { cerrado = true; abiertos.clear() }

    /**
     * Un trozo que llega por [link]. [info] = lo que dice BgInbox.classify del trozo 0 (con el sello ya comprobado: [sello] true), o null.
     * Devuelve true si lo recibió (o lo contestó) y false si no es suyo: sigue el camino de siempre (solo aviso, o nada).
     */
    @Synchronized fun llega(link: String, json: String, info: BgInbox.Info?, sello: Boolean): Boolean {
        if (cerrado) return false
        val o = try { JSONObject(json) } catch (e: Throwable) { return false }
        val t = o.optString("t"); val m = o.optString("m"); val i = o.optInt("i", -1); val n = o.optInt("n", -1); val d = o.optString("d")
        if ((t != "c" && t != "f") || m.isEmpty() || i < 0 || n <= 0 || i >= n || n > MAX_TROZOS || d.length > MAX_TROZO || o.optString("dt").isNotEmpty()) return false
        val a = o.optString("a")
        if (i == 0) {
            if (info == null || !sello || info.from.isEmpty() || info.msgId != m || o.optString("tp") == "fenix") { noCupo(m); return false }
            if (o.has("k") && o.optString("k") != suma(o)) { nack(link, m, "0"); return true }
            hechos[m]?.let { final(link, m, it, info); return true }
            var e = abiertos[m]
            if (e != null && e.info.from != info.from) return true // el id de un envío de otro: ni se mezcla ni se contesta
            if (e == null || e.a != a || e.n != n) e = retoma(link, m, a, n, info)
            if (e == null) {
                // sigue un intento que se cortó por otro camino (ro): aquí no está lo de antes → que empiece de cero
                if (o.optInt("ro") != 0) { manda(link, JSONObject().put("v", 2).put("t", "n").put("m", m).put("r", "0").put("bf", 1).put("z", 1).toString()); return true }
                if (abiertos.values.count { it.info.from == info.from && it.m != m && now() - it.oido < 60_000 } >= MAX_ABIERTOS || !haySitio(m, info.from, n * (d.length + CABECERA))) {
                    log("INFO", "$m de ${info.from}: no cabe sin la app ($n trozos); solo aviso"); noCupo(m); return false
                }
                e = Envio(m, a, n, link, info)
            }
            if (e.porTrozo == 0L) e.porTrozo = d.length + CABECERA
            fuera.remove(m); e.link = link; abiertos.remove(m); abiertos[m] = e; acota(abiertos, 24)
            if (e.hay.cardinality() == n) { termina(e); return true }
        }
        val e = abiertos[m]
        if (e == null) {
            hechos[m]?.let { if (it == n) ba(link, m, it, null) }
            // falta el primero (el proceso murió, o se perdió): se pide; con él se sabe de quién es y se retoma lo guardado
            if (!hechos.containsKey(m) && !fuera.containsKey(m)) pidePrimero(link, m)
            return true
        }
        if (e.link != link || e.a != a || e.n != n) {
            // sigue por otro enlace, o es un intento nuevo cuyo primer trozo se perdió: con el anterior callado, se pide el primero por aquí
            if (now() - e.oido > HUECOS_MS) pidePrimero(link, m)
            return true
        }
        e.oido = now()
        if (o.has("k") && o.optString("k") != suma(o)) { nack(link, m, "$i"); return true }
        if (!e.tiene(i)) e.cola[i] = json
        if (e.cola.size >= LOTE || e.hay.cardinality() + e.cola.size >= n) vuelca(e)
        else if (!e.espera) { e.espera = true; luego(ESPERA_MS) { synchronized(this) { e.espera = false; if (abiertos[m] === e) vuelca(e) } } }
        return true
    }

    // Lo que ocupará, más lo que falta por llegar de los que ya empezaron
    private fun haySitio(m: String, from: String, bytes: Long): Boolean {
        if (bytes > MAX_UNO) return false
        val otros = abiertos.values.filter { it.m != m && now() - it.oido < 60_000 }
        return try { cabe(from, m, bytes + otros.filter { it.info.from == from }.sumOf { it.falta() }, bytes + otros.sumOf { it.falta() }) } catch (x: Throwable) { false }
    }
    private fun pidePrimero(link: String, m: String) {
        if (now() - (pedidoAt[m] ?: 0L) <= HUECOS_MS) return
        pedidoAt[m] = now(); acota(pedidoAt, 100); nack(link, m, "0")
    }
    // El primer trozo no se aceptó (no cabe, sin sello, bloqueado): los demás se dejan pasar sin pedir nada
    private fun noCupo(m: String) { fuera[m] = true; acota(fuera, 100) }

    private fun retoma(link: String, m: String, a: String, n: Int, info: BgInbox.Info): Envio? {
        if (mirados.put(m, true) != null) return null
        acota(mirados, 200)
        val e = Envio(m, a, n, link, info)
        for (j in try { guardados(m, info.from) } catch (x: Throwable) { emptyList() }) try {
            val o = JSONObject(j); val i = o.optInt("i", -1)
            if (o.optString("a") == a && o.optInt("n") == n && i in 0 until n) e.hay.set(i)
        } catch (x: Throwable) { }
        return if (e.hay.isEmpty) null else e
    }

    private fun vuelca(e: Envio) {
        if (e.cola.isNotEmpty()) {
            if (!try { guarda(e.link, e.info.from, e.cola.values.toList()) } catch (x: Throwable) { false }) {
                e.cola.clear(); log("WARN", "buzón lleno: ${e.m} de ${e.info.from} se queda a medias (el otro lo reintenta)"); return // sin confirmar
            }
            e.cola.keys.forEach { e.hay.set(it) }; e.cola.clear()
        }
        if (e.hay.cardinality() == e.n) { termina(e); return }
        ba(e.link, e.m, e.n, e.hay)
        val tope = e.hay.length()
        if (e.hay.nextClearBit(0) < tope && now() - e.huecosAt > HUECOS_MS) { e.huecosAt = now(); nack(e.link, e.m, rangos(e.hay, tope, false)) }
    }
    private fun termina(e: Envio) {
        abiertos.remove(e.m); hechos[e.m] = e.n; acota(hechos, 200)
        log("INFO", "llega entero por Bluetooth sin la app: ${e.m} de ${e.info.from} (${e.n} trozos)")
        final(e.link, e.m, e.n, e.info)
    }
    private fun final(link: String, m: String, n: Int, info: BgInbox.Info) { ba(link, m, n, null); entero(link, info) }
    private fun ba(link: String, m: String, n: Int, hay: BitSet?) {
        val o = JSONObject().put("v", 2).put("t", "ba").put("m", m).put("r", if (hay == null) (if (n <= 1) "0" else "0-${n - 1}") else rangos(hay, n, true)).put("n", n).put("bf", 1)
        if (hay == null) o.put("f", 1)
        manda(link, o.toString())
    }
    private fun nack(link: String, m: String, r: String) = manda(link, JSONObject().put("v", 2).put("t", "n").put("m", m).put("r", r).put("bf", 1).toString())
}
