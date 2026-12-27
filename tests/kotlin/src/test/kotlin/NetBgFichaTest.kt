import com.nexo.ble.GwMarca
import com.nexo.ble.MutedChats
import com.nexo.ble.NetBg
import com.nexo.ble.NetBgFicha
import com.nexo.ble.NetBgPres
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import kotlin.test.*

/**
 * F-222 (dueño 27-12): con la app detrás o cerrada, el teléfono dice quién soy a quien me busca por mi ID. Contra el código REAL de la app
 * (net_ficha.js, vía netbg_helper.mjs ficha): Ana pregunta con su app; aquí contesta la parte nativa de Beto; la app de Ana lo comprueba.
 */
class NetBgFichaTest {
    private class App { // una cuenta de verdad, en su propio proceso
        val p: Process = ProcessBuilder("node", File("netbg_helper.mjs").absolutePath, "ficha").redirectError(ProcessBuilder.Redirect.INHERIT).start()
        private val r: BufferedReader = p.inputStream.bufferedReader(); private val w = p.outputStream.bufferedWriter()
        val yo = JSONObject(lee("YO")); val id: String = yo.getString("id")
        fun lee(que: String): String { while (true) { val l = r.readLine() ?: fail("se cerró esperando $que"); if (l.startsWith("$que ")) return l.removePrefix("$que "); if (l.startsWith("ERROR")) fail(l) } }
        fun di(k: String, v: String, que: String, mas: Boolean = false): String { w.write(JSONObject().put(k, v).put("otra", mas).toString() + "\n"); w.flush(); return lee(que) }
        fun pide(a: String, otra: Boolean = false): String = JSONObject(di("pide", a, "PIDE", otra)).getString("content")
        fun llega(s: String): JSONObject? = di("llega", s, "LLEGA").let { if (it == "null") null else JSONObject(it) }
    }
    private class Tel(var disco: String? = null) : NetBgFicha.Tel {
        private val par = KeyPairGenerator.getInstance("EC").run { initialize(ECGenParameterSpec("secp256r1")); generateKeyPair() }; var lleno = false
        override fun lee() = disco; override fun guarda(t: String): Boolean { if (lleno) return false; disco = t; return true }
        override fun pub(): String = (par.public as ECPublicKey).w.let { Base64.getEncoder().encodeToString(byteArrayOf(4) + GwMarca.fijo(it.affineX) + GwMarca.fijo(it.affineY)) }
        override fun firma(d: ByteArray) = Signature.getInstance("SHA256withECDSA").run { initSign(par.private); update(d); NetBgPres.derToRaw(sign()) }
    }
    private val b64 = { s: String -> Base64.getEncoder().encodeToString(s.toByteArray()) }
    private val salio = ArrayList<Pair<String, String>>()
    private val nadie = { _: String -> false }
    private val sale = { a: String, s: String -> salio.add(a to s); true }
    private lateinit var beto: App; private lateinit var ana: App; private lateinit var tel: Tel
    private val apps = ArrayList<App>()
    private fun app() = App().also { apps.add(it) }
    private fun mio(en: Int = 1) = JSONObject(beto.di("permite", tel.pub(), "PERMITE")).put("en", en).put("nm", b64("Beto Ruiz ñ")).put("tel", "5678").put("co", "").put("foto", "AAAA")

    @BeforeTest fun antes() { NetBgFicha.olvida(); beto = app(); ana = app(); tel = Tel(); NetBgFicha.tel = tel; salio.clear() }
    @AfterTest fun luego() { NetBgFicha.olvida(); MutedChats.clear(); apps.forEach { it.p.destroy() } }

    @Test fun contestaYLaAppLoComprueba() {
        val now = System.currentTimeMillis(); val q = ana.pide(beto.id)
        assertFalse(NetBgFicha.oye(beto.id, q, now, nadie, sale), "sin permiso de la cuenta, que la vea la app"); assertTrue(NetBgFicha.pon(mio()))
        assertTrue(NetBgFicha.oye(beto.id, q, now, nadie, sale)); assertEquals(listOf(ana.id), salio.map { it.first })
        val f = ana.llega(salio[0].second); assertNotNull(f, "la app de Ana no la dio por buena")
        assertEquals(listOf(beto.id, beto.yo.getString("pk"), "Beto Ruiz ñ", "5678", "", "AAAA"), listOf("id", "pk", "nombre", "tel", "co", "foto").map { f.getString(it) })
        assertNull(ana.llega(salio[0].second), "repetida")
        assertTrue(NetBgFicha.oye(beto.id, q, now, nadie, sale)); assertEquals(1, salio.size, "la misma pregunta, una vez")
        NetBgFicha.olvida(); NetBgFicha.tel = tel; assertTrue(NetBgFicha.oye(beto.id, q, now, nadie, sale)); assertEquals(1, salio.size, "ni tras reiniciarse el proceso")
        // lo de otros no es mío, y una solicitud de siempre sigue su camino
        assertFalse(NetBgFicha.oye("nxzzzzzzzz", q, now, nadie, sale)); assertFalse(NetBgFicha.oye(beto.id, "basura", now, nadie, sale))
    }

    @Test fun otroTelefonoNoSeHacePasar() {
        val now = System.currentTimeMillis(); val malo = Tel(); val bueno = mio(); val q = ana.pide(beto.id)
        NetBgFicha.tel = malo; assertFalse(NetBgFicha.pon(bueno), "el permiso es de otra clave")
        assertTrue(NetBgFicha.pon(JSONObject(bueno.toString()).put("rk", malo.pub()))) // forzado: la clave de otro con el permiso de Beto
        assertTrue(NetBgFicha.oye(beto.id, q, now, nadie, sale)); assertNull(ana.llega(salio[0].second), "la firma no es la autorizada")
    }

    @Test fun bloqueadosFrenosYTandas() {
        val now = System.currentTimeMillis(); assertTrue(NetBgFicha.pon(mio()))
        assertTrue(NetBgFicha.oye(beto.id, ana.pide(beto.id), now, { it == ana.id }, sale)); assertEquals(0, salio.size, "a un bloqueado, nada")
        repeat(8) { assertTrue(NetBgFicha.oye(beto.id, ana.pide(beto.id, otra = true), now, nadie, sale)) }; assertEquals(NetBgFicha.PERSONA, salio.size, "por persona y día")
        assertTrue(NetBgFicha.oye(beto.id, ana.pide(beto.id, otra = true), now - 9 * 86_400_000L, nadie, sale)); assertEquals(NetBgFicha.PERSONA, salio.size, "una de otro día")
        // con «en línea» apagado, solo por tandas de una hora; sin salir, vuelve a la siguiente
        assertTrue(NetBgFicha.pon(mio(0))); val luis = app(); salio.clear()
        assertTrue(NetBgFicha.oye(beto.id, luis.pide(beto.id), now, nadie, sale)); assertEquals(0, salio.size, "al momento, no")
        NetBgFicha.contesta(beto.id, now + 3_600_000, nadie) { _, _ -> false }; assertEquals(0, salio.size)
        NetBgFicha.contesta(beto.id, now + 3_600_001, nadie, sale); assertEquals(0, salio.size, "no salió: en la siguiente tanda")
        NetBgFicha.contesta(beto.id, now + 7_200_000, nadie, sale); assertEquals(listOf(luis.id), salio.map { it.first })
        NetBgFicha.contesta(beto.id, now + 10_800_000, nadie, sale); assertEquals(1, salio.size)
    }

    @Test fun siNoSaleSeRepiteAlMinuto() {
        val now = System.currentTimeMillis(); assertTrue(NetBgFicha.pon(mio())); var veces = 0
        assertTrue(NetBgFicha.oye(beto.id, ana.pide(beto.id), now, nadie) { _, _ -> veces++; false }); NetBgFicha.contesta(beto.id, now + 5000, nadie, sale); assertEquals(0, salio.size)
        NetBgFicha.contesta(beto.id, now + 60_000, nadie, sale); assertEquals(listOf(ana.id), salio.map { it.first }); assertEquals(1, veces)
    }

    @Test fun elTopeDelDiaYLoQueDejaLaApp() {
        val now = System.currentTimeMillis(); assertTrue(NetBgFicha.pon(mio())); val k = ana.yo.getString("pk")
        for (i in 0 until 60) assertEquals(true, NetBgFicha.encola(JSONObject().put("id", "nx" + i.toString().padStart(8, '0')).put("pk", k).put("n", i.toString().padStart(32, '0')), now), "$i")
        NetBgFicha.contesta(beto.id, now, nadie, sale); assertEquals(NetBgFicha.YA, salio.size, "al momento")
        NetBgFicha.contesta(beto.id, now + 1000, nadie, sale); assertEquals(NetBgFicha.YA, salio.size)
        NetBgFicha.contesta(beto.id, now + 3_600_000, nadie, sale); assertEquals(NetBgFicha.DIA, salio.size, "en el día")
        assertEquals(salio.size, salio.map { it.first }.toSet().size)
        tel.lleno = true; assertFalse(NetBgFicha.oye(beto.id, app().pide(beto.id), now, nadie, sale), "sin poder apuntarla, que la vea la app")
    }

    @Test fun porLaEscuchaDeVerdad() {
        // el camino entero dentro de NetBg: el evento llega, se contesta y no se le guarda a la app como solicitud
        assertTrue(NetBgFicha.pon(mio())); val bg = NetBg({ _, _, _, _, _, _ -> }, {}, { _, _ -> }, { fail("no es una solicitud") }); bg.configure(beto.id, emptyList(), 0L, emptyList())
        val ev = JSONObject(ana.di("pide", beto.id, "PIDE")); val m = NetBg::class.java.getDeclaredMethod("onReqEvent", JSONObject::class.java, Long::class.javaPrimitiveType).apply { isAccessible = true }
        m.invoke(bg, ev, System.currentTimeMillis()); assertEquals(0, bg.drainForApp().size)
        assertEquals(1, JSONObject(tel.disco!!).getJSONArray("q").length(), "sin relés queda por contestar")
        val s = NetBgFicha.sobre(ana.id, "x", System.currentTimeMillis()); assertEquals(com.nexo.ble.Secp256k1.hex(com.nexo.ble.Secp256k1.xOnly(NetBg.reqKey(ana.id, NetBg.day(0)))), s.getJSONArray("tags").getJSONArray(0).getString(1))
    }
}
