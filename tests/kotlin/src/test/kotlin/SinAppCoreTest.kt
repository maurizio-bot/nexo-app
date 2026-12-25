import com.nexo.ble.BgInbox
import com.nexo.ble.SelloMarcas
import com.nexo.ble.SinAppCore
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

// 3254 (Bluetooth en el servicio, fase 1): lo que hace el servicio con lo que llega por Bluetooth SIN la app (SinAppCore.kt)
class SinAppCoreTest {
    @kotlin.test.BeforeTest fun sinFreno() = com.nexo.ble.SobreOculto.olvida()
    private val chat = """{"v":1,"type":"chat","from":"NX12345678","to":"","ts":1,"seq":3,"msgId":"msg_1","payload":{"text":"E2:abc"},"ss":1,"nt":1,"sl":"firma(msg|msg_1|nx12345678|nx00000001)"}"""

    private class Sink : SinAppCore.Sink {
        val sent = mutableListOf<Pair<String, String>>(); val stored = mutableListOf<String>(); val notes = mutableListOf<Pair<String, Boolean>>()
        val enteros = mutableListOf<BgInbox.Info>(); override fun whole(info: BgInbox.Info) { enteros.add(info) } // D-8b
        val ended = mutableListOf<String>(); var full = false; var card: String? = null; var key = true; var broken = false
        override fun send(link: String, json: String) { sent.add(link to json) }
        override fun store(link: String, json: String): Boolean { if (full) return false; stored.add(json); return true }
        override fun notify(info: BgInbox.Info, only: Boolean) { notes.add(info.msgId to only) }
        override fun callEnded(from: String, offer: String) { ended.add("$from|$offer") }
        var intactos = true; override fun intact(msgId: String, from: String, marca: String, n: Int) = intactos
        override fun kxCard(): String? = card
        override fun ackSign(from: String, fields: String): String? = if (broken) throw IllegalArgumentException("clave vacía") else if (key) "firma($fields)" else null
        var lee: () -> Unit = {}; override fun asegura() = lee() // F-155
        var desde = 0L; override fun selloDesde(from: String) = desde
        override fun log(level: String, msg: String) {}
        var antes = emptyList<String>(); override fun saved(msgId: String, from: String) = antes // F-37
    }
    private var t = 1_000_000L
    private fun core(s: Sink) = SinAppCore("NX00000001", s) { t }
    private fun bytes(x: String) = x.toByteArray(Charsets.UTF_8)

    @Test fun mensajeEntero_alBuzon_confirmaFirmado_yAvisa() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes(chat))
        assertEquals(listOf(chat), s.stored)
        assertEquals(1, s.sent.size)
        val ack = JSONObject(s.sent[0].second)
        assertEquals("ack", ack.getString("type")); assertEquals("msg_1", ack.getString("msgId")); assertEquals("nx00000001", ack.getString("from"))
        assertEquals("firma(ack|msg_1|nx00000001|nx12345678)", ack.getString("a"))
        assertEquals(listOf("msg_1" to false), s.notes)
        assertEquals(1, c.received)
    }

    // F-155 (hallazgo de la lectura en frío de F-154): si la lectura de lo guardado falló al arrancar, se repite antes de mirar lo que llega
    @Test fun loGuardadoSinLeer_seLeeAntesDeMirarLoQueLlega() {
        val s = Sink(); val c = core(s); s.key = false; s.lee = { s.key = true }
        c.onBytes("aa", bytes(chat.replace("firma(", "falsa(")))
        assertTrue(s.stored.isEmpty(), "de un contacto, con el sello malo: descartado, no «de alguien sin clave»"); assertTrue(s.notes.isEmpty())
        c.onBytes("aa", bytes(chat)); assertEquals(1, s.stored.size)
    }

    @Test fun trozos_seJuntan_porEnlace_sinMezclarse() {
        val s = Sink(); val c = core(s)
        val other = chat.replace("msg_1", "msg_2")
        c.onBytes("aa", bytes(chat.substring(0, 40)))
        c.onBytes("bb", bytes(other.substring(0, 60)))
        c.onBytes("aa", bytes(chat.substring(40)))
        c.onBytes("bb", bytes(other.substring(60)))
        assertEquals(listOf(chat, other), s.stored)
        assertEquals(listOf("aa", "bb"), s.sent.map { it.first })
    }

    @Test fun dosMensajesEnUnaEscritura_yRestoCortadoSeDescarta() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes(chat + chat.replace("msg_1", "msg_2")))
        assertEquals(2, s.stored.size)
        // un mensaje cortado (se perdió el final) no se traga el siguiente entero (3059)
        c.onBytes("aa", bytes(chat.replace("msg_1", "msg_3").substring(0, 50)))
        c.onBytes("aa", bytes(chat.replace("msg_1", "msg_4")))
        assertEquals(3, s.stored.size); assertTrue(s.stored[2].contains("msg_4"))
        // 08-12: un objeto INTERNO que empieza como un mensaje, justo al principio de un trozo, no es un mensaje nuevo: llega entero
        val dentro = chat.replace("msg_1", "msg_7").replace("\"nt\":1", "\"nt\":1,\"zz\":{\"v\":2,\"k\":\"x\"}")
        val corte = dentro.indexOf("{\"v\":2")
        c.onBytes("aa", bytes(dentro.substring(0, corte)))
        c.onBytes("aa", bytes(dentro.substring(corte)))
        assertEquals(4, s.stored.size); assertEquals(dentro, s.stored[3])
        s.stored.removeAt(3)
        // lo pendiente sin trozos nuevos en 5 s se tira
        c.onBytes("aa", bytes(chat.replace("msg_1", "msg_5").substring(0, 50)))
        t += 6000
        c.onBytes("aa", bytes(chat.replace("msg_1", "msg_6").substring(50)))
        assertEquals(3, s.stored.size)
    }

    @Test fun accionOculta_seGuardaYConfirma_sinAviso_yLlamadaSuena() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes(chat.replace("\"nt\":1", "\"nt\":1,\"q\":1")))
        assertEquals(1, s.stored.size); assertEquals(1, s.sent.size); assertTrue(s.notes.isEmpty())
        c.onBytes("aa", bytes(chat.replace("msg_1", "msg_c").replace("\"nt\":1", "\"nt\":1,\"cl\":1,\"q\":1")))
        assertEquals(listOf("msg_c" to false), s.notes)
        c.onBytes("aa", bytes(chat.replace("msg_1", "msg_e").replace("\"nt\":1", "\"nt\":1,\"q\":1,\"ce\":\"cs0123456789ab\"")))
        assertEquals(listOf("nx12345678|cs0123456789ab"), s.ended)
    }

    @Test fun buzonLleno_niConfirmaNiAvisa() {
        val s = Sink(); s.full = true; val c = core(s)
        c.onBytes("aa", bytes(chat))
        assertTrue(s.sent.isEmpty()); assertTrue(s.notes.isEmpty()); assertEquals(0, c.received)
    }

    @Test fun sinClave_confirmaSinFirma() {
        val s = Sink(); s.key = false; val c = core(s)
        c.onBytes("aa", bytes(chat))
        assertFalse(JSONObject(s.sent[0].second).has("a"))
    }

    // Fase 2 de Bluetooth, paso 2: sin la app, la prueba de vida del enlace se contesta igual (con `aw` 0: no hay app) y no va al buzón
    @Test fun pruebaDeVida_seContestaSinLaApp_yNoVaAlBuzon() {
        val s = Sink(); val c = core(s)
        // de un contacto que lo prueba (firma de pareja): con mi NEXO ID, aw 0 y firmada
        c.onBytes("aa", bytes("""{"v":1,"type":"lp","id":"0000a001","fr":"nx12345678","aw":1,"t":"AAAAAAAAAAAAAAAA"}"""))
        assertEquals("""{"v":1,"type":"lpa","id":"0000a001"}""", s.sent[0].second, "la firma no cuadra: se contesta sin decir quién soy (12A)")
        val s2 = object : SinAppCore.Sink by Sink() {
            val out = mutableListOf<String>()
            override fun send(link: String, json: String) { out.add(json) }
            override fun hasKeys() = true
            override fun ackSign(from: String, fields: String): String? = if (from == "nx12345678") (if (fields.startsWith("lp|")) "AAAAAAAAAAAAAAAA" else "BBBBBBBBBBBBBBBB") else null
        }
        val c2 = SinAppCore("NX00000001", s2) { t }
        c2.onBytes("aa", bytes("""{"v":1,"type":"lp","id":"0000a001","fr":"nx12345678","aw":1,"t":"AAAAAAAAAAAAAAAA"}"""))
        assertEquals("""{"v":1,"type":"lpa","id":"0000a001","fr":"nx00000001","aw":0,"t":"BBBBBBBBBBBBBBBB"}""", s2.out[0])
        // de quien no es contacto (o no dice quién es): solo que el proceso vive
        c2.onBytes("aa", bytes("""{"v":1,"type":"lp","id":"0000a002","fr":"nx99999999"}"""))
        c2.onBytes("aa", bytes("""{"v":1,"type":"lp","id":"0000a003"}"""))
        assertEquals(listOf("""{"v":1,"type":"lpa","id":"0000a002"}""", """{"v":1,"type":"lpa","id":"0000a003"}"""), s2.out.drop(1))
        // una respuesta suelta (aquí nadie pregunta) no se contesta
        c2.onBytes("aa", bytes("""{"v":1,"type":"lpa","id":"0000a004","fr":"nx12345678","aw":1}"""))
        assertEquals(3, s2.out.size)
        assertTrue(s.stored.isEmpty() && s.notes.isEmpty(), "la prueba de vida no es un mensaje: ni buzón ni aviso")
    }

    @Test fun kxConTarjeta_conFreno() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes("""{"v":1,"type":"lp","id":"0000a001"}"""))
        assertEquals("""{"v":1,"type":"lpa","id":"0000a001"}""", s.sent[0].second)
        val ask = """{"v":1,"type":"kx","from":"nx12345678","pk":"x","rq":1}"""
        c.onBytes("aa", bytes(ask))
        assertEquals(1, s.sent.size, "sin tarjeta guardada no se contesta")
        s.card = """{"type":"kx","from":"nx00000001","pk":"y"}"""
        c.onBytes("aa", bytes(ask)); c.onBytes("aa", bytes(ask))
        assertEquals(2, s.sent.size, "una tarjeta cada 8 s por enlace")
        t += 9000
        c.onBytes("aa", bytes(ask))
        assertEquals(3, s.sent.size)
        assertTrue(s.stored.isEmpty())
    }

    @Test fun confirmaciones_alBuzon_yPrimerTrozoLargo_soloAviso() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes("""{"v":1,"type":"ack","msgId":"m9","from":"nx12345678","ts":1}"""))
        assertEquals(1, s.stored.size); assertTrue(s.sent.isEmpty()); assertTrue(s.notes.isEmpty())
        c.onBytes("aa", bytes("""{"v":2,"t":"f","m":"f1","i":0,"n":9,"d":"x","fr":"NX12345678","tp":"image","k":"a","sl":"firma(msg|f1|nx12345678|nx00000001)"}"""))
        assertEquals(listOf("f1" to true), s.notes); assertEquals(1, s.stored.size)
        // para otro NEXO (Jump de paso): nada
        c.onBytes("aa", bytes(chat.replace("\"to\":\"\"", "\"to\":\"nx99999999\"")))
        assertEquals(1, s.stored.size); assertEquals(1, s.notes.size)
    }

    @Test fun basura_noRompe_yEnlaceCerradoOlvidaLoPendiente() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes("no es json }}}{{{ \"\\"))
        c.onBytes("aa", ByteArray(300) { 0x7B })
        c.linkClosed("aa")
        c.onBytes("aa", bytes(chat))
        assertEquals(1, s.stored.size)
        c.onBytes("bb", bytes(chat.substring(0, 30)))
        c.linkClosed("bb")
        c.onBytes("bb", bytes(chat.substring(30)))
        assertEquals(1, s.stored.size)
        assertNull(SinAppCore.extract("   "))
        assertEquals("""{"a":"}{"}""" to "resto", SinAppCore.extract("""xx{"a":"}{"}resto"""))
    }

    // 2A (23-11, auditoría S-A1): de un contacto cuya clave tenemos, un mensaje SIN sello de pareja (o con otro) no entra al buzón, no
    // avisa y no recibe ✓✓ firmada (antes cualquiera cerca pedía la ✓✓ de un msgId visto en el aire y el mensaje se perdía con ✓✓)
    @Test fun sinSello_niBuzonNiAvisoNiConfirmacion() {
        val s = Sink(); val c = core(s)
        val noSeal = chat.replace(""","sl":"firma(msg|msg_1|nx12345678|nx00000001)"""", "")
        c.onBytes("aa", bytes(noSeal))
        val badSeal = chat.replace("firma(msg|msg_1|", "firma(msg|msg_9|")
        c.onBytes("bb", bytes(badSeal))
        assertTrue(s.stored.isEmpty()); assertTrue(s.sent.isEmpty()); assertTrue(s.notes.isEmpty())
    }

    // Sin la clave de ese contacto no se puede comprobar: como antes (buzón y aviso; la ✓✓ va sin firma y el emisor moderno la ignora)
    @Test fun sinClave_comoAntes() {
        val s = Sink(); s.key = false; val c = core(s)
        c.onBytes("aa", bytes(chat.replace(""","sl":"firma(msg|msg_1|nx12345678|nx00000001)"""", "")))
        assertEquals(1, s.stored.size); assertEquals(1, s.notes.size)
    }

    // SEG-I (22-12): por Bluetooth una llamada de verdad viaja en un mensaje con su msgId y su sello; una oferta suelta, sin msgId, se
    // saltaba el sello y hacía sonar el teléfono con el nombre de un contacto
    @Test fun llamadaSueltaSinSello_noSuena() {
        for (j in listOf("""{"type":"nexo_call","op":"offer","id":"cl123","from":"nx87654321","v":1}""", """{"type":"nexo_gcall","op":"invite","gid":"gr12345678","id":"cl9","from":"nx87654321"}""",
            """{"t":"c","i":0,"n":3,"fr":"nx87654321","cl":1}""", """{"type":"nexo_call","op":"offer","from":"nx87654321"}""")) {
            val s = Sink(); core(s).onBytes("L1", bytes(j))
            assertEquals(0, s.notes.size, "sin sello no avisa: $j"); assertEquals(0, s.stored.size)
        }
        val sinClave = Sink().also { it.key = false }
        core(sinClave).onBytes("L1", bytes("""{"type":"nexo_call","op":"offer","id":"cl123","from":"nx87654321"}"""))
        assertEquals(0, sinClave.notes.size, "una oferta suelta nunca es de verdad, tampoco de un desconocido")
        for (id in listOf(""""msgId":"a"""", """"m":"a"""")) {
            val conId = Sink().also { it.key = false }
            core(conId).onBytes("L1", bytes("""{"type":"nexo_call","op":"offer","id":"cl123",$id,"from":"nx87654321"}"""))
            assertEquals(0, conId.notes.size, "ni poniéndole un id: $id")
        }
        // la de verdad sigue sonando: mensaje con su sello
        val bien = Sink()
        core(bien).onBytes("L1", bytes("""{"type":"chat","msgId":"m1","from":"nx87654321","cl":1,"payload":"x","sl":"firma(msg|m1|nx87654321|nx00000001)"}"""))
        assertEquals(1, bien.notes.size, "la llamada con sello suena")
    }

    @Test fun sealCheck_casos() {
        val sign = { f: String -> "firma($f)" }
        assertEquals(true, BgInbox.sealCheck(chat, "NX00000001", sign = sign))
        assertEquals(false, BgInbox.sealCheck(chat, "NX00000002", sign = sign))   // para otro
        assertEquals(null, BgInbox.sealCheck(chat, "NX00000001") { null })   // sin clave
        // primer trozo de un texto largo (m / fr)
        val chunk = """{"t":"c","m":"msg_5","i":0,"n":3,"fr":"NX12345678","d":"x","sl":"firma(msg|msg_5|nx12345678|nx00000001)"}"""
        assertEquals(true, BgInbox.sealCheck(chunk, "NX00000001", sign = sign))
    }

    // El segundo sello: los mismos campos que la app (vectores comunes con selloaviso.js)
    private val vec = JSONObject(File("../vectores/sello_marcas.json").readText())
    @Test fun marcas_mismosCamposQueLaApp() {
        val l = vec.getJSONArray("casos")
        for (i in 0 until l.length()) { val c = l.getJSONObject(i); assertEquals(c.getString("campos"), SelloMarcas.campos(c.getJSONObject("o"), vec.getString("from"), vec.getString("me")), c.getString("n")) }
    }
    @Test fun entero_mismosCamposQueLaApp() {
        val l = vec.getJSONArray("enteros")
        for (i in 0 until l.length()) {
            val c = l.getJSONObject(i); val p = c.getString("texto").chunked(70); val tr = p.mapIndexed { k, d -> JSONObject(c.getJSONObject("o").toString()).put("i", k).put("n", p.size).put("d", d).put("s3", "firma(${c.getString("campos")})") }
            fun ok(x: List<JSONObject>) = SelloMarcas.entero(x, p.size, vec.getString("from"), vec.getString("me")) { "firma($it)" }
            assertTrue(ok(tr.reversed()), c.getString("n")); assertFalse(ok(tr.drop(1))); assertFalse(ok(tr.dropLast(1)))
        }
    }
    private fun sellado(o: JSONObject): JSONObject {
        val f = vec.getString("from"); val me = vec.getString("me"); val id = o.optString("msgId").ifEmpty { o.optString("m") }
        return o.put("sl", "firma(msg|$id|$f|$me)").put("s2", "firma(${SelloMarcas.campos(o, f, me)})")
    }
    private fun vale(o: JSONObject, d: Long) = BgInbox.sealCheck(o.toString(), "NX00000001", d) { "firma($it)" }
    @Test fun marcas_cambiadas_noValen() {
        val l = vec.getJSONArray("casos")
        val cambios = listOf<(JSONObject) -> Unit>({ it.put("q", 1 - it.optInt("q")) }, { it.put("cl", 1 - it.optInt("cl")) }, { it.put("cv", 1 - it.optInt("cv")) }, { it.put("ce", "cs000000000000") },
            { it.put("g", "gr00000000") }, { it.put("cs", "otra") }, { it.put("tp", "video") }, { it.put("s2", "firma(otra)") },
            { if (it.has("payload")) it.put("payload", JSONObject().put("text", "E2:otro")) else it.put("a", "zz") },
            { it.put("type", "nexo_call").put("op", "offer") }, { if (it.has("to")) it.put("to", if (it.getString("to").isEmpty()) "NX00000001" else "") else it.put("dt", "NX00000001") })
        for (i in 0 until l.length()) {
            assertEquals(true, vale(sellado(JSONObject(l.getJSONObject(i).getJSONObject("o").toString())), 0L)); assertEquals(true, vale(sellado(JSONObject(l.getJSONObject(i).getJSONObject("o").toString())), 1_798_000_000_000L))
            cambios.forEachIndexed { k, f -> for (d in listOf(0L, 1_798_000_000_000L)) assertEquals(false, vale(sellado(JSONObject(l.getJSONObject(i).getJSONObject("o").toString())).also(f), d), "caso $i cambio $k") }
        }
    }
    // Sin el segundo sello: de quien no lo ha anunciado, o preparado antes de anunciarlo, como siempre; después, no
    @Test fun marcas_versionAnterior_comoSiempre() {
        fun m(id: String) = JSONObject().put("type", "chat").put("msgId", id).put("from", "nx12345678").put("sl", "firma(msg|$id|nx12345678|nx00000001)")
        val d = 1_798_046_000_000L
        assertEquals(true, vale(m("msg1798046294744abc"), 0L)); assertEquals(true, vale(m("cs0123456789ab"), 0L))
        assertEquals(true, vale(m("msg_1798045999999_a"), d)); assertEquals(true, vale(m("sinhora"), d))
        assertEquals(false, vale(m("msg1798046294744abc"), d)); assertEquals(false, vale(m("cs0123456789ab"), d))
        val s = Sink().also { it.desde = d }; core(s).onBytes("aa", bytes(m("msg1798046294744abc").toString()))
        assertTrue(s.stored.isEmpty()); assertTrue(s.sent.isEmpty()); assertTrue(s.notes.isEmpty())
        val s0 = Sink(); core(s0).onBytes("aa", bytes(m("msg1798046294744abc").toString())); assertEquals(1, s0.stored.size)
    }
    // Lo de antes de anunciarlo (o sin hora en su id) sirve para lo que era: un mensaje. Nunca para llamar, colgar o buscar
    @Test fun marcas_loDeAntes_soloComoMensaje() {
        val d = 1_798_046_000_000L; val b36 = (d + 5000).toString(36); val a36 = (d - 5000).toString(36)
        fun m(id: String) = JSONObject().put("type", "chat").put("msgId", id).put("from", "nx12345678").put("sl", "firma(msg|$id|nx12345678|nx00000001)")
        val viejo = "msg1798045999999abc"
        assertEquals(true, vale(m(viejo), d)); assertEquals(true, vale(m(viejo).put("q", 1), d))
        for ((k, v) in listOf<Pair<String, Any>>("cl" to 1, "cv" to 1, "ce" to "cs0123456789ab", "cs" to "x")) assertEquals(false, vale(m(viejo).put(k, v), d), k)
        assertEquals(false, vale(m(viejo).put("type", "nexo_call").put("op", "offer"), d)); assertEquals(false, vale(m(viejo).put("type", "nexo_gcall").put("op", "invite"), d))
        assertEquals(false, vale(m("gcs0123456789ab"), d))
        for (id in listOf("cc${b36}abc123", "gsn${b36}abcde", "avbq1w2e3r4$b36", "gvb12345678$b36", "stmxyz$b36")) assertEquals(false, vale(m(id), d), id)
        for (id in listOf("cc${a36}abc123", "gsn${a36}abcde", "avbq1w2e3r4$a36", "gvb12345678$a36", "stmxyz$a36")) assertEquals(true, vale(m(id), d), id)
    }
    // Lo que la app no va a abrir no se guarda ni se confirma
    @Test fun marcas_loQueLaAppTiraria_noVale() {
        fun m() = sellado(JSONObject("""{"v":1,"type":"chat","from":"NX12345678","to":"","msgId":"msg1798046294744abc","payload":{"text":"E2:a","senderNexoId":"NX12345678"}}"""))
        assertEquals(true, vale(m(), 1L))
        assertEquals(false, vale(m().also { it.getJSONObject("payload").put("senderNexoId", "nx87654321") }, 1L)); assertEquals(false, vale(m().put("v", 2), 1L))
    }
    // El teléfono parte él lo que manda sin la app y alarga la marca del intento (TrozosSalida): el sello sigue valiendo
    @Test fun marcas_trozoPartidoPorElTelefono() {
        val o = sellado(JSONObject("""{"t":"f","m":"msg1798046294744abd","i":0,"n":9,"fr":"NX12345678","tp":"image","a":"q7z"}"""))
        assertEquals(true, vale(o.put("a", "q7zn6o"), 1L)); assertEquals(false, vale(o.put("a", "q8zn6o"), 1L))
    }

    // Seguridad 07-12: un error al calcular la firma (clave rota) NO es «sin clave»: el sello no se pudo comprobar → se descarta
    @Test fun sealCheck_errorDeFirma_esFalse() {
        assertEquals(false, BgInbox.sealCheck(chat, "NX00000001") { throw IllegalArgumentException("clave vacía") })
    }
    @Test fun claveRota_mensajeDescartado_sinBuzonNiAviso() {
        val s = Sink(); s.broken = true; val c = core(s)
        c.onBytes("aa", bytes(chat))
        assertEquals(0, s.stored.size); assertEquals(0, s.notes.size); assertEquals(0, s.sent.size)
    }

    // F-37: una foto, una nota de voz o un texto largo (en trozos) sin la app: antes solo salía el aviso y el otro tenía que esperar a que se abriera
    private fun fnv(o: JSONObject): String {
        var x = listOf(o.get("m"), o.get("i"), o.get("n"), o.get("d"), o.optString("th"), o.optString("fn")).joinToString("|")
        if (o.has("ro")) x += "|" + o.get("ro") + "|" + o.optString("ra")
        var h = 0x811c9dc5L
        for (c in x) h = ((h xor c.code.toLong()) * 0x01000193L) and 0xffffffffL
        return h.toString(36)
    }
    private fun trozo(i: Int, n: Int, m: String = "msg_f1", a: String = "a1", d: String = "QUJD$i", sl: String = "firma(msg|$m|nx12345678|nx00000001)", mas: (JSONObject) -> Unit = {}): String {
        val o = JSONObject().put("v", 1).put("t", "f").put("m", m).put("i", i).put("n", n).put("d", d).put("a", a)
        if (i == 0) o.put("fr", "nx12345678").put("tp", "image").put("fn", "foto.jpg").put("fs", 900).put("sl", sl).put("dn", "nx00000001")
        mas(o); return o.put("k", fnv(o)).toString()
    }
    private fun deTipo(s: Sink, k: String, v: String) = s.sent.map { JSONObject(it.second) }.filter { it.optString(k) == v }

    @Test fun archivoEnTrozos_seGuardaEntero_yLuegoSeConfirma() {
        val s = Sink(); val c = core(s)
        for (i in 0 until 6) {
            assertEquals(0, deTipo(s, "type", "ack").size, "sin ✓✓ hasta tenerlo entero")
            assertTrue(deTipo(s, "t", "ba").none { it.optInt("f") == 1 }, "sin confirmación final a medias")
            c.onBytes("aa", bytes(trozo(i, 6)))
        }
        assertEquals((0 until 6).toList(), s.stored.map { JSONObject(it).getInt("i") }, "los seis trozos, en el buzón")
        val fin = deTipo(s, "t", "ba").single { it.optInt("f") == 1 }
        assertEquals("msg_f1", fin.getString("m")); assertEquals("0-5", fin.getString("r")); assertEquals(6, fin.getInt("n"))
        assertEquals("firma(ack|msg_f1|nx00000001|nx12345678)", deTipo(s, "type", "ack").single().getString("a"))
        assertEquals(1, s.notes.size, "un solo aviso")
    }

    @Test fun textoLargoDeGrupo_avisaConElPrimero_yDiceQueEstaEnteroAlFinal() { // D-8b
        val s = Sink(); val c = core(s)
        for (i in 0 until 5) { c.onBytes("aa", bytes(trozo(i, 5) { it.put("t", "c"); if (i == 0) { it.remove("tp"); it.put("g", "grabcdefgh") } })); if (i < 4) assertTrue(s.enteros.isEmpty()) }
        assertEquals(1, s.notes.size); assertEquals("grabcdefgh", s.enteros.single().group); assertEquals("text", s.enteros.single().what); assertEquals("msg_f1", s.enteros.single().msgId)
    }

    @Test fun trozoPerdidoODanado_sePide_yNoSeConfirma() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes(trozo(0, 4))); c.onBytes("aa", bytes(trozo(2, 4)))
        assertEquals("1", deTipo(s, "t", "n").last().getString("r"), "el hueco")
        assertEquals("0,2", deTipo(s, "t", "ba").last().getString("r"))
        c.onBytes("aa", bytes(trozo(1, 4).replace("QUJD1", "QUJDx")))
        assertEquals("1", deTipo(s, "t", "n").last().getString("r")); assertEquals(2, s.stored.size, "el dañado no se guarda")
        c.onBytes("aa", bytes(trozo(1, 4))); c.onBytes("aa", bytes(trozo(3, 4)))
        assertEquals(1, deTipo(s, "type", "ack").size)
        c.onBytes("aa", bytes(trozo(3, 4))) // repetido: el otro no oyó el final
        assertEquals(2, deTipo(s, "t", "ba").count { it.optInt("f") == 1 }); assertEquals(4, s.stored.size)
    }
    @Test fun binario_llevaSusDatos() {
        val s = Sink(); val c = core(s); c.onBytes("aa", bytes(trozo(0, 2)))
        val h = JSONObject(trozo(1, 2, d = "QUJDRA==")).apply { remove("d") }.toString()
        val hb = bytes(h); val d = bytes("ABCD")
        c.onBytes("aa", byteArrayOf(com.nexo.ble.BinFrame.MARK, (hb.size shr 8).toByte(), hb.size.toByte(), 0, 0, 0, d.size.toByte()) + hb + d)
        assertEquals("QUJDRA==", JSONObject(s.stored[1]).getString("d")); assertEquals(1, deTipo(s, "type", "ack").size)
    }
    @Test fun sinSello_oConBuzonLleno_noSeConfirmaNada() {
        for (caso in listOf("malo", "sinClave", "lleno")) {
            val s = Sink(); val c = core(s); s.key = caso != "sinClave"; s.full = caso == "lleno"
            for (i in 0 until 3) c.onBytes("aa", bytes(trozo(i, 3, sl = if (caso == "malo") "otro" else "firma(msg|msg_f1|nx12345678|nx00000001)")))
            assertEquals(0, s.stored.size, caso); assertEquals(0, deTipo(s, "type", "ack").size, caso); assertEquals(0, deTipo(s, "t", "ba").size, caso)
        }
    }
    @Test fun elProcesoMurioAMedias_sigueDondeIba() {
        val s = Sink(); s.antes = listOf(trozo(0, 4), trozo(1, 4), trozo(2, 4, a = "viejo")); val c = core(s)
        c.onBytes("aa", bytes(trozo(2, 4)))
        assertEquals("0", deTipo(s, "t", "n").single().getString("r"), "pide el primero para saber de quién es")
        c.onBytes("aa", bytes(trozo(0, 4)))
        assertEquals("0-1", deTipo(s, "t", "ba").last().getString("r"), "lo del disco cuenta; lo de otro intento, no")
        c.onBytes("aa", bytes(trozo(2, 4))); c.onBytes("aa", bytes(trozo(3, 4)))
        assertEquals(listOf(2, 3), s.stored.map { JSONObject(it).getInt("i") }); assertEquals(1, deTipo(s, "type", "ack").size)
    }
    @Test fun cambiaDeEnlaceAMedias_pideElPrimeroPorElNuevo() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes(trozo(0, 3))); c.onBytes("bb", bytes(trozo(1, 3)))
        assertEquals(0, deTipo(s, "t", "n").size, "el primero sigue vivo: no se pide nada por el otro")
        t += 2000; c.onBytes("bb", bytes(trozo(1, 3)))
        assertEquals("0", deTipo(s, "t", "n").single().getString("r")); assertEquals("bb", s.sent.last().first)
        for (i in 0 until 3) c.onBytes("bb", bytes(trozo(i, 3)))
        assertEquals(1, deTipo(s, "type", "ack").size); assertEquals(3, s.stored.size)
        // y si lo que sigue es otro intento cuyo primer trozo se perdió, también se pide
        c.onBytes("aa", bytes(trozo(0, 3, m = "msg_f2"))); t += 2000; c.onBytes("aa", bytes(trozo(1, 3, m = "msg_f2", a = "a2")))
        assertEquals("msg_f2", deTipo(s, "t", "n").last().getString("m")); assertEquals("0", deTipo(s, "t", "n").last().getString("r"))
    }
    @Test fun loQueNoCabe_soloAvisa() {
        val s = Sink(); val c = core(s)
        c.onBytes("aa", bytes(trozo(0, 50_000))); c.onBytes("aa", bytes(trozo(1, 50_000)))
        assertEquals(0, s.stored.size); assertEquals(1, s.notes.size); assertEquals(0, s.sent.size)
        c.onBytes("aa", bytes(trozo(0, 3, m = "msg_ro") { it.put("ro", 500).put("ra", "x") }))
        assertEquals(1, deTipo(s, "t", "n").single().getInt("z"), "sigue algo que aquí no está: de cero")
    }
    @Test fun buzon_unIntentoCompleto_noSeTiraPorOtroAMedias() {
        val b = BgInbox(java.io.File.createTempFile("buzon", ".jsonl").apply { delete() })
        b.addTrozos("aa", "nx12345678", listOf(trozo(0, 2, a = "v"), trozo(1, 2, a = "v"))); b.addTrozos("aa", "nx12345678", listOf(trozo(0, 3, a = "w")))
        assertEquals(listOf("v", "v"), b.drain().map { JSONObject(it.json).optString("a") })
    }
    @Test fun buzon_escrituraFallida_noDejaNadaAMedias() {
        val f = java.io.File.createTempFile("buzon", ".jsonl").apply { delete() }; val b = BgInbox(f)
        assertTrue(b.add("aa", chat)); val antes = f.length()
        try {
            com.nexo.ble.AtRestStore.ioHook = { if (it.startsWith("sync:")) throw java.io.IOException("disco") }
            assertFalse(b.addTrozos("aa", "nx12345678", listOf(trozo(0, 2)))); assertEquals(antes, f.length(), "lo que no se confirmó no se queda")
            assertFalse(b.add("aa", chat)); assertEquals(antes, f.length())
        } finally { com.nexo.ble.AtRestStore.ioHook = null }
    }
    @Test fun buzon_soloElUltimoIntento_ySuTopeNoQuitaSitioALosMensajes() {
        val f = java.io.File.createTempFile("buzon", ".jsonl").apply { delete() }; val b = BgInbox(f)
        assertTrue(b.addTrozos("aa", "nx12345678", listOf(trozo(0, 3, a = "v"), trozo(1, 3, a = "v")))); assertTrue(b.add("aa", chat))
        assertTrue(b.addTrozos("aa", "nx12345678", listOf(trozo(0, 2, a = "w"), trozo(1, 2, a = "w"))))
        assertEquals(4, b.trozosDe("msg_f1", "nx12345678").size)
        assertFalse(b.addTrozos("aa", "nx12345678", List(140) { "x".repeat(60_000) })); assertTrue(b.add("aa", chat))
        assertEquals(listOf("", "w", "w", ""), b.drain().map { JSONObject(it.json).optString("a") })
    }

    // ---- F-69: por el Wi-Fi local (LanHub da cada mensaje entero; el enlace es «lan:<NEXO ID>» de esa conexión) ----
    @Test fun porWifiSinLaApp_guarda_avisa_yConfirmaSoloAlMismoContacto() {
        val s = Sink(); val c = core(s)
        c.onJson("lan:nx12345678", chat)
        assertEquals(listOf(chat), s.stored); assertEquals(listOf("msg_1" to false), s.notes)
        assertEquals("lan:nx12345678", s.sent.single().first)
        assertEquals("firma(ack|msg_1|nx00000001|nx12345678)", JSONObject(s.sent[0].second).getString("a"))
        // el mismo mensaje repetido por la conexión de otro: se guarda (lleva su sello), pero a ese no se le firma nada
        s.sent.clear(); c.onJson("lan:nx99999999", chat)
        assertEquals(2, s.stored.size); assertTrue(s.sent.isEmpty(), "sin ✓✓ a otro: ${s.sent}")
        // el reto se contesta por el mismo enlace
        c.onJson("lan:nx12345678", """{"v":1,"type":"oc","n":"${"ab".repeat(12)}","from":"nx12345678"}""")
        assertEquals("firma(or|${"ab".repeat(12)}|nx00000001|nx12345678)", JSONObject(s.sent.single().second).getString("a"))
        assertEquals("firma(ors|${"ab".repeat(12)}|nx00000001|nx12345678)", JSONObject(s.sent.single().second).getString("s"), "y que aquí recibe el nativo")
        // sin el sello de la pareja, nada
        s.sent.clear(); c.onJson("lan:nx12345678", chat.replace("firma(", "otra("))
        assertEquals(2, s.stored.size); assertTrue(s.sent.isEmpty())
    }
}
