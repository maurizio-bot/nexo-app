package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Base64
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// Escucha de internet con la app en segundo plano (o cerrada mientras el proceso vive con el servicio de Bluetooth).
// La app (net_link.js) le da: su NEXO ID, los relés, desde cuándo leer y, por contacto, el secreto de la pareja
// (kraw). Con eso calcula las etiquetas del día (igual que la app), se suscribe en los relés, se identifica (NIP-42)
// y abre solo el sobre de la pareja: si el emisor marcó "mensaje nuevo" (n = msgId) avisa con onMessage. El mensaje
// sigue cifrado de extremo a extremo; lo descifra la app al abrirse (lo recoge de los relés como siempre).
// 3264 (diagnósticos de J Manuel 21-11 17:56/18:46/21:11 y del HONOR de Austin 20-11): «no se pudo abrir otra vez (… IllegalStateException)»
// no decía nada: es el relé que CONTESTA y no acepta (WsClient «el relé no aceptó: HTTP/1.1 429 …», típico de relay.damus.io al
// reconectar tras un corte de red). Al registro va el código que contestó; el resto de fallos, su clase como antes. Pura (JVM).
internal fun failWhy(e: Throwable): String {
    val m = e.message ?: ""
    if (e is IllegalStateException) {
        val code = Regex("^el relé no aceptó: HTTP/\\d(?:\\.\\d)? (\\d{3})").find(m)?.groupValues?.get(1)
        if (code != null) return "el relé contestó $code y no aceptó"
        if (m == "conexión cerrada") return "el relé cerró al saludar"
    }
    return e.javaClass.simpleName
}

class NetBg(
    // #130b (dueño 31-10): isCall = el sobre venía marcado como oferta de llamada (cl:1). Con la app en segundo plano o
    // congelada, el que escucha (NexoBlePlugin) saca la LLAMADA a pantalla completa en vez del aviso de mensaje normal.
    // 3076 (dueño 14-11, notificaciones «sincronizadas»): group = id del grupo si el mensaje es de un GRUPO (lo lleva el sobre
    // por fuera, env.g, igual que por Bluetooth); vacío si es 1-a-1. Así el aviso cae en el grupo y no en el chat del que lo manda
    // (al tocarlo se abría el chat 1-a-1 y no había nada nuevo).
    // 3089: video = la oferta es de VIDEOllamada (cv:1 por fuera del sobre)
    private val onMessage: (nx: String, name: String, msgId: String, isCall: Boolean, group: String, video: Boolean) -> Unit,
    private val log: (String) -> Unit = {},
    // 3087: el que llama colgó (el sobre lleva ce = id de su oferta): la llamada que suena se quita al momento
    private val onCallEnd: (nx: String, offerId: String) -> Unit = { _, _ -> },
    // 3190 (dueño 17-11: «hay que poner esa notificación: hay un contacto que te quiere agregar»): llegó una solicitud de contacto a
    // MI buzón de solicitudes (descifrada y validada como en la app, de alguien que no es contacto): el que escucha pone el aviso
    // del teléfono (con su freno, ReqNotifyPolicy). La solicitud no se consume: queda guardada para la app (daForApp).
    private val onRequest: (req: Req) -> Unit = { },
    // 3192 (#87): ¿esta oferta de llamada ya es vieja? (created_at del evento en ms). Sin la app, una escucha nueva vuelve a leer lo
    // del relé desde lo último que vio la app y no debe hacer sonar ofertas de hace horas (NetBgSaved.callTooOld, el margen de la app).
    // Ni avisa ni suena; la confirmación de entrega sí sale y el evento queda para la app (lo apunta como perdida). Por defecto, nunca.
    private val staleCall: (tsMs: Long) -> Boolean = { false },
    // 3268 (fase 3, COLA 29): la bandeja de salida cambió (algo salió, se confirmó o caducó): quien escucha la guarda cifrada en reposo
    private val onOutbox: (json: String) -> Unit = { },
    // 3268: el «toque» que despierta al otro teléfono tras subir un mensaje nuevo (dirección del enviador y token del otro; como la app)
    private val wake: (url: String, token: String) -> Unit = { _, _ -> },
    // 3270 (COLA 27 sin la app): con Wi-Fi y ningún relé abierto un rato, el Wi-Fi no da internet: quien escucha se lo dice a Android
    // (reportNetworkConnectivity) para que lo compruebe y pase a datos móviles sin esperar sus ~2 min
    private val onNoInternet: () -> Unit = { },
    // 3281: los trozos de un archivo de la bandeja se guardan aparte (son grandes): json = sus eventos, o null = borrarlos (ya salió)
    private val onBlob: (id: String, json: String?) -> Unit = { _, _ -> },
) {
    @Volatile private var grpGenAt = 0L // SEG-5: último aviso genérico de grupo
    // lee (fase 1, 28-11): relés donde lee ese contacto (ya filtrado con lecturasDe; vacío = no se sabe); rep (SEG-3): escucha repartido
    // rep = le publico repartido (él escucha en el par de la etiqueta); rf = él me publica repartido (escucho sus etiquetas solo en su par)
    class Contact(val nx: String, val name: String, val kraw: ByteArray, val lee: List<String> = emptyList(), val rep: Boolean = false, val rf: Boolean = false, val gm: Boolean = false) // gm (F-84): miembro de un grupo mío que NO es contacto
    // 3190: solicitud de contacto. kind = "req" (me quieren agregar) o "acc" (aceptó una MÍA); twin = nombre de un contacto mío con otro NEXO ID (posible impostor), o ""; busca (F-165) = por una búsqueda: en el registro, sin su ID
    class Req(val from: String, val name: String, val kind: String, val twin: String = "", val busca: Boolean = false, val sellada: Boolean = false) { val quien get() = if (busca) "una búsqueda" else from }
    // 3204: lo que la política de escucha necesita saber de cada relé (en el orden de la lista): abierto, o se puede intentar ya (pasó su espera)
    class RelayView(val open: Boolean, val due: Boolean)
    // listen = los que se escuchan (abiertos o recién abiertos), park = los que se sueltan (con datos, de los 2 escuchados en adelante)
    class ListenPlan(val listen: List<Int>, val park: List<Int>)

    companion object {
        /** Concierto (nativo, propuesta A): quien atiende la marca `cs` de «te busco» que llega por internet (ConciertoNative). */
        @Volatile var ccHook: ((String, String) -> Unit)? = null
        private val CS_RE = Regex("^gr[0-9a-z]{8}\\.\\d{1,15}\\.[A-Za-z0-9+/]{16}$")
        /** Fase 1b (29-11): dónde digo que leo: con datos móviles, solo los que escucho de verdad; con Wi-Fi (o sin saber cuáles), todos. */
        fun myReadsOf(cell: Boolean, all: List<String>, listening: List<String>): List<String> =
            if (cell && listening.isNotEmpty()) listening.filter { it in all }.take(RelayPolicy.LECTURAS_MAX) else all
        /** Fase 1b (29-11): los paquetes de un sobre abierto: el propio sobre o, si viene juntado (`pp`), cada uno ({p, n, …}); 40 como mucho. */
        const val JOIN_MAX = 40
        fun partsOf(o: JSONObject): List<JSONObject> {
            val pp = o.optJSONArray("pp") ?: return listOf(o)
            val out = ArrayList<JSONObject>()
            for (i in 0 until minOf(pp.length(), JOIN_MAX)) pp.optJSONObject(i)?.let { if (it.optString("p").isNotEmpty()) out.add(it) }
            return out
        }
        const val FOR_APP_MAX = 500                    // 3033: eventos guardados para la app como mucho
        const val FOR_APP_MAX_CHARS = 4_000_000L       // y como mucho ~4 MB (lo más viejo sale primero)
        const val KIND = 1059
        const val MAX_CONTENT = 60000                  // 3268: tope de un evento en los relés habituales (como MAX_CONTENT de la app)
        const val TTL_MSG_S = 7 * 86400L               // caducidad de un mensaje en el buzón de los relés (TTL_MSG de la app)
        // 3270 (COLA 27 sin la app; como noNetStep de la app, net_link_shared.js): con Wi-Fi y sin ningún relé abierto desde `since`,
        // ¿toca avisar al teléfono? A los 12 s y luego como mucho una vez por minuto. since = 0: hay relé abierto o no es Wi-Fi.
        const val NO_NET_AFTER_MS = 12_000L
        const val NO_NET_EVERY_MS = 60_000L
        fun noNetDue(since: Long, saidAt: Long, now: Long): Boolean =
            since > 0 && now - since >= NO_NET_AFTER_MS && (saidAt == 0L || now - saidAt >= NO_NET_EVERY_MS)
        // 3234: ¿contesta este saludo? Solo uno reciente (como UP_MS de la app: uno viejo no dice que esté en línea), que no sea ya una
        // respuesta (r:1: si no, dos teléfonos dormidos se saludarían sin fin) y como mucho uno cada 20 s por contacto (como la app).
        const val HELLO_FRESH_MS = 150_000L
        const val HELLO_GAP_MS = 20_000L
        fun helloReplyDue(now: Long, t: Long, lastReplyAt: Long, isReply: Boolean): Boolean =
            !isReply && t > 0 && now - t < HELLO_FRESH_MS && now - lastReplyAt >= HELLO_GAP_MS
        internal const val SUB = "nexobg"
        // 3204/fase 1 (28-11, contrato B.5.5): también con datos móviles se escuchan todos los relés, los mismos que la app (con solo 2, lo
        // que un contacto dejaba en otro no llegaba con la app oculta: S23 27-11 21:53). listenPlan queda (con n) por si una medida de datos
        // pide bajar repetidos sin cerrar caminos: a un relé soltado se le pide desde que se soltó (gapSince).
        const val CELL_READ_RELAYS = 99
        const val TTL_MSG_MS = 7 * 86_400_000L // caducidad de un mensaje en los relés (TTL_MSG de la app): más atrás no hay nada que pedir
        // ¿Con datos móviles tras este aviso del tipo de red (NetChange.typeOf)? Celular sin Wi-Fi ni cable: sí. Wi-Fi, cable, VPN sola u
        // otra: no (como siempre). Sin red o sin saberlo: lo que había (un túnel sin cobertura no vuelve a abrir todos los relés).
        fun cellAfter(prev: Boolean, type: String): Boolean = when (type) { "cell" -> true; "", "none" -> prev; else -> false }
        // Qué relés escuchar, en el orden de la lista. Sin datos: todos los abiertos y los que se pueden intentar ya. Con datos: los n
        // primeros sanos: abiertos, o que se pueden intentar ya y abren (tryOpen conecta de verdad: si falla, cuenta como caído y se pasa
        // al siguiente); el que espera su reintento se salta. Del n-ésimo escuchado en adelante, todos se sueltan (sin intentar abrirlos).
        // Si vuelve uno de los primeros, el que lo reemplazaba se suelta en la misma vuelta.
        fun listenPlan(cell: Boolean, rs: List<RelayView>, tryOpen: (Int) -> Boolean, n: Int = CELL_READ_RELAYS): ListenPlan {
            val listen = ArrayList<Int>(); val park = ArrayList<Int>()
            for ((i, r) in rs.withIndex()) {
                if (cell && listen.size >= n) { park.add(i); continue }
                if (r.open || (r.due && tryOpen(i))) listen.add(i)
            }
            return ListenPlan(listen, park)
        }
        // Desde cuándo pedir a un relé (ms): el `since` común, o su marca si quedó algo por pedirle (F-25: también con datos, que desde la
        // fase 1 escucha los mismos relés), no más atrás que lo que dura un mensaje en el relé.
        fun subSince(since: Long, gapSince: Long, now: Long): Long =
            if (gapSince < 0) since else minOf(since, maxOf(gapSince, now - TTL_MSG_MS))
        // Auditoría 23-11 (S-A2): el `since` (desde cuándo pedir a los relés) avanzaba con el `created_at` de CUALQUIER evento antes de
        // abrirlo: uno fechado en el futuro (lo publica cualquiera con mi etiqueta del día) dejaba sorda la escucha sin la app hasta
        // reiniciar el proceso. Ahora solo avanza con un sobre que abrió bien y nunca más allá de ahora.
        fun advanceSince(cur: Long, ts: Long, now: Long): Long = if (ts > cur) minOf(ts, now) else cur
        // Nombre corto del relé para el registro (como _relayHost de la app)
        fun host(url: String): String = url.replace(Regex("^wss?://"), "").replace(Regex("/.*$"), "")
        private val GID = Regex("^gr[0-9a-z]{8}$")
        const val GRP_GEN_MS = 120_000L   // SEG-5: aviso genérico de un sobre de grupo sin firma de su etiqueta, como mucho cada 2 min
        const val GRP_GEN_NAME = "Nexbeat"
        // 3076: id del grupo del mensaje que va dentro del sobre (p = sobre type:'chat' con g), o "" (1-a-1, o no se entiende)
        fun groupOf(p: String): String {
            if (p.isEmpty() || p[0] != '{' || SafeJson.reject(p)) return ""
            return try { JSONObject(p).optString("g").lowercase().takeIf { GID.matches(it) } ?: "" } catch (e: Exception) { "" }
        }
        fun day(offsetDays: Int, now: Long = System.currentTimeMillis()): String {
            val f = SimpleDateFormat("yyyy-MM-dd", Locale.US); f.timeZone = TimeZone.getTimeZone("UTC")
            return f.format(Date(now + offsetDays * 86400000L))
        }
        // Clave de la etiqueta de lo que va para `to` en el día `day` (igual que NetLink._tag)
        fun tagKey(kraw: ByteArray, to: String, day: String): ByteArray {
            val mac = Mac.getInstance("HmacSHA256"); mac.init(SecretKeySpec(kraw, "HmacSHA256"))
            val h = java.math.BigInteger(1, mac.doFinal("tag|$to|$day".toByteArray()))
            return Secp256k1.b32(h.mod(Secp256k1.N.subtract(java.math.BigInteger.ONE)).add(java.math.BigInteger.ONE))
        }
        // Sobre de la pareja: base64(iv[12] + AES-GCM), datos asociados "NEXO-NET|de|para"
        fun open(kraw: ByteArray, from: String, me: String, b64: String): JSONObject? = try {
            val raw = Base64.getDecoder().decode(b64)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, SecretKeySpec(kraw, "AES"), GCMParameterSpec(128, raw, 0, 12))
            c.updateAAD("NEXO-NET|$from|$me".toByteArray())
            val s = String(c.doFinal(raw, 12, raw.size - 12), Charsets.UTF_8)
            if (SafeJson.reject(s)) null else JSONObject(s) // ni un contacto puede tumbar la app con un sobre muy anidado
        } catch (e: Exception) { null }
        // 3190: mi buzón de solicitudes de contacto (alta por ID, ronda 2779), igual que _reqScalar/_reqAesKey de net_link_shared.js: se
        // deriva SOLO de mi NEXO ID y el día (no hace falta guardar ningún secreto nuevo). Clave de la etiqueta del día (p del evento)
        fun reqKey(me: String, day: String): ByteArray {
            val h = java.math.BigInteger(1, Secp256k1.sha256("NEXO-REQ-v1|${me.trim().lowercase()}|$day".toByteArray(Charsets.UTF_8)))
            return Secp256k1.b32(h.mod(Secp256k1.N.subtract(java.math.BigInteger.ONE)).add(java.math.BigInteger.ONE))
        }
        // Clave AES del contenido de lo que llega a ese buzón
        fun reqAesKey(me: String): ByteArray = Secp256k1.sha256("NEXO-REQ-ENC-v1|${me.trim().lowercase()}".toByteArray(Charsets.UTF_8))
        private val NXID = Regex("^nx[0-9a-z]{8}$")
        private val REQ_PK = Regex("^[A-Za-z0-9+/=]{80,100}$")
        // Abre una solicitud como NetLink._onReq: base64(iv[12] + AES-GCM, sin datos asociados) con la clave de MI ID. null si no se
        // descifra o no vale (tipo req/acc, remitente nx + 8, que no sea yo, clave pública); el nombre, saneado como en la app.
        fun openReq(me: String, b64: String): Req? = try {
            val raw = Base64.getDecoder().decode(b64)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, SecretKeySpec(reqAesKey(me), "AES"), GCMParameterSpec(128, raw, 0, 12))
            val s = String(c.doFinal(raw, 12, raw.size - 12), Charsets.UTF_8)
            val o = if (SafeJson.reject(s)) null else JSONObject(s)
            val t = o?.optString("t") ?: ""
            val from = (o?.optString("from") ?: "").lowercase().trim()
            if (o == null || (t != "req" && t != "acc") || !NXID.matches(from) || from == me.trim().lowercase() || !REQ_PK.matches(o.optString("pk"))) null
            else Req(from, o.optString("name").replace(Regex("[<>]"), "").take(40), t)
        } catch (e: Exception) { null }
        // Sella como la app (NetLink.send): base64(iv[12] + AES-GCM), datos asociados "NEXO-NET|de|para"
        fun seal(kraw: ByteArray, from: String, to: String, plain: String): String {
            val iv = ByteArray(12); java.security.SecureRandom().nextBytes(iv)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(kraw, "AES"), GCMParameterSpec(128, iv))
            c.updateAAD("NEXO-NET|$from|$to".toByteArray())
            val ct = c.doFinal(plain.toByteArray(Charsets.UTF_8))
            val all = ByteArray(iv.size + ct.size); System.arraycopy(iv, 0, all, 0, iv.size); System.arraycopy(ct, 0, all, iv.size, ct.size)
            return Base64.getEncoder().encodeToString(all)
        }
        // MAC corto (base64 de 12 bytes) de una confirmación, igual que e2eAckTag en la app (y ackTag en el plugin para
        // el ✓✓ del modo cerrado por Bluetooth): HMAC-SHA256 de "nexo-ack|<campos>" con la clave de la pareja.
        fun ackMac(key: ByteArray, fields: String): String {
            val mac = Mac.getInstance("HmacSHA256"); mac.init(SecretKeySpec(key, "HmacSHA256"))
            return Base64.getEncoder().encodeToString(mac.doFinal("nexo-ack|$fields".toByteArray(Charsets.UTF_8)).copyOf(12))
        }
        // Clave privada efímera válida para firmar un evento Nostr (como schnorr.utils.randomSecretKey en la app)
        fun randomSk(): ByteArray {
            val b = ByteArray(32); java.security.SecureRandom().nextBytes(b)
            return Secp256k1.b32(java.math.BigInteger(1, b).mod(Secp256k1.N.subtract(java.math.BigInteger.ONE)).add(java.math.BigInteger.ONE))
        }
        // Cadena JSON como la escribe JSON.stringify (org.json escapa "/" y el id del evento no coincidiría)
        fun q(s: String): String {
            val b = StringBuilder(s.length + 2); b.append('"')
            for (ch in s) when (ch) {
                '"' -> b.append("\\\""); '\\' -> b.append("\\\\")
                '\b' -> b.append("\\b"); '\u000C' -> b.append("\\f"); '\n' -> b.append("\\n"); '\r' -> b.append("\\r"); '\t' -> b.append("\\t")
                else -> if (ch < ' ') b.append(String.format("\\u%04x", ch.code)) else b.append(ch)
            }
            return b.append('"').toString()
        }
        // Auditoría 23-11 (S-D5): un trozo de la bandeja (lo firmó la app y se guardó en disco) se comprueba antes de subirlo: tipo
        // 1064 (BLOB_KIND), id = SHA-256 del evento serializado y el mismo id que la bandeja espera. Uno tocado no sale.
        fun blobChunkOk(ev: String, expectId: String): Boolean = try {
            val o = JSONObject(ev)
            val id = o.getString("id"); val pub = o.getString("pubkey")
            val tags = o.getJSONArray("tags")
            val tl = (0 until tags.length()).map { i -> val t = tags.getJSONArray(i); (0 until t.length()).map { t.getString(it) } }
            val tagsJson = tl.joinToString(",", "[", "]") { t -> t.joinToString(",", "[", "]") { q(it) } }
            val ser = "[0," + q(pub) + "," + o.getLong("created_at") + "," + o.getInt("kind") + "," + tagsJson + "," + q(o.getString("content")) + "]"
            o.getInt("kind") == NetOutbox.CHUNK_KIND && Regex("^[0-9a-f]{64}$").matches(id) && Regex("^[0-9a-f]{64}$").matches(pub) &&
                id == expectId && Secp256k1.hex(Secp256k1.sha256(ser.toByteArray(Charsets.UTF_8))) == id
        } catch (e: Exception) { false }
        // Evento Nostr firmado (NIP-01); el id es el sha256 de [0,pubkey,created_at,kind,tags,content] como lo escribe JSON.stringify
        fun event(sk: ByteArray, kind: Int, tags: List<List<String>>, content: String, createdAt: Long = System.currentTimeMillis() / 1000): JSONObject {
            val par = Secp256k1.Par(sk); val pub = Secp256k1.hex(par.pub)
            val tagsJson = tags.joinToString(",", "[", "]") { t -> t.joinToString(",", "[", "]") { q(it) } }
            val ser = "[0,${q(pub)},$createdAt,$kind,$tagsJson,${q(content)}]"
            val id = Secp256k1.sha256(ser.toByteArray(Charsets.UTF_8))
            val ev = JSONObject()
            ev.put("id", Secp256k1.hex(id)); ev.put("pubkey", pub); ev.put("created_at", createdAt); ev.put("kind", kind)
            ev.put("tags", JSONArray(tags.map { JSONArray(it) })); ev.put("content", content)
            ev.put("sig", Secp256k1.hex(Secp256k1.sign(id, par)))
            return ev
        }
    }

    @Volatile private var me = ""
    @Volatile private var torWaitLogAt = 0L // 13A: «espero a Tor» al registro como mucho una vez por minuto
    @Volatile private var contacts: List<Contact> = emptyList()
    @Volatile private var since = 0L; @Volatile private var sincePiso = 0L; @Volatile private var vistosApp: Set<String> = emptySet() // lo de antes, y estos sobres (NetBgSaved.VIS), ya los vio la app
    // 3190: para el aviso de una solicitud: todos mis contactos (NEXO ID → nombre; también los que no van por internet), los IDs a
    // los que YO mandé una solicitud (su «acc» es «aceptó tu solicitud») y desde cuándo la app ya no escucha su buzón (lo de antes
    // lo recibió ella con la app a la vista: sin aviso doble)
    @Volatile private var known: Map<String, String> = emptyMap()
    @Volatile private var reqOut: Set<String> = emptySet()
    @Volatile private var reqSince = 0L
    private val relays = LinkedHashMap<String, NetBgRele>()
    private var tags = HashMap<String, Contact>()   // pub de la etiqueta → contacto
    private var reqTags = HashSet<String>()         // 3190: pub de las etiquetas de MI buzón de solicitudes (hoy y ayer)
    private var gtags: Map<String, NetBgGrp.Tag> = emptyMap() // 07-12: pub de las etiquetas de los sobres de mis grupos → grupo y quién (NetBgGrp)
    private var tagKeys = ArrayList<ByteArray>()
    private var tagSkByPub: Map<String, ByteArray> = emptyMap() // SEG-3 (07-12): la clave de cada etiqueta (AUTH solo con las de ese relé)
    private var tagDay = ""; private var tagsAyer: Set<String> = emptySet(); private var tagsManana: Set<String> = emptySet(); private var reqViejas: Set<String> = emptySet() // F-152, F-176
    @Volatile var running = false; private set
    @Volatile var desde = 0L; private set // F-150: desde cuándo escucha (0 = parada)
    private var thread: Thread? = null
    // 3204: vuelta del bucle en marcha (un bucle viejo, aún atascado conectando tras stop/start, se retira solo: nunca dos decidiendo)
    @Volatile private var gen = 0
    // 3204: ¿con datos móviles? Lo dice quien escucha la red del teléfono (NetBgHome, ConnectivityManager) con setNet. Sin aviso (pruebas,
    // o sin poder escuchar la red), como siempre: todos los relés.
    @Volatile private var cell = false
    @Volatile private var netType = ""               // 3270: "wifi", "cell", "none"… (lo último que dijo el teléfono)
    private var noNetSince = 0L                      // solo el hilo del bucle
    private var noNetSaidAt = 0L
    private var modeKey = "" // lo último anotado en el registro sobre el modo (solo el hilo del bucle)
    private val seen = LinkedHashSet<String>()
    private val helloAt = HashMap<String, Long>()   // 3234: cuándo contesté el último saludo de cada contacto
    // 06-12 (auditoría, hallazgo 8): cuándo oí por última vez a cada contacto (cualquier sobre suyo que abrió bien, saludos incluidos).
    // Con la app oculta los saludos los contesta este nativo y no pasan a la app: al volver, su «en línea» se calculaba con un dato
    // viejo (todos «fuera de internet» un momento). La app lo recoge con netBgDrain (rx) y lo usa como su última recepción.
    private val rxAt = HashMap<String, Long>()
    fun rxForApp(): Map<String, Long> = synchronized(rxAt) { HashMap(rxAt) }
    // 3033 (dueño 12-11: «si me llega un mensaje ya debe quedarse en el chat, no cargarse cuando abro el chat»): lo que se
    // recibió y se avisó en segundo plano se GUARDA aquí (el evento del relé tal cual, cifrado) y la app lo recoge al volver
    // (daForApp → netBgDrain) en vez de esperar a reconectar con los relés y pedirlo otra vez (tardaba 17 s o más).
    private val forApp = ArrayList<String>()
    private var forAppChars = 0L
    // 3336: los trozos de archivo van a disco (NetChunkSpool) y se confirman; la app los recoge aquí con lo demás (primero los trozos)
    @Volatile var spool: NetChunkSpool? = null; /** F-36: un archivo grande avanza (seguir despierto un rato, con tope) */ @Volatile var onBigStep: () -> Unit = {}
    // 03-12: y lo demás (mensajes con su ✓✓ ya dada) también a DISCO (NetForApp): si el proceso muere, no se pierde
    @Volatile var keep: NetForApp? = null; private val acuse = NetAckGate() // F-65: ✓✓ solo con lo completo en disco
    fun daForApp(): NetForApp.Tanda { // F-73: dárselo no lo borra del disco; lo borra guardadoForApp, cuando la app lo guardó
        val (t, k) = synchronized(acuse) { acuse.olvida(); Pair(try { spool?.da() } catch (e: Throwable) { null } ?: Pair(emptyList<String>(), 0L), try { keep?.da() } catch (e: Throwable) { null }) } // F-65: a la vez que se deja de contar
        if (t.first.isNotEmpty()) log("Internet en segundo plano: ${t.first.size} trozo(s) de archivo guardados sin la app pasan a ella")
        return NetForApp.Tanda(t.first + (k?.evs ?: emptyList()) + synchronized(forApp) { val l = ArrayList(forApp); forApp.clear(); forAppChars = 0; l }, k?.red ?: 0L, t.second)
    }
    fun guardadoForApp(red: Long, trozos: Long, quedan: Set<String> = emptySet()) { try { spool?.guardado(trozos, quedan); keep?.guardado(red, quedan) } catch (e: Throwable) { } }
    // 3205: los relés soltados con datos a los que aún no se les pidió lo suyo (url → desde cuándo, ms) pasan a la app al volver ella
    // (netBgDrain): stop() los guarda aquí antes de olvidarlos, y los que sigan pendientes al recoger (si recoge antes de parar) también.
    private val gapsForApp = HashMap<String, Long>(); internal val oido = NetBgOido(); internal val escucha = NetBgEscucha(); internal fun faltan(): Map<String, String> = synchronized(lock) { relays.values.associate { it.url to it.porQueNo() }.filterValues { it.isNotEmpty() } }; internal val salida = NetBgSalida(); internal fun publicaDeLaApp(nx: String, ev: JSONObject, fin: (Boolean) -> Unit) = if (!running || contacts.none { it.nx == nx } || MutedChats.isBlocked(nx)) fin(false) else salida.publica(ev, { publishEvent(it, nx) }, fin); private fun mira() = escucha.mira { synchronized(lock) { if (running) relays.values.filter { it.oyeTodo() }.map { it.url } else emptyList() } }; internal fun oidoForApp() = synchronized(lock) { oido.entrega(if (running) relays.values else emptyList(), since) } // F-215; quien tiene el reloj atrasado:
    internal val atraso = NetBgAtraso(); private fun deQuien(p: String): String? = synchronized(lock) { tags[p]?.nx ?: gtags[p]?.from }?.lowercase()
    private fun atrasado(de: NetBgRele?, nx: String, ts: Long) { val q = atraso.oye(de ?: return, nx.lowercase(), ts, System.currentTimeMillis(), KIND) ?: return; synchronized(lock) { relays.values.toList() }.forEach { r -> r.pedidasSi { deQuien(it) == nx.lowercase() }.let { l -> if (l.isNotEmpty() && r.ws?.open == true) r.ws?.send(q(l)) } }; log("Internet en segundo plano: ${nx} tiene el reloj atrasado: se pide lo suyo desde lo último que se le oyó") }
    fun drainGapsForApp(): Map<String, Long> {
        val out = HashMap<String, Long>()
        synchronized(lock) {
            out.putAll(gapsForApp); gapsForApp.clear()
            if (!relevo) /* F-197: aún escucha él; al parar los guarda */ relays.values.forEach { if (it.gapSince >= 0) out[it.url] = minOf(out[it.url] ?: Long.MAX_VALUE, it.gapSince) }
        }
        return out
    }
    // Fase 1: las pausas que tiene este nativo (para que la app no le mande nada al relé que limitó con ella oculta)
    fun pausesForApp(): Map<String, RelayPolicy.Pause> = synchronized(lock) {
        val m = HashMap<String, RelayPolicy.Pause>(); relays.values.forEach { r -> r.pause?.let { m[r.url] = it } }
        RelayPolicy.merge(m, null, System.currentTimeMillis())
    }
    // 10-12 ((b)8, diag. 3264 «noting too much» al 1.er sobre al volver): mi cuenta del último minuto y mi tope por relé, para la app (netBgDrain)
    fun sentForApp(): Map<String, List<Long>> = synchronized(lock) { val now = System.currentTimeMillis(); relays.values.associate { r -> r.url to synchronized(r.sentT) { r.sentT.filter { now - it < 60_000L } } }.filterValues { it.isNotEmpty() } }
    fun cupoForApp(): Map<String, RelayPolicy.Cupo> = synchronized(lock) { relays.values.mapNotNull { r -> r.cupo?.let { r.url to it } }.toMap() }
    // Fase 1: los relés donde escucho (todos los de la lista: los mismos que la app); van en mi saludo cifrado (lr)
    // Fase 1b (29-11, contrato G.2 / A.7 «una sola lista»): con datos móviles este nativo escucha solo 2 relés (listenPlan) pero anunciaba
    // TODOS los de la lista; la app anuncia solo donde escucha. Dos listas distintas = el otro publicaba donde nadie leía. Ahora anuncia
    // lo que de verdad escucha (como la app).
    fun myReads(): List<String> = leeVigia.reads(myReadsOf(cell, allRelays(), listening), synchronized(lock) { relays.values.filter { it.ws?.open == true }.map { it.url }.toSet() }, System.currentTimeMillis()) // SEG-3: sin los caídos > 30 s
    /** Todos los relés de mi lista, se escuchen ahora o no (el puente acepta abrir sesión con cualquiera de ellos). */
    fun allRelays(): List<String> = synchronized(lock) { relays.keys.toList().take(RelayPolicy.LECTURAS_MAX) }
    @Volatile private var listening: List<String> = emptyList(); private val leeVigia = RelayPolicy.LeeVigia()
    // Fase 1: dónde lee un contacto (null = no lo sé), solo con relés que conozco
    private fun readsOf(nx: String): List<String>? {
        val p = synchronized(peerReads) { peerReads[nx] } ?: return null
        return RelayPolicy.readsOf(p.first, p.second, synchronized(lock) { relays.keys.toList() }, System.currentTimeMillis())
    }
    // Fase 1: las conexiones a las que va un sobre (para nx, solo las suyas si sé dónde lee; sin nx, las mías que publican), con la
    // MISMA política que la app (RelayPolicy.targets): nunca a un relé en pausa
    private fun targetsFor(nx: String?, baja: Boolean = false, tag: String? = null): List<WsClient> = targetRelays(nx, baja, tag).mapNotNull { it.ws }
    // 02-12 (damus «you are noting too much»): además, solo los relés con sitio este minuto (tope por relé; el saludo, la mitad)
    private fun targetRelays(nx: String?, baja: Boolean, tag: String? = null): List<NetBgRele> {
        val now = System.currentTimeMillis()
        val list = synchronized(lock) { relays.values.toList() }
        var lee = if (nx != null) readsOf(nx) else null // SEG-3 (abajo): si escucha repartido, solo los de su lista del par de la etiqueta
        if (nx != null && tag != null && lee != null && contacts.firstOrNull { it.nx == nx }?.rep == true) lee = RelayPolicy.destinosReparto(tag, repU, lee)
        val t = RelayPolicy.targets(list.map { RelayPolicy.View(it.url, it.ws?.open == true, it.pause?.hasta ?: 0L, it.lo) }, lee, now)
        if (t.publicar.isEmpty() && t.motivo != "sin_reles") routeNote(nx ?: "", t.motivo, now)
        val byUrl = list.associateBy { it.url }
        val open = t.publicar.mapNotNull { byUrl[it] }.filter { it.ws?.open == true }
        // 06-12 (cupo con prioridades, como la app): todo lo de este nativo (mensaje, ✓✓, saludo, acuse de bloque) es «alta»: todo el tope
        val libres = open.filter { RelayPolicy.cabePrio(lastMin(it.sentT, now), RelayPolicy.cupoRele(it.cupo, host(it.url), now), "alta") }
        if (open.isNotEmpty() && libres.isEmpty()) routeNote(nx ?: "", "llenos", now)
        return libres
    }
    private fun lastMin(q: ArrayDeque<Long>, now: Long): Int = synchronized(q) { while (q.isNotEmpty() && now - q.first() > 60_000L) q.removeFirst(); q.size }
    private val routeSaid = HashMap<String, Long>()
    private fun routeNote(nx: String, motivo: String, now: Long) {
        val k = "$nx|$motivo"
        synchronized(routeSaid) { if (now - (routeSaid[k] ?: 0L) < 60_000L) return; routeSaid[k] = now }
        log("[RUTA] Internet en segundo plano" + (if (nx.isNotEmpty()) " a $nx" else "") + ": " + when (motivo) {
            "en_pausa" -> "sus relés están en pausa (limitaron): espero sin mandar nada"
            "llenos" -> "sus relés ya recibieron su tope de este minuto: espero sin mandar nada"
            "ninguno_suyo" -> "ninguno de los relés que lee está abierto: espero sin mandar (un ✓ en otro relé mentiría)"
            else -> "sin relé libre: espero"
        })
    }
    // true = en disco (03-12: antes de la ✓✓). F-65: lleno o sin poder escribir → en memoria y false: no se confirma ni saca lo confirmado
    private fun keepForApp(ev: String): Boolean {
        val k = keep; try { if (k == null || k.lleno(ev) || !k.add(ev)) { keepInRam(ev); if (k != null) RxTurno.falla(); return k == null } else return true } finally { escucha.guardo() }
    }
    private fun keepInRam(ev: String) = synchronized(forApp) {
        oido.pierde(ev); forApp.add(ev); forAppChars += ev.length
        while (forApp.size > FOR_APP_MAX || forAppChars > FOR_APP_MAX_CHARS) { forAppChars -= forApp.removeAt(0).length }
    }
    private val lock = Object()
    // Auditoría C1 / #87: por contacto, la clave para FIRMAR la confirmación de entrega (✓✓) que mandamos con la app
    // cerrada (la misma que ackKeys del plugin para el modo Bluetooth). La pone la app; vacío = se manda sin firma (un
    // contacto antiguo la ignora, igual que hoy).
    @Volatile private var ackKeys: Map<String, ByteArray> = emptyMap()

    // Fase 1 (28-11): dónde lee cada contacto (nx → (relés, desde cuándo lo sé)): lo da la app al configurar y se pone al día con sus saludos
    private val peerReads = HashMap<String, Pair<List<String>, Long>>()
    @Volatile var repU: List<String> = emptyList(); private set // SEG-3: la lista común de relés públicos con la que se reparten las etiquetas
    @Volatile var repHist: List<List<String>> = emptyList(); private set // SEG-3 (07-12): las listas que anuncié en las últimas 24 h (la app)
    fun conocido(nx: String): Boolean = nx == me || known.containsKey(nx) || contacts.any { !it.gm && it.nx == nx } // ¿ya lo tengo, o soy yo? (en minúsculas) F-165
    fun configure(me: String, relayUrls: List<String>, since: Long, list: List<Contact>, known: Map<String, String> = emptyMap(), reqOut: Set<String> = emptySet(), reqSince: Long = 0L,
                  lo: List<String> = emptyList(), cool: Map<String, RelayPolicy.Pause> = emptyMap(), gtags: Map<String, NetBgGrp.Tag> = emptyMap(), ru: List<String> = emptyList(),
                  rh: List<List<String>> = emptyList(), sb: Map<String, Long> = emptyMap(), vis: Set<String> = emptySet(), una: List<String> = emptyList(), mg: Long = 0L, entera: Boolean = true, at: Long = System.currentTimeMillis(), co: Map<String, Long> = emptyMap()) {
        synchronized(lock) {
            this.repU = ru; this.repHist = rh
            // 3204: otra cuenta: lo pendiente de pedir a los relés soltados era de la anterior
            if (me.lowercase() != this.me) { relays.values.forEach { it.olvida(); it.descansa.tira() }; gapsForApp.clear(); sincePiso = 0L; oido.otraCuenta(); atraso.otraCuenta() }
            val nueva = oido.config(running, mg, entera, gtags.isNotEmpty(), at); val ya = HashSet(relays.keys); if (nueva) { relays.values.forEach { if (!running) it.olvida(); it.empieza() }; oido.tomaPerdidos().let { p -> synchronized(seen) { seen.removeAll(p) } } } else if (!contacts.map { it.nx }.containsAll(list.map { it.nx })) relays.values.forEach { it.toca() } // F-215: parada, las marcas de la app sustituyen a lo de configuraciones anteriores
            this.me = me.lowercase(); this.contacts = list
            this.known = known; this.reqOut = reqOut; this.reqSince = reqSince; this.gtags = gtags
            if (since > this.since) this.since = since
            sincePiso = maxOf(sincePiso, since); vistosApp = vis
            // 3204: en el ORDEN que manda la app (con datos se escuchan los primeros sanos de la lista): se rehace el mapa en ese orden,
            // con los mismos relés (conexión, esperas y lo pendiente); los que ya no están se cierran
            val old = LinkedHashMap(relays); relays.clear()
            // S-D5: el nativo solo habla con relés wss:// (uno en claro se ignora; como _relaySafe en la app)
            relayUrls.forEach { if (WsClient.urlOk(it) && !relays.containsKey(it)) relays[it] = (old.remove(it) ?: NetBgRele(it)).also { r -> r.lo = false } }
            // fase 1: y los de reserva que la app solo escucha (la misma escucha en los dos), al final de la lista
            lo.forEach { if (WsClient.urlOk(it) && !relays.containsKey(it)) relays[it] = (old.remove(it) ?: NetBgRele(it)).also { r -> r.lo = true } }
            old.values.forEach { val ws = it.ws; it.ws = null; it.sinVieja(); it.descansa.tira(); MedidaRed.cierra(it.url, "fuera"); ws?.close() }
            // F-25: hasta dónde los oyó la app. F-215: con la escucha en marcha, solo los relés nuevos (a los demás ya los lleva ella)
            relays.values.forEach { it.margen = oido.margen }; sb.forEach { (u, t) -> relays[u]?.let { if (t in 1 until this.since && (nueva || u !in ya)) it.desdeLaApp(t, co[u]) } }
            una.forEach { relays[it]?.esUna() } // F-170: lo que la app sabe de cada relé
            // fase 1: las pausas de la app y las mías, juntas (la más larga manda)
            val now = System.currentTimeMillis()
            val mine = HashMap<String, RelayPolicy.Pause>(); relays.values.forEach { r -> r.pause?.let { mine[r.url] = it } }
            val j = RelayPolicy.merge(mine, cool, now)
            relays.values.forEach { r -> r.pause = j[r.url] }
            synchronized(peerReads) { list.forEach { c -> if (c.lee.isNotEmpty()) { val prev = peerReads[c.nx]; if (prev == null || prev.first != c.lee) peerReads[c.nx] = Pair(c.lee, now) } else peerReads.remove(c.nx) } }
            tagDay = ""
        }
        if (running) synchronized(lock) { lock.notifyAll() }
    }
    private val fallos = OutboxRitmo.Fallos(); private val kickGate = OutboxRitmo.Antirrebote() // F6 r1: hay camino (internet validado, BT encendido): repaso YA, antirrebote 5 s
    fun outboxKick(why: String) { if (running && OutboxRitmo.hayRed(netType) && kickGate.deja(System.currentTimeMillis(), outbox.size() == 0)) kickYa(why) }; private fun kickYa(why: String) { val t = System.currentTimeMillis(); fallos.ya(); log("Bandeja de salida: ${outbox.size()} pendiente(s) y hay camino ($why): repaso ya"); synchronized(lock) { relays.values.forEach { if (it.ws?.open != true) it.retryAt = OutboxRitmo.retryTrasKick(it.retryAt, t) }; lock.notifyAll() } }
    // 3204: el tipo de la red por defecto del teléfono (NetChange.typeOf, o "none"): con datos móviles se escuchan solo 2 relés
    fun setNet(type: String) {
        // 30-11: al volver la red tras «sin red», lo que fallaba era el teléfono, no los relés: se olvidan los fallos y se intenta ya
        // (con esperas de hasta 30 min, la vuelta de la red tardaría en notarse)
        if (netType == "none" && type != "none" && type.isNotEmpty()) {
            synchronized(lock) { relays.values.forEach { it.fails = 0; it.retryAt = 0L }; if (running) lock.notifyAll() }
        }
        if (netType != type) NetBgDescansa.sueltaTodas(); netType = type
        val now = cellAfter(cell, type)
        if (now == cell) return
        cell = now
        if (running) synchronized(lock) { lock.notifyAll() }
    }
    fun cellMode() = cell; /** F-266 */ fun vale(urls: List<String>) = synchronized(lock) { urls.forEach { relays[it]?.vale() } }
    /** 3321: relés abiertos ahora (para prestar internet sin la app: GwServe). Vacío si la escucha está parada. */
    fun openUrls(): List<String> = if (!running) emptyList() else try { relays.values.toList().filter { it.ws?.open == true }.map { it.url } } catch (e: Exception) { emptyList() }
    fun onWifi() = netType == "wifi"
    /** 3323: los que me ayudaron en los últimos 30 días (la app los manda con la configuración): a ellos, también fotos y audios. */
    @Volatile var gwHelp: Set<String> = emptySet()
    /** 06-12 (auditoría, hallazgo 3): se abrió un relé (vuelve internet tras un cambio de red): el puente sin la app suelta lo que esperaba. */
    @Volatile var onRelayOpen: (() -> Unit)? = null; /** D-8: si está, los mensajes (no las llamadas) avisan por aquí, con su sobre */ @Volatile var onSobre: ((nx: String, name: String, msgId: String, group: String, video: Boolean, p: String) -> Unit)? = null; /** D-8b: cada paquete, para juntar los textos en trozos */ @Volatile var onParte: ((nx: String, p: String) -> Unit)? = null
    /** 3321: «toque» que despierta a un contacto de quien no tiene internet (lo pidió por el puente). false = sin enviador. */
    fun wakeToken(token: String): Boolean { val u = outbox.wakeUrl; if (u.isEmpty()) return false; try { wake(u, token) } catch (e: Throwable) { return false }; return true }; internal val toques = ToqueRepite(); fun toqueFin(token: String, code: Int) = toques.fin(token, code, System.currentTimeMillis()) // F-100
    // 3190: también sin contactos por internet (alguien nuevo que espera solicitudes): con mi ID ya se escucha mi buzón de solicitudes
    fun configured() = me.isNotEmpty() && relays.isNotEmpty()
    // Nombre de un contacto (para la notificación de lo que llega por Bluetooth con la app cerrada)
    fun nameOf(nx: String): String? = contacts.firstOrNull { it.nx == nx.lowercase() }?.name?.takeIf { it.isNotEmpty() } ?: known[nx.lowercase()]?.takeIf { it.isNotEmpty() } // o un contacto sin clave o sin internet
    // La app nos pasa, por contacto, la clave con la que firmar la confirmación de entrega del modo cerrado (igual que
    // al plugin). Se reemplaza el conjunto entero en cada llamada.
    fun setAckKeys(m: Map<String, ByteArray>) { ackKeys = m }

    // ===== 3268 (PRIORIDAD 1, fase 3; COLA 29): BANDEJA DE SALIDA (ver NetOutbox) =====
    // La app deja aquí los textos pendientes ya cifrados de punta a punta; esta escucha los sube en cuanto hay un relé abierto (con la
    // app dormida, cerrada o sin la app) e insiste hasta la ✓✓ del otro. La app la reemplaza entera cada vez que se oculta.
    val outbox = NetOutbox()
    private fun outboxChanged() { try { onOutbox(outbox.toJson()) } catch (e: Throwable) { }; syncBlobs(); BlePerfil.evalua() }
    // 3281: los trozos de cada archivo se guardan UNA vez al entrar y se borran al salir de la bandeja (confirmado, retirado, caducado)
    private var blobSaved: Set<String> = emptySet(); private var btSaved: Set<String> = emptySet()
    private val blobLock = Any()
    private fun syncBlobs() = synchronized(blobLock) {
        try {
            val now = outbox.chunkFiles(); val bt = outbox.btIds() // F-70: al salir de la bandeja se borra también su contenido para Bluetooth
            for (id in blobSaved + btSaved) if (id !in now && id !in bt) onBlob(id, null)
            for ((id, evs) in now) if (id !in blobSaved && evs.isNotEmpty()) onBlob(id, JSONArray(evs).toString()) // (vacío = grande: ya está en BigSpool)
            blobSaved = now.keys.toSet(); btSaved = bt
        } catch (e: Throwable) { }
    }
    /** La lista entera de lo pendiente (reemplaza). Devuelve cuántos quedan. */
    fun outboxSet(list: List<NetOutbox.Item>, myToken: String, wakeUrl: String, ridKeys: Map<String, String>? = null, epochS: Long = 0L): Int {
        val before = outbox.size()
        val cambio = outbox.set(list, myToken, wakeUrl, ridKeys, epochS); if (outbox.tomaNuevo()) BlePerfil.marca(System.currentTimeMillis()) // F7 c2: mensaje nuevo en la bandeja = modo alto YA (flanco), sin esperar al repaso
        if (cambio) {
            outboxChanged()
            val n = outbox.size()
            if (n > 0 || before > 0) log("Bandeja de salida: $n mensaje(s) pendiente(s) quedan a cargo del teléfono (salen por internet aunque NEXO se duerma)")
        }
        if (running) synchronized(lock) { lock.notifyAll() }; return outbox.size()
    }
    fun outboxBigUp(id: String, k: Int, ev: String) { if (outbox.bigUp(id, k, ev, System.currentTimeMillis())) outboxChanged() } // F-36
    fun outboxDrop(id: String) { if (outbox.drop(id)) outboxChanged() else outbox.spool?.delete(id) }
    // 3269: la confirmación (✓✓ o leído) llegó por otro camino (Bluetooth, con la app dormida o cerrada): fuera de la bandeja
    fun outboxConfirmed(nx: String, msgId: String, how: String): Boolean {
        if (!outbox.confirmed(nx, msgId)) return false
        log("Bandeja de salida: $msgId confirmado por $nx (✓✓) $how")
        outboxChanged()
        return true
    }
    /** Lo guardado (arranque sin la app). */
    fun outboxLoad(text: String?, chunkLoader: ((String) -> List<String>?)? = null): Int {
        val n = outbox.load(text, System.currentTimeMillis(), chunkLoader)
        synchronized(blobLock) { blobSaved = outbox.chunkFiles().keys.toSet(); btSaved = outbox.btIds() } // lo cargado ya está guardado
        return n
    }
    // 3281: un relé guardó un trozo de un archivo de la bandeja: se sigue con los siguientes y, con todos subidos, sale su aviso
    private fun outboxChunkAccepted(evId: String, url: String) {
        val x = outbox.chunkAccepted(evId, url) ?: return
        val (n, done) = outbox.chunkState(x.id); if (x.big) try { onBigStep() } catch (e: Throwable) { }
        if (done == n) log("Bandeja de salida: ${x.id} para ${x.nx}: sus $n trozo(s) ya están en los relés sin la app; sale el aviso para que lo baje")
        outboxChanged()
        try { pumpOutbox(System.currentTimeMillis()) } catch (e: Throwable) { }
    }
    // El evento ya viene firmado por la app: va tal cual, a 3 relés abiertos como mucho (la réplica de la app)
    private fun publishRaw(ev: String, expectId: String): Boolean {
        if (!blobChunkOk(ev, expectId)) { log("Bandeja de salida: un trozo guardado no cuadra con su huella ($expectId): no se sube"); return false }
        val rl = outbox.relesDeTrozo(expectId); val open = targetRelays(null, false).sortedBy { it.url !in rl }.take(3) // fase 1: no a los que están en pausa ni a los de solo escucha (02-12: ni a los llenos). F-75b: primero los de su puntero
        if (open.isEmpty() || (rl.isNotEmpty() && open[0].url !in rl)) return false
        var sent = false
        for (r in open) try { val w = r.ws; if (w?.sendGrande(expectId, ev.length) { if ((r.pause?.hasta ?: 0L) > System.currentTimeMillis()) null else outbox.chunkTexto(expectId)?.let { "[\"EVENT\",$it]" } } == true) { sent = true; outbox.chunkPor(expectId) { w.sigue(expectId, it) }; synchronized(r.sentT) { r.sentT.addLast(System.currentTimeMillis()) } } } catch (e: Exception) {}
        return sent
    }

    // Sube lo que toca (solo el hilo del bucle). Sin relé abierto no cuenta como intento: se mira otra vez en la próxima vuelta (5 s).
    private val pumpLock = Any() // 3281: lo llaman el repaso de la escucha y el hilo que lee del relé (al guardarse un trozo): de a uno
    private fun pumpOutbox(now: Long) = synchronized(pumpLock) { pumpOutboxLocked(now) }
    private fun pumpOutboxLocked(now: Long) {
        if (outbox.size() == 0 || relevo) return // F-197: en el relevo publica la app
        var changed = false
        for (x in outbox.chunkStuck(now)) {
            changed = true; if (outbox.quedaBt(x.id)) continue; outbox.drop(x.id) // F-70: por Bluetooth o Wi-Fi sí puede
            log("Bandeja de salida: ${x.id} para ${x.nx}: ningún relé guardó uno de sus trozos: lo manda la app al abrirse")
        }
        val due = outbox.due(now) { id -> changed = true; log("Bandeja de salida: $id lleva más de 7 días sin poder salir: se deja (sigue ⏳ en la app)") }
        if (due.isNotEmpty() && synchronized(lock) { relays.values.any { it.ws?.open == true } }) {
            val byNx = contacts.associateBy { it.nx }
            for (x in OutboxRitmo.elegir(fallos.libres(due.filter { byNx.containsKey(it.nx) }, now) { it.id }) { it.nx }) { // F6 r1: ≤ TOPE_PASE por repaso, sin ráfaga
                if (!running) break
                val c = byNx[x.nx] ?: continue // aún no es contacto por internet (sin clave de pareja): espera
                try {
                    val body = JSONObject().put("t", now).put("w", 0).put("p", x.p).put("n", x.id)
                    val tok = if (NetBgGrp.solo(c)) "" else x.mine.ifEmpty { outbox.myToken } // F-84b: a un miembro que no es contacto, ninguno (como la app). SEG-1: mi boleto para ESE contacto; si no lo hay, el general
                    if (tok.isNotEmpty()) body.put("f", tok) // como la app (2967): el sobre de un mensaje nuevo lleva mi token del toque
                    var ev = sealedEvent(c, body, TTL_MSG_S)
                    if (ev.optString("content").length > MAX_CONTENT && tok.isNotEmpty()) { body.remove("f"); ev = sealedEvent(c, body, TTL_MSG_S) }
                    if (ev.optString("content").length > MAX_CONTENT) {
                        changed = true; fallos.bien(x.id); if (outbox.quedaBt(x.id)) continue; outbox.drop(x.id)
                        log("Bandeja de salida: ${x.id} para ${x.nx} es demasiado grande para internet: lo manda la app al abrirse")
                        continue
                    }
                    val antes = outbox.sale(x.id, ev.optString("id")); if (!publishEvent(ev, x.nx)) { outbox.sale(x.id, antes); fallos.marcar(x.id, now, Math.random()); continue } // fase 1: sus relés en pausa, cerrados o con límite: sigue en la bandeja con espera propia (sin hambre ni salto a otro relé)
                    fallos.bien(x.id); outbox.published(x.id, ev.optString("id"), now)
                    log("Bandeja de salida: ${x.id} para ${x.nx} sale por internet sin la app" + if (x.tries > 1) " (intento nº ${x.tries})" else ""); if (x.tries > 1 && x.okAt == 0L) sinSalida(emptyList(), true)
                } catch (e: Exception) { fallos.marcar(x.id, now, Math.random()); log("Bandeja de salida: ${x.id} no se pudo subir (${e.javaClass.simpleName})") }
            }
        }
        for (c in outbox.chunksDue(now, if (outbox.chunkFiles().isEmpty()) null else targetRelays(null, false).map { it.url }.toSet())) { if (!running) break; val ev = outbox.chunkEv(c); if (ev != null && !publishRaw(ev, c.id)) break; outbox.chunkSent(c, now) } // 3281: los trozos (de a CHUNK_WINDOW; el siguiente sale cuando un relé contesta: outboxChunkAccepted). F-102: después de los textos
        if (changed) outboxChanged()
    }

    // Un relé contestó OK a un evento: si es uno de la bandeja, queda a salvo en el buzón (✓) y sale el toque al otro teléfono
    private fun outboxAccepted(evId: String) {
        val now = System.currentTimeMillis()
        val x = outbox.accepted(evId, now) ?: return
        log("Bandeja de salida: ${x.id} para ${x.nx} quedó en el buzón del relé (✓); falta su ✓✓")
        if (outbox.wakeDue(x, now)) try { wake(outbox.wakeUrl, x.wake) } catch (e: Throwable) { }
        outboxChanged()
    }

    // 3192: start/stop sincronizados: la escucha es una por proceso (NetBgHome) y la pueden arrancar a la vez el toque FCM (su hilo),
    // el servicio y la app; así nunca quedan dos hilos escuchando
    @Volatile var relevo = false; @Synchronized fun start() {
        if (running || !configured()) return
        oido.arranca(); running = true; desde = System.currentTimeMillis(); MedidaRed.inicio()
        val g = ++gen
        thread = Thread({ loop(g) }, "nexo-netbg").apply { isDaemon = true; start() }
        log("Internet en segundo plano: escuchando ${contacts.size} contacto(s) y el buzón de solicitudes en ${relays.size} relé(s)")
    }
    @Synchronized fun stop() {
        if (!running) return
        val vuelve = relevo; relevo = false; running = false; desde = 0L
        // 3204: la conexión se suelta ANTES de cerrarla: su aviso de cierre ya no es de este relé (no cuenta como caída; ver connect). Y
        // lo pendiente de los relés soltados se olvida: escucha la app (con su propio orden de datos móviles) y, al volver a segundo plano,
        // se empieza desde lo último que ella vio (si no, se volverían a bajar y confirmar horas de mensajes que ella ya recibió)
        // 3205: …pero antes se le pasan a la app (drainGapsForApp → netBgDrain): lo que quedó solo en ellos se lo pide ella desde ahí
        synchronized(lock) { lock.notifyAll(); oido.para(relays.values, since); relays.values.forEach { if (it.gapSince >= 0) gapsForApp[it.url] = minOf(gapsForApp[it.url] ?: Long.MAX_VALUE, it.gapSince); val ws = it.ws; it.ws = null; it.sinVieja(); MedidaRed.cierra(it.url, "app"); it.authed = false; it.closedAt = 0L; it.olvida(); if (ws == null || !(vuelve || it.descansa.usada(ws)) || !it.aDescansar(ws, SUB, System.currentTimeMillis())) ws?.close() } }; escucha.para(); MedidaRed.alParar()
        log("Internet en segundo plano: parado (la app vuelve a encargarse)")
    }; fun lastSeen() = since; internal fun rele(url: String) = synchronized(lock) { relays[url] } // F-240: la app usa su conexión

    private fun refreshTags(): Boolean {
        val ah = NetBgVispera.ahora(); val dias = NetBgVispera.dias(ah); val d0 = day(0, ah) + dias.size; val man = HashSet<String>() // F-234
        if (d0 == tagDay) return false
        val t = LinkedHashMap<String, Contact>(); val keys = ArrayList<ByteArray>(); val byPub = HashMap<String, ByteArray>(); val ayer = HashSet<String>()
        for (c in contacts) for (o in dias) {
            val sk = tagKey(c.kraw, me, day(o, ah)); val pub = Secp256k1.hex(Secp256k1.xOnly(sk))
            t[pub] = c; keys.add(sk); byPub[pub] = sk; if (o < 0) ayer.add(pub) else if (o > 0) man.add(pub)
        }
        // 3190: y mi buzón de solicitudes (hoy y ayer), en la misma suscripción y en las claves de identificación (NIP-42), como la app
        val rt = HashSet<String>()
        if (me.isNotEmpty()) for (o in dias) { val sk = reqKey(me, day(o, ah)); val pub = Secp256k1.hex(Secp256k1.xOnly(sk)); rt.add(pub); if (o > 0) man.add(pub); keys.add(sk); byPub[pub] = sk }
        reqViejas = NetBgViejas.etiquetas(me).also { v -> keys.addAll(v.values); byPub.putAll(v) }.keys
        tags = t; reqTags = rt; tagKeys = keys; tagSkByPub = byPub; tagDay = d0; tagsAyer = ayer; tagsManana = man; relays.values.forEach { it.oye(); it.olvidaEtiquetas(t.keys) }
        return true
    }

    private fun loop(g: Int) {
        var lastPing = System.currentTimeMillis()
        modeKey = ""
        while (running && g == gen) {
            mira(); var changed = synchronized(lock) { refreshTags() }
            // SEG-3 (07-12): cambió dónde leo (un relé abrió o cayó): lo repartido se vuelve a pedir con la lista nueva (escuchaEn)
            val lk = myReads().joinToString(",") + "|" + synchronized(lock) { relays.values.filter { it.cuenta() }.joinToString(",") { it.url } }
            if (lk != leoKey) { val had = leoKey.isNotEmpty(); leoKey = lk; if (had && contacts.any { it.rf }) changed = true }
            val now = System.currentTimeMillis()
            val list = synchronized(lock) { relays.values.toList() }; list.forEach { r -> r.pideLargo(KIND, now)?.let { r.ws?.send(it) } }
            // 3204: con datos móviles solo los 2 primeros sanos de la lista (listenPlan); con Wi-Fi, todos (como siempre)
            val c = cell; val c0 = cambios
            val fresh = HashSet<Int>()
            val plan = listenPlan(c, list.map { RelayView(it.ws?.open == true, now >= it.retryAt) }, { i ->
                if (!running || g != gen) false else { fresh.add(i); sinSalida(list); connect(list[i]); (list[i].ws?.open == true).also { if (!it) sinSalida(list) else fallos.ya() } }
            })
            if (!running || g != gen) break // se paró (o arrancó otra vuelta) mientras conectaba: no se toca nada más
            for (i in plan.listen) {
                if (i in fresh) continue // recién abierto: ya se suscribió
                val r = list[i]
                // tras el cambio de día, o si se le debe lo de cuando no se le oía: se vuelve a pedir (mismo id: reemplaza)
                // F-33: antes se firma lo que falte (o todo, tras un límite de identificación, cuando pase): lo pedido sin firmar lo cierra el relé
                if (changed) { r.repide = true; r.deja(since, sincePiso) }
                val tarda = r.authTarda(now); r.oye(now); if (r.ws?.open == true && r.tocaAyer(pubsFor(r.url), tagsAyer)) r.repide = true // F-152
                if (r.authHasta(now) > 0) continue
                if (r.repide) { r.repide = false; val n = auth(r); if (r.porLotes) r.repide = true else if (n == 0) subscribe(r) } else if (tarda || (r.gapSince >= 0 && !r.gapAsked)) subscribe(r)
            }
            for (i in plan.park) park(list[i])
            listening = plan.listen.map { list[it].url }; if (leeVigia.changed(myReads().joinToString(","), list.any { it.ws?.open == true }, now, ::urgeDecirlo)) { log("Internet en segundo plano: cambió dónde leo (${myReads().size} relés): se lo digo a todos mis contactos"); contacts.forEach { if (!NetBgGrp.solo(it)) publishHelloReply(it, true) } }
            noteMode(c, plan.listen.map { list[it] }.filter { it.ws?.open == true })
            try { if (OutboxRitmo.hayRed(netType) && kickGate.vencido(System.currentTimeMillis(), outbox.size() == 0)) kickYa("disparo pendiente"); pumpOutbox(System.currentTimeMillis()); toques.debidos(System.currentTimeMillis(), outbox::tokensSinAcuse).forEach { wakeToken(it) } } catch (e: Throwable) { } // 3268: la bandeja de salida (F-100: y el toque que no salió)
            // 3336: trozos guardados aún sin acuse (llegaron menos de 4 desde el último): se confirman en el repaso (≤ 5 s)
            try { spool?.pendingAcks()?.forEach { (nx, a) -> synchronized(lock) { contacts.firstOrNull { it.nx == nx && !NetBgGrp.solo(it) } }?.let { publishBlockAck(it, a, null) } } } catch (e: Throwable) { }
            sinSalida(list); list.forEach { it.viejaTarda(NetBgRele.reloj()) }; oido.aDisco(me, list, since); escucha.toca(now)
            if (now - lastPing > 60000) { list.forEach { it.ws?.ping() }; lastPing = now; MedidaRed.latido() }
            NetBgFicha.contesta(me, now, MutedChats::isBlocked, ::fichaSale); NetBgPres.tick(now, netType == "wifi") { publishEvent(it, null, true) } // F1 E3: con la app oculta, el aviso de presencia (subllave certificada)
            mira(); synchronized(lock) { if (running && g == gen && c0 == cambios) try { lock.wait(5000) } catch (e: InterruptedException) { } }
        }
    }

    // 3270 (COLA 27 sin la app): Wi-Fi sin salida a internet → que Android lo compruebe ya. F-86: también tras cada relé que no abre
    // (con varios colgando, la vuelta del bucle tarda minutos) y con un mensaje que se subió y ningún relé guardó
    private fun sinSalida(list: List<NetBgRele>, noSale: Boolean = false) {
        val t = System.currentTimeMillis()
        if (netType != "wifi" || (!noSale && list.any { it.ws?.open == true })) { noNetSince = 0L; return }
        if (noNetSince == 0L) noNetSince = t
        if (!noNetDue(if (noSale) 1L else noNetSince, noNetSaidAt, t)) return
        noNetSaidAt = t
        log("Internet en segundo plano: con Wi-Fi ${if (noSale) "un mensaje no sale" else "ningún relé abre"}: se comprueba la red y, si es el Wi-Fi, se pasa a datos móviles")
        try { onNoInternet() } catch (e: Throwable) { }
    }
    @Volatile private var cambios = 0
    /** F-86: lo de internet cambió de red sin que cambie la del teléfono (NetDatos): se cierra lo abierto y se abre ya por la nueva. */
    fun reabre(solapa: Boolean = false) = synchronized(lock) { cambios++; NetBgDescansa.sueltaTodas(); relays.values.mapNotNull { r -> val sigue = solapa && running && r.ws?.open == true; if (!solapa && r.ws == null) r.sinVieja(); r.fails = 0; r.retryAt = 0L; r.ws?.also { MedidaRed.cierra(r.url, "red"); r.deja(since, sincePiso); if (!sigue) r.hereda(it); r.ws = null; r.authed = false; r.openedAt = 0L; r.closedAt = 0L }?.takeUnless { w -> if (sigue) r.releva(w) else r.sinVieja(); sigue } }.also { if (running) lock.notifyAll() } }.forEach { it.corta() }; fun hayRed() = OutboxRitmo.hayRed(netType) // F-100 (NetBgVida): callados = abiertas sin oír nada hace rato; rehace = soltar las que no contestan (se reabren ya)
    /** F-213: tras rehacer conexiones, no queda nada por oír ni por salir: cada relé entregó lo suyo (EOSE) o no vuelve a intentarse antes de [hasta]. */ internal fun alDia(hasta: Long): Boolean = synchronized(lock) { relays.values.any { it.alDia() } && relays.values.all { it.alDia() || (it.ws == null && it.retryAt > hasta) } } && quieto(); /** F-213: nada que este bucle tenga que mandar ya. */ internal fun quieto(): Boolean { val t = System.currentTimeMillis(); return spool?.debeAcuse() != true && outbox.nadaPorSubir(t) && !toques.toca(t) }; internal fun callados(ms: Long, t: Long): List<Pair<NetBgRele, WsClient>> = synchronized(lock) { relays.values.mapNotNull { r -> r.ws?.takeIf { it.open && t - it.vida > ms }?.let { Pair(r, it) } } }; internal fun rehace(m: List<Pair<NetBgRele, WsClient>>) { synchronized(lock) { m.forEach { (r, ws) -> if (r.ws === ws) { r.deja(since, sincePiso); r.suelta("rele"); r.alLado(ws, System.currentTimeMillis()); r.retryAt = r.authHasta(System.currentTimeMillis()); log("Relé ${r.url}: abierto pero sin contestar; se abre otra vez") } }; if (running) lock.notifyAll() }; m.forEach { (r, ws) -> if (r.vieja !== ws) ws.corta() } }

    // 3204: con datos móviles, un relé que no es de los 2 escuchados se suelta: se cierra su conexión (sin contar como caída: ya no es la
    // suya, ver connect) y se apunta desde cuándo no se le escucha, para pedírselo al volver al Wi-Fi
    private fun park(r: NetBgRele) {
        r.deja(since, sincePiso)
        val ws = r.suelta("datos") ?: return
        ws.close()
    }

    // 3204: una línea al registro al cambiar de modo o de relés escuchados (con datos) y otra al volver al Wi-Fi
    private fun noteMode(c: Boolean, listening: List<NetBgRele>) {
        if (!running) return
        if (c) {
            if (listening.isEmpty()) return // ninguno abierto: ya lo dicen las líneas de cada relé
            val key = "cell:" + listening.joinToString(",") { it.url }
            if (key == modeKey) return
            modeKey = key
            val rest = synchronized(lock) { relays.size } - listening.size
            log("Internet en segundo plano: datos móviles, escucho ${listening.size} relé${if (listening.size > 1) "s" else ""} (${listening.joinToString(", ") { host(it.url) }}) y el ✓✓ sale por ${if (listening.size > 1) "ellos" else "él"}" +
                (if (rest > 0) "; a los otros $rest, al volver al Wi-Fi" else ""))
        } else if (modeKey.startsWith("cell:")) {
            modeKey = "wifi"
            val all = synchronized(lock) { relays.values.toList() }
            val owed = all.count { it.gapSince >= 0 }
            log("Internet en segundo plano: Wi-Fi, escucho todos los relés (${all.size})" + when {
                owed > 1 -> " y a los $owed que dejé de oír les pido desde entonces"
                owed == 1 -> " y al que dejé de oír le pido desde entonces"
                else -> ""
            })
        }
    }

    private fun connect(r: NetBgRele) {
        val c0 = cambios
        try { if (r.despierta(since, pubsFor(r.url) + synchronized(lock) { reqViejas })) { MedidaRed.abre(r.url, "guardada") { r.ws?.vida ?: 0L }; try { onRelayOpen?.invoke() } catch (e: Throwable) { }; if (auth(r) == 0) subscribe(r) else r.repide = r.porLotes; r.ws?.let { r.saca(it) }; return } // F-240
            r.conecta(since) // openedAt a 0: si se cierra sin llegar a abrir, no cuenta el tiempo de la conexión anterior
            // Decisión 13A: con «Usar Tor siempre», por el SOCKS de Tor; si aún no está listo se ESPERA (nunca directo)
            val via = try { TorRoute.route() } catch (e: TorRoute.WaitTor) {
                r.retryAt = System.currentTimeMillis() + 5000
                if (running && System.currentTimeMillis() - torWaitLogAt > 60000) { torWaitLogAt = System.currentTimeMillis(); log("Internet en segundo plano: Usar Tor siempre y Tor aún no está listo: espero (no salgo directo)") }
                return
            }
            var self: WsClient? = null
            val ws = WsClient(r.url, { if (!r.descansa.oye(self, it)) onRelayText(r, it, self != null && r.vieja === self) }, { why ->
                // 3204: una conexión que ya no es la de este relé (la cerramos nosotros: parar, soltarlo con datos, relé quitado) no es una
                // caída: ni cuenta fallos ni retrasa el siguiente intento ni va al registro
                r.descansa.cayo(self); self?.let { r.sinVieja(it) }; if (self == null || r.ws !== self) return@WsClient
                val now = System.currentTimeMillis()
                MedidaRed.cierra(r.url, "rele"); r.deja(since, sincePiso) // F-25: al volver, desde aquí (o desde antes, si no llegó al final de lo que se le debía); antes de soltarla, que el bucle no reabra sin la marca
                r.hereda(self!!); r.ws = null; mira() // F-212: que la app vuelva a escuchar ya
                if (r.openedAt > 0 && running) r.closedAt = now // al pararse NetBg (vuelve la app) no cuenta como caída
                r.fails = NetBgBackoff.failsAfterClose(r.fails, if (r.openedAt > 0) now - r.openedAt else 0L)
                r.retryAt = now + NetBgBackoff.conJitter(NetBgBackoff.retryDelayMs(r.fails), Math.random()) // F6 r1: sin ráfaga
                r.retryAt = maxOf(r.retryAt, r.authHasta(now)) /* F-33: abrir es volver a identificarse */; if (r.estabaMuerta()) { r.fails = 0; r.retryAt = r.authHasta(now); synchronized(lock) { lock.notifyAll() } } // F-240
                if (running) log("Relé ${r.url}: $why" + (if (r.fails > 1) " (intento nº ${r.fails}: el siguiente en ${NetBgBackoff.retryDelayMs(r.fails) / 1000} s)" else ""))
                // 3204: con datos móviles, el siguiente de la lista entra ya (sin esperar a la vuelta del bucle)
                if (running && cell) synchronized(lock) { lock.notifyAll() }
            }, proxy = via, red = if (via == null) NetDatos.salida() else null)
            self = ws
            r.ws = ws
            if (c0 == cambios) ws.connect() // F-86: si no, se abre ya por la otra red
            // 3204: mientras conectaba se paró NetBg o se quitó/soltó este relé: no se deja una conexión abierta sin dueño
            if (c0 != cambios) { if (r.ws === ws) r.ws = null; ws.corta(); return }; if (!running || r.ws !== ws) { try { ws.close() } catch (e: Exception) { }; return }
            MedidaRed.abre(r.url) { ws.vida }; r.openedAt = System.currentTimeMillis() // 3069: abrir no basta para dar el relé por bueno (ver RELAY_STABLE_MS)
            val note = NetBgBackoff.reopenNote(r.closedAt, r.openedAt)
            r.closedAt = 0L
            if (note != null && running) log("Relé ${r.url}: $note")
            try { onRelayOpen?.invoke() } catch (e: Throwable) { }
            subscribe(r); r.saca(ws)
        } catch (e: Exception) {
            r.ws = null
            if (c0 != cambios) return // F-86: lo cortó reabre(): se abre ya por la otra red
            r.fails = NetBgBackoff.failsAfterClose(r.fails, 0L)
            r.retryAt = System.currentTimeMillis() + NetBgBackoff.retryDelayMs(r.fails)
            if (running && r.closedAt > 0 && NetBgBackoff.logFailedTry(r.fails)) log("Relé ${r.url}: no se pudo abrir otra vez (intento nº ${r.fails}: el siguiente en ${NetBgBackoff.retryDelayMs(r.fails) / 1000} s; ${failWhy(e)})")
        }
    }

    // SEG-3 (07-12, como _tagsOn de la app; plan de ataque punto 12): en este relé, solo las etiquetas que le tocan. Las de un contacto que
    // me publica repartido (rf), solo en su par de relés (RelayPolicy.escuchaEn), y desde 08-12 también las de grupo de un remitente así
    // (NetBgGrp.escuchar); las demás, mi buzón de solicitudes y las de grupo de los demás, en
    // todos (como antes). Antes cada relé recibía TODAS en una suscripción y una firma AUTH con cada clave: podía ligarlas a mi IP.
    private fun pubsFor(url: String): List<String> = synchronized(lock) {
        val u = repU; val open = relays.values.filter { it.cuenta() }.map { it.url }.toSet()
        val leo = myReads().filter { it in open }
        val par = { pub: String -> RelayPolicy.escuchaEn(pub, u, leo, repHist, url) }; val rfs = contacts.filter { it.rf }.map { it.nx.lowercase() }.toSet(); val ahora = System.currentTimeMillis(); val r = relays[url]
        tags.entries.filter { (pub, c) -> (!c.rf || par(pub)) && !(pub in tagsAyer && r?.sobra(pub, ahora) == true) }.map { it.key } + reqTags + (if (r?.tocanViejas(ahora) == true) reqViejas else emptySet()) + NetBgGrp.escuchar(gtags, rfs, par) // (e) 08-12: grupos también
    }
    @Volatile private var leoKey = ""; private fun urgeDecirlo(dicho: List<String>, leo: List<String>): Boolean = RelayPolicy.urgeDecirlo(dicho, leo, synchronized(lock) { val u = repU; tags.entries.filter { !NetBgGrp.solo(it.value) }.distinctBy { it.value.nx }.map { (pub, c) -> if (c.rf) RelayPolicy.reparto(pub, u) else emptyList() } + contacts.filter { it.rf }.map { it.nx.lowercase() }.toSet().let { rf -> gtags.entries.filter { it.value.from.lowercase() in rf }.distinctBy { it.value.gid + it.value.from }.map { RelayPolicy.reparto(it.key, u) } } }) // F-143: el par donde me publica cada contacto (vacío si no reparte), con la etiqueta de hoy (la primera de cada uno)
    private fun subscribe(r: NetBgRele) {
        val todas = pubsFor(r.url); synchronized(lock) { tagsAyer + reqViejas + tagsManana }.let { v -> r.quiere(todas.filter { it !in v }, System.currentTimeMillis()) }; val pubs = todas.filter { r.sePide(it) } // F-85: identificándose poco a poco, solo las aceptadas
        if (pubs.isEmpty()) return // F-25: desde la marca de ESTE relé (lo pendiente, recibido con su EOSE); F-152: lo de ayer, en su filtro (NetBgRele.pide)
        val d = subSince(since, r.gapSince, System.currentTimeMillis()); if (r.ws?.send(r.pide(SUB, KIND, pubs, d, synchronized(lock) { tagsAyer }, synchronized(lock) { reqViejas }) { atraso.filtros(r, KIND, it, d, System.currentTimeMillis(), ::deQuien) }) == true && r.gapSince >= 0) r.gapAsked = true
    }

    private fun onRelayText(r: NetBgRele, text: String, vieja: Boolean = false) {
        // Auditoría (ronda 2774): un relé (o un intermediario) no puede tumbar la app con un evento JSON gigantesco o
        // muy anidado; se descarta antes de analizarlo.
        if (SafeJson.reject(text)) { if (text.contains("EVENT")) oido.pierde(0L); return }
        val m = try { JSONArray(text) } catch (e: Exception) { return }; if (vieja && m.optString(0) != "EVENT" && !(m.optString(0) == "OK" && m.optBoolean(2))) return // F-88: su reto y su EOSE no son los de la nueva
        when (m.optString(0)) {
            "AUTH" -> { r.nuevoReto(m.optString(1)); r.repide = (auth(r) == 0 && r.authHasta(System.currentTimeMillis()) > 0) || r.porLotes }
            "NOTICE" -> if (NetBgRele.esLimiteAuth(m.optString(1))) authLimite(r, m.optString(1))
            // «auth-required»: se resuscribe tras identificarse
            "CLOSED" -> if (m.optString(1) == SUB) { val ya = r.soloAceptadas; r.cerro(m.optString(2))?.let { r.deja(since, sincePiso); r.repide = true; authLimite(r, it); if (!ya && r.soloAceptadas) subscribe(r) }; mira() }
            "OK" -> {
                // Fase 1 (28-11): un «no» de límite, castigo o política pone a ESTE relé en pausa para publicar (como la app; antes se ignoraba)
                val deAuth = r.esAuth(m.optString(1)); val limA = !m.optBoolean(2) && NetBgRele.esLimiteAuth(m.optString(3)) // F-33: ni cuenta ni frena lo que publico
                if (limA) authLimite(r, m.optString(3), m.optString(1))
                if (m.optBoolean(2) && !deAuth) { val nowOk = System.currentTimeMillis(); synchronized(r.okT) { r.okT.addLast(nowOk) }; lastMin(r.okT, nowOk) }
                if (!m.optBoolean(2) && !deAuth && !limA) RelayPolicy.note(r.pause, m.optString(3), System.currentTimeMillis())?.takeIf { it !== r.pause }?.let { p ->
                    r.pause = p
                    // 02-12: un límite de ritmo o castigo nuevo → aprende su tope (uno menos de lo que me aceptó en el último minuto)
                    if (RelayPolicy.topeDeRitmo(m.optString(3)) && lastMin(r.okT, p.at) > 0) { val n = lastMin(r.okT, p.at); r.cupo = RelayPolicy.aprenderCupo(r.cupo, host(r.url), n, p.at); log("Relé ${host(r.url)} limitó tras aceptarme $n sobre(s) en el último minuto: tope ${r.cupo?.cap} por minuto") }
                    log("Relé ${host(r.url)} limita («${m.optString(3).take(90)}»): en pausa ${(p.hasta - p.at) / 1000} s para publicar (${p.n}.ª vez), también para la app")
                }
                copiaRespuesta(r, m.optString(1), m.optBoolean(2)) // 06-12: 2 copias (un «no» deja sitio a la reserva)
                if (m.optBoolean(2)) { r.llego(m.optString(1)); rechazos.llego(m.optString(1)); salida.llego(m.optString(1)); outboxAccepted(m.optString(1)); outboxChunkAccepted(m.optString(1), r.url) } // 3268: ¿era uno de la bandeja de salida? 3281: ¿o un trozo de un archivo suyo?
                if (deAuth) { if (r.authContesta(m.optString(1), m.optBoolean(2), m.optString(3))) subscribe(r) } else if (!vieja && !r.authed && m.optBoolean(2)) { r.authed = true; if (!r.yaPidio()) subscribe(r) }
            }
            "EVENT" -> if (m.optString(1).let { it == SUB || it.startsWith(NetBgAtraso.SUB) }) { val ev = m.optJSONObject(2) ?: return; if (m.optString(1) == SUB && atraso.sobra(r, ev)) return; try { RxTurno.corre { onEvent(ev, r.takeIf { m.optString(1) == SUB }) } } catch (e: Throwable) { oido.pierde(ev.optLong("created_at") * 1000, ev.optString("id")); throw e } }
            "EOSE" -> if (m.optString(1) == SUB) { r.eose(); mira(); r.viejaEose(System.currentTimeMillis(), SUB) } else if (m.optString(1).startsWith(NetBgAtraso.SUB)) { if (m.optString(1) == NetBgRele.LARGO_SUB) r.largoFin() else atraso.acaba(m.optString(1)); r.ws?.send("[\"CLOSE\",\"${m.optString(1)}\"]") } // 3204: el relé ya mandó todo lo guardado desde el `since` pedido: queda al día
        }
    }

    // NIP-42: se firma el reto del relé con las claves de mis etiquetas (no con el NEXO ID); cuántas se firmaron
    private fun auth(r: NetBgRele): Int {
        val now = System.currentTimeMillis(); val tandas = r.porTandas(now); val mine = pubsFor(r.url); val sks = synchronized(lock) { tagSkByPub } // `lock` nunca dentro del de r
        // elegir y apuntar, de una vez (el bucle y el que lee coinciden), y todas antes de mandar la primera: su respuesta no parece la última
        val evs = synchronized(r) { r.porFirmar(mine.filter { it in sks }, now).map { p -> event(sks.getValue(p), 22242, listOf(listOf("relay", r.url), listOf("challenge", r.reto)), "").also { r.firmada(p, it.optString("id"), now) } } }
        MedidaRed.auth(r.url, evs.size, tandas); evs.forEach { r.ws?.send(JSONArray(listOf("AUTH", it)).toString()) }
        return evs.size
    }
    private fun authLimite(r: NetBgRele, msg: String, evId: String = "") {
        val now = System.currentTimeMillis()
        if (r.authLimita(msg, now, evId)) MedidaRed.limite(r.url).also { log("Relé ${host(r.url)} limita la identificación («${msg.take(90)}»): ni me identifico ni lo reabro en ${(r.authHasta(now) - now) / 1000} s; los demás siguen") }
    }

    private fun onEvent(ev: JSONObject, de: NetBgRele? = null) {
        val id = ev.optString("id"); val repe = { val by = ev.optString("content").length + 420; if (de != null && !de.enVivo()) RecibeQue.repetido(de.url, by, de.desdeMin, System.currentTimeMillis()); val ya = System.currentTimeMillis(); LibroRed.shared.repite(id.take(NetBgSaved.VIS) in vistosApp, ya - (de?.openedAt ?: 0L), ya - ev.optLong("created_at") * 1000, by); CuentaRed.shared.parte("rele", if (de?.enVivo() == true) "cop" else "rep", false, by) }; if (id.take(NetBgSaved.VIS) in vistosApp) return repe(); NetForApp.conHora(ev, System.currentTimeMillis()) // F-201: vale para lo entero, los trozos y los grupos
        synchronized(seen) { if (!seen.add(id)) return repe(); if (seen.size > 3000) seen.remove(seen.first()) }
        val ts = ev.optLong("created_at") * 1000
        val tgs = ev.optJSONArray("tags") ?: return
        var c: Contact? = null
        var toReq = false
        var grp: NetBgGrp.Tag? = null; var gp = ""
        for (i in 0 until tgs.length()) {
            val t = tgs.optJSONArray(i) ?: continue
            if (t.optString(0) == "p") {
                val p = t.optString(1)
                c = synchronized(lock) { tags[p] }
                if (c != null) break
                if (synchronized(lock) { reqTags.contains(p) || p in reqViejas }) toReq = true
                if (grp == null) { grp = synchronized(lock) { gtags[p] }; if (grp != null) gp = p }
            }
        }
        if (c == null) { if (toReq) onReqEvent(ev, ts) else grp?.let { if (NetBgGrp.signed(ev, gp)) atrasado(de, it.from, ts); onGrpEvent(ev, it, gp) } ?: oido.pierde(ts, id); return }
        val o = open(c.kraw, c.nx, me, ev.optString("content")) ?: return oido.pierde(ts, id)
        atrasado(de, c.nx, ts); since = advanceSince(since, ts, System.currentTimeMillis())   // auditoría 23-11 (S-A2): solo lo que abrió bien, nunca al futuro
        if (o.optInt("h") == 1 && !MutedChats.mudo(c.nx)) { oido.saludo(ev); escucha.guardo() }; if (NetBgGrp.solo(c)) { if (NetBgGrp.guarda(c.nx, o)) keepForApp(ev.toString()); acuses(c.nx, o); NetBgGrp.deMiembro(o, c.nx).forEach { (n, p) -> onSobre?.invoke(c.nx, c.name, n, groupOf(p), false, p) ?: onMessage(c.nx, c.name, n, false, groupOf(p), false) }; return } // F-84
        run { /* 06-12 (hallazgo 8): lo reciente cuenta como «lo oí ahora» (lo viejo del buzón no dice que esté en línea) */ val now = System.currentTimeMillis(); val t = o.optLong("t"); if (t > 0 && now - t in 0..150_000L) synchronized(rxAt) { if (t > (rxAt[c.nx] ?: 0L)) rxAt[c.nx] = t } }
        if (o.optInt("h") == 1) {
            // Fase 1: su anuncio de dónde lee (saludo de su app o de su nativo)
            o.optJSONArray("lr")?.let { a -> val t = o.optLong("t"); val l = (0 until minOf(a.length(), RelayPolicy.LECTURAS_MAX)).map { a.optString(it) }.filter { it.isNotEmpty() && it.length < 200 }
                if (t > 0) synchronized(peerReads) { val prev = peerReads[c.nx]; if (prev == null || prev.second < t) { peerReads[c.nx] = Pair(l, t); if (prev != null && prev.first != l && outbox.leeNueva(c.nx, System.currentTimeMillis()) > 0) log("Internet en segundo plano: ${c.nx} lee en otros relés: lo suyo sin ✓✓ sale otra vez allí") } } }
            // 3234: el saludo de «abrir el chat» lo contesta ya este nativo (la app dormida tardaba 5–33 s en despertar para contestar)
            val now = System.currentTimeMillis()
            if (helloReplyDue(now, o.optLong("t"), synchronized(helloAt) { helloAt[c.nx] ?: 0L }, o.optInt("r") == 1)) {
                synchronized(helloAt) { helloAt[c.nx] = now }
                publishHelloReply(c)
            }
            return
        }
        // 3336: un trozo de archivo se guarda en disco y se confirma lo guardado (el que envía no se para con esta app congelada)
        val sp = spool
        val fr = (if (sp != null) NetChunkSpool.frameOf(o.optString("p")) else null)?.takeUnless { MutedChats.deEntonces(c.nx, it.msgId, ts) } // F-90
        val ack = if (sp != null && fr != null) try { sp.add(c.nx, fr, ev.toString()).also { escucha.guardo() } } catch (e: Throwable) { null } else null
        val confirma = synchronized(acuse) { val enDisco = if (ack == null) keepForApp(NetForApp.conAviso(ev, partsOf(o).any { it.optString("n").isNotEmpty() }).toString()) else true; partsOf(o).map { acuse.toca(c.nx, it.optString("p"), it.optString("n"), enDisco, if (ack != null) sp else null) } } // F-65: qué ids van con ✓✓. 3033: para la app al volver (mensajes, confirmaciones, acciones: lo procesa como si llegara)
        if (!ack.isNullOrEmpty()) publishBlockAck(c, ack, fr!!)
        // Fase 1b (29-11, contrato B.4.3 / F8): un sobre puede traer VARIOS paquetes juntos (pp: textos y confirmaciones al mismo
        // contacto). Antes se leía UN id por sobre: con la app dormida, de los juntados solo el primero habría dado aviso y ✓✓.
        acuses(c.nx, o)
        for ((np, part) in partsOf(o).withIndex()) {
            part.optString("cs").takeIf { CS_RE.matches(it) }?.let { cs -> ccHook?.let { h -> try { h(c.nx, cs) } catch (e: Throwable) {} } }
            val n = part.optString("n").takeUnless { MutedChats.deEntonces(c.nx, it, ts) } ?: "" // F-90: ni avisa ni se confirma
            val ce = part.optString("ce")
            if (BgInbox.CALL_ID.matches(ce)) onCallEnd(c.nx, ce)
            // #130b: cl:1 = oferta de llamada (1-a-1 o invitación de grupo) → pantalla de llamada, no aviso de mensaje
            if (n.isNotEmpty()) {
                val isCall = part.optInt("cl") == 1; if (isCall) escucha.ya()
                // 3192: una oferta vieja (p. ej. leída otra vez por la escucha sin la app tras morir el proceso) ya no suena
                if (isCall && staleCall(ts)) log("Internet en segundo plano: oferta de llamada de ${c.nx} (msgId $n) de hace ${(System.currentTimeMillis() - ts) / 60000} min: ya no suena (la app la verá como perdida)")
                else { val p = part.optString("p"); val v = part.optInt("cv") == 1; onSobre?.takeUnless { isCall }?.invoke(c.nx, c.name, n, groupOf(p), v, p) ?: onMessage(c.nx, c.name, n, isCall, groupOf(p), v) }
            }
            if (n.isNotEmpty() && confirma[np] == null) RxTurno.falla() /* F-213: aún no está entero */; confirma[np]?.takeUnless { MutedChats.deEntonces(c.nx, it, ts) }?.let { if (!publishDeliveryAck(c, it)) RxTurno.falla() }; onParte?.invoke(c.nx, part.optString("p")) // D-8b: después de su aviso y su ✓✓
        }
    }

    // 3268: ¿trae la confirmación (✓✓ o leído) de algo de la bandeja de salida? Ya llegó: se deja de insistir (la app lo marca al volver). F-84b: también de un miembro
    private fun acuses(nx: String, o: JSONObject) { if (outbox.size() > 0) partsOf(o).forEach { NetOutbox.receiptOf(it.optString("p"))?.let { mid -> if (outbox.confirmed(nx, mid)) { log("Bandeja de salida: $mid confirmado por $nx (✓✓)"); outboxChanged() } } } }

    // 07-12: un sobre de un grupo mío (NetBgGrp): no se abre (el nativo no tiene la llave); queda para la app y avisa en el grupo
    // SEG-5 (07-12): aviso con grupo y remitente solo si la firma de la etiqueta cuadra (NetBgGrp.signed); si no, genérico (PORQUÉ allí)
    private fun onGrpEvent(ev: JSONObject, g: NetBgGrp.Tag, p: String) {
        keepForApp(NetForApp.conAviso(ev, true).toString())
        val nid = NetBgGrp.noticeId(ev.optString("id"))
        if (NetBgGrp.signed(ev, p)) {
            val name = contacts.firstOrNull { it.nx == g.from }?.name?.takeIf { it.isNotEmpty() } ?: known[g.from]?.takeIf { it.isNotEmpty() } ?: g.from
            log("Internet en segundo plano: sobre del grupo ${g.gid} de ${g.from} (queda para la app)")
            onMessage(g.from, name, nid, false, g.gid, false)
            return
        }
        val now = System.currentTimeMillis()
        if (now - grpGenAt < GRP_GEN_MS) { log("Internet en segundo plano: sobre de grupo sin firma de su etiqueta (queda para la app; aviso genérico ya dado)"); return }
        grpGenAt = now
        log("Internet en segundo plano: sobre de grupo sin firma de su etiqueta (build anterior o falso): aviso genérico, queda para la app")
        onMessage("", GRP_GEN_NAME, nid, false, "", false)
    }

    // 3190: llegó algo a MI buzón de solicitudes. Se abre como en la app (_onReq) y queda guardado para la app: la solicitud NO se
    // consume aquí, entra en su bandeja al volver (daForApp). Lo que la app recibió ella misma (a la vista y escuchando su buzón:
    // antes de reqSince) no vuelve a avisar; de un contacto, tampoco. El resto se avisa (el que escucha pone el aviso con su freno).
    // Al registro: el NEXO ID, nunca el contenido.
    private fun onReqEvent(ev: JSONObject, ts: Long) {
        // Seguridad 07-12: una solicitud SELLADA con mi clave (enlace de invitación nuevo) solo la abre la app: se le guarda para cuando abra
        if (ev.optString("content").startsWith("S1:")) { keepForApp(ev.toString()); log("Solicitud sellada: para la app"); if (ts >= reqSince) sellada?.invoke(me, ev.optString("content")) { avisaReq(it) }; return } // F-269: y su aviso. F-222, abajo: preguntan quién soy
        if (NetBgFicha.oye(me, ev.optString("content"), System.currentTimeMillis(), MutedChats::isBlocked, ::fichaSale)) return; val r = openReq(me, ev.optString("content")) ?: return oido.pierde(ts, ev.optString("id")); if (MutedChats.isBlocked(r.from) && !known.containsKey(r.from) && contacts.none { it.nx == r.from }) { log("Solicitud de ${r.from} (bloqueado): descartada"); return } // F-104: por si la app aún no lo mandó en known (si va ahí, se guarda sin aviso y la app la descarta)
        keepForApp(ev.toString())
        if (ts >= reqSince) avisaReq(r) }
    /** F-269: abre lo sellado para su aviso, fuera de este hilo (SolicitudSellada). */ @Volatile var sellada: ((String, String, (Req) -> Unit) -> Unit)? = null; private fun avisaReq(r: Req) {
        if (known.containsKey(r.from) || contacts.any { !it.gm && it.nx == r.from }) { log("Solicitud de ${r.from}: ya es contacto: sin aviso"); return }; if (MutedChats.isBlocked(r.from)) return
        val si = r.kind == "acc" || r.kind == "ya"; val mine = si && reqOut.contains(r.from); if (si && !mine && r.sellada) { log("Aceptación de ${r.from} que no espero: sin aviso"); return }; val all = HashMap<String, String>(known); contacts.forEach { if (!it.gm && !all.containsKey(it.nx)) all[it.nx] = it.name }
        onRequest(Req(r.from, r.name, if (mine || r.kind == "inv") r.kind else "req", if (mine) "" else ReqNotifyPolicy.twinOf(r.name, r.from, all)))
    }

    // #87 (entrega con la app CERRADA): al reconocer un sobre con un mensaje NUEVO de la pareja, devolvemos su
    // confirmación de ENTREGA (✓✓) por el mismo buzón de relés, igual que haría la app abierta (ble_ack._sendReceipt →
    // net.send): sobre {t,w,p} con p = {v:1,type:"ack",msgId,from,ts,a}, firmado con la clave de la pareja si la
    // tenemos (un contacto antiguo la ignora). Así el emisor pasa de ✓ a ✓✓ aunque este teléfono tenga la app cerrada.
    // El «leído» sigue siendo cosa de la app (al abrir el chat), como pidió el dueño.
    // 3204: por las conexiones abiertas: con datos móviles son solo los 2 relés escuchados (los demás están soltados, sin conexión), los
    // mismos primeros sanos de la lista que escucha el otro teléfono si también va con datos
    /** F-28: esa misma ✓✓ con el rechazo firmado (CallReject); ¿ya lo tiene algún relé? (RechazoNet; en su hilo) */ private val rechazos = RechazoNet(); fun rejectCall(nx: String, offer: String): Boolean = contacts.find { it.nx == nx.lowercase() && !MutedChats.isBlocked(it.nx) }?.let { publishDeliveryAck(it, offer, true) } ?: false
    /** F-233: leí esto al contestarlo desde su aviso. */ fun leido(nx: String, id: String): Boolean = contacts.find { it.nx == nx.lowercase() }?.let { publishDeliveryAck(it, id, tipo = "read_receipt") } ?: false; private fun publishDeliveryAck(c: Contact, msgId: String, no: Boolean = false, tipo: String = "ack"): Boolean {
        try {
            val now = System.currentTimeMillis()
            val ack = if (no) CallReject.payload(me, c.nx, msgId, now) { f -> ackKeys[c.nx]?.let { ackMac(it, f) } } ?: return false
            else JSONObject().put("v", 1).put("type", tipo).put("msgId", msgId).put("from", me).put("ts", now).apply { ackKeys[c.nx]?.let { put("a", ackMac(it, "$tipo|$msgId|$me|${c.nx}")) } }.toString()
            val o = JSONObject().put("t", now).put("w", 0).put("p", ack); if (no) return rechazos.paso(this, "${c.nx}|$msgId", { sealedEvent(c, o, 7 * 86400L) }) { ev -> publishEvent(ev, c.nx).also { if (it) log("Internet en segundo plano: llamada rechazada a $msgId de ${c.nx}") } }
            if (!publishSealed(c, o, 7 * 86400L) { if (ackKeys[c.nx] != null && tipo == "ack") salida.acuse(it, c.nx, msgId) }) return false   // TTL_MSG en la app (net_link._ttlFor de un ack)
            log("Internet en segundo plano: confirmación de ${if (tipo == "ack") "entrega (✓✓)" else "lectura"} a $msgId de ${c.nx}"); return true
        } catch (e: Exception) { log("Internet en segundo plano: no se pudo confirmar la entrega ($e)"); return false }
    }

    // 3336: acuse de bloque ('ba') de los trozos guardados en disco, en el mismo sobre que la app (ble_ack_incoming._sendBlockAck)
    private fun publishBlockAck(c: Contact, ack: String, f: NetChunkSpool.Frame?) {
        try {
            val body = JSONObject().put("t", System.currentTimeMillis()).put("w", 0).put("p", ack)
            if (publishSealed(c, body, 3600L) && f != null && (f.idx == f.total - 1 || f.idx % 50 == 0))
                log("Internet en segundo plano: archivo ${f.msgId} de ${c.nx}: trozo ${f.idx + 1}/${f.total} guardado sin la app y confirmado")
        } catch (e: Exception) { }
    }

    // 3234: contesta el saludo con otro saludo (h:1) marcado como respuesta (r:1: nadie lo vuelve a contestar). Es lo mismo que haría la
    // app abierta (net_link._hello), sin token ni datos de relé propio (esos los manda la app al despertar). TTL_HELLO = 600 s.
    private fun publishHelloReply(c: Contact, aviso: Boolean = false) { // SEG-3: aviso = no contesta nada: digo que cambió dónde leo
        try {
            val body = JSONObject().put("t", System.currentTimeMillis()).put("w", 0).put("h", 1).put("r", 1).put("lr", JSONArray(myReads())) // fase 1: dónde leo
            if (publishSealed(c, body, 600L, baja = true) && !aviso) log("Internet en segundo plano: saludo de ${c.nx} contestado (su app no hace falta despierta)")
        } catch (e: Exception) { log("Internet en segundo plano: no se pudo contestar el saludo ($e)") }
    }

    /** Concierto: la ubicación cifrada (con la clave del modo del que busca) para nx por los relés. false = no es contacto o sin relé. */
    fun sendCcLoc(nx: String, ccl: String): Boolean {
        val c = contacts.firstOrNull { it.nx == nx.lowercase() && !MutedChats.isBlocked(it.nx) } ?: return false // F-135: a un bloqueado, no
        return try { publishSealed(c, JSONObject().put("t", System.currentTimeMillis()).put("w", 0).put("ccl", ccl), 120L) } catch (e: Exception) { false }
    }

    // Sella `body` para la pareja y lo sube a los relés abiertos (misma etiqueta y sobre que NetLink.send). false si no hay relé abierto.
    private fun publishSealed(c: Contact, body: JSONObject, ttlSecs: Long, baja: Boolean = false, alSalir: (String) -> Unit = {}): Boolean {
        if (synchronized(lock) { relays.values.none { it.ws?.open == true } }) return false
        if (targetsFor(c.nx, baja, Secp256k1.hex(Secp256k1.xOnly(tagKey(c.kraw, c.nx, day(0))))).isEmpty()) return false // fase 1: sus relés en pausa o cerrados (02-12: o llenos este minuto): no se sella para nada
        return publishEvent(sealedEvent(c, body, ttlSecs).also { alSalir(it.optString("id")) }, c.nx, baja)
    }
    private fun sealedEvent(c: Contact, body: JSONObject, ttlSecs: Long): JSONObject {
        val b64 = seal(c.kraw, me, c.nx, body.toString())
        val tagPub = Secp256k1.hex(Secp256k1.xOnly(tagKey(c.kraw, c.nx, day(0))))
        return event(randomSk(), KIND, listOf(listOf("p", tagPub), listOf("expiration", (System.currentTimeMillis() / 1000 + ttlSecs).toString())), b64)
    }
    // Fase 1: a los relés de la política común (para nx: donde lee; nunca a uno en pausa)
    // 06-12 (docs/PRESENCIA_RELES.md condición 8, como _publishNow de la app): si sé dónde lee, HASTA 2 COPIAS aceptadas (los 2 mejores,
    // rotando; el resto de reserva por si uno no da OK en 4 s o dice que no), no a todos sus relés. PORQUÉ: con la app oculta este nativo
    // seguía mandando cada ✓✓ y saludo a los 4–6 relés del contacto y los relés nos frenaban («too many gift wraps», diag. S24 3229).
    private fun publishEvent(ev: JSONObject, nx: String?, baja: Boolean = false): Boolean {
        val open = targetRelays(nx, baja, pTagOf(ev)) // SEG-3: la etiqueta decide el par de relés
        if (open.isEmpty()) return false
        val frame = JSONArray(listOf("EVENT", ev)).toString(); RxTurno.espera(ev.optString("id"))
        if (nx != null && readsOf(nx) != null) return publishCopias(ev.optString("id"), frame, open, nx)
        var sent = false
        for (r in open) try { if (sendTo(r, frame)) sent = true } catch (e: Exception) {}
        return sent
    }
    private fun fichaSale(para: String, b64: String) = publishEvent(NetBgFicha.sobre(para, b64, System.currentTimeMillis()), null); private fun pTagOf(ev: JSONObject): String? = try { val t = ev.optJSONArray("tags"); (0 until (t?.length() ?: 0)).map { t!!.optJSONArray(it) }.firstOrNull { it != null && it.optString(0) == "p" }?.optString(1) } catch (e: Exception) { null }
    private fun sendTo(r: NetBgRele, frame: String): Boolean {
        if (r.ws?.send(frame) != true) return false
        synchronized(r.sentT) { r.sentT.addLast(System.currentTimeMillis()) }; return true
    }
    // ===== 06-12: 2 copias por sobre (RelayPolicy.Copias) =====
    private class CopiasEnvio(val c: RelayPolicy.Copias, val frame: String, val nx: String, val t0: Long, val byUrl: Map<String, NetBgRele>)
    private val copias = HashMap<String, CopiasEnvio>()
    @Volatile private var copiaRot = 0
    private val copiasTimer: java.util.Timer by lazy { java.util.Timer("NetBgCopias", true) }
    private fun publishCopias(evId: String, frame: String, open: List<NetBgRele>, nx: String): Boolean {
        val now = System.currentTimeMillis()
        val cand = open.map { r ->
            val sent = lastMin(r.sentT, now); val lim = RelayPolicy.limitePrio(RelayPolicy.cupoRele(r.cupo, host(r.url), now), "alta")
            RelayPolicy.Cand(r.url, if (r.ws?.ocupada == true) 0.1 else 0.5, RelayPolicy.cercaDelTope(sent, lim), if (lim > 0) lim - sent else Int.MAX_VALUE)
        }
        val orden = RelayPolicy.elegirCopias(cand, ++copiaRot)
        val c = RelayPolicy.Copias(orden)
        val byUrl = open.associateBy { it.url }
        val e = CopiasEnvio(c, frame, nx, now, byUrl)
        if (evId.isNotEmpty()) synchronized(copias) {
            copias[evId] = e
            if (copias.size > 300) copias.entries.removeAll { now - it.value.t0 > 60_000L }
        }
        var sent = false
        for (u in c.primeras()) { val r = byUrl[u] ?: continue; if (lanzarCopia(evId, e, r, false)) sent = true }
        synchronized(copias) { siguienteCopia(evId, e) }
        if (evId.isNotEmpty()) copiasTimer.schedule(object : java.util.TimerTask() { override fun run() { synchronized(copias) { copias.remove(evId)?.c?.cerrar() } } }, 12_000L)
        return sent
    }
    private fun lanzarCopia(evId: String, e: CopiasEnvio, r: NetBgRele, deReserva: Boolean): Boolean {
        val ok = try { sendTo(r, e.frame) } catch (x: Exception) { false }
        synchronized(copias) { e.c.enviado(r.url, ok) }
        if (!ok) return false
        if (deReserva) log("[RUTA] Otra copia de un sobre a ${e.nx} por ${host(r.url)} (la de otro relé no dio OK a tiempo o dijo que no)")
        if (evId.isNotEmpty() && e.c.hayReserva()) copiasTimer.schedule(object : java.util.TimerTask() {
            override fun run() { synchronized(copias) { if (copias[evId] === e) { e.c.tarde(r.url); siguienteCopia(evId, e) } } }
        }, RelayPolicy.COPIAS_OK_MS)
        return true
    }
    // (con copias tomado) la siguiente de la reserva que siga abierta, sin pausa y con sitio este minuto
    private fun siguienteCopia(evId: String, e: CopiasEnvio) {
        while (true) {
            val u = e.c.siguiente() ?: break
            val now = System.currentTimeMillis()
            val r = e.byUrl[u] ?: continue // (sin tomar `lock`: este hilo ya tiene `copias`)
            if (r.ws?.open != true || (r.pause?.hasta ?: 0L) > now) continue
            if (!RelayPolicy.cabePrio(lastMin(r.sentT, now), RelayPolicy.cupoRele(r.cupo, host(r.url), now), "alta")) continue
            lanzarCopia(evId, e, r, true)
        }
        if (e.c.fin && copias[evId] === e) copias.remove(evId); if (e.c.oks > 0 && (e.c.fin || !e.c.hayReserva())) RxTurno.llego(evId) // F-213: no queda otra copia por mandar
    }
    // Un relé contestó (OK true/false) a un sobre: si era una copia, cuenta y quizá sale la siguiente de la reserva
    private fun copiaRespuesta(r: NetBgRele, evId: String, ok: Boolean) = synchronized(copias) {
        val e = copias[evId] ?: run { if (ok) RxTurno.llego(evId); return@synchronized }
        e.c.respuesta(r.url, ok); siguienteCopia(evId, e)
    }
}
