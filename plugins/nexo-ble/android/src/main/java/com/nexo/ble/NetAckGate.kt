package com.nexo.ble

import org.json.JSONObject

// F-65 (22-12, matriz «tres estados», hallazgo por lectura con su roja NetBgAcuseTest): con la app dormida la escucha de internet daba la
// ✓✓ de un archivo o de un texto largo al llegar su PRIMER trozo (el que lleva «n», para avisar) y la de cualquier mensaje aunque no se
// hubiera podido guardar en disco. El que envía lo daba por entregado y dejaba de mandarlo: si este proceso moría, se perdía.
// Regla (la misma de S-29 en la app): ✓✓ solo con lo COMPLETO en disco. Aquí se lleva qué trozos de cada mensaje están guardados. Lo que
// se llevó la app deja de contar (olvida): desde ahí lo confirma ella. Sin eso no hay ✓✓ nativa: el otro sigue en ✓ y lo reintenta.
class NetAckGate {
    private class Msg(val total: Int) { val en = HashSet<Int>(); var aviso = false; var nunca = false; var dado = false; var d0 = 0 }
    private val msgs = LinkedHashMap<String, Msg>()

    /** Un paquete que llegó ([p]; [n] = su id si es un mensaje nuevo) y si quedó en disco. Devuelve el id a confirmar, o null. */
    @Synchronized fun toca(nx: String, p: String, n: String, enDisco: Boolean): String? {
        val o = if (p.startsWith("{") && (p.contains("\"t\":\"c\"") || p.contains("\"t\":\"f\""))) try { JSONObject(p) } catch (e: Exception) { null } else null
        val t = o?.optString("t")
        if (o == null || (t != "c" && t != "f")) return n.takeIf { it.isNotEmpty() && enDisco }
        val m = o.optString("m"); val i = o.optInt("i", -1); val total = o.optInt("n", -1)
        if (m.isEmpty() || m.length > 200 || total < 1 || total > NetChunkSpool.MAX_TOTAL || i < 0 || i >= total) return null
        val k = "$nx|$m"
        // otro troceado del mismo mensaje, o un intento nuevo (rs) con otro primer trozo: se cuenta de cero (mezclados no arman el mensaje)
        val d0 = if (i == 0) o.optString("d").hashCode() else 0
        if (msgs[k]?.let { it.total != total || (i == 0 && it.en.isNotEmpty() && (if (0 in it.en) it.d0 != d0 else o.optInt("rs") == 1)) } == true) msgs.remove(k)
        val x = msgs.getOrPut(k) { Msg(total) }
        while (msgs.size > MAX) msgs.remove(msgs.keys.first())
        if (n.isNotEmpty()) x.aviso = true
        if (i == 0 && o.optInt("ro") > 0) x.nunca = true // sigue un intento anterior: lo de antes lo tiene la app, no este disco
        if (enDisco) { x.en.add(i); if (i == 0) x.d0 = d0 }
        if (x.nunca || !x.aviso || x.en.size < x.total || (x.dado && n.isEmpty())) return null // repetido con «n»: el otro no vio la ✓✓
        x.dado = true
        return m
    }

    /** La app se llevó lo guardado: nada de lo que había cuenta ya como «en disco». */
    @Synchronized fun olvida() = msgs.clear()

    private companion object { const val MAX = 200 }
}
