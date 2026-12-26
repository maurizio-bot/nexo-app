import com.nexo.ble.RutaElegir
import com.nexo.ble.NetBg
import com.nexo.ble.NetOutbox
import com.nexo.ble.OutboxBle
import org.json.JSONObject
import kotlin.test.*

/**
 * 3269 (PRIORIDAD 1 del dueño, fase 3; COLA 29): la bandeja de salida TAMBIÉN por Bluetooth, con la app dormida, cerrada o sin la app.
 * Sin internet (el metro) el otro aparece por Bluetooth cuando la app ya no corre: lo pendiente para él sale por ese enlace, escrito
 * por el nativo, y su ✓✓ firmada lo retira.
 */
class OutboxBleTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val C = "nxcccccccc"
    private val keyA = ByteArray(32) { (it + 1).toByte() }; private val keyC = ByteArray(32) { (it + 7).toByte() }
    private fun p(id: String) = """{"v":1,"type":"chat","from":"$B","msgId":"$id","payload":{"text":"e2:cifrado"},"ss":1,"dn":"$A"}"""
    private class Fake(var clock: Long = 100_000L) : OutboxBle.Link {
        val ready = HashSet<String>(); val sent = ArrayList<String>(); val logs = ArrayList<String>(); var full = false
        override fun ready(mac: String) = mac in ready
        val retos = ArrayList<JSONObject>()
        val challenges = ArrayList<Pair<String, String>>() // 3A: retos mandados (enlace, reto)
        override fun send(mac: String, json: String): Boolean {
            if (full) return false
            val o = JSONObject(json)
            if (o.optString("type") == "oc") { retos.add(o); challenges.add(mac to o.getString("n")); return true }
            sent.add("$mac|" + o.getString("msgId")); return true
        }
        override fun log(msg: String) { logs.add(msg) }
    }
    private fun rig(vararg ids: String): Triple<NetBg, Fake, OutboxBle> {
        val logs = ArrayList<String>()
        val bg = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) })
        bg.outbox.rnd = { 0.5 } // 14 E5b: el azar de las esperas fijo (r = 0,5 → ×0,95); lo de antes (r = 1) está en NetOutbox.bleRetryMs
        bg.outboxSet(ids.map { NetOutbox.Item(it, A, p(it), 1_000L) }, "", "")
        val f = Fake()
        return Triple(bg, f, OutboxBle({ B }, { bg }, { if (it == A) keyA else if (it == C) keyC else null }, f) { f.clock })
    }
    private fun ack(id: String, from: String, key: ByteArray?, type: String = "ack") = JSONObject().put("v", 1).put("type", type).put("msgId", id).put("from", from).put("ts", 1)
        .also { if (key != null) it.put("a", NetBg.ackMac(key, "$type|$id|$from|$B")) }.toString()
    // 3A: la respuesta al último reto mandado por ese enlace, firmada con la clave de pareja de `from` (la de verdad o no)
    private fun answer(f: Fake, mac: String, from: String, key: ByteArray): String {
        val n = f.challenges.last { it.first == mac }.second
        return JSONObject().put("v", 1).put("type", "or").put("n", n).put("from", from).put("a", NetBg.ackMac(key, "or|$n|$from|$B")).toString()
    }
    // lo que dice de quién es un enlace: la prueba de vida (`lp`, fase 2 de Bluetooth paso 2; antes el ping del vigilante de la app)
    private fun ping(from: String) = """{"v":1,"type":"lp","id":"0000a001","fr":"$from"}"""

    @Test fun saleLoPendientePorElEnlaceQueLaAppIdentificoYNoSeMartilla() {
        val (bg, f, o) = rig("msg_1", "msg_2")
        o.seed("aa01", A); f.ready.add("aa01")
        assertEquals(2, o.pump())
        assertEquals(listOf("aa01|msg_1", "aa01|msg_2"), f.sent)
        assertTrue(f.logs.any { it.contains("msg_1 para $A sale por Bluetooth sin la app") })
        assertEquals(0, o.pump(), "recién escrito: espera su ✓✓")
        f.clock += 7_599L; assertEquals(0, o.pump())
        f.clock += 1L; assertEquals(2, o.pump(), "sin ✓✓ a los 8 s ×0,95 (azar solo hacia abajo): otra vez")
        f.clock += 15_199L; assertEquals(0, o.pump()); f.clock += 1L; assertEquals(2, o.pump(), "luego a los 16 s ×0,95")
        assertEquals(3, bg.outbox.get("msg_1")!!.bleTries)
        assertEquals(8_000L, NetOutbox.bleRetryMs(1)); assertEquals(60_000L, NetOutbox.bleRetryMs(4)); assertEquals(300_000L, NetOutbox.bleRetryMs(30))
    }

    @Test fun sinEnlaceListoNoSeEscribeYConLaColaLlenaSeDejaParaElRepaso() {
        val (bg, f, o) = rig("msg_1")
        o.seed("aa01", A)
        assertEquals(0, o.pump(), "el enlace aún no está listo (sin suscripción)")
        f.ready.add("aa01"); f.full = true
        assertEquals(0, o.pump(), "cola llena: no cuenta como intento")
        assertEquals(0, bg.outbox.get("msg_1")!!.bleTries)
        f.full = false
        assertEquals(1, o.pump())
        o.seed("zz", "no-es-un-id"); o.seed("", A); assertNull(o.nxOf("zz"))
    }

    @Test fun elOtroApareceConLaAppDormidaSuPingDiceQuienEsYSaleYa() {
        val (bg, f, o) = rig("msg_1")
        f.ready.add("bb02")
        assertEquals(0, o.pump(), "enlace de nadie conocido: no se escribe")
        o.heard("bb02", ping(C))
        assertTrue(f.sent.isEmpty(), "el enlace es de C: lo de A no sale por él")
        o.heard("bb03", ping(A)) // aún no listo (sin suscribir)
        assertTrue(f.sent.isEmpty())
        f.ready.add("bb03")
        o.heard("bb03", ping(A))
        // 3A (23-11): un enlace que solo DICE ser A recibe primero un reto; nada sale hasta que conteste con la firma de la pareja
        assertTrue(f.sent.isEmpty(), "sin contestar el reto no sale nada"); assertEquals(1, f.challenges.size)
        o.heard("bb03", answer(f, "bb03", A, keyC))   // firma de otra pareja: no vale
        assertTrue(f.sent.isEmpty(), "una respuesta con otra clave no vale")
        o.heard("bb03", answer(f, "bb03", A, keyA))
        assertEquals(listOf("bb03|msg_1"), f.sent, "por el enlace de A, que contestó el reto")
        // se rehace el enlace (otra dirección): lo suyo sale ya por el nuevo (tras su reto), sin esperar el plazo del anterior
        f.ready.add("bb04")
        o.heard("bb04", """{"v":1,"type":"kx","from":"$A","pk":"x","j":1}""")
        o.heard("bb04", answer(f, "bb04", A, keyA))
        assertEquals(listOf("bb03|msg_1", "bb04|msg_1"), f.sent)
        o.heard("bb04", ping(A))
        assertEquals(2, f.sent.size, "el mismo enlace hablando otra vez no adelanta el reintento")
        // el repaso prefiere el enlace más reciente de ese contacto
        f.clock += 20_000L
        assertEquals(1, o.pump()); assertEquals("bb04|msg_1", f.sent.last())
        o.closed("bb04"); f.clock += 40_000L
        assertEquals(1, o.pump()); assertEquals("bb03|msg_1", f.sent.last(), "cerrado el nuevo, queda el otro")
        assertEquals(A, o.nxOf("bb03")); assertNull(o.nxOf("bb04"))
    }

    @Test fun soloLaConfirmacionFirmadaDeSuContactoLoRetira() {
        val (bg, f, o) = rig("msg_1", "msg_2")
        o.seed("aa01", A); f.ready.add("aa01"); o.pump()
        o.heard("aa01", ack("msg_1", A, null)); assertEquals(2, bg.outbox.size(), "sin firma: no")
        o.heard("aa01", ack("msg_1", A, keyC)); assertEquals(2, bg.outbox.size(), "firmada con otra clave: no")
        o.heard("aa01", ack("msg_1", C, keyC)); assertEquals(2, bg.outbox.size(), "otro contacto no confirma lo de A")
        o.heard("aa01", ack("msg_1", A, keyA))
        assertEquals(listOf("msg_2"), bg.outbox.ids(), "✓✓ firmada de A: fuera")
        o.heard("aa01", ack("msg_2", A, keyA, "read_receipt"))
        assertEquals(0, bg.outbox.size(), "el «leído» firmado también")
        assertNull(OutboxBle.signedReceipt(ack("msg_1", "nxdddddddd", null), B) { null }, "contacto sin clave: decide la app al volver")
        assertNull(OutboxBle.signedReceipt(ack("msg_1", A, keyA), "") { keyA }, "sin mi ID no se puede comprobar")
        assertEquals(A to "msg_1", OutboxBle.signedReceipt(ack("msg_1", A, keyA), B) { keyA })
    }

    // esperas eternas, punto 4: varios acuses juntos («acks»): cada uno retira lo suyo con SU firma; uno sin firma o de otra clave, no
    @Test fun acusesJuntosRetiranCadaUnoLoSuyo() {
        val (bg, f, o) = rig("msg_1", "msg_2", "msg_3")
        o.seed("aa01", A); f.ready.add("aa01"); o.pump()
        fun it(id: String, key: ByteArray?, t: String = "a") = JSONObject().put("t", t).put("m", id)
            .also { if (key != null) it.put("a", NetBg.ackMac(key, "${if (t == "r") "read_receipt" else "ack"}|$id|$A|$B")) }
        val l = org.json.JSONArray().put(it("msg_1", keyA)).put(it("msg_2", keyC)).put(it("msg_3", keyA, "r"))
        o.heard("aa01", """{"v":1,"type":"acks","from":"$A","ts":1,"l":$l}""")
        assertEquals(listOf("msg_2"), bg.outbox.ids(), "msg_1 (✓✓) y msg_3 (leído) firmados por A: fuera; msg_2 con otra clave: se queda")
        assertEquals(3, OutboxBle.splitAcks("""{"v":1,"type":"acks","from":"$A","l":$l}""").size)
        assertEquals(0, OutboxBle.splitAcks("""{"v":1,"type":"ack","msgId":"acks","from":"$A"}""").size, "un acuse suelto no es un paquete «acks»")
        assertEquals(A, NetOutbox.linkNxOf("""{"v":1,"type":"acks","from":"$A","l":[]}"""))
    }

    @Test fun deQuienEsElEnlace() {
        assertEquals(A, NetOutbox.linkNxOf(ping(A))); assertEquals(A, NetOutbox.linkNxOf("""{"type":"lpa","fr":"${A.uppercase()}"}"""))
        assertEquals(A, NetOutbox.linkNxOf("""{"v":1,"type":"kx","from":"$A","pk":"x"}""")); assertEquals(A, NetOutbox.linkNxOf(ack("m", A, null)))
        assertNull(NetOutbox.linkNxOf("""{"type":"chat","from":"$A","msgId":"m"}"""), "un mensaje puede venir de paso por un puente: no identifica el enlace")
        assertNull(NetOutbox.linkNxOf("""{"type":"lp","fr":"alguien"}""")); assertNull(NetOutbox.linkNxOf("""{"type":"ping","fromNexoId":"$A"}""")); assertNull(NetOutbox.linkNxOf("basura")); assertNull(NetOutbox.linkNxOf("{" + "x".repeat(7000)))
    }

    // SEG-S: a quien ya lo entiende, el reto no dice quién lo manda; solo lo sabe el contacto, que prueba sus claves
    @Test fun elRetoNoDiceQuienPreguntaYSaleLoPendienteAlContestarlo() {
        val (_, f, o) = rig("msg_1"); val ch = com.nexo.ble.OutboxChallenge
        try {
            ch.nuevos.add(A); f.ready.add("bb03"); o.heard("bb03", ping(A)); o.pump()
            val reto = f.retos.single(); assertFalse(reto.toString().contains(B)); assertTrue(f.sent.isEmpty())
            assertNull(ch.answer(reto.toString(), A, ids = { listOf(C) }) { _, x -> NetBg.ackMac(keyC, x) }, "quien no lo tiene de contacto no contesta")
            assertNull(ch.answer(reto.toString(), C, ids = { listOf(B) }) { _, x -> NetBg.ackMac(keyA, x) }, "era para otro")
            val r = ch.answer(reto.toString(), A, sinApp = true, ids = { listOf(C, B) }) { nx, x -> NetBg.ackMac(if (nx == B) keyA else keyC, x) }!!
            assertEquals(NetBg.ackMac(keyA, "ors|${reto.getString("n")}|$A|$B"), JSONObject(r).getString("s"))
            o.heard("bb03", r); assertEquals(listOf("bb03|msg_1"), f.sent)
            assertNull(ch.answer(reto.toString(), A, ids = { listOf(B) }) { _, x -> NetBg.ackMac(keyA, x) }, "repetido: no se contesta otra vez")
            val viejo = """{"v":1,"type":"oc","n":"00112233445566778899aabbccddeeff","from":"$A"}"""
            assertNull(ch.answer(viejo, B) { _, x -> NetBg.ackMac(keyA, x) }, "quien ya no dice su nombre no lo pregunta así: es otro"); assertNotNull(ch.answer(viejo, B, lan = true) { _, x -> NetBg.ackMac(keyA, x) })
        } finally { ch.nuevos.clear() }
    }

    // F-209: el reto se queda en el nativo; un mensaje que lo nombra dentro, no
    @Test fun elRetoNoEsUnMensaje() {
        val es = com.nexo.ble.OutboxChallenge::es
        assertTrue(es("""{"v":1,"type":"oc","n":"00112233445566778899aabbccddeeff","k":"QUJDREVGR0hJSktM"}"""))
        assertFalse(es("""{"v":1,"type":"chat","msgId":"m1","payload":{"type":"oc"}}""")); assertFalse(es("""{"v":1,"type":"or","n":"00"}""")); assertFalse(es("basura \"type\":\"oc\""))
    }

    // 3A: quien contesta el reto (nativo del otro) solo lo hace si el que pregunta es su contacto
    @Test fun contestarElReto() {
        val oc = """{"v":1,"type":"oc","n":"00112233445566778899aabbccddeeff","from":"$B"}"""
        val r = com.nexo.ble.OutboxChallenge.answer(oc, A) { from, fields -> if (from == B) NetBg.ackMac(keyA, fields) else null }
        assertNotNull(r)
        assertTrue(OutboxBle.answerValid(r, "00112233445566778899aabbccddeeff", A, B, keyA))
        assertNull(com.nexo.ble.OutboxChallenge.answer(oc, A) { _, _ -> null }, "sin clave de ese contacto: no se contesta")
    }

    // E3 dormida (02-12): la conexión de Wi-Fi local es un enlace más («lan:<nx>»): sin comprobar pasa el reto, luego sale lo pendiente,
    // un paquete que dice ser de otro no la cambia de dueño y su ✓✓ firmada lo retira.
    @Test fun wifiLocalDormidaSaleLoPendienteTrasElReto() {
        val (bg, f, o) = rig("msg_1")
        val lan = com.nexo.ble.OutboxLan.mac(A)
        assertEquals("lan:$A", lan); assertEquals(A, com.nexo.ble.OutboxLan.nxOf(lan)); assertNull(com.nexo.ble.OutboxLan.nxOf("aa01"))
        f.ready.add(lan)
        o.claim(lan, A)
        assertEquals(setOf(A), o.wanting(), "sin comprobar no cuenta como camino: se le sigue buscando por Bluetooth")
        assertEquals(0, o.pump()); assertTrue(f.sent.isEmpty()); assertEquals(lan, f.challenges.single().first)
        o.heard(lan, ping(C))
        assertEquals(A, o.nxOf(lan), "lo que diga un paquete no cambia de quién es la conexión Wi-Fi")
        o.heard(lan, answer(f, lan, A, keyA))
        assertEquals(listOf("$lan|msg_1"), f.sent, "reto contestado: sale por el Wi-Fi local")
        assertTrue(o.wanting().isEmpty())
        o.heard(lan, ack("msg_1", A, keyA))
        assertNull(bg.outbox.get("msg_1"), "la ✓✓ firmada que llega por Wi-Fi lo retira")
        o.closed(lan); assertNull(o.nxOf(lan))
    }

    // F-69 (lectura en frío): otra conexión que saluda con el mismo NEXO ID sustituye a la comprobada sin que esta avise: tiene que pasar su propio reto
    @Test fun otraConexionWifiConElMismoNombreNoHeredaLoComprobado() {
        val (_, f, o) = rig("msg_1"); val lan = com.nexo.ble.OutboxLan.mac(A)
        f.ready.add(lan); o.claim(lan, A); o.pump(); o.heard(lan, answer(f, lan, A, keyA))
        assertEquals(1, f.sent.size)
        o.claim(lan, A); f.clock += 600_000L; o.pump()
        assertEquals(1, f.sent.size, "sin contestar el reto no recibe nada"); assertEquals(2, f.challenges.size)
        o.heard(lan, answer(f, lan, A, keyA)); assertEquals(2, f.sent.size)
    }

    // Seguridad 07-12: si leer la clave de pareja FALLA, no cuenta como «no es mi contacto» (sin reto): se pide el reto y sin respuesta
    // válida no sale nada
    @Test fun claveQueFalla_noSeSaltaElReto() {
        val bg = NetBg({ _, _, _, _, _, _ -> }, { })
        bg.outboxSet(listOf(NetOutbox.Item("msg_1", A, p("msg_1"), 1_000L)), "", "")
        val f = Fake()
        val o = OutboxBle({ B }, { bg }, { throw IllegalStateException("almacén de claves roto") }, f) { f.clock }
        f.ready.add("bb03")
        o.heard("bb03", ping(A))
        assertTrue(f.sent.isEmpty(), "con la clave ilegible no sale nada sin reto")
        if (f.challenges.isNotEmpty()) { o.heard("bb03", answer(f, "bb03", A, keyA)); assertTrue(f.sent.isEmpty(), "ni con una respuesta: no hay clave para comprobarla") }
    }

    // 14 E5c: RutaElegir solo ORDENA los enlaces de un contacto; nada se suprime; plan vacío o excepción = como hoy
    private fun rigPlan(plan: (JSONObject, String) -> JSONObject): Pair<Fake, OutboxBle> {
        val bg = NetBg({ _, _, _, _, _, _ -> }, { })
        bg.outbox.rnd = { 0.5 }
        bg.outboxSet(listOf(NetOutbox.Item("msg_1", A, p("msg_1"), 1_000L)), "", "")
        val f = Fake()
        return f to OutboxBle({ B }, { bg }, { if (it == A) keyA else null }, f, planificar = plan) { f.clock }
    }
    private fun dosEnlaces(o: OutboxBle, f: Fake) { // el Wi-Fi local entra primero y el Bluetooth después (el más reciente = Bluetooth)
        o.seed("lan:$A", A); o.seed("aa01", A); f.ready.add("lan:$A"); f.ready.add("aa01")
    }
    @Test fun e5cConExcepcionOPlanVacioSaleComoHoy() {
        for (plan in listOf<(JSONObject, String) -> JSONObject>({ _, _ -> throw IllegalStateException("x") }, { _, _ -> JSONObject() }, { _, _ -> JSONObject().put("orden", org.json.JSONArray()) })) {
            val (f, o) = rigPlan(plan); dosEnlaces(o, f)
            assertEquals(1, o.pump())
            assertEquals(listOf("aa01|msg_1"), f.sent) // el más reciente primero, como hoy
        }
    }
    @Test fun e5cElOrdenEsElDeRutaElegirParaLosMismosHechos() {
        val (f, o) = rigPlan { h, t -> RutaElegir.elegir(h, t) }; dosEnlaces(o, f)
        val orden = RutaElegir.elegir(JSONObject().put("lan", true).put("ble", true), "text").getJSONArray("orden")
        assertEquals("lan", orden.getString(0))
        assertEquals(1, o.pump())
        assertEquals(listOf("lan:$A|msg_1"), f.sent) // el plan (Wi-Fi local antes) gana al «más reciente»
    }
    @Test fun e5cNadaSeSuprimeSiElPlanPoneElBluetoothDetras() {
        val (f, o) = rigPlan { _, _ -> JSONObject().put("orden", org.json.JSONArray(listOf("lan", "ble"))) }; dosEnlaces(o, f)
        f.full = false
        assertEquals(1, o.pump()); assertEquals(listOf("lan:$A|msg_1"), f.sent)
        f.ready.remove("lan:$A"); f.clock += 10 * 60_000L // el Wi-Fi se cae: el Bluetooth sale igual
        assertEquals(1, o.pump()); assertEquals("aa01|msg_1", f.sent.last())
        val (f2, o2) = rigPlan { _, _ -> JSONObject().put("orden", org.json.JSONArray(listOf("net"))) }; dosEnlaces(o2, f2) // plan sin nombrarlos: salen igual
        assertEquals(1, o2.pump()); assertEquals(1, f2.sent.size)
    }

    // 14 E5c (CAMBIOS revisora): sinProbar.ble como en _rutaHechos (JS): con clave del contacto y ningún enlace BLE listo suyo comprobado
    @Test fun e5cSinProbarBleSoloConUnBleSinProbarYSinLan() {
        val vistos = ArrayList<JSONObject>()
        val (f, o) = rigPlan { h, t -> vistos.add(JSONObject(h.toString())); RutaElegir.elegir(h, t) }
        o.heard("aa01", ping(A)); f.ready.add("aa01") // dice ser A pero no lo probó
        o.pump()
        assertTrue(vistos.isNotEmpty() && vistos.all { it.optJSONObject("sinProbar")?.optBoolean("ble") == true && !it.optBoolean("lan") })
        assertTrue(f.challenges.isNotEmpty() || f.sent.isNotEmpty()) // nada se suprime: o el reto o el mensaje salen
    }
    @Test fun e5cLanMasBleSinProbarElBleVaDetrasPeroNoSeCierra() {
        val vistos = ArrayList<JSONObject>()
        val (f, o) = rigPlan { h, t -> vistos.add(JSONObject(h.toString())); RutaElegir.elegir(h, t) }
        o.seed("lan:$A", A); o.heard("aa01", ping(A)); f.ready.add("lan:$A"); f.ready.add("aa01")
        assertEquals(1, o.pump())
        assertTrue(vistos.any { it.optBoolean("lan") && it.optJSONObject("sinProbar")?.optBoolean("ble") == true })
        assertEquals(listOf("lan:$A|msg_1"), f.sent)
    }
    @Test fun e5cDosBleEmpataElMasRecientePrimero() {
        val vistos = ArrayList<JSONObject>()
        val (f, o) = rigPlan { h, t -> vistos.add(JSONObject(h.toString())); RutaElegir.elegir(h, t) }
        o.seed("aa01", A); o.seed("aa02", A); f.ready.add("aa01"); f.ready.add("aa02") // los dos probados (iguales)
        assertEquals(1, o.pump())
        assertEquals(listOf("aa02|msg_1"), f.sent) // empate: el más reciente
        assertTrue(vistos.none { it.has("sinProbar") })
        val (f2, o2) = rigPlan { h, t -> RutaElegir.elegir(h, t) } // uno probado (aa01) y otro sin probar (aa02, el más reciente): lo ordena el plan, ambos salen si hace falta
        o2.seed("aa01", A); o2.heard("aa02", ping(A)); f2.ready.add("aa01"); f2.ready.add("aa02")
        assertTrue(o2.pump() >= 1); assertTrue(f2.sent.isNotEmpty() || f2.challenges.isNotEmpty())
    }

    // F7 c2: encolar un mensaje nuevo da el flanco de perfil YA (sin esperar al repaso): bajo→alto avisa a escaneo/anuncio
    @Test fun encolarAvisaAlPerfilYa() {
        com.nexo.ble.BlePerfil.reinicia()
        var avisos = 0; com.nexo.ble.BlePerfil.alCambiar { avisos++ }
        val (bg, _, ob) = rig() // bandeja vacía: reposo
        com.nexo.ble.BlePerfil.registra("bandeja") { ob.pending() }
        com.nexo.ble.BlePerfil.evalua(System.currentTimeMillis()); assertEquals(0, avisos, "vacía: reposo")
        bg.outboxSet(listOf(NetOutbox.Item("msg_nuevo", A, p("msg_nuevo"), 1_000L)), "", "")
        assertEquals(1, avisos, "al encolar sube el modo ya")
        com.nexo.ble.BlePerfil.reinicia()
    }
}
