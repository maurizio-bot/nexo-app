package com.nexo.ble

import org.json.JSONObject
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
 * Lo que llega por otro teléfono con el remitente oculto (`fr` = «sx:…»: solo lo abre la app). Con la app cerrada, el sello `so` del primer
 * trozo dice de qué contacto es: se prueba con la clave de cada uno. Gemelo exacto de src/ui/sello_oculto.js. Sin sello (versión anterior, o
 * cualquiera) no se sabe de quién es: suena como llamada solo mientras quede algún contacto sin esta versión, y poco (Freno); si no, un aviso
 * genérico, que tampoco suena sin parar. Sin dependencias de Android: se prueba en JVM (SobreOcultoTest).
 */
object SobreOculto {
    /** Las claves de pareja de mis contactos (NexoBlePlugin.ackKeys es este mismo mapa). */
    val claves = ConcurrentHashMap<String, ByteArray>()

    fun campos(o: JSONObject, from: String, me: String): String =
        (listOf("msgo", o.optString("t"), o.optString("m"), from.lowercase(), me.lowercase()) + listOf("q", "cl", "cv").map { if (o.optInt(it) == 1) 1 else 0 }).joinToString("|")

    /** El contacto que lo mandó, o "" si no lleva sello o no es de ninguno. */
    fun quien(o: JSONObject, me: String): String {
        val so = o.optString("so")
        if (so.length != 16 || me.isEmpty()) return ""
        val b = so.toByteArray(Charsets.UTF_8)
        for ((nx, k) in claves) try {
            if (MessageDigest.isEqual(NetBg.ackMac(k, campos(o, nx, me)).toByteArray(Charsets.UTF_8), b)) return nx
        } catch (e: Exception) { }
        return ""
    }

    const val MISMO_MS = 120_000L // CallDedupe: hasta aquí, lo repetido de una oferta es la misma

    /** Una vez por minuto y tres por hora, entre todos; lo repetido del mismo envío cuenta una vez y recibe la misma respuesta. Un «sí» vale MISMO_MS. */
    class Freno(private val minMs: Long = 60_000L, private val max: Int = 3, private val horaMs: Long = 3_600_000L) {
        private val veces = ArrayDeque<Long>()
        private val dicho = LinkedHashMap<String, Long>() // cuándo se dijo que sí; -1 = no
        @Synchronized fun pasa(id: String, now: Long = System.nanoTime() / 1_000_000): Boolean {
            dicho[id]?.let { if (it < 0) return false; if (now - it < MISMO_MS) return true }
            while (veces.isNotEmpty() && now - veces.first() >= horaMs) veces.removeFirst()
            val si = veces.size < max && (veces.isEmpty() || now - veces.last() >= minMs)
            if (si) veces.addLast(now)
            dicho.remove(id); dicho[id] = if (si) now else -1L
            while (dicho.size > 200) dicho.remove(dicho.keys.first())
            return si
        }
        @Synchronized fun clear() { veces.clear(); dicho.clear() }
    }
    val llamadas = Freno()
    val avisos = Freno()

    private val oidas = LinkedHashMap<String, Long>()
    /** Una llamada con sello, repetida cuando ya pasó: no es otra llamada. */
    @Synchronized fun vieja(from: String, id: String, now: Long = System.nanoTime() / 1_000_000): Boolean {
        val t = oidas.getOrPut("$from|$id") { now }
        while (oidas.size > 500) oidas.remove(oidas.keys.first())
        return now - t >= MISMO_MS
    }
    fun olvida() { claves.clear(); llamadas.clear(); avisos.clear(); synchronized(this) { oidas.clear() } }

    /** Lo que se hace con algo sin sello: una llamada solo suena si aún puede ser de un contacto con la versión anterior y el freno deja. */
    fun sinSello(info: BgInbox.Info): BgInbox.Info =
        if (info.what != "call" || info.quiet || (MutedChats.sinSello && llamadas.pasa(info.msgId))) info
        else BgInbox.Info(info.kind, "", info.msgId, info.quiet, "text")
}
