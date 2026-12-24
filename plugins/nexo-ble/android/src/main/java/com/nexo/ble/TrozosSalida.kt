package com.nexo.ble

import org.json.JSONObject
import java.util.BitSet

/**
 * F-70 (bloque «TRES ESTADOS»): MANDAR sin la app, por Bluetooth o Wi-Fi local, lo que no cabe en un mensaje corto: una foto, una nota de
 * voz o un archivo de hasta 1 MB, o un texto largo. Es el espejo de [TrozosBt] (recibir) y habla el mismo idioma que la app (chat_stream.js):
 * trozos 'f' / 'c' con su comprobación, y del otro «tengo estos» (ba), «me faltan estos» (n) y «entero» (f:1).
 *  - El contenido ya viene cifrado UNA vez por la app, con su sello de pareja en la cabecera (BigSpool.putBt): aquí solo se parte. Repetir
 *    un trozo es mandar los mismos bytes: no hay claves ni nonces nuevos.
 *  - Se empieza por el primer trozo solo: si el otro ya lo tiene contesta «entero», y si tiene una parte, cuál (se sigue desde ahí).
 *  - «Entero» no retira el mensaje de la bandeja: eso solo lo hace la ✓✓ firmada (OutboxBle.signedReceipt).
 *  - Uno a la vez por contacto; los textos cortos pasan entre medias.
 * Sin Android ni hilos: lo mueven los paquetes del otro y el repaso de la bandeja (JVM: TrozosSalidaTest).
 */
class TrozosSalida(private val link: OutboxBle.Link, private val now: () -> Long) {
    companion object {
        const val QUIETO_MS = 15_000L   // sin avanzar este rato: se vuelve a empezar por el primer trozo (y puede ser por otro enlace)
        const val OTRA_VEZ_MS = 500L    // un trozo que acaba de salir no se repite aunque lo pidan
        const val MAX_ABIERTOS = 2      // contenidos en memoria a la vez
        const val LAN_TROZO = 8000
        /** Letras por trozo para un enlace que escribe [pw] bytes cada vez (las mismas cuentas que chat_stream.js). */
        fun tamPara(pw: Int): Int = if (escrituras(360, pw) > 3) maxOf(240, 3 * pw - 90) else 360
        fun escrituras(tam: Int, pw: Int): Int = (tam + 90 + pw - 1) / pw
        /** «0-3,7» → esos números, solo los que caben en [n]. */
        fun numeros(r: String, n: Int): BitSet {
            val b = BitSet(n)
            for (p in r.split(',').take(2000)) {
                val a = p.substringBefore('-').toIntOrNull() ?: continue; val z = if ('-' in p) p.substringAfter('-').toIntOrNull() ?: continue else a
                if (a in 0 until n && z >= a) b.set(a, minOf(z, n - 1) + 1)
            }
            return b
        }
    }

    private class Envio(val id: String, val nx: String, val h: JSONObject, val d: String) {
        var mac = ""; var tam = 0; var n = 0; var ventana = 4; var espera = 8000L
        var hay = BitSet(); var at = LongArray(0); var visto = false; var avanceAt = 0L
        fun parte(t: Int) { tam = t; n = (d.length + t - 1) / t; hay = BitSet(n) }
        fun trozo(i: Int): String {
            val o = JSONObject().put("v", h.optInt("v", 2))
            if (i == 0) { o.put("kc", ""); for (k in h.keys()) if (k != "v" && k != "kc") o.put(k, h.get(k)); o.put("kc", TrozosBt.sumaCab(o)) } // delante (F-149)
            else o.put("t", h.optString("t")).put("m", id)
            // otro tamaño de trozo = otro intento: el que recibe no mezcla los de uno y otro
            o.put("i", i).put("n", n).put("d", d.substring(i * tam, minOf(d.length, (i + 1) * tam))).put("a", h.optString("a") + "n" + tam.toString(36))
            return o.put("k", TrozosBt.suma(o)).toString()
        }
    }
    private val envios = LinkedHashMap<String, Envio>()
    /** Trozos escritos (para el registro y las pruebas). */
    var escritos = 0; private set

    private fun lan(mac: String) = OutboxLan.isLan(mac)
    private fun ritmo(e: Envio, mac: String) {
        val pw = link.porEscritura(mac).coerceIn(20, 512); val bueno = if (lan(mac)) LAN_TROZO else tamPara(pw)
        if (e.tam == 0 || (!lan(mac) && e.tam > bueno && escrituras(e.tam, pw) > 8)) e.parte(bueno)
        val w = if (lan(mac)) 1 else escrituras(e.tam, pw)
        e.ventana = if (w > 2) 4 else if (h(e) == "f") 12 else 8
        e.espera = maxOf(8000L, e.ventana * w * 100L + 3000L)
    }
    private fun h(e: Envio) = e.h.optString("t")

    /** Lo que toca escribir ahora para [nx] por ese enlace suyo (ya comprobado). Devuelve cuántos envíos empiezan. */
    fun sirve(o: NetOutbox, mac: String, nx: String, t: Long): Int {
        envios.values.removeAll { o.get(it.id)?.bt != true }
        envios.values.firstOrNull { it.nx == nx && t - it.avanceAt < QUIETO_MS && link.ready(it.mac) }?.let { if (it.mac == mac) empuja(it, t); return 0 }
        val x = o.bleDue(nx, t).firstOrNull { it.bt } ?: return 0
        val e = envios.remove(x.id) ?: o.spool?.readBt(x.id)?.let { (cab, d) -> try { Envio(x.id, nx, JSONObject(cab), d) } catch (z: Exception) { null } }
        if (e == null || e.d.isEmpty()) { o.btPerdido(x.id); link.log("Bandeja de salida: ${x.id}: sus trozos ya no están en el teléfono: por Bluetooth lo manda la app al abrirse"); return 0 }
        ritmo(e, mac)
        e.mac = mac; e.visto = false; e.hay.clear(0); e.at = LongArray(e.n); e.avanceAt = t
        envios[x.id] = e; while (envios.size > MAX_ABIERTOS) envios.remove(envios.keys.first())
        if (!empuja(e, t)) { e.avanceAt = 0L; return 0 } // cola llena: en el próximo repaso
        o.bleSent(x.id, t)
        link.log("Bandeja de salida: ${x.id} para $nx sale en ${e.n} trozos por ${if (lan(mac)) "Wi-Fi" else "Bluetooth"} sin la app" + if (e.hay.isEmpty) "" else " (ya tenía ${e.hay.cardinality()})")
        return 1
    }

    private fun empuja(e: Envio, t: Long): Boolean {
        val base = e.hay.nextClearBit(0)
        for (i in base until minOf(e.n, base + if (e.visto) e.ventana else 1)) {
            if (e.hay.get(i) || (e.at[i] > 0L && t - e.at[i] < e.espera)) continue
            if (!link.send(e.mac, e.trozo(i))) return false
            e.at[i] = t; escritos++
        }
        return true
    }

    /** Una confirmación (ba) o petición (n) que llega por un enlace comprobado de [nx]. */
    fun oye(o: NetOutbox, mac: String, nx: String, json: String) {
        val j = try { JSONObject(json) } catch (z: Exception) { return }
        val t = j.optString("t"); if (t != "ba" && t != "n") return
        val x = o.get(j.optString("m")) ?: return
        if (!x.bt || x.nx != nx) return
        val e = envios[x.id]; val ahora = now()
        // contesta a otro troceado: es la app, que lo está mandando ella (oculta pero despierta): se le deja a ella
        if (t == "ba" && (e == null || j.optInt("n") != e.n)) { envios.remove(x.id); o.cede(x.id, ahora); return }
        if (e == null) return
        val r = numeros(j.optString("r"), e.n)
        if (t == "n") {
            e.hay.andNot(r)
            var i = r.nextSetBit(0); while (i >= 0) { if (ahora - e.at[i] >= OTRA_VEZ_MS) e.at[i] = 0L; i = r.nextSetBit(i + 1) }
            if (e.mac == mac) empuja(e, ahora); return
        }
        if (j.optInt("f") == 1) {
            // lo tenía ya de antes y su ✓✓ no llega: la espera sigue creciendo (la cuenta solo vuelve a cero si avanza)
            envios.remove(x.id); if (e.visto) o.bleSent(x.id, ahora)
            link.log("Bandeja de salida: ${x.id}: $nx lo tiene entero (${e.n} trozos, sin la app); falta su ✓✓")
            sirve(o, mac, nx, ahora); return
        }
        val antes = e.hay.cardinality(); e.hay.or(r)
        if (!e.visto || e.hay.cardinality() > antes) { e.visto = true; e.avanceAt = ahora; o.bleAvanza(x.id) }
        if (e.mac == mac) empuja(e, ahora) // si contesta por otro enlace, el del envío pudo volver sin comprobar (reto 3A): lo decide el repaso
    }
}
