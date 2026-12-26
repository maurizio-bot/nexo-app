import com.nexo.ble.GwMarca
import com.nexo.ble.GwRecipCaja
import com.nexo.ble.GwServe
import com.nexo.ble.GwTopes
import com.nexo.ble.NetBg
import com.nexo.ble.OutboxBle
import com.nexo.ble.OutboxChallenge
import org.json.JSONArray
import org.json.JSONObject
import kotlin.test.*

/**
 * 3321 (dueño 24-11: S24 solo con Bluetooth, la tablet con Wi-Fi y la app cerrada al lado: «nx1e29ab2f no contesta en 5 s»). El puente a
 * internet lo atiende el nativo con la app dormida o cerrada: contesta «¿tienes internet?», abre su conexión al relé y pasa los frames
 * en los dos sentidos, con los mismos límites que la app (solo mensajes privados, trozos de archivo, suscripciones a ellos, AUTH, CLOSE).
 */
class GwServeTest {
    private val T = "nxtttttttt" // la tablet (presta)
    private val A = "nxaaaaaaaa" // el S24 (sin internet)
    private val R = "wss://relay.example"

    private class Fake : OutboxBle.Link {
        val sent = ArrayList<Pair<String, JSONObject>>(); val logs = ArrayList<String>(); var full = 0
        override fun ready(mac: String) = true
        override fun send(mac: String, json: String): Boolean { if (full > 0) { full--; return false }; sent.add(mac to JSONObject(json)); return true }
        override fun log(msg: String) { logs.add(msg) }
    }
    private class Sock : GwServe.Sock {
        val up = ArrayList<String>(); var closed = false
        override fun send(text: String): Boolean { up.add(text); return true }
        override fun close() { closed = true }
    }
    private class CuentaFalsa : GwServe.Cuenta {
        var fallas = 0; val presto = ArrayList<String>(); val gente = HashMap<String, Int>()
        override fun falla() { fallas++ }
        override fun presto(de: String) { presto.add(de) }
        override fun sube(de: String, bytes: Int): Int { gente[de] = (gente[de] ?: 0) + bytes; return gente[de]!! }
        val probados = HashSet<String>(); val llegaron = ArrayList<Pair<String, String>>()
        override fun comprobado(de: String) = de in probados
        override fun pide(de: String, archivo: Boolean): String? = if ((archivo || (gente[de] ?: 0) >= 25_600) && pedidos.add(de)) "reto" else null
        override fun comprueba(de: String, d: String, ya: () -> Unit) { llegaron.add(de to d); if (d == "bien") { probados.add(de); ya() } }
        var prestado = 0L; var bolsa = 0L; var bolsaMax = 10L * 1024 * 1024; private var datos = 0L; var datosMax = 100L * 1024 * 1024
        override fun presta(bytes: Long) { prestado += bytes }
        override fun datos(bytes: Long) = (datos + bytes <= datosMax).also { if (it) datos += bytes }
        override fun datosQuedan() = datosMax - datos
        override fun bolsaHoy() = bolsa + 10L * 1024 * 1024 - bolsaMax
        override fun bolsa(bytes: Long) = (bolsa + bytes <= bolsaMax).also { if (it) bolsa += bytes }
        val pedidos = HashSet<String>()
    }
    private class Rig(urls: List<String> = listOf("wss://relay.example"), power: Boolean = true, val helpers: MutableSet<String> = mutableSetOf("nxaaaaaaaa"), topes: GwTopes = GwTopes.suelta(), val cuenta: CuentaFalsa = CuentaFalsa(), val saludos: GwMarca.Saludos = GwMarca.Saludos()) {
        var dia = 20812
        private val marcas = object : GwServe.Marcas {
            private val k = GwMarca.semilla("0f1e2d3c4b5a6978")
            override fun ofrece(enlace: String, e: String) = saludos.ofrece(k, enlace, e, dia)
            override fun recibe(enlace: String, d: String) { saludos.recibe(enlace, d, dia) }
            override fun de(enlace: String) = saludos.marca(enlace, dia)
            override fun olvida(enlace: String) = saludos.olvida(enlace)
        }
        val f = Fake(); val socks = ArrayList<Sock>(); val down = ArrayList<(String) -> Unit>(); val later = ArrayList<() -> Unit>()
        var clock = 1_000_000_000L
        var escucha = 1L // desde cuándo está en marcha la escucha (0 = parada)
        var wifi = true; var roaming = false
        val urls = ArrayList(urls)
        val gw = GwServe({ "nxtttttttt" }, { this.urls }, { wifi }, f, { power }, { true }, { it in helpers },
            { _, onText, _ -> Sock().also { socks.add(it); down.add(onText) } }, { clock }, { later.add(it) }, sleep = { clock += it }, cuenta = cuenta, escucha = { escucha }, roaming = { roaming }, topes = topes, marcas = marcas).also { g -> g.dueno = { mac -> if (mac == "s24" || mac == "dd04") "nxaaaaaaaa" else null } }
        fun runLater() { while (later.isNotEmpty()) later.removeAt(0)() }
    }
    private fun ig(op: String, from: String = A, extra: (JSONObject) -> Unit = {}) = JSONObject().put("v", 1).put("type", "ig").put("op", op).put("from", from).also(extra).toString()
    private fun hex(n: Int, c: Char = 'a') = c.toString().repeat(n)
    private fun ev(kind: Int, id: String = hex(64)) = JSONObject().put("id", id).put("pubkey", hex(64, 'b')).put("sig", hex(128, 'c')).put("kind", kind)
        .put("created_at", 1700000000).put("tags", JSONArray()).put("content", "x")
    private fun evFrame(kind: Int, id: String = hex(64)) = JSONArray().put("EVENT").put(ev(kind, id)).toString()
    private fun opened(r: Rig, mac: String = "s24"): String {
        assertTrue(r.gw.handle(mac, ig("o") { it.put("s", "0123456789ab").put("u", R) }))
        r.runLater()
        return "0123456789ab"
    }

    // F-150: al contacto se le pide el comprobante una vez, al abrirle la sesión (F-178); con él, los 50 KB no van con él
    @Test fun conElComprobanteNoHayTopeDeTextos() {
        val r = Rig(helpers = mutableSetOf()); val sid = opened(r); val gordo = evFrame(1059).replace("\"content\":\"x\"", "\"content\":\"" + "y".repeat(10_000) + "\"")
        fun sube(n: Int) { repeat(n) { r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", gordo) }) } }
        fun cts() = r.f.sent.filter { it.second.optString("op") == "ct" }
        assertEquals("reto", cts().single().second.optString("d")); assertEquals("s24", cts().single().first)
        sube(9); val antes = r.socks.single().up.size; assertTrue(antes in 5..6, "sin comprobante, se para: $antes"); assertEquals(1, cts().size)
        assertTrue(r.gw.handle("s24", ig("cp") { it.put("d", "sellado") })); assertEquals(listOf(A to "sellado"), r.cuenta.llegaron)
        r.cuenta.pedidos.clear(); sube(1); assertEquals(2, cts().size, "al rechazar por el tope también se le pide")
        r.cuenta.probados.add(A); sube(3); assertEquals(antes + 3, r.socks.single().up.size)
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1064)) }); assertEquals(antes + 4, r.socks.single().up.size)
    }
    // El código es público: quien no se comprobó no puede decir por su enlace el nombre de otro contacto que sí
    @Test fun conElNombreDeOtroNoVale() {
        val r = Rig(helpers = mutableSetOf()); val otro = "nxoootrooo"; r.cuenta.probados.add(otro)
        r.gw.handle("s24", ig("o", otro) { it.put("s", "0123456789ab").put("u", R) }); r.runLater()
        val gordo = evFrame(1059).replace("\"content\":\"x\"", "\"content\":\"" + "y".repeat(10_000) + "\"")
        repeat(9) { r.gw.handle("s24", ig("f", otro) { it.put("s", "0123456789ab").put("d", gordo) }) }
        assertTrue(r.socks.single().up.size in 5..6); assertTrue(r.f.sent.none { it.second.optString("op") == "ct" }, "ni se gasta lo que se le pide al otro")
        r.gw.handle("s24", ig("cp", otro) { it.put("d", "x") }); assertTrue(r.cuenta.llegaron.isEmpty())
    }
    // El comprobante es de quien está al otro lado del enlace, no del nombre que diga: con el de otro, sale de la bolsa
    @Test fun elComprobanteEsDelEnlace() {
        val otro = "nxoootrooo"; val r = Rig(); r.cuenta.probados.add(otro); r.cuenta.bolsaMax = 0; val sid = "0123456789ab"
        r.gw.handle("s24", ig("q", otro)); assertEquals(0, r.f.sent.last { it.second.optString("op") == "a" }.second.optInt("f"))
        r.gw.handle("s24", ig("o", otro) { it.put("s", sid).put("u", R) }); r.runLater(); assertEquals(0, r.f.sent.last { it.second.optString("op") == "k" }.second.optInt("f"))
        r.gw.handle("s24", ig("f", otro) { it.put("s", sid).put("d", evFrame(1064)) }); assertEquals(0, r.socks.single().up.size)
        val n = r.f.sent.size; r.down.single()("[\"EVENT\",\"s\",\"" + "y".repeat(20_000) + "\"]"); assertEquals(n, r.f.sent.size)
    }
    @Test fun deUnDesconocidoNiSePideNiSeMira() {
        val r = Rig(helpers = mutableSetOf()); val pa = { o: JSONObject -> o.put("pa", 1); Unit }; r.cuenta.probados.add(A)
        r.gw.handle("bb02", ig("q", A, pa)); r.gw.handle("bb02", ig("o", A) { it.put("pa", 1).put("s", "0123456789ab").put("u", R) }); r.runLater()
        val gordo = evFrame(1059).replace("\"content\":\"x\"", "\"content\":\"" + "y".repeat(10_000) + "\"")
        repeat(9) { r.gw.handle("bb02", ig("f", A) { it.put("pa", 1).put("s", "0123456789ab").put("d", gordo) }) }
        assertTrue(r.socks.single().up.size in 5..6); assertTrue(r.f.sent.none { it.second.optString("op") == "ct" }); r.gw.handle("bb02", ig("cp", A) { it.put("d", "x") }); r.runLater(); assertTrue(r.cuenta.llegaron.isEmpty())
    }

    @Test fun contestaQueSiConSusRelesAbiertos() {
        val r = Rig()
        assertTrue(r.gw.handle("s24", ig("q")), "lo atiende el nativo")
        val a = r.f.sent.single()
        assertEquals("s24", a.first); assertEquals("a", a.second.optString("op")); assertEquals(R, a.second.getJSONArray("u").getString(0))
        assertEquals(T, a.second.optString("from")); assertEquals(1, a.second.optInt("w"))
    }

    // F-124: quien pregunta de paso (pa:1, no dice quién es) recibe internet y tampoco sabe quién se lo presta
    @Test fun aUnDesconocidoDePasoLePrestaSinDecirQuienEs() {
        val r = Rig(); val de = "nxpasopas0"; val pa = { o: JSONObject -> o.put("pa", 1); Unit }
        r.gw.handle("bb02", ig("q", de, pa))
        r.gw.handle("bb02", ig("o", de) { it.put("pa", 1).put("s", "0123456789ab").put("u", R) }); r.runLater()
        r.gw.handle("bb02", ig("f", de) { it.put("pa", 1).put("s", "0123456789ab").put("d", evFrame(1059)) })
        assertEquals(1, r.socks.single().up.size); r.down.single()("[\"EOSE\",\"s\"]")
        assertEquals(listOf("a", "k", "e"), r.f.sent.map { it.second.optString("op") })
        val yo = r.f.sent.map { it.second.optString("from") }.distinct()
        assertEquals(1, yo.size, "el mismo nombre en todo el enlace"); assertTrue(Regex("^nx[0-9a-z]{8}$").matches(yo[0])); assertNotEquals(T, yo[0])
        assertTrue(r.f.sent.all { it.second.optInt("pa") == 1 && !it.second.toString().contains(T) })
        r.gw.handle("cc03", ig("q", "nxotrootr0", pa))
        assertNotEquals(yo[0], r.f.sent.last().second.optString("from"), "otro enlace, otro nombre")
        r.gw.handle("s24", ig("q")); assertEquals(T, r.f.sent.last().second.optString("from"), "a quien no pregunta de paso, como siempre")
    }

    @Test fun elNombreDePasoDuraLoQueElEnlace() {
        val r = Rig(); r.gw.contacto = { mac, _ -> mac == "s24" }
        val yo = { r.f.sent.last().second.optString("from") }
        r.gw.handle("bb02", ig("q")); val uno = yo(); assertNotEquals(T, uno, "no es contacto: no se le dice aunque no diga que va de paso")
        r.gw.handle("bb02", ig("o") { it.put("pa", 1).put("s", "0123456789ab").put("u", R) }); r.runLater()
        r.gw.contacto = { _, _ -> true }; r.gw.handle("bb02", ig("q")); assertEquals(uno, yo(), "a mitad no cambia")
        r.gw.handle("bb02", ig("f", "nxotrootr0") { it.put("s", "0123456789ab").put("d", evFrame(1059)) }); assertEquals(1, r.socks.single().up.size, "su sesión sigue aunque diga otro nombre")
        for (i in 0..250) r.gw.handle("m$i", ig("q") { it.put("pa", 1) })
        r.down.single()("[\"EOSE\",\"s\"]"); assertEquals(uno, yo(), "con sesión no pierde su nombre")
        r.gw.linkClosed("bb02"); r.gw.handle("bb02", ig("q") { it.put("pa", 1) }); assertNotEquals(uno, yo()); assertNotEquals(T, yo())
        r.gw.handle("s24", ig("q")); assertEquals(T, yo())
    }

    @Test fun loPedidoEnUnCorteNoPasaAOtroEnlace() {
        val r = Rig(); r.gw.handle("bb02", ig("q") { it.put("pa", 1) }); r.urls.clear()
        r.gw.handle("bb02", ig("o") { it.put("pa", 1).put("s", "0123456789ab").put("u", R) }); val n = r.f.sent.size
        r.gw.linkClosed("bb02"); r.urls.add(R); r.gw.netChanged(); assertEquals(n, r.f.sent.size); assertEquals(0, r.gw.sessions())
    }

    @Test fun sinInternetOSinBateriaDiceQueNo() {
        val r = Rig(urls = emptyList())
        r.gw.handle("s24", ig("q"))
        assertEquals(0, r.f.sent.single().second.getJSONArray("u").length())
        val r2 = Rig(power = false)
        r2.gw.handle("s24", ig("q"))
        assertEquals(0, r2.f.sent.single().second.getJSONArray("u").length())
    }

    @Test fun abreLaSesionYPasaLosFramesEnLosDosSentidos() {
        val r = Rig()
        val sid = opened(r)
        val k = r.f.sent.last { it.second.optString("op") == "k" }.second
        assertEquals("k", k.optString("op")); assertEquals(1, k.optInt("ok")); assertEquals(sid, k.optString("s"))
        assertTrue(r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059)) }))
        assertEquals(1, r.socks.single().up.size, "el mensaje privado sube al relé")
        val req = JSONArray().put("REQ").put("sub1").put(JSONObject().put("kinds", JSONArray().put(1059)).put("#p", JSONArray().put(hex(64, 'd')))).toString()
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", req) })
        assertEquals(2, r.socks.single().up.size, "la suscripción a mis mensajes también")
        r.down.single()("[\"EOSE\",\"sub1\"]")
        val e = r.f.sent.last().second
        assertEquals("e", e.optString("op")); assertEquals("[\"EOSE\",\"sub1\"]", e.optString("d"))
    }

    // F-150 (dueño 25-12): en roaming con datos no se presta, y no es falla mía; al salir del roaming, otra vez sí
    @Test fun enRoamingNoPresta() {
        val r = Rig(); val sid = opened(r); r.roaming = true
        fun ofrece(): Int { r.clock += 120_000; r.gw.handle("s24", ig("q") { it.put("n", 1) }); return r.f.sent.last { it.second.optString("op") == "a" }.second.getJSONArray("u").length() }
        assertEquals(0, ofrece(), "no ofrece ningún relé"); assertTrue(r.socks.single().closed, "y lo que prestaba se corta"); assertEquals(0, r.cuenta.fallas)
        r.gw.handle("s24", ig("o") { it.put("s", sid).put("u", R) }); r.runLater()
        assertEquals("roaming", r.f.sent.last { it.second.optString("op") == "k" }.second.optString("why")); assertEquals(1, r.socks.size)
        r.roaming = false; assertEquals(1, ofrece())
    }
    @Test fun elRoamingSoloSePagaPorLosDatos() {
        assertTrue(GwServe.roamingPaga(true, false, false, false), "por los datos"); assertTrue(GwServe.roamingPaga(true, true, false, true), "con un Wi-Fi sin internet, por los datos")
        assertFalse(GwServe.roamingPaga(true, true, false, false), "con Wi-Fi, sí presta"); assertFalse(GwServe.roamingPaga(true, false, true, false)); assertFalse(GwServe.roamingPaga(false, false, false, false))
    }

    @Test fun noDejaSubirOtraCosa() {
        val r = Rig()
        val sid = opened(r)
        val bad = listOf(
            evFrame(1),                                                     // una nota pública
            JSONArray().put("REQ").put("s").put(JSONObject()).toString(),   // «tráeme todo»
            JSONArray().put("REQ").put("s").put(JSONObject().put("kinds", JSONArray().put(1))).toString(),
            JSONArray().put("EVENT").put(ev(1059).put("sig", "zz")).toString(),
            "[\"COUNT\",\"x\",{}]", "no json",
        )
        bad.forEach { r.gw.handle("s24", ig("f") { o -> o.put("s", sid).put("d", it) }) }
        assertEquals(0, r.socks.single().up.size)
        assertEquals("BLOB", GwServe.allowUp(evFrame(1064)))
        assertEquals("AUTH", GwServe.allowUp(JSONArray().put("AUTH").put(ev(22242)).toString()))
        assertEquals("CLOSE", GwServe.allowUp("[\"CLOSE\",\"sub1\"]"))
        assertEquals("REQ", GwServe.allowUp(JSONArray().put("REQ").put("c").put(JSONObject().put("ids", JSONArray().put(hex(64)))).toString()))
    }

    @Test fun porLaSesionSoloHablaSuEnlace() {
        val r = Rig()
        val sid = opened(r)
        r.gw.handle("otro", ig("f") { it.put("s", sid).put("d", evFrame(1059)) })
        r.gw.handle("otro", ig("c") { it.put("s", sid) })
        assertEquals(0, r.socks.single().up.size); assertFalse(r.socks.single().closed)
        r.gw.handle("s24", ig("c") { it.put("s", sid) })
        assertTrue(r.socks.single().closed)
        assertEquals(0, r.gw.sessions())
    }

    @Test fun releDesconocidoOSidMaloNoAbre() {
        val r = Rig()
        r.gw.handle("s24", ig("o") { it.put("s", "0123456789ab").put("u", "wss://otro.example") })
        r.runLater()
        assertEquals(0, r.socks.size); assertEquals(0, r.f.sent.single().second.optInt("ok", 9))
        r.gw.handle("s24", ig("o") { it.put("s", "nohex").put("u", R) }); r.runLater()
        assertEquals(0, r.socks.size)
    }

    @Test fun topeDeMensajesPorMinutoContestaComoUnRele() {
        val r = Rig()
        val sid = opened(r)
        for (i in 0 until 41) r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059, String.format("%064x", i))) })
        assertEquals(40, r.socks.single().up.size)
        val no = JSONArray(r.f.sent.last().second.optString("d"))
        assertEquals("OK", no.getString(0)); assertFalse(no.getBoolean(2))
        r.clock += 61_000
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059, hex(64, 'e'))) })
        assertEquals(41, r.socks.single().up.size)
    }

    @Test fun colaLlenaNoPierdeNiDesordena() {
        val r = Rig()
        val sid = opened(r)
        r.f.full = 1
        r.down.single()("[\"EVENT\",\"s\",{}]")
        r.down.single()("[\"EOSE\",\"s\"]")
        assertTrue(r.f.sent.none { it.second.optString("op") == "e" }, "el EOSE no se adelanta")
        r.runLater()
        val ds = r.f.sent.filter { it.second.optString("op") == "e" }.map { it.second.optString("d") }
        assertEquals(listOf("[\"EVENT\",\"s\",{}]", "[\"EOSE\",\"s\"]"), ds)
        assertEquals(sid, r.f.sent.last().second.optString("s"))
    }

    @Test fun conLaAppALaVistaSoloSiguenSusSesiones() {
        val r = Rig()
        assertFalse(r.gw.handle("s24", ig("q"), ownedOnly = true), "lo nuevo ya lo atiende la app")
        val sid = opened(r)
        assertTrue(r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059)) }, ownedOnly = true))
        assertEquals(1, r.socks.single().up.size)
    }

    // F-178 (dueño 25-12: «todos con todos»; antes, solo a quien me ayudó): archivos a todos. Sin comprobante, de una bolsa común al día (10 MB), entera para un enlace si nadie más la usa
    @Test fun archivosATodosYSinComprobanteDeLaBolsa() {
        val r = Rig(helpers = mutableSetOf()); r.gw.handle("s24", ig("q")); assertEquals(1, r.f.sent.last { it.second.optString("op") == "a" }.second.optInt("f", 9))
        val sid = opened(r); val sube = trozos(r, sid)
        assertTrue(sube(1)); assertEquals("reto", r.f.sent.single { it.second.optString("op") == "ct" }.second.optString("d"), "el comprobante se le pide una vez")
        var n = 1; while (n < 300 && sube(1)) n++
        assertTrue(n * 60_000L in 10_200_000L..10L * 1024 * 1024, "lo que se lleva un enlace: ${n * 60} KB"); assertTrue(JSONArray(r.f.sent.last { it.second.optString("op") == "e" }.second.optString("d")).getString(3).startsWith("rate-limited"))
        r.gw.handle("s24", ig("q")); assertEquals(0, r.f.sent.last { it.second.optString("op") == "a" }.second.optInt("f", 9), "agotado: solo textos")
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059)) }); assertEquals(n + 1, r.socks.single().up.size, "los textos siguen")
        val m = r.f.sent.size; r.down.single()("[\"EVENT\",\"s\",{\"content\":\"" + "y".repeat(60000) + "\"}]"); assertEquals(m, r.f.sent.size, "lo grande que baja sale de lo mismo")
        // comprobado: sale de la bolsa y se le dice sin esperar a que pregunte
        r.cuenta.probados.add(A); r.gw.handle("s24", ig("cp") { it.put("d", "bien") }); assertEquals(1, r.f.sent.last().second.optInt("f")); assertEquals("a", r.f.sent.last().second.optString("op"))
        val antes = r.cuenta.bolsa; assertTrue(sube(1)); assertEquals(antes, r.cuenta.bolsa)
    }
    // F-182: el que pide no insiste si se le dice que no caben; y se entera solo cuando vuelven a caber
    @Test fun conElTopeDeLaHoraDiceQueNoCabenYAvisaCuandoCaben() {
        val r = Rig(); r.cuenta.probados.add(A); r.wifi = false; val sid = opened(r); val z = "z".repeat(59_000); var i = 0
        val sube = { val a = r.socks.single().up.size; r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1064, (i++).toString().padStart(64, '0')).replace("\"content\":\"x\"", "\"content\":\"$z\"")) }); r.socks.single().up.size > a }
        val dichas = { r.f.sent.filter { it.second.optString("op") == "a" }.map { it.second.optInt("f", 9) } }
        while (i < 60 && sube()) { }; assertTrue(i in 30..40, "el tope por hora: $i trozos"); assertEquals(listOf(0), dichas(), "con el no, que ya no le caben")
        assertFalse(sube()); r.gw.tick(); assertEquals(listOf(0), dichas(), "una vez")
        r.gw.handle("s24", ig("q")); assertEquals(listOf(0, 0), dichas(), "si pregunta, lo mismo")
        repeat(12) { r.clock += 300_000L; r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059)) }) }; r.gw.tick(); assertEquals(listOf(0, 0, 1), dichas(), "pasada la hora, sin que pregunte")
        assertTrue(sube())
    }
    // Lo dicho con otra oferta también cuenta como dicho: no se repite, y si después no cabe, se avisa
    @Test fun loDichoConOtraOfertaNoSeRepite() {
        val r = Rig(helpers = mutableSetOf()); r.cuenta.bolsaMax = 0; opened(r)
        val dichas = { r.f.sent.filter { it.second.optString("op") == "a" }.map { it.second.optInt("f", 9) } }
        r.gw.handle("s24", ig("cp") { it.put("d", "bien") }); r.gw.tick(); assertEquals(listOf(1), dichas())
        r.cuenta.probados.clear(); r.gw.tick(); r.gw.tick(); assertEquals(listOf(1, 0), dichas())
    }
    @Test fun preguntarConNombresInventadosNoCreaCuentas() {
        var s = ""; val r = Rig(topes = GwTopes({ s }, { s = it }))
        repeat(30) { r.gw.handle("s24", ig("q", "nxfals${it + 1000}")) }; assertEquals("", s)
    }
    // F-184: el del plugin, el de BleSinApp y la app gastan de los mismos topes; cerrar y abrir la app no da otro día entero
    @Test fun losTopesDelDiaSonUnoParaLosDosPuentesYLaApp() {
        val topes = GwTopes.suelta(); val uno = Rig(topes = topes); val dos = Rig(topes = topes)
        listOf(uno, dos).forEach { it.wifi = false; it.cuenta.probados.add(A) }
        val sube1 = trozos(uno, opened(uno)); val sube2 = trozos(dos, opened(dos))
        assertTrue(sube1(1)); topes.gasta(listOf(A, GwTopes.enlace(A, "s24")), 2L * 1024 * 1024 - 100_000, uno.clock) // lo que prestó la app
        assertFalse(sube2(1), "la hora de A ya está gastada, la prestara quien la prestara"); assertFalse(sube1(1))
        val luego = Rig(topes = topes).also { it.wifi = false; it.cuenta.probados.add(A); it.clock = uno.clock + 3_600_000L }; assertTrue(trozos(luego, opened(luego))(1), "otra hora")
    }
    @Test fun elTotalDelDiaTambienEsUno() {
        val topes = GwTopes.suelta(); val r = Rig(topes = topes); r.wifi = false; r.cuenta.probados.add(A); val sube = trozos(r, opened(r))
        topes.gasta(listOf("nxbbbbbbbb"), 40L * 1024 * 1024, r.clock); assertFalse(sube(1), "los 40 MB de hoy ya los prestó la app a otros")
        val otro = Rig(topes = topes).also { it.wifi = false; it.cuenta.probados.add(A); it.clock = r.clock + 86_400_000L }; assertTrue(trozos(otro, opened(otro))(1), "otro día")
    }
    // «Un enlace» es el teléfono que demostró quién es, como en la app, y no su dirección Bluetooth, que cambia cada pocos minutos
    @Test fun elEnlaceEsQuienLoDemostroYNoSuDireccion() {
        val r = Rig(); r.wifi = false; r.cuenta.bolsaMax = 100L * 1024 * 1024; var ok = 0
        for ((mac, nombre) in listOf("s24" to "nxuno00000", "dd04" to "nxdos00000")) { // el mismo teléfono (A), con otro nombre y desde otra dirección
            r.gw.handle(mac, ig("o", nombre) { it.put("s", "0123456789ab").put("u", R) }); r.runLater()
            for (i in 0 until 40) { val antes = r.socks.last().up.size; r.gw.handle(mac, ig("f", nombre) { it.put("s", "0123456789ab").put("d", evFrame(1064, (ok + 1).toString().padStart(64, '0')).replace("\"content\":\"x\"", "\"content\":\"" + "y".repeat(60_000) + "\"")) }); if (r.socks.last().up.size > antes) ok++ }
        }
        assertTrue(ok * 60_000L in 1_900_000L..2L * 1024 * 1024, "lo de una hora, una vez: ${ok * 60} KB")
    }
    @Test fun elComprobanteSePideAlAbrir() {
        val r = Rig(helpers = mutableSetOf()); r.gw.handle("s24", ig("o") { it.put("s", "0123456789ab").put("u", R) }); r.runLater()
        assertEquals(1, r.f.sent.count { it.second.optString("op") == "ct" })
    }
    @Test fun laBolsaEsUnaParaTodosYLosDatosTienenTopeAlMes() {
        val r = Rig(helpers = mutableSetOf()); val sube = trozos(r, opened(r)); r.cuenta.bolsaMax = 100_000
        assertTrue(sube(1)); assertFalse(sube(1), "la agotó otro o él: no hay más hoy")
        r.cuenta.probados.add(A); r.wifi = false; r.cuenta.datosMax = 100_000; assertTrue(sube(1)); assertFalse(sube(1), "mis datos del mes"); r.wifi = true; assertTrue(sube(1), "en Wi-Fi no gasta datos")
    }
    // F-178: lo mismo que decide la app (gw_presta.js, gw_link.js)
    @Test fun conLaBolsaAgotadaAlContactoSeLePideElComprobante() {
        val r = Rig(helpers = mutableSetOf()); r.cuenta.bolsaMax = 0; opened(r)
        assertEquals(0, r.f.sent.last { it.second.optString("op") == "k" }.second.optInt("f", 9)); assertEquals(1, r.f.sent.count { it.second.optString("op") == "ct" }, "si no, ya no mandaría archivos y nunca se le pediría")
        opened(r, "bb02"); assertEquals(1, r.f.sent.count { it.second.optString("op") == "ct" }, "a un desconocido, no")
    }
    @Test fun loNegadoNoGastaNada() {
        val r = Rig(helpers = mutableSetOf()); val sube = trozos(r, opened(r)); r.wifi = false; r.cuenta.datosMax = 0
        repeat(40) { assertFalse(sube(1)) }; assertEquals(0L, r.cuenta.bolsa, "sin sitio en mis datos del mes no se gasta la bolsa")
        r.cuenta.datosMax = 100L * 1024 * 1024; assertTrue(sube(1), "ni su tope por hora ni la bolsa")
    }
    @Test fun losTextosNegadosNoGastanElTotalDelDia() {
        val r = Rig(helpers = mutableSetOf()); val sid = opened(r, "bb02"); r.cuenta.gente[A] = 60_000; var n = 0
        val texto = { mac: String, s: String -> r.clock += 2_000; r.gw.handle(mac, ig("f") { it.put("s", s).put("d", evFrame(1059, (n++).toString().padStart(64, '0'))) }) }
        repeat(6_100) { texto("bb02", sid) }; assertEquals(0, r.socks.single().up.size)
        r.helpers.add(A); r.gw.handle("s24", ig("o") { it.put("s", "ca9876543210").put("u", R) }); r.runLater(); texto("s24", "ca9876543210"); assertEquals(1, r.socks.last().up.size, "el siguiente sí tiene sitio")
    }
    @Test fun conMisDatosDelMesAgotadosNoOfreceArchivos() {
        val r = Rig(); r.cuenta.probados.add(A); r.wifi = false; r.cuenta.datosMax = 60_000
        val f = { r.clock += 120_000; r.gw.handle("s24", ig("q")); r.f.sent.last { it.second.optString("op") == "a" }.second.optInt("f", 9) }
        assertEquals(0, f()); r.wifi = true; assertEquals(1, f(), "en Wi-Fi no gasta datos")
        r.wifi = false; r.gw.handle("s24", ig("cp") { it.put("d", "bien") }); assertEquals(0, r.f.sent.last().second.optInt("f", 9), "ni al dar el comprobante")
    }
    @Test fun unEventoGrandeEsArchivoYNoTexto() {
        val r = Rig(helpers = mutableSetOf()); val sid = opened(r); val d = evFrame(1059).replace("\"content\":\"x\"", "\"content\":\"" + "z".repeat(20_000) + "\"")
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", d) }); assertEquals(1, r.socks.single().up.size)
        assertEquals(d.length.toLong(), r.cuenta.bolsa); assertEquals(0, r.cuenta.gente[A] ?: 0, "no paga dos veces")
        r.down.single()("[\"OK\",\"${hex(64)}\",true,\"\"]"); assertEquals(d.length.toLong(), r.cuenta.prestado)
    }
    /** El día de cada enlace es el del teléfono, como en la app y en lo guardado, no el UTC. */
    @Test fun losTopesDelEnlaceSonDelDiaLocal() {
        val antes = java.util.TimeZone.getDefault()
        try {
            java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("GMT-6"))
            val r = Rig(helpers = mutableSetOf()); r.clock = 20_000L * 86_400_000L + 2 * 3_600_000L // 20:00 aquí, 02:00 UTC
            val sid = opened(r); var n = 0
            val sube = { r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", JSONArray().put("EVENT").put(ev(1059, (n++).toString().padStart(64, '0')).put("content", "x".repeat(9_500))).toString()) }); r.socks.last().up.size }
            repeat(7) { sube() }; assertEquals(6, r.socks.single().up.size)
            r.clock += 5 * 3_600_000L; r.cuenta.gente.clear(); opened(r); assertEquals(1, sube(), "la 1:00 de aquí ya es otro día")
        } finally { java.util.TimeZone.setDefault(antes) }
    }
    /** Lo prestado cuenta cuando el relé acepta el trozo, y el mismo trozo, una vez. */
    @Test fun loPrestadoCuentaPorTrozoAceptado() {
        val r = Rig(); r.cuenta.probados.add(A); val sid = opened(r); val a = hex(64, 'd'); val b = hex(64, 'e'); val f = { id: String -> evFrame(1064, id) }; val n = f(a).length.toLong()
        for (x in listOf(a, b, a)) r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", f(x)) })
        assertEquals(0L, r.cuenta.prestado); r.down.single()("[\"OK\",\"$a\",true,\"\"]"); assertEquals(n, r.cuenta.prestado); assertEquals(listOf(A), r.cuenta.presto)
        r.down.single()("[\"OK\",\"$b\",false,\"rate-limited\"]"); r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", f(a)) }); r.down.single()("[\"OK\",\"$a\",true,\"\"]"); assertEquals(n, r.cuenta.prestado, "ni el rechazado ni el repetido")
    }
    private fun trozos(r: Rig, sid: String): (Int) -> Boolean {
        var i = 0; val lleno = "z".repeat(60_000 - evFrame(1064).length)
        return { _ -> val antes = r.socks.single().up.size; r.clock += 3_600_000L / 30; r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1064, (i++).toString().padStart(64, '0')).replace("\"content\":\"x\"", "\"content\":\"$lleno\"")) }); r.socks.single().up.size > antes }
    }

    // 29-11 (contrato G.3; diag. S24 28-11 16:44 «no pudo abrir la sesión (relé desconocido)» durante 1 h)
    @Test fun aceptaElReleQueOfrecioAunqueYaNoEsteAbierto() {
        val r = Rig(urls = listOf(R, "wss://otro.example"))
        r.gw.handle("s24", ig("q"))                       // le ofrezco los dos
        r.urls.clear(); r.urls.add("wss://otro.example")  // el primero se me cierra (datos móviles, relé inestable)
        opened(r)                                         // pide la sesión con el primero
        val k = r.f.sent.last { it.second.optString("op") == "k" }.second
        assertEquals("k", k.optString("op")); assertEquals(1, k.optInt("ok"), "la sesión abre su propia conexión: vale lo ofrecido")
        assertEquals(1, r.socks.size)
    }
    @Test fun aUnReleQueNoConozcoDiceQueNoConMiListaDeAhora() {
        val r = Rig(urls = listOf("wss://otro.example"))
        opened(r)                                         // pide R, que ni ofrecí ni tengo
        val k = r.f.sent.last().second
        assertEquals(0, k.optInt("ok")); assertEquals("relé desconocido", k.optString("why"))
        assertEquals("wss://otro.example", k.getJSONArray("u").getString(0), "el «no» lleva mi lista de ahora")
        assertEquals(0, r.socks.size)
    }

    @Test fun sinInternetSeCierranLasSesiones() {
        val r = Rig()
        opened(r)
        r.urls.clear()
        r.gw.tick()
        assertFalse(r.socks.single().closed, "06-12: un «sin internet» recién empezado es un cambio de red: no se corta al momento")
        r.clock += GwServe.SRV_BLIP_MS + 1
        r.gw.tick()
        assertTrue(r.socks.single().closed)
        assertEquals("x", r.f.sent.last().second.optString("op"))
    }

    // ---- 06-12 (auditoría, hallazgo 3): el blip y la cola como la app (gw_link.js), con el vector común ----
    @Test fun losTiemposSonLosDelVectorComunConLaApp() {
        val v = JSONObject(java.io.File("../vectores/gw_puente.json").readText())
        assertEquals(v.getLong("SRV_BLIP_MS"), GwServe.SRV_BLIP_MS)
        assertEquals(v.getLong("TX_BUSY_MS"), GwServe.TX_BUSY_MS)
        assertEquals(v.getLong("TX_BUSY_MAX_MS"), GwServe.TX_BUSY_MAX_MS)
        assertEquals(v.getInt("TX_QUEUE_MAX"), GwServe.TX_QUEUE_MAX)
        assertEquals(v.getInt("SRV_MAX_SESSIONS"), GwServe.SRV_MAX_SESSIONS)
        assertEquals(v.getLong("SRV_IDLE_MS"), GwServe.SRV_IDLE_MS)
    }
    @Test fun cambioDeRedNoCortaLaSesion() {
        val r = Rig()
        opened(r)
        r.urls.clear()                       // pasa de Wi-Fi a datos: sus relés se cierran un momento
        r.gw.tick(); r.clock += 10_000; r.gw.tick()
        assertFalse(r.socks.single().closed, "a los 10 s sigue (rojo antes: se cortaba al primer «sin internet»)")
        r.urls.add(R); r.gw.netChanged()     // vuelven sus relés
        r.clock += 20_000; r.gw.tick()
        assertFalse(r.socks.single().closed, "volvió el internet: la sesión sigue")
    }
    @Test fun contrapruebaCorteDe20sSiCierra() {
        val r = Rig()
        opened(r)
        r.urls.clear()
        r.gw.tick(); r.clock += 20_000; r.gw.tick()
        assertTrue(r.socks.single().closed, "20 s sin internet: ya no es un cambio de red, se cierra")
    }
    @Test fun sesionPedidaEnElCorteSeAbreAlVolver() {
        val r = Rig()
        r.urls.clear(); r.gw.tick()
        r.gw.handle("s24", ig("o") { it.put("s", "0123456789ab").put("u", R) })
        assertFalse(r.f.sent.any { it.second.optString("op") == "k" && it.second.optInt("ok") == 0 }, "no se dice «no» en el corte")
        r.urls.add(R); r.gw.netChanged(); r.runLater()
        val k = r.f.sent.last { it.second.optString("op") == "k" }.second
        assertEquals(1, k.optInt("ok"), "al volver su internet se abre")
    }
    @Test fun sesionPedidaEnElCorteDiceNoAlVencer() {
        val r = Rig()
        r.urls.clear(); r.gw.tick()
        r.gw.handle("s24", ig("o") { it.put("s", "0123456789ab").put("u", R) })
        r.runLater() // el respaldo duerme hasta vencer el margen y repasa
        val k = r.f.sent.last { it.second.optString("op") == "k" }.second
        assertEquals(0, k.optInt("ok")); assertEquals("sin internet", k.optString("why"))
    }
    @Test fun colaLlenaEsperaComoLaAppYNoSaltaFrames() {
        val r = Rig()
        opened(r)
        r.f.full = 100                       // 100 intentos × 400 ms = 40 s (< 60 s): antes se soltaba el frame a los 10 s
        r.down.single()("[\"EVENT\",\"s\",{}]")
        r.down.single()("[\"EOSE\",\"s\"]")
        r.runLater()
        val ds = r.f.sent.filter { it.second.optString("op") == "e" }.map { it.second.optString("d") }
        assertEquals(listOf("[\"EVENT\",\"s\",{}]", "[\"EOSE\",\"s\"]"), ds, "los dos, en orden: ninguno se tira")
    }
    @Test fun bluetoothQueNoAvanzaCierraLaSesionEnVezDeSaltar() {
        val r = Rig()
        opened(r)
        r.f.full = 1_000_000
        r.down.single()("[\"EVENT\",\"s\",{}]")
        r.down.single()("[\"EOSE\",\"s\"]")
        r.runLater()
        assertTrue(r.socks.single().closed, "a los 60 s sin avanzar: se cierra (el que pide reabre y vuelve a pedir)")
        assertEquals(0, r.gw.sessions())
    }

    // SEG-S: quien pregunta diciendo ser un contacto mío no sabe quién soy hasta demostrarlo
    private val clave = ByteArray(32) { 5 }
    private fun bandeja(f: Fake, sabe: Boolean): OutboxBle {
        val bg = NetBg({ _, _, _, _, _, _ -> }, { })
        if (sabe) OutboxChallenge.nuevos.add(A) else OutboxChallenge.nuevos.clear()
        return OutboxBle({ T }, { bg }, { if (it == A) clave else null }, f).also { it.gw = GwServe({ T }, { listOf(R) }, { true }, f, cuenta = CuentaFalsa().apply { probados.add(A); bolsaMax = 0 }) }
    }
    @AfterTest fun limpia() { OutboxChallenge.nuevos.clear() }
    private fun nadaMio(f: Fake) = assertTrue(f.sent.none { it.second.toString().contains(T) }, "mi ID salió: ${f.sent}")
    @Test fun quienDiceSerUnContactoNoSabeQuienSoySinDemostrarlo() {
        val f = Fake(); val o = bandeja(f, true)
        assertTrue(o.heard("bb02", ig("q"))); assertTrue(o.heard("bb02", ig("o") { it.put("s", "0123456789ab").put("u", R) }))
        nadaMio(f); val reto = f.sent.single().second; assertEquals("oc", reto.getString("type")); assertFalse(reto.has("from"))
        o.heard("bb02", JSONObject().put("v", 1).put("type", "or").put("n", reto.getString("n")).put("a", "AAAAAAAAAAAAAAAA").toString()); nadaMio(f); assertEquals(1, f.sent.size)
    }
    // F-150: a uno de una versión anterior se le contesta ya, como siempre, y a la vez se le pide que lo demuestre: sin eso, con la app cerrada, el
    // comprobante que dio no valía
    @Test fun aUnoDeAntesSeLeContestaYSeLePideQueLoDemuestre() {
        val f = Fake(); val o = bandeja(f, false); assertTrue(o.heard("s24", ig("q")))
        assertEquals(0, f.sent.single { it.second.optString("op") == "a" }.second.optInt("f")); val reto = f.sent.single { it.second.optString("type") == "oc" }.second
        val r = OutboxChallenge.answer(reto.toString(), A, ids = { listOf(C, T) }) { nx, x -> if (nx == T) NetBg.ackMac(clave, x) else NetBg.ackMac(ByteArray(32) { 9 }, x) }
        assertNotNull(r); o.heard("s24", r); o.heard("s24", ig("q")); assertEquals(1, f.sent.last { it.second.optString("op") == "a" }.second.optInt("f"), "ya se sabe que es él")
    }
    @Test fun elContactoDeVerdadLoDemuestraYSeLeContestaLoQuePregunto() {
        val f = Fake(); val o = bandeja(f, true); o.heard("s24", ig("q"))
        val r = OutboxChallenge.answer(f.sent.single().second.toString(), A, ids = { listOf(C, T) }) { nx, x -> if (nx == T) NetBg.ackMac(clave, x) else NetBg.ackMac(ByteArray(32) { 9 }, x) }
        assertNotNull(r); assertFalse(r.contains(A), "la respuesta tampoco dice quién es: puede ser un reto repetido por otro"); o.heard("s24", r)
        val a = f.sent.last().second; assertEquals("a", a.optString("op")); assertEquals(T, a.optString("from")); assertEquals(2, f.sent.size)
        o.heard("s24", ig("q")); assertEquals(3, f.sent.size, "ya comprobado: directo")
    }
    @Test fun seCierraElEnlaceYLoPreguntadoNoPasaAlSiguiente() {
        val f = Fake(); val o = bandeja(f, true); val de = { m: JSONObject -> OutboxChallenge.answer(m.toString(), A, ids = { listOf(T) }) { _, x -> NetBg.ackMac(clave, x) }!! }
        o.heard("s24", ig("w") { it.put("t", "x") }); o.heard("s24", ig("q")); o.closed("s24")
        o.heard("s24", ig("o") { it.put("s", "0123456789ab").put("u", "wss://otro") }); val n = f.sent.size
        o.heard("s24", de(f.sent.last().second)); assertEquals(listOf("k"), f.sent.drop(n).map { it.second.optString("op") }, "solo lo preguntado por este enlace")
        o.closed("s24"); o.heard("s24", ig("q")); assertEquals("oc", f.sent.last().second.optString("type"), "enlace nuevo: lo tiene que demostrar otra vez")
    }
    @Test fun loQueCerroAntesDeDemostrarloNoSeAbreYElRetoPerdidoSeRepite() {
        val f = Fake(); val o = bandeja(f, true); var t = 1_000_000_000L; val luego = ArrayList<() -> Unit>(); var vueltas = 0
        val gw = GwServe({ T }, { listOf(R) }, { false }, f, now = { t }, async = { luego.add(it) }, sleep = { t += it; if (++vueltas == 3) throw InterruptedException() }); o.gw = gw
        var pide = 0; gw.espera = { _, _ -> pide++; true }
        gw.handle("s24", ig("o") { it.put("s", "0123456789ab").put("u", R) }); gw.handle("s24", ig("q")); assertEquals(1, luego.size); assertEquals(2, pide)
        luego.removeAt(0)(); assertEquals(4, pide, "se lo vuelve a pedir")
        gw.handle("s24", ig("c") { it.put("s", "0123456789ab") }); gw.espera = { _, _ -> false }; gw.probado("s24")
        assertEquals(0, gw.sessions()); assertEquals(listOf("a"), f.sent.map { it.second.optString("op") })
    }
    @Test fun conUnaVersionAnteriorComoSiempre() {
        val f = Fake(); val o = bandeja(f, false); o.heard("s24", ig("q"))
        val x = f.sent.filter { it.second.optString("type") == "ig" }.single().second; assertEquals("a", x.optString("op")); assertEquals(T, x.optString("from")) // (y además se le pide que lo demuestre)
    }
    private val C = "nxcccccccc"

    @Test fun laBandejaNativaLoPasaAlPuenteYNoALaApp() {
        val f = Fake()
        val bg = NetBg({ _, _, _, _, _, _ -> }, { })
        val o = OutboxBle({ T }, { bg }, { null }, f)
        assertFalse(o.heard("s24", ig("q")), "sin puente: lo de siempre (lo ve la app)")
        o.gw = GwServe({ T }, { listOf(R) }, { false }, f)
        assertTrue(o.heard("s24", ig("q")))
        assertEquals("a", f.sent.last().second.optString("op"))
        assertFalse(o.heard("s24", ig("f") { it.put("s", "0123456789ab").put("d", evFrame(1059)) }), "una sesión que abrió la app: a la app")
    }

    // ---- F-150: quien presta lleva la cuenta (gemelo en la app: tests/sim/gwpresta.js) ----
    private val conAlgo = { o: JSONObject -> o.put("n", 1); Unit }

    @Test fun quePidanYNoHayaInternetCuentaUnaFalla() {
        val r = Rig(urls = emptyList())
        r.gw.handle("s24", ig("q", extra = conAlgo)); assertEquals(0, r.cuenta.fallas, "acaba de cortarse: puede ser un cambio de red")
        r.clock += 20_000; r.gw.handle("s24", ig("q")); assertEquals(0, r.cuenta.fallas, "no tiene nada que mandar")
        r.gw.handle("s24", ig("q", extra = conAlgo)); assertEquals(1, r.cuenta.fallas)
    }

    @Test fun sinBateriaConInternetOSinEscuchaNoEsFalla() {
        for (r in listOf(Rig(power = false), Rig(), Rig(urls = emptyList()).also { it.escucha = 0L })) {
            for (i in 0..3) { r.gw.handle("s24", ig("q", extra = conAlgo)); r.clock += 20_000 }
            assertEquals(0, r.cuenta.fallas)
        }
        val r = Rig(urls = emptyList()); r.gw.handle("s24", ig("q", extra = conAlgo))
        r.clock += 3_600_000; r.escucha = r.clock - 5_000 // la escucha estuvo parada (la app a la vista) y acaba de volver a arrancar
        r.gw.handle("s24", ig("q", extra = conAlgo)); assertEquals(0, r.cuenta.fallas, "aún no ha dado tiempo a abrir un relé")
    }

    @Test fun soloCuentaComoPrestadoLoQueElReleAcepta() {
        val r = Rig(); val sid = opened(r); val id = hex(64, '1')
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059, id)) })
        assertEquals(0, r.cuenta.presto.size, "abrir y subir no basta")
        r.down.single()("[\"OK\",\"${hex(64, '2')}\",true,\"\"]"); r.down.single()("[\"OK\",\"$id\",false,\"blocked\"]")
        assertEquals(0, r.cuenta.presto.size)
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", evFrame(1059, id)) })
        r.down.single()("[\"OK\",\"$id\",true,\"\"]"); assertEquals(listOf(A), r.cuenta.presto)
    }

    @Test fun aQuienNoMeAyudoLeSubo50KBAlDia() {
        val r = Rig(helpers = mutableSetOf()); val sid = opened(r); var n = 0
        val gordo = { i: Int -> JSONArray().put("EVENT").put(ev(1059, i.toString().padStart(64, '0')).put("content", "x".repeat(9_500))).toString() }
        val sube = { r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", gordo(n++)) }); r.socks.last().up.size }
        for (i in 1..6) assertEquals(i, sube()) // ~10 KB cada uno: el que cruza el tope sale
        assertEquals(6, sube(), "el siguiente espera")
        val no = r.f.sent.last().second.optString("d"); assertTrue(no.contains("false") && no.contains("rate-limited"), no)
        assertTrue(r.cuenta.gente[A]!! in 50 * 1024..70 * 1024)
        // otro nombre por el mismo enlace: el mismo teléfono
        r.gw.handle("s24", ig("o", "nxotrootr0") { it.put("s", "ba9876543210").put("u", R) }); r.runLater()
        r.gw.handle("s24", ig("f", "nxotrootr0") { it.put("s", "ba9876543210").put("d", gordo(90)) }); assertEquals(0, r.socks.last().up.size)
        // el mismo nombre por otro enlace: la misma persona
        r.gw.handle("dd04", ig("o") { it.put("s", "ca9876543210").put("u", R) }); r.runLater()
        r.gw.handle("dd04", ig("f") { it.put("s", "ca9876543210").put("d", gordo(91)) }); assertEquals(0, r.socks.last().up.size)
        r.helpers.add(A) // me ayudó: sin ese tope
        r.gw.handle("dd04", ig("f") { it.put("s", "ca9876543210").put("d", gordo(92)) }); assertEquals(1, r.socks.last().up.size)
    }

    @Test fun conUnContactoSeDicenCifradoComoVaSuCompania() {
        val dichos = mutableListOf<String>(); val f = Fake(); var clock = 0L
        val gw = GwServe({ T }, { listOf(R) }, { false }, f, now = { clock }, vecinos = object : GwServe.Vecinos {
            override fun dice(a: String, abre: Boolean) = "sello-$a-$abre"
            override fun oye(de: String, enlace: String, d: String) { dichos.add("$de|$enlace|$d") }
        })
        val r = { f.sent.map { it.second }.filter { it.optString("op") == "r" } }
        gw.handle("s24", ig("q")); assertEquals("sello-$A-true", r().single().optString("d"))
        clock += 60_000; gw.handle("s24", ig("q")); assertEquals(1, r().size, "no en cada pregunta"); clock += 600_000; gw.handle("s24", ig("q")); assertEquals(2, r().size)
        assertTrue(gw.handle("s24", ig("r") { it.put("d", "abc") })); assertEquals(listOf("$A|s24|abc"), dichos)
        gw.handle("ee05", ig("q", "nxotrootr0") { it.put("pa", 1) }); assertEquals(2, r().size, "a un desconocido, nada")
        gw.handle("ee05", ig("r", "nxotrootr0") { it.put("d", "abc").put("pa", 1) }); assertEquals(1, dichos.size)
    }

    // ----- F-192: el mismo teléfono al reconectar -----
    private val gordoPaso = evFrame(1059).replace("\"content\":\"x\"", "\"content\":\"" + "y".repeat(10_000) + "\"")
    /** Un desconocido por un enlace nuevo, como lo hace su app: 'q' con llave, 'm' con la marca, 'o' y [n] sobres de unos 10 KB. id null = versión vieja. Cuántos salen. */
    private fun dePasoSube(r: Rig, mac: String, id: String?, n: Int, de: String = "nx" + mac.padEnd(8, 'z')): Int {
        val pide = GwMarca.Saludos(); val pa = { o: JSONObject -> o.put("pa", 1); Unit }; val desde = r.f.sent.size
        r.gw.handle(mac, ig("q", de) { pa(it); if (id != null) it.put("e", pide.pregunta("x")) })
        val a = r.f.sent.drop(desde).last { it.first == mac && it.second.optString("op") == "a" }.second
        if (id == null) { assertFalse(a.has("t")); assertFalse(a.has("e")) }
        else a.optString("t").takeIf { it.isNotEmpty() }?.let { t -> pide.responde(GwMarca.semilla(id), "x", a.optString("e"), t, r.dia)?.let { x -> r.gw.handle(mac, ig("m", de) { pa(it); it.put("d", x.d) }) } }
        val sid = mac.map { "%02x".format(it.code) }.joinToString("").padEnd(12, '0').take(12)
        r.gw.handle(mac, ig("o", de) { pa(it); it.put("s", sid).put("u", R) }); r.runLater()
        repeat(n) { r.gw.handle(mac, ig("f", de) { pa(it); it.put("s", sid).put("d", gordoPaso) }) }
        return r.socks.last().up.size
    }
    private fun paso(topes: GwTopes = GwTopes.suelta(), cuenta: CuentaFalsa = CuentaFalsa()) = Rig(helpers = mutableSetOf(), topes = topes, cuenta = cuenta)

    @Test fun diezReconexionesDelMismoTelefonoSonUnaCuenta() {
        val r = paso(); var suma = 0
        for (i in 0 until 10) { suma += dePasoSube(r, "aa0$i", "a1b2c3d4e5f60718", 2); r.gw.linkClosed("aa0$i") }
        assertTrue(suma in 5..6, "50 KB en total y no por conexión: $suma sobres de 10 KB")
        assertTrue(dePasoSube(r, "bb01", "1111222233334444", 9) in 5..6, "otro teléfono tiene los suyos")
        r.dia++; r.cuenta.gente.clear(); assertTrue(dePasoSube(r, "aa11", "a1b2c3d4e5f60718", 9) in 5..6, "y al día siguiente, otra vez")
    }

    @Test fun losQueNoDanMarcaCompartenUna() {
        val r = paso(); val uno = dePasoSube(r, "cc01", null, 3); val dos = dePasoSube(r, "cc02", null, 9)
        assertEquals(3, uno); assertTrue(uno + dos in 5..6, "entre los dos: ${uno + dos}")
        assertTrue(dePasoSube(r, "cc03", "a1b2c3d4e5f60718", 9) in 5..6, "quien da la marca no paga por ellos")
    }

    @Test fun enUnEnlaceUnaSolaMarcaAlDia() {
        val s = GwMarca.Saludos(); val p = GwMarca.Saludos(); val o = s.ofrece(GwMarca.semilla("0f1e2d3c4b5a6978"), "m1", p.pregunta("x"), 20812)!!
        fun d(id: String) = p.responde(GwMarca.semilla(id), "x", o.e, o.t, 20812)!!.d
        assertTrue(s.recibe("m1", d("a1b2c3d4e5f60718"), 20812)); val una = s.marca("m1", 20812); s.recibe("m1", d("1111222233334444"), 20812); assertEquals(una, s.marca("m1", 20812))
    }

    @Test fun unContactoDeAntesQuePreguntoDePasoLlevaSuCuenta() {
        val r = paso(); assertTrue(dePasoSube(r, "cc01", null, 9) in 5..6) // los desconocidos ya la gastaron
        r.gw.handle("cc02", ig("q", "nxzzzzzzzz") { it.put("pa", 1) }); r.gw.contacto = { m, n -> m == "cc02" && n == A }; r.gw.dueno = { if (it == "cc02") A else null }
        assertTrue(dePasoSube(r, "cc02", null, 9) in 5..6)
    }

    @Test fun losDosPuentesNativosLlevanLaMismaCuentaDePaso() {
        val c = CuentaFalsa(); val x = dePasoSube(paso(cuenta = c), "aa01", "a1b2c3d4e5f60718", 4); val y = dePasoSube(paso(cuenta = c), "aa02", "a1b2c3d4e5f60718", 9)
        assertEquals(4, x); assertTrue(x + y in 5..6, "${x + y}")
    }

    @Test fun unContactoDeAntesNoGastaDeLosDesconocidos() {
        val r = paso(); val sid = opened(r); repeat(9) { r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", gordoPaso) }) }
        assertTrue(r.socks.last().up.size in 5..6); assertEquals(setOf(A), r.cuenta.gente.filter { it.value > 0 }.keys, "por persona, como siempre")
        assertTrue(dePasoSube(r, "cc01", null, 9) in 5..6)
        r.gw.handle("s24", ig("f") { it.put("s", sid).put("d", gordoPaso) }); assertTrue(r.socks.first().up.size in 5..6)
    }

    @Test fun losTopesDeArchivosVanPorLaMarca() {
        val hoja = arrayOf(""); val t = GwTopes({ hoja[0] }, { hoja[0] = it }); val r = paso(topes = t)
        dePasoSube(r, "aa01", "a1b2c3d4e5f60718", 1); r.gw.linkClosed("aa01"); dePasoSube(r, "aa02", "a1b2c3d4e5f60718", 1)
        val q = JSONObject(hoja[0]).getJSONArray("q"); val enlaces = (0 until q.length()).map { q.getJSONArray(it) }.filter { it.getString(0).startsWith("link|") }
        assertEquals(1, enlaces.size, "un teléfono, una casilla: $enlaces"); assertTrue(enlaces.single().getLong(3) > 20_000)
    }

    @Test fun aUnContactoNoSeLeDiceLaMarcaYLaSuyaNoSeMira() {
        val r = Rig(); r.gw.handle("s24", ig("q") { it.put("e", GwMarca.Saludos().pregunta("x")) }); val a = r.f.sent.last { it.second.optString("op") == "a" }.second
        assertFalse(a.has("e")); assertFalse(a.has("t"))
    }

    @Test fun elGastoSinMarcaNoSeOlvidaConMuchaGente() {
        var g = ""; val c = GwRecipCaja({ "" }, { }, { 20812 }, { g }, { g = it })
        c.sube("sin", 10); repeat(320) { c.sube("m|$it", 1000) }
        assertEquals(10, c.sube("sin", 0)); assertTrue(JSONObject(g).getJSONObject("m").length() <= 300)
    }
}
