package com.nexo.ble

import org.json.JSONObject

// F-65 (22-12, matriz «tres estados», hallazgo por lectura con su roja NetBgAcuseTest): con la app dormida la escucha de internet daba la
// ✓✓ de un archivo o de un texto largo al llegar su PRIMER trozo (el que lleva «n», para avisar) y la de cualquier mensaje aunque no se
// hubiera podido guardar en disco. El que envía lo daba por entregado y dejaba de mandarlo: si este proceso moría, se perdía.
// Regla (la misma de S-29 en la app): ✓✓ solo con lo COMPLETO en disco. Un archivo lo decide su carpeta (NetChunkSpool.listo); aquí se
// lleva qué trozos de un texto largo están guardados. Lo que se llevó la app deja de contar (olvida): desde ahí lo confirma ella. Sin eso
// no hay ✓✓ nativa: el otro sigue en ✓ y lo reintenta. Cada intento (marca «a») va cifrado distinto y se cuenta aparte; con restos de
// otro intento guardados, la app puede descartar este al recogerlos juntos: tampoco lo confirma el nativo.
class NetAckGate {
    private class Msg(val total: Int) { val en = HashSet<Int>(); var aviso = false; var nunca = false; var dado = false }
    private val msgs = LinkedHashMap<String, Msg>()

    /** Un paquete que llegó ([p]; [n] = su id si es un mensaje nuevo), si quedó en disco y, si es un trozo guardado en su carpeta, [sp].
     *  Devuelve el id a confirmar, o null. */
    @Synchronized fun toca(nx: String, p: String, n: String, enDisco: Boolean, sp: NetChunkSpool? = null): String? {
        if (sp != null) return NetChunkSpool.frameOf(p)?.let { f -> f.msgId.takeIf { sp.listo(nx, f, n) } }
        val o = if (p.startsWith("{") && (p.contains("\"t\":\"c\"") || p.contains("\"t\":\"f\""))) try { JSONObject(p) } catch (e: Exception) { null } else null
        val t = o?.optString("t")
        if (o == null || (t != "c" && t != "f")) return n.takeIf { it.isNotEmpty() && enDisco }
        val m = o.optString("m"); val i = o.optInt("i", -1); val total = o.optInt("n", -1)
        if (m.isEmpty() || m.length > 200 || total < 1 || total > NetChunkSpool.MAX_TOTAL || i < 0 || i >= total) return null
        val base = "$nx|$m|"; val k = base + o.optString("a").take(12) + "|" + total
        val x = msgs[k] ?: Msg(total).also { nuevo ->
            msgs.forEach { (k2, y) -> if (k2.startsWith(base)) { nuevo.nunca = true; y.nunca = true } }
            msgs[k] = nuevo
        }
        while (msgs.size > MAX) msgs.remove(msgs.keys.first())
        if (n.isNotEmpty()) x.aviso = true
        if (i == 0 && o.optInt("ro") > 0) x.nunca = true // sigue un intento anterior: lo de antes lo tiene la app, no este disco
        if (enDisco) x.en.add(i)
        if (x.nunca || !x.aviso || x.en.size < x.total || (x.dado && n.isEmpty())) return null // repetido con «n»: el otro no vio la ✓✓
        x.dado = true
        return m
    }

    /** La app se llevó lo guardado: nada de lo que había cuenta ya como «en disco». */
    @Synchronized fun olvida() = msgs.clear()

    private companion object { const val MAX = 200 }
}
