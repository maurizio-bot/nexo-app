package com.nexo.ble

import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/**
 * Recibir por Bluetooth con la app cerrada (ronda 2758, plan del dueño punto 12). Al cerrar la app el servidor GATT
 * sigue (el proceso vive por el BleService) pero no hay app que procese lo que llega. Lo que llega se clasifica aquí:
 *  - mensaje ('chat' con msgId y remitente; ronda 2763: si es de un grupo, con su id 'g'): al buzón (disco), confirmación de entrega al emisor (✓✓: ya está a salvo
 *    en este teléfono) y notificación "Mensaje nuevo" (sin texto: va cifrado; no si viene marcado q:1 = acción oculta)
 *  - confirmaciones ('ack', 'read_receipt'): al buzón
 *  - primer trozo de un texto largo o de un archivo de un NEXO ID conocido: solo notificación (el emisor lo tiene
 *    pendiente y lo manda al abrir la app: sin la app no se pueden confirmar trozos)
 *  - oferta de llamada (marca cl:1, ronda 2759): como un mensaje, pero el aviso dice "📞 Llamada entrante" (al abrir la
 *    app en menos de 60 s suena)
 *  - ronda 2760: lo que llega por Jump para este teléfono (sobre sellado 'sx', mensaje o primer trozo con destino = mi
 *    NEXO ID): notificación; F-248: si su sello dice de qué contacto es, además al buzón y «lo tengo» al puente (SobreOculto.Paso)
 *  - ronda 2764: lo que dice ir a otro NEXO ID ('dn'): nada (la conexión estaba apuntada como de otro en el emisor)
 *  - lo demás (control, trozos, rutas…): nada (al abrir la app se rehace)
 * Al abrir la app, el buzón se entrega en orden como si acabara de llegar (la app descifra y quita repetidos).
 * Sin dependencias de Android: se prueba en JVM (BgInboxTest).
 */
class BgInbox(private val file: File, private val maxBytes: Long = 3_000_000 + TrozosBt.MAX_EN_BUZON) {
    enum class Kind { MESSAGE, RECEIPT, NOTIFY_ONLY, IGNORE }
    // 3087: callEnd = id de la oferta que el que llama acaba de colgar (marca ce del sobre); vacío si no es eso
    // 3089: video = la oferta de llamada es de VIDEOllamada (marca cv:1 del sobre, o v:1 en la señal cruda)
    class Info(val kind: Kind, val from: String, val msgId: String, val quiet: Boolean, val what: String, val call: Boolean = false, val group: String = "", val callEnd: String = "", val video: Boolean = false,
        val paquete: String = "", // D-8: el texto cifrado (AvisoDescifra), para que el aviso lo diga
        val dudoso: Boolean = false, // SobreOculto.sinClave: no se puede saber si es quien dice
        val paso: SobreOculto.Paso? = null) // F-248: vino por un puente para este teléfono
    {
        /** F-248: un mensaje entero que trajo un puente ([sello]: lo que dijo sealCheck; el oculto ya lo comprobó classify). */
        fun enteroPorPuente(sello: Boolean?): Boolean = kind == Kind.NOTIFY_ONLY && paso != null && !paso.trozo && (paso.oculto || sello == true)
    }

    companion object {
        const val FILE = "nexo_bg_inbox.jsonl"
        private val NX = Regex("^nx[0-9a-z]{8}$")
        private val MSG_ID = Regex("^[A-Za-z0-9_.:-]{1,80}$") // S-B6 (23-11)
        // 3087 (punto débil de llamadas: «con la app cerrada, si el que llama cuelga, sigue sonando hasta 45 s»): la señal de colgar va
        // cifrada; el que llama pone por fuera el id de su oferta (ce, el mismo «cs…» que llevaba la oferta con cl:1)
        val CALL_ID = Regex("^cs[0-9a-f]{12}$")
        // ¿Ese «colgar» corresponde a la llamada que está sonando? (mismo remitente y, si se sabe, la misma oferta)
        fun endsRinging(ringFrom: String, ringOffer: String, from: String, offer: String): Boolean =
            ringFrom.isNotEmpty() && ringFrom == from.lowercase() && CALL_ID.matches(offer) && (ringOffer.isEmpty() || ringOffer == offer)
        private val GID = Regex("^gr[0-9a-z]{8}$")
        /** D-8: el texto cifrado (protocolo 2) de un sobre type:chat, o "" (otra cosa, o demasiado largo para un aviso). */
        fun paqueteDe(o: JSONObject): String = o.optJSONObject("payload")?.takeIf { p -> // de otro que dice ser: la app lo descarta (ble_receive.js)
            val q = p.optString("senderNexoId"); val f = o.optString("from"); q.isEmpty() || f.isEmpty() || q.trim().equals(f.trim(), true) }?.optString("text")?.takeIf { it.startsWith("E2:") && it.length <= AvisoDescifra.MAX_PACKED } ?: ""
        fun paqueteDe(p: String): String = if (!p.contains("\"E2:") || SafeJson.reject(p)) "" else try { paqueteDe(JSONObject(p)) } catch (e: Exception) { "" }
        // me: mi NEXO ID (para reconocer lo que llega por Jump); vacío = no se mira
        /**
         * Decisión del dueño 23-11 (2A, auditoría S-A1/T-D3): SELLO DE PAREJA. El mensaje trae `sl` = la firma corta de la pareja de
         * «msg|msgId|de|para» (como e2eAckTag en la app). sign(campos) = esa firma con la clave de quien dice mandarlo, o null si no la
         * tenemos. Devuelve true = el sello cuadra; false = tenemos su clave y el sello falta o no cuadra (un tercero que dice ser él:
         * ni buzón, ni aviso, ni ✓✓); null = sin clave para comprobarlo (como antes).
         * Seguridad 07-12: `sign` devuelve null SOLO si no hay clave de ese contacto; si la hay y la firma no se puede calcular, LANZA.
         * Cualquier error (firma que falla, JSON roto) = false: un sello que no se pudo comprobar no se da por bueno (antes un error
         * caía en null = «sin clave» y el mensaje entraba).
         * desde: desde cuándo ese contacto pone el segundo sello (SelloMarcas), que también tiene que valer.
         */
        fun sealCheck(json: String, me: String, desde: Long = 0L, sign: (String) -> String?): Boolean? {
            if (me.isEmpty()) return null
            return try {
                val o = JSONObject(json)
                val mid = o.optString("msgId").ifEmpty { o.optString("m") }
                val from = (o.optString("from").ifEmpty { o.optString("fr") }).lowercase()
                if (!NX.matches(from)) return null
                // F-248: el primer trozo de lo que viene por un puente lleva `so` en vez de `sl` (el contenido, `sh`, al tenerlo entero)
                if (o.optString("dt").isNotEmpty() && o.optString("so").isNotEmpty()) return java.security.MessageDigest.isEqual((sign(SobreOculto.campos(o, from, me)) ?: return null).toByteArray(Charsets.UTF_8), o.optString("so").toByteArray(Charsets.UTF_8))
                // SEG-I (22-12): sin msgId no hay sello que comprobar. Una llamada suelta (nexo_call / nexo_gcall) nunca viaja así por
                // Bluetooth (va en un mensaje sellado): no vale de nadie; lo demás, tampoco de un contacto cuya clave tenemos
                val suelta = o.optString("type").startsWith("nexo_")
                if (mid.isEmpty()) return if (suelta || sign("msg||$from|${me.lowercase()}") != null) false else null
                val exp = sign("msg|$mid|$from|${me.lowercase()}") ?: return if (suelta) false else null
                val sl = o.optString("sl")
                sl.isNotEmpty() && java.security.MessageDigest.isEqual(exp.toByteArray(Charsets.UTF_8), sl.toByteArray(Charsets.UTF_8)) && SelloMarcas.vale(o, from, me, desde, sign)
            } catch (e: Throwable) { false }
        }

        /**
         * Bloqueo (dueño 24-11, como WhatsApp): lo que manda un contacto BLOQUEADO (MutedChats.isBlocked) fuera de un grupo se ignora con
         * la app cerrada o congelada: ni buzón, ni aviso, ni llamada, ni ✓✓ (sus mensajes se le quedan en ✓). Lo de un grupo (mensaje con
         * su id de grupo o invitación a una llamada de grupo) sigue como siempre. Las confirmaciones (RECEIPT) son de lo mío: se guardan.
         * F-90: lo de un ELIMINADO, igual, y tampoco lo de un grupo si no comparte ninguno (MutedChats.ignores).
         * SEG-R 10: de un grupo mío en el que esté.
         */
        fun classify(json: String, me: String = ""): Info {
            val info = classifyRaw(json, me)
            if ((info.kind == Kind.MESSAGE || info.kind == Kind.NOTIFY_ONLY) && info.group.ifEmpty { if (gcallSuelta(json)) MutedChats.ALGUNO else "" }.let { g -> MutedChats.ignores(info.from, g) || (g.isEmpty() && MutedChats.deEntonces(info.from, info.msgId)) }) return Info(Kind.IGNORE, info.from, "", false, "")
            if (info.kind == Kind.NOTIFY_ONLY && info.from.isEmpty()) return SobreOculto.sinSello(info)
            return if ((info.kind == Kind.MESSAGE || info.kind == Kind.NOTIFY_ONLY) && !SobreOculto.claves.containsKey(info.from)) SobreOculto.sinClave(info, json, me) else info
        }

        // Una llamada de grupo suelta (por su tipo)
        private fun gcallSuelta(json: String): Boolean = json.contains("\"nexo_gcall\"") && try { JSONObject(json).optString("type") == "nexo_gcall" } catch (e: Exception) { false }

        private fun classifyRaw(json: String, me: String): Info {
            // Auditoría (ronda 2774): un JSON descomunal o muy anidado se descarta antes de analizarlo (el analizador del
            // sistema es recursivo y un paquete así podría tumbar la app).
            if (SafeJson.reject(json)) return Info(Kind.IGNORE, "", "", false, "")
            val o = try { JSONObject(json) } catch (e: Exception) { return Info(Kind.IGNORE, "", "", false, "") }
            val type = o.optString("type"); val t = o.optString("t")
            // Auditoría 23-11 (S-B6): el id del mensaje lo elige quien manda y va al registro y al buzón: solo letras, números y _ . : -
            val mid0 = o.optString("msgId").ifEmpty { o.optString("m") }
            if (mid0.isNotEmpty() && !MSG_ID.matches(mid0)) return Info(Kind.IGNORE, "", "", false, "")
            val from = (o.optString("from").ifEmpty { o.optString("fr") }).lowercase()
            val mine = me.isNotEmpty() && NX.matches(me.lowercase())
            // Ronda 2764 (informe del dueño: lo de la tablet para el S24 sonaba en el Vivo): un paquete directo dice a
            // quién va ('dn'); si no es este teléfono, nada (ni aviso, ni llamada, ni ✓✓, ni buzón)
            val dn = o.optString("dn").lowercase()
            if (mine && NX.matches(dn) && dn != me.lowercase()) return Info(Kind.IGNORE, from, "", false, "")
            // #dueño 31-10: una oferta de llamada (1-a-1, nexo_call) o una invitación de llamada de GRUPO (nexo_gcall) que
            // llega como SEÑAL CRUDA (por el buzón de relés / «toque» FCM con la pantalla apagada, no como el sobre type:chat
            // con cl:1) debe tratarse como LLAMADA (pantalla completa que enciende el teléfono), no como un aviso de mensaje.
            // Antes se perdía aquí → salía como notificación de texto. Aplica a contactos y a grupos.
            if (type == "nexo_call" && o.optString("op") == "offer" && NX.matches(from))
                return Info(Kind.NOTIFY_ONLY, from, o.optString("id").ifEmpty { o.optString("msgId") }, false, "call", true, video = o.optInt("v") == 1)
            if (type == "nexo_gcall" && o.optString("op") == "invite" && NX.matches(from))
                return Info(Kind.NOTIFY_ONLY, from, o.optString("gid").ifEmpty { o.optString("id") }, false, "call", true, group = o.optString("cg").lowercase().takeIf { GID.matches(it) } ?: "")
            if (type == "chat" && o.optString("msgId").isNotEmpty() && NX.matches(from)) {
                val to = o.optString("to").lowercase()
                // ronda 2763: mensaje de grupo directo: el id del grupo (para el nombre en el aviso)
                if (to.isEmpty()) return Info(Kind.MESSAGE, from, o.optString("msgId"), o.optInt("q") == 1, "text", o.optInt("cl") == 1,
                    o.optString("g").lowercase().takeIf { GID.matches(it) } ?: "",
                    o.optString("ce").takeIf { CALL_ID.matches(it) } ?: "", o.optInt("cv") == 1, paqueteDe(o))
                // #130 (informe del dueño 30-10): una OFERTA de llamada dirigida (to = mi NEXO ID; por net/Jump/FCM)
                // llevaba la marca cl:1 pero aquí se perdía (what="text", call=false) → salía como aviso de texto, no
                // como la pantalla de llamada entrante. Ahora se propaga la marca → incomingCall (CallStyle, pantalla
                // completa que enciende el teléfono), igual que la ruta no dirigida (abajo).
                if (mine && to == me.lowercase()) { val cl = o.optInt("cl") == 1; return Info(Kind.NOTIFY_ONLY, from, o.optString("msgId"), o.optInt("q") == 1, if (cl) "call" else "text", cl, video = o.optInt("cv") == 1, paso = SobreOculto.Paso(false, false)) }
            }
            if (mine && type == "sx" && o.optString("to").lowercase() == me.lowercase() && o.optString("msgId").isNotEmpty()) {
                // 3012 (dueño 11-11: «llega la notificación pero no hay un mensaje nuevo»; su diagnóstico: «Aviso tocado: abro el
                // chat nexo_jump»): un sobre sellado que llega por un teléfono puente no siempre trae un mensaje. Las confirmaciones
                // (✓✓, «leído») y las claves van en sobres cuyo id es uno al azar («sx…», ble_keys._sealString), y las acciones
                // ocultas llevan q:1: nada de eso avisa. Solo avisa el sobre con el id de un mensaje de verdad.
                val sid = o.optString("msgId")
                // F-248: el id es siempre uno al azar (_sxAlias), también el de un mensaje: aquí se tiraba todo, sin aviso ni «lo tengo»
                val quien = SobreOculto.deSobre(o, me)
                if (quien.isNotEmpty()) return Info(Kind.NOTIFY_ONLY, quien, sid, o.optInt("q") == 1, "text", paso = SobreOculto.Paso(true, false))
                if (sid.startsWith("sx")) return Info(Kind.IGNORE, "", "", false, "")
                return Info(Kind.NOTIFY_ONLY, "", sid, o.optInt("q") == 1, "text")
            }
            if (mine && (t == "c" || t == "f") && o.optInt("i", -1) == 0 && o.optString("dt").lowercase() == me.lowercase()) {
                // Sin un NEXO ID ni un remitente oculto no lo manda la app de nadie: nada. Oculto: su sello dice de qué contacto es
                if (mid0.isEmpty() || (!NX.matches(from) && !from.startsWith("sx:"))) return Info(Kind.IGNORE, "", "", false, "")
                val quien = if (NX.matches(from)) from else SobreOculto.quien(o, me)
                if (quien != from && quien.isNotEmpty() && o.optInt("cl") == 1 && SobreOculto.vieja(quien, mid0)) return Info(Kind.IGNORE, quien, "", false, "")
                // #130: una oferta de llamada por trozos y DIRIGIDA (dt = mi NEXO ID, por Jump) también lleva cl:1 y
                // debe ser «call» (pantalla completa), como la ruta no dirigida de abajo. Antes caía a "text".
                return Info(Kind.NOTIFY_ONLY, quien, o.optString("m"), o.optInt("q") == 1, if (t == "c") (if (o.optInt("cl") == 1) "call" else "text") else o.optString("tp").ifEmpty { "file" }, o.optInt("cl") == 1, video = o.optInt("cv") == 1, paso = if (quien.isEmpty()) null else SobreOculto.Paso(quien != from, true))
            }
            if ((type == "ack" || type == "read_receipt") && o.optString("msgId").isNotEmpty() && o.optString("to").isEmpty())
                return Info(Kind.RECEIPT, from, o.optString("msgId"), true, type)
            // esperas eternas, punto 4: varios acuses de un enlace en un paquete (la app los separa al leer el buzón)
            if (type == "acks" && NX.matches(from) && o.optString("to").isEmpty() && (o.optJSONArray("l")?.length() ?: 0) > 0)
                return Info(Kind.RECEIPT, from, "", true, type)
            if ((t == "c" || t == "f") && o.optInt("i", -1) == 0 && NX.matches(from) && o.optString("dt").isEmpty())
                return Info(Kind.NOTIFY_ONLY, from, o.optString("m"), o.optInt("q") == 1, if (t == "c") (if (o.optInt("cl") == 1) "call" else "text") else o.optString("tp").ifEmpty { "file" },
                    group = o.optString("g").lowercase().takeIf { GID.matches(it) } ?: "", video = o.optInt("cv") == 1)
            return Info(Kind.IGNORE, from, "", false, "")
        }
    }

    // F-73: el cerrojo es del ARCHIVO (como NetForApp): el servicio sin la app (BleSinApp) y la app abren cada uno el suyo sobre el mismo
    private val lock: Any get() = AtRestStore.fileLock(file)

    fun add(deviceId: String, json: String): Boolean { synchronized(lock) {
        AtRestStore.ensurePlain(file)   // diag. nx126df3f4 (como NetForApp)
        if (file.exists() && file.length() + json.length > maxBytes) return false
        // Grande 15 E2 (cond. 7 del validador, hermano de NetForApp.add): fsync antes de devolver true; si falla, false (no se da por
        // guardado lo que un corte de luz puede perder)
        return try {
            AtRestStore.appendSynced(file, (JSONObject().put("d", deviceId).put("c", json).put("ts", System.currentTimeMillis()).toString() + "\n").toByteArray(Charsets.UTF_8))
            true
        } catch (e: Throwable) { false }
    } }

    // F-37: trozos de una foto, un archivo o un texto largo de [from], por lotes y con una sola sincronización (BuzonTrozos). Su tope es
    // menor que el del buzón: un archivo nunca deja sin sitio a los mensajes.
    fun addTrozos(deviceId: String, from: String, trozos: List<String>): Boolean { synchronized(AtRestStore.fileLock(file)) {
        AtRestStore.ensurePlain(file)
        val t = System.currentTimeMillis()
        val b = trozos.joinToString("") { BuzonTrozos.linea(deviceId, from, it, t) + "\n" }.toByteArray(Charsets.UTF_8)
        if ((if (file.exists()) file.length() else 0L) + b.size > TrozosBt.MAX_EN_BUZON) return false
        return try { AtRestStore.appendSynced(file, b); true } catch (e: Throwable) { false }
    } }
    /** Los trozos de ese envío de [from] que ya están en el buzón (el proceso murió a medias). */
    fun trozosDe(msgId: String, from: String): List<String> = synchronized(AtRestStore.fileLock(file)) {
        AtRestStore.ensurePlain(file)
        if (!file.exists()) emptyList() else file.useLines { ls -> ls.filter { it.contains(msgId) }.mapNotNull { l ->
            try { JSONObject(l).takeIf { it.optString("f") == from }?.getString("c")?.takeIf { JSONObject(it).optString("m") == msgId } } catch (e: Exception) { null } }.toList() }
    }
    /** Ese envío, ya entero en disco, ¿es el que mandó [from]? (SelloMarcas.entero). Si no, se quita: ni se confirma ni se le da a la app. */
    fun integro(msgId: String, from: String, marca: String, n: Int, me: String, sign: (String) -> String?): Boolean = synchronized(AtRestStore.fileLock(file)) {
        AtRestStore.ensurePlain(file)
        val l = lineas(); val x = BuzonTrozos.intentos(l).firstOrNull { it.from == from && it.m == msgId && it.marca == marca } ?: return@synchronized false
        val bien = try { SelloMarcas.entero(x.lineas.map { JSONObject(JSONObject(l[it]).getString("c")) }, n, from, me, sign) } catch (e: Exception) { false }
        if (!bien) BuzonTrozos.quita(file, l, x.lineas.toSet())
        bien
    }
    /** ¿Hay sitio para empezar ese envío? (BuzonTrozos.cabe) */
    fun cabe(from: String, msgId: String, marca: String, suyo: Long, total: Long, ahora: Long = System.currentTimeMillis()): Boolean = synchronized(AtRestStore.fileLock(file)) {
        AtRestStore.ensurePlain(file)
        BuzonTrozos.cabe(file, if (file.exists()) file.readLines().filter { it.isNotBlank() } else emptyList(), from, msgId, marca, suyo, total, ahora)
    }

    // Lo guardado: de qué conexión, el paquete y cuándo llegó. entero = trozo de un envío que está completo aquí (F-37)
    data class Item(val deviceId: String, val json: String, val ts: Long, val entero: Boolean = false)

    // Todo lo guardado, en orden, y su marca. F-73: sigue en disco hasta que la app diga que lo guardó (guardado). Ronda 2767: con la hora a la que llegó (antes se perdía y en
    // el chat todo lo recibido con la app cerrada salía con la hora de abrirla)
    fun da(): Pair<List<Item>, Long> { synchronized(lock) {
        AtRestStore.ensurePlain(file)   // diag. nx126df3f4: cifrado por una build anterior → se descifra (o se aparta), no se borra
        val out = mutableListOf<Item>(); val l = lineas(); val (sobra, entero) = BuzonTrozos.mira(l)
        l.forEachIndexed { i, line -> if (i !in sobra) try { val o = JSONObject(line); out.add(Item(o.getString("d"), o.getString("c"), o.optLong("ts", 0L), i in entero)) } catch (e: Exception) {} }
        return Pair(out, LoDado.marca(file, l.size))
    } }
    fun vez(): Long = LoDado.vez(file)
    fun guardado(marca: Long) = synchronized(lock) { LoDado.guardado(file, marca, BuzonTrozos::sinPartir) { lineas() } }

    private fun lineas(): List<String> = if (file.exists()) file.readLines().filter { it.isNotBlank() } else emptyList()
    fun size(): Int = synchronized(lock) { AtRestStore.ensurePlain(file); lineas().size }
}
