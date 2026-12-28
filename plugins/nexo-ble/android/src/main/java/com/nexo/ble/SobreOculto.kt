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

    /**
     * F-248: lo que llega por un puente PARA este teléfono y se sabe de qué contacto es ([oculto]: con el remitente escondido; lo dice su sello).
     * Se guarda en el buzón y se le dice al puente que ya está ([respuestas]); antes solo se avisaba, y el puente lo repetía 24 h y lo tiraba.
     */
    class Paso(val oculto: Boolean, val trozo: Boolean)
    /** El sello `sh` de lo que va por un puente: ata de quién es, para quién, si va callado y TODO su contenido (un vecino no puede poner otra cosa en su lugar). */
    fun camposPaso(tipo: String, id: String, from: String, me: String, q: Int, largo: Long, hex: String): String =
        listOf("msgp", tipo, id, from.lowercase(), me.lowercase(), if (q == 1) 1 else 0, largo, hex).joinToString("|")
    /** El contacto que mandó este sobre sellado (type sx), o "" si no lleva sello o no es de ninguno. */
    fun deSobre(o: JSONObject, me: String): String {
        val sh = o.optString("sh"); val c = o.optString("c")
        if (sh.length != 16 || c.isEmpty() || me.isEmpty()) return ""
        val hex = SelloMarcas.hex(c); val b = sh.toByteArray(Charsets.UTF_8)
        for ((nx, k) in claves) try {
            if (MessageDigest.isEqual(NetBg.ackMac(k, camposPaso("sx", o.optString("msgId"), nx, me, o.optInt("q"), c.length.toLong(), hex)).toByteArray(Charsets.UTF_8), b)) return nx
        } catch (e: Exception) { }
        return ""
    }
    private val enBuzon = LinkedHashSet<String>()
    /** Al buzón, una vez: repetido por el aire (cualquiera puede; ni la hora ni el número van sellados) solo se vuelve a contestar. false = no quedó guardado. */
    fun guardaUna(info: BgInbox.Info, json: String, guarda: () -> Boolean): Boolean = synchronized(enBuzon) {
        val k = try { val o = JSONObject(json); "${info.msgId}|${o.optString("sh")}|${SelloMarcas.campos(o, info.from, "")}" } catch (e: Exception) { return guarda() }
        if (k in enBuzon) return true
        if (!guarda()) return false
        enBuzon.add(k); if (enBuzon.size > 500) enBuzon.remove(enBuzon.first())
        true
    }
    /**
     * Lo que se contesta, ya en disco, por el enlace que lo trajo: «lo tengo» (rk; de lo que va en trozos ya lo dice su confirmación final) y, si el
     * puente ya ve de quién es, la ✓✓ firmada para que se la lleve. Con el remitente oculto la ✓✓ la da la app al abrirse, sellada.
     */
    fun respuestas(info: BgInbox.Info, me: String, ahora: Long, firma: (String) -> String?): List<String> {
        val p = info.paso ?: return emptyList(); val my = me.lowercase(); if (my.isEmpty()) return emptyList()
        val l = ArrayList<String>()
        if (!p.trozo) l.add(JSONObject().put("v", 1).put("type", "rk").put("msgId", info.msgId).put("from", my).put("re", 1).toString())
        if (!p.oculto) (try { firma("ack|${info.msgId}|$my|${info.from}") } catch (e: Throwable) { null })?.let {
            l.add(JSONObject().put("v", 1).put("type", "ack").put("msgId", info.msgId).put("from", my).put("to", info.from).put("ts", ahora).put("a", it).toString()) }
        return l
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
    fun olvida() { synchronized(this) { claves.clear(); miembros = emptyMap(); leidas = false; dadas = false; cuenta++; oidas.clear() }; synchronized(enBuzon) { enBuzon.clear() }; llamadas.clear(); avisos.clear() }

    /** Lo que se hace con algo sin sello: una llamada solo suena si aún puede ser de un contacto con la versión anterior y el freno deja. */
    fun sinSello(info: BgInbox.Info): BgInbox.Info =
        if (info.what != "call" || info.quiet || (MutedChats.sinSello && llamadas.pasa(info.msgId))) info
        else BgInbox.Info(info.kind, "", info.msgId, info.quiet, "text")

    /** Un miembro de grupos míos que no es contacto: su clave (solo para comprobar sus sellos) y en cuáles está. Lo da la app con las de los contactos. */
    class Miembro(val clave: ByteArray, val grupos: Set<String>)
    @Volatile var miembros: Map<String, Miembro> = emptyMap()
    @Volatile private var leidas = false
    @Volatile private var cuenta = 0 // sube al borrar la cuenta: lo que se estaba leyendo era de la anterior
    @Volatile private var dadas = false // F-155: las claves ya las dio la app: lo guardado solo pone los miembros
    /** ¿Se sabe todo ya (lo dio la app o se leyó)? Si no, no se guarda encima de lo guardado. */
    fun sabidas(): Boolean = leidas
    /** Las que da la app (mio = null: no cambian; aún no leyó sus grupos). */
    @Synchronized fun pon(c: Map<String, ByteArray>, mio: Map<String, Miembro>?) { claves.putAll(c); claves.keys.retainAll(c.keys); dadas = true; if (mio != null) { miembros = mio; leidas = true } }
    /** En un proceso nuevo, las guardadas, ANTES de mirar lo primero que llega: sin ellas, lo de un contacto parecería de alguien sin clave. */
    // F-154: se lee FUERA del cerrojo. PORQUÉ: leer pide el de NetBgHome, y NetBgHome llama aquí con el suyo puesto: el servicio y el hilo
    // principal se esperaban para siempre y la app no pasaba de la pantalla de carga. Dos a la vez leen los dos, y ninguno vuelve sin tenerlas
    fun asegura(lee: () -> String?) {
        if (leidas) return
        val c = cuenta
        val t = lee() // si no se puede leer ahora, lanza: se vuelve a intentar con lo siguiente
        synchronized(this) { if (!leidas && c == cuenta) aplica(t) } // lo que dio la app mientras tanto (pon) manda
    }
    private fun aplica(t: String?) {
        if (t != null) { if (!dadas && claves.isEmpty()) { SelloMarcas.desde.putAll(NetBgSaved.desdeFrom(t)); OutboxChallenge.nuevos.addAll(NetBgSaved.retosFrom(t)); claves.putAll(NetBgSaved.ackFrom(t)) }; if (miembros.isEmpty()) miembros = NetBgSaved.miembrosFrom(t) }
        leidas = true
    }
    /** La clave con quien llama: la de un contacto o, si no lo es, la de alguien de un grupo mío (la marca de su llamada va con ella). */
    fun claveDe(from: String): ByteArray? = from.lowercase().let { claves[it] ?: miembros[it]?.clave }
    private val GCALL = Regex("^gcs[0-9a-f]{12}$") // la señal de una llamada de grupo (group_call.js)

    // Lo del grupo, con sus dos sellos (el segundo ata el grupo y la marca de llamada)
    private fun deMiembro(info: BgInbox.Info, json: String, me: String): Boolean {
        val m = miembros[info.from] ?: return false
        if (!(if (info.group.isEmpty()) GCALL.matches(info.msgId) else info.group in m.grupos)) return false
        return try { JSONObject(json).optString("s2").isNotEmpty() && BgInbox.sealCheck(json, me) { NetBg.ackMac(m.clave, it) } == true } catch (e: Exception) { false }
    }

    /**
     * Lo que trae el NEXO ID de alguien que no es un contacto con clave: ese ID lo puede inventar cualquiera. Lo del grupo de un miembro, con su
     * sello, va como lo de un contacto. Lo demás (un contacto recién agregado, un miembro con la versión anterior o nadie) se guarda y se confirma
     * igual, pero suena con el mismo freno que lo que llega sin sello, y no abre un aviso por cada ID (Info.dudoso).
     */
    fun sinClave(info: BgInbox.Info, json: String, me: String): BgInbox.Info {
        if (deMiembro(info, json, me)) return info
        val llama = info.call || info.what == "call"
        // Una llamada suelta sin clave no pasa de sealCheck: que no gaste el freno
        if (llama && me.isNotEmpty() && BgInbox.sealCheck(json, me) { null } == false) return info
        val callada = info.quiet && info.kind == BgInbox.Kind.NOTIFY_ONLY
        val suena = !llama || callada || llamadas.pasa(info.from + "|" + info.msgId) // (con quién: el mismo id con otro ID es otra)
        return BgInbox.Info(info.kind, info.from, info.msgId, info.quiet, if (suena) info.what else "text", suena && info.call, info.group, info.callEnd, info.video, info.paquete, true)
    }
    /** El chat de su aviso: el suyo si se sabe quién es; si no, el común de lo que no se sabe de quién es. */
    fun chat(info: BgInbox.Info, conocido: Boolean): String = if (info.from.isEmpty() || (info.dudoso && !conocido)) "nexo_jump" else info.from
}
