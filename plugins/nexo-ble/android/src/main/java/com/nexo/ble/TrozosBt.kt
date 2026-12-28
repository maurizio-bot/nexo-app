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
 *  - Antes de confirmar un envío se comprueba en disco que está tal como lo mandó su contacto ([integro]); si no, se quita y se vuelve a pedir.
 *  - Con el proceso muerto a medias se sigue por lo que quedó en el buzón ([guardados]).
 * Sin Android: se prueba en JVM (SinAppCoreTest). Lo usan el servicio sin la app (SinAppCore) y la app cerrada (closedReceive).
 */
class TrozosBt(
    private val guarda: (link: String, from: String, trozos: List<String>) -> Boolean,
    private val guardados: (msgId: String, from: String) -> List<String>,
    private val cabe: (from: String, msgId: String, marca: String, suyo: Long, total: Long) -> Boolean,
    private val manda: (link: String, json: String) -> Unit,
    private val integro: (msgId: String, from: String, marca: String, n: Int) -> Boolean, // BgInbox.integro: si no lo está, ya no queda en disco
    private val entero: (link: String, info: BgInbox.Info) -> Unit,
    private val luego: (ms: Long, f: () -> Unit) -> Unit,
    private val log: (level: String, msg: String) -> Unit,
    private val now: () -> Long = { System.currentTimeMillis() },
    private val vez: () -> Long = { 0L } // cambia cuando la app dice que ya guardó lo que se le dio y eso se quita del buzón (BgInbox.vez)
) {
    companion object {
        const val LOTE = 4                 // como ACK_EVERY de la app
        const val ESPERA_MS = 150L         // como ACK_DEBOUNCE_MS
        const val HUECOS_MS = 1500L        // como NACK_INTERVAL_MS
        const val MAX_TROZOS = 60_000
        const val MAX_TROZO = 65_536
        const val MAX_UNO = 6_000_000L     // el tope de la app por Bluetooth es 3,1 M de caracteres más la cabecera de cada trozo
        const val MAX_ABIERTOS = 4
        const val OLVIDA_MS = 3600_000L
        const val MAX_EN_BUZON = 8_000_000L
        const val MAX_REMITENTE = 6_000_000L // de uno solo: al resto siempre le queda sitio
        const val MAX_MALOS = 3; const val MALOS_MS = 600_000L // tantas veces sin cuadrar: un rato sin recogerlo aquí (solo aviso); lo recibe la app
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
            return fnv(s)
        }
        private val KC_NO = setOf("k", "kc", "i", "n", "d", "a", "hp", "ro", "ra")
        /** La del resto de la cabecera del primer trozo (_headCheck de ble_ack_shared.js). */
        fun sumaCab(o: JSONObject): String = fnv(o.keys().asSequence().filter { it !in KC_NO }.toList().sorted().joinToString("|") { k ->
            k + "=" + when (val v = o.opt(k)) {
                is String -> "s${v.length}:$v"
                is Boolean -> "v$v"
                is Number -> { val x = v.toDouble(); if (x == Math.rint(x) && Math.abs(x) <= 9007199254740991.0) "v${x.toLong()}" else "o" }
                else -> "o"
            }
        })
        /** ¿Llegó dañado este trozo? (_chunkBad) */
        fun malo(o: JSONObject): Boolean = (o.has("k") && o.optString("k") != suma(o)) || (o.optInt("i", -1) == 0 && o.has("kc") && o.optString("kc") != sumaCab(o))
        private fun fnv(s: CharSequence): String {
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
        val links = LinkedHashSet<String>(); var sellado = false; var porPuente = false
        var huecosAt = 0L; var oido = 0L; var espera = false; var porTrozo = 0L
        fun falta() = (n - hay.cardinality()) * porTrozo
        fun tiene(i: Int) = hay.get(i) || cola.containsKey(i)
    }
    // El id de un envío lo elige quien lo manda y se ve en el aire: cada uno es de su remitente (o, sin saberlo, de su enlace)
    private fun clave(quien: String, m: String) = "$quien|$m"
    // Por un puente, lo que no cuadra es cosa de quien lo trajo: que no cierre la puerta a otro camino
    private fun claveMalos(de: String, link: String, porPuente: Boolean) = if (porPuente) "$de|$link" else de
    private val abiertos = LinkedHashMap<String, Envio>()
    private val hechos = LinkedHashMap<String, Envio>()   // repetidos de algo ya entero
    private val mirados = LinkedHashMap<String, Boolean>() // msgId ya buscado en el buzón
    private val fuera = LinkedHashMap<String, Boolean>()
    private val malos = LinkedHashMap<String, Pair<Int, Long>>() // envíos que no cuadraron: cuántas veces y cuándo
    private val pedidoAt = LinkedHashMap<String, Long>()   // cuándo se pidió su primer trozo

    private fun <V> acota(m: LinkedHashMap<String, V>, max: Int) { while (m.size > max) m.remove(m.keys.first()) }

    // La app congelada otra vez puede confirmar tarde lo que se le dio antes (rxGuardado): lo que se quitó ya no está en disco, y con ello
    // no se confirma nada. Se olvida lo apuntado (no lo ya entero) y se vuelve a mirar el disco con el primer trozo.
    private var vezVista = vez()
    private fun cambio(): Boolean {
        val v = vez(); if (v == vezVista) return false
        vezVista = v; abiertos.clear(); mirados.clear(); return true
    }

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
        if ((t != "c" && t != "f") || m.isEmpty() || i < 0 || n <= 0 || i >= n || n > MAX_TROZOS || d.length > MAX_TROZO) return false
        // F-248: por un puente (`dt`), solo con el sello de su contenido. Antes se dejaba el primero sin apuntarlo y los demás lo pedían sin parar
        val porPuente = o.optString("dt").isNotEmpty()
        if (porPuente && (i != 0 || info?.paso?.trozo != true || !SelloMarcas.conEntero(o) || o.optString("sh").isEmpty())) { if (i == 0) noCupo(link, m); return false }
        val a = o.optString("a")
        val sellado = SelloMarcas.conEntero(o); if (sellado && !SelloMarcas.limpio(o)) return true
        cambio()
        // callado desde hace mucho: el buzón pudo soltar lo suyo (BuzonTrozos.CADUCA_MS); si vuelve, se mira el disco otra vez
        abiertos.values.filter { now() - it.oido > OLVIDA_MS }.forEach { val k = clave(it.info.from, it.m); abiertos.remove(k); mirados.remove(k + "|" + it.a + "|" + it.n) }
        if (i == 0) {
            if (info == null || !sello || info.from.isEmpty() || info.msgId != m || o.optString("tp") == "fenix") { noCupo(link, m); return false }
            if (malo(o)) { nack(link, m, "0"); return true }
            val de = clave(info.from, m)
            hechos[de]?.let { final(link, m, it.n, info); return true }
            if ((sellado && !porPuente && o.optString("s3").isEmpty()) || malos[claveMalos(de, link, porPuente)]?.let { it.first >= MAX_MALOS && now() - it.second < MALOS_MS } == true) { noCupo(link, m); return false }
            var e = abiertos[de]
            if (e == null || e.a != a || e.n != n) {
                e?.let { mirados.remove("$de|${it.a}|${it.n}") } // si vuelve ese otro intento, sigue por lo que ya guardó
                e = retoma(link, m, a, n, info)
            }
            if (e == null || (sellado && o.has("ro"))) {
                // sigue un intento que se cortó por otro camino (ro): aquí no está lo de antes → que empiece de cero
                if (o.optInt("ro") != 0) { manda(link, JSONObject().put("v", 2).put("t", "n").put("m", m).put("r", "0").put("bf", 1).put("z", 1).toString()); return true }
                if (abiertos.values.count { it.info.from == info.from && it.m != m && now() - it.oido < 60_000 } >= MAX_ABIERTOS || !haySitio(info.from, m, a, n, d.length + CABECERA, n)) {
                    log("INFO", "$m de ${info.from}: no cabe sin la app ($n trozos); solo aviso"); noCupo(link, m); return false
                }
                e = Envio(m, a, n, link, info); e.porTrozo = d.length + CABECERA
            }
            fuera.remove(clave(link, m)); e.porPuente = porPuente; e.link = link; e.sellado = sellado; e.links.add(link); abiertos.remove(de); abiertos[de] = e; acota(abiertos, 24)
            if (e.hay.cardinality() == n) { termina(e); return true }
        }
        // los demás trozos no dicen de quién son: valen por el enlace y la marca de su primero
        val e = abiertos.values.firstOrNull { it.m == m && it.link == link && it.a == a && it.n == n }
        if (e == null) {
            if (fuera.containsKey(clave(link, m))) return true
            hechos.values.firstOrNull { it.m == m && it.link == link && it.a == a && it.n == n }?.let { ba(link, m, n, null); return true }
            // falta el primero (el proceso murió, se perdió, cambió de enlace o es un intento nuevo): se pide, con el anterior ya callado;
            // con él se sabe de quién es y se retoma lo guardado
            if (abiertos.values.none { it.m == m && now() - it.oido <= HUECOS_MS }) pidePrimero(link, m)
            return true
        }
        e.oido = now()
        if (malo(o)) { nack(link, m, "$i"); return true }
        if (!e.tiene(i)) {
            // más grande de lo que se le guardó sitio: se vuelve a mirar si cabe (y se deja margen, para no mirarlo en cada trozo)
            val pesa = d.length + CABECERA
            if (pesa > e.porTrozo) {
                if (!haySitio(e.info.from, m, a, n, pesa, n - e.hay.cardinality())) {
                    log("WARN", "$m de ${e.info.from}: crece más de lo que cabe sin la app; se deja"); abiertos.remove(clave(e.info.from, m)); noCupo(link, m); return true
                }
                e.porTrozo = pesa + pesa / 4
            }
            e.cola[i] = if (sellado) o.toString() else json // tal como se leyó aquí
        }
        if (e.cola.size >= LOTE || e.hay.cardinality() + e.cola.size >= n) vuelca(e)
        else if (!e.espera) { e.espera = true; luego(ESPERA_MS) { synchronized(this) { e.espera = false; if (abiertos[clave(e.info.from, m)] === e) vuelca(e) } } }
        return true
    }

    // Lo que ocupará, más lo que falta por llegar de los que ya empezaron
    private fun haySitio(from: String, m: String, a: String, n: Int, porTrozo: Long, faltan: Int): Boolean {
        if (n * porTrozo > MAX_UNO) return false
        val bytes = faltan * porTrozo; val otros = abiertos.values.filter { !(it.m == m && it.info.from == from) && now() - it.oido < 60_000 }
        return try { cabe(from, m, "$a|$n", bytes + otros.filter { it.info.from == from }.sumOf { it.falta() }, bytes + otros.sumOf { it.falta() }) } catch (x: Throwable) { false }
    }
    private fun pidePrimero(link: String, m: String) {
        val k = clave(link, m)
        if (now() - (pedidoAt[k] ?: 0L) <= HUECOS_MS) return
        pedidoAt[k] = now(); acota(pedidoAt, 100); nack(link, m, "0")
    }
    // El primer trozo no se aceptó (no cabe, sin sello, bloqueado): los demás se dejan pasar sin pedir nada
    private fun noCupo(link: String, m: String) { fuera[clave(link, m)] = true; acota(fuera, 100) }

    private fun retoma(link: String, m: String, a: String, n: Int, info: BgInbox.Info): Envio? {
        if (mirados.put(clave(info.from, m) + "|" + a + "|" + n, true) != null) return null
        acota(mirados, 200)
        val e = Envio(m, a, n, link, info)
        for (j in try { guardados(m, info.from) } catch (x: Throwable) { emptyList() }) try {
            val o = JSONObject(j); val i = o.optInt("i", -1)
            if (o.optString("a") == a && o.optInt("n") == n && i in 0 until n) e.hay.set(i)
        } catch (x: Throwable) { }
        if (e.hay.isEmpty) return null
        e.porTrozo = CABECERA // al llegar el siguiente se mira si lo que falta cabe
        return e
    }

    private fun vuelca(e: Envio) {
        if (e.cola.isNotEmpty()) {
            if (!try { guarda(e.link, e.info.from, e.cola.values.toList()) } catch (x: Throwable) { false }) {
                e.cola.clear(); log("WARN", "buzón lleno: ${e.m} de ${e.info.from} se queda a medias (el otro lo reintenta)"); return // sin confirmar
            }
            e.cola.keys.forEach { e.hay.set(it) }; e.cola.clear()
        }
        if (cambio()) { pidePrimero(e.link, e.m); return } // se quitó algo mientras tanto: lo suyo puede ya no estar entero
        if (e.hay.cardinality() == e.n) { termina(e); return }
        ba(e.link, e.m, e.n, e.hay)
        val tope = e.hay.length()
        if (e.hay.nextClearBit(0) < tope && now() - e.huecosAt > HUECOS_MS) { e.huecosAt = now(); nack(e.link, e.m, rangos(e.hay, tope, false)) }
    }
    private fun termina(e: Envio) {
        val de = clave(e.info.from, e.m)
        if (e.sellado && !try { integro(e.m, e.info.from, "${e.a}|${e.n}", e.n) } catch (x: Throwable) { false }) {
            abiertos.remove(de); mirados.remove("$de|${e.a}|${e.n}")
            val dm = claveMalos(de, e.link, e.porPuente)
            val v = malos.remove(dm)?.takeIf { now() - it.second < MALOS_MS }?.first ?: 0; malos[dm] = Pair(v + 1, now()); acota(malos, 200)
            log("WARN", "${e.m} de ${e.info.from}: lo que llegó no es lo que mandó; se quita y se vuelve a pedir (${v + 1})")
            e.links.forEach { nack(it, e.m, if (e.n <= 1) "0" else "0-${e.n - 1}") }
            return // sin confirmar
        }
        abiertos.remove(de); malos.remove(claveMalos(de, e.link, e.porPuente)); hechos[de] = e; acota(hechos, 200)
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
