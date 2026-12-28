import com.nexo.ble.*
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import kotlin.test.*

// F-248 (S24 3981: 99 «ACK timeout» y 74 «Contacto no disponible» en un día): lo que llega POR UN PUENTE con la app cerrada o congelada. El nativo solo
// avisaba (y de un sobre sellado, ni eso): ni lo guardaba ni lo confirmaba, y del primer trozo de un envío pedía otra copia sin parar. El puente lo
// volvía a mandar 24 h y al final lo tiraba. Entra por donde entra la radio: SinAppCore.onBytes.
class PorPuenteTest {
    private val yo = "nx00000001"; private val el = "nx12345678"
    private val clave = ByteArray(32) { it.toByte() }
    private val firma = { f: String -> NetBg.ackMac(clave, f) }
    private var t = 1_000_000L
    private val dir = File.createTempFile("puente", "").let { it.delete(); it.mkdirs(); it }
    private val buzon = BgInbox(File(dir, BgInbox.FILE))
    private val sent = mutableListOf<Pair<String, JSONObject>>(); private val notes = mutableListOf<BgInbox.Info>()
    private var lleno = false
    private val sink = object : SinAppCore.Sink {
        override fun send(link: String, json: String) { sent.add(link to JSONObject(json)) }
        override fun store(link: String, json: String) = !lleno && buzon.add(link, json)
        override fun storeAll(link: String, from: String, l: List<String>) = !lleno && buzon.addTrozos(link, from, l)
        override fun saved(msgId: String, from: String) = buzon.trozosDe(msgId, from)
        override fun intact(msgId: String, from: String, marca: String, n: Int) = buzon.integro(msgId, from, marca, n, yo, firma)
        override fun notify(info: BgInbox.Info, only: Boolean) { notes.add(info) }
        override fun callEnded(from: String, offer: String) {}
        override fun kxCard(): String? = null
        override fun ackSign(from: String, fields: String): String? = if (from == el) firma(fields) else null
        override fun log(level: String, msg: String) {}
    }
    private val c = SinAppCore(yo, sink) { t }
    @BeforeTest fun antes() { SobreOculto.olvida(); MutedChats.clear(); SobreOculto.claves[el] = clave }
    @AfterTest fun fin() { SobreOculto.olvida(); MutedChats.clear(); dir.deleteRecursively() }
    private fun llega(o: JSONObject, link: String = "pp") = c.onBytes(link, o.toString().toByteArray())
    private fun de(k: String, v: String) = sent.filter { it.second.optString(k) == v }.map { it.second }
    private fun hex(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
    // El sello de lo que va por un puente, como lo hace la app (sello_oculto.js, spCampos): quién, para quién, callado y el contenido entero
    private fun sh(tipo: String, id: String, q: Int, todo: String) = firma("msgp|$tipo|$id|$el|$yo|$q|${todo.length}|${hex(todo)}")

    private fun sobre(id: String = "sx0a1b2c3d4e5f60718", q: Int = 0, cuerpo: String = "S1:abc") =
        JSONObject().put("v", 1).put("type", "sx").put("to", yo).put("msgId", id).put("c", cuerpo).also { if (q == 1) it.put("q", 1) }.put("sh", sh("sx", id, q, cuerpo)).put("hp", 1)

    @Test fun sobreSellado_seGuarda_yElPuenteDejaDeInsistir() {
        llega(sobre())
        assertEquals(1, buzon.size(), "guardado en disco para la app")
        val rk = de("type", "rk").single(); assertEquals("sx0a1b2c3d4e5f60718", rk.getString("msgId")); assertEquals(yo, rk.getString("from"))
        assertTrue(de("type", "ack").isEmpty(), "al puente no se le dice de quién era")
        assertEquals(el, notes.single().from, "avisa, y con quién")
    }
    @Test fun sobreCallado_seGuardaSinAviso() {
        llega(sobre(q = 1)); assertEquals(1, buzon.size()); assertEquals(1, de("type", "rk").size); assertTrue(notes.isEmpty())
    }
    @Test fun sobreDeCualquiera_oCambiado_niSeGuardaNiSeConfirma() {
        llega(sobre().apply { remove("sh") }); llega(sobre().put("c", "S1:otro")); llega(sobre().put("q", 1)); llega(sobre().put("msgId", "sx99")); llega(sobre().put("sh", "AAAAAAAAAAAAAAAA"))
        MutedChats.set(emptyMap(), setOf(el)); llega(sobre())
        assertEquals(0, buzon.size()); assertTrue(de("type", "rk").isEmpty()); assertTrue(notes.isEmpty())
    }
    // Lo que pasa por el aire lo puede repetir cualquiera, y la hora y el número del sobre no van sellados
    @Test fun repetido_seConfirmaOtraVez_peroSeGuardaUnaSola() {
        repeat(5) { llega(sobre(), "p$it"); llega(texto().put("ts", it).put("seq", it), "p$it") }
        assertEquals(2, buzon.size()); assertEquals(10, de("type", "rk").size, "el puente que lo repite también lo suelta")
    }
    @Test fun buzonLleno_yLuegoConSitio_seGuarda() { lleno = true; llega(sobre()); lleno = false; llega(sobre()); assertEquals(1, buzon.size()) }
    @Test fun buzonLleno_sinConfirmar() { lleno = true; llega(sobre()); assertTrue(sent.isEmpty()) }

    private fun texto(id: String = "msg1798320874448abc"): JSONObject {
        val o = JSONObject().put("v", 1).put("type", "chat").put("from", "NX12345678").put("to", yo).put("msgId", id).put("payload", JSONObject().put("text", "E2:abc")).put("hp", 1)
        return o.put("sl", firma("msg|$id|$el|$yo")).put("s2", firma(SelloMarcas.campos(o, el, yo)))
    }
    @Test fun textoConNombre_seGuarda_yLaConfirmacionVuelveHastaQuienLoMando() {
        llega(texto())
        assertEquals(1, buzon.size()); assertEquals(1, de("type", "rk").size)
        val a = de("type", "ack").single(); assertEquals(el, a.getString("to")); assertEquals(yo, a.getString("from"))
        assertEquals(firma("ack|msg1798320874448abc|$yo|$el"), a.getString("a")); assertEquals(1, notes.size)
    }
    @Test fun textoSinSello_nada() {
        llega(texto().apply { remove("sl") }); assertEquals(0, buzon.size()); assertTrue(sent.isEmpty())
    }

    private fun trozos(n: Int = 6, m: String = "msg1798320874448f", fr: String = "sx:S1:Abc", att: String = "Habc", d: (Int) -> String = { "QUJD$it" }): List<JSONObject> {
        val todo = (0 until n).joinToString("") { d(it) }
        return (0 until n).map { i ->
            val o = JSONObject().put("v", 2).put("t", "c").put("m", m).put("i", i).put("n", n).put("d", d(i)).put("a", att)
            if (i == 0) { o.put("fr", fr).put("dt", yo).put("hp", 1); o.put("so", firma(SobreOculto.campos(o, el, yo))).put("sh", sh("c", m, 0, todo)) }
            o.put("k", TrozosBt.suma(o))
        }
    }
    @Test fun textoLargo_seGuardaEntero_yElPuenteLoSuelta() {
        trozos().forEach { llega(it) }
        assertEquals(6, buzon.size()); assertTrue(de("t", "n").isEmpty(), "sin pedir otra vez el primero")
        assertEquals("0-5", de("t", "ba").single { it.optInt("f") == 1 }.getString("r"))
        assertTrue(de("type", "ack").isEmpty(), "con el remitente oculto, al puente no se le dice"); assertEquals(1, notes.size)
    }
    @Test fun textoLargoConNombre_laConfirmacionVaHastaElOtro() {
        trozos(fr = "NX12345678").forEach { llega(it) }
        assertEquals(6, buzon.size()); assertEquals(el, de("type", "ack").single().getString("to"))
    }
    @Test fun textoLargo_porWifiDelPuente_igual() {
        trozos().forEach { c.onJson("lan:nxpuente00", it.toString()) }
        assertEquals(6, buzon.size()); assertEquals(1, de("t", "ba").count { it.optInt("f") == 1 })
    }
    // Un vecino que vio pasar el primero no puede dar por entregado otra cosa en su lugar: el de verdad entra después
    @Test fun contenidoCambiado_noSeConfirma_yElBuenoEntraDespues() {
        trozos().forEach { o -> if (o.getInt("i") == 3) { o.put("d", "OTRO"); o.put("k", TrozosBt.suma(o)) }; llega(o, "malo") }
        assertEquals(0, de("t", "ba").count { it.optInt("f") == 1 })
        t += 5000; trozos(att = "Hdef").forEach { llega(it, "bueno") }
        assertEquals(1, sent.count { it.first == "bueno" && it.second.optInt("f") == 1 })
        assertEquals(6, buzon.da().first.size)
    }
    @Test fun sinSuSello_soloAviso_ySinPedirElPrimeroSinParar() {
        trozos().forEach { it.remove("sh"); llega(it) }; t += 60_000; trozos().forEach { it.remove("sh"); llega(it) }
        assertEquals(0, buzon.size()); assertTrue(sent.isEmpty(), "ni se confirma ni se pide: $sent")
    }
}
