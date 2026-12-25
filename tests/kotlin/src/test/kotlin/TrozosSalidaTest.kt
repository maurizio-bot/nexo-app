import com.nexo.ble.*
import org.json.JSONObject
import kotlin.test.*

/** F-70: una foto o un texto largo sale sin la app por Bluetooth o Wi-Fi, en trozos. Al otro lado, el receptor nativo de verdad (TrozosBt). */
class TrozosSalidaTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val key = ByteArray(32) { (it + 1).toByte() }
    private var t = System.currentTimeMillis()
    private class Mem : BigSpool.Disk {
        val m = LinkedHashMap<String, String>()
        override fun write(name: String, text: String) { m[name] = text }
        override fun read(name: String) = m[name]
        override fun delete(name: String) { m.remove(name) }
        override fun names(prefix: String) = m.keys.filter { it.startsWith(prefix) }
    }
    private val disco = Mem()
    private val bg = NetBg({ _, _, _, _, _, _ -> }, { }).also { it.outbox.spool = BigSpool(disco); it.outbox.rnd = { 0.5 } }
    private val listos = hashSetOf("m1"); private var pw = 244; private var lleno = false
    private val aire = ArrayDeque<Pair<String, JSONObject>>(); private val trozos = ArrayList<JSONObject>(); private val cortos = ArrayList<String>()
    private val link = object : OutboxBle.Link {
        override fun ready(mac: String) = mac in listos
        override fun send(mac: String, json: String): Boolean {
            if (lleno) return false
            val o = JSONObject(json)
            if (o.has("t")) { trozos.add(o); aire.add(mac to o) } else cortos.add(o.optString("msgId"))
            return true
        }
        override fun log(msg: String) { }
        override fun porEscritura(mac: String) = pw
    }
    private val out = OutboxBle({ B }, { bg }, { if (it == A) key else null }, link) { t }
    private val d = (0 until 30_000).joinToString("") { ('a' + it % 26).toString() } + "FIN"
    private fun cab(id: String, tipo: String = "f") = JSONObject().put("v", 2).put("t", tipo).put("m", id).put("a", "Hyz").put("fr", B).put("tp", "image").put("sl", "s")
        .put("s3", "firma(msg3|$tipo|$id|$B|$A|Hyz|${d.length}|" + java.security.MessageDigest.getInstance("SHA-256").digest(d.toByteArray()).joinToString("") { "%02x".format(it) } + ")").toString()
    private fun mete(vararg ids: String, p: String = "") {
        ids.forEach { assertTrue(bg.outbox.spool!!.putBt(it, cab(it), d, t)) }
        bg.outboxSet(ids.map { NetOutbox.Item(it, A, p, t).also { x -> x.bt = true } }, "", ""); t += NetOutbox.FILE_GRACE_MS + 5_000
    }

    // el teléfono del otro
    private var buzon = BgInbox(java.io.File.createTempFile("buzon", ".jsonl").apply { delete() })
    private val vuelta = ArrayList<Pair<String, String>>(); private var firma = true
    private fun receptor() = TrozosBt(buzon::addTrozos, buzon::trozosDe, { _, _, _, _, _ -> true }, { l, j -> vuelta.add(l to j) }, { m, f, a, n -> buzon.integro(m, f, a, n, A, { "firma($it)" }) },
        { l, i -> if (firma) vuelta.add(l to JSONObject().put("v", 1).put("type", "ack").put("msgId", i.msgId).put("from", A).put("a", NetBg.ackMac(key, "ack|${i.msgId}|$A|$B")).toString()) },
        { _, f -> f() }, { _, _ -> }, { t })
    private var rx = receptor()
    private fun entrega(pierde: (JSONObject) -> Boolean = { false }, tope: Int = 100_000) {
        var k = 0
        while (aire.isNotEmpty() && k++ < tope) {
            val (l, o) = aire.removeFirst(); if (pierde(o)) continue
            rx.llega(l, o.toString(), if (o.optInt("i") == 0) BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, B, o.optString("m"), false, "image") else null, true)
            while (vuelta.isNotEmpty()) { val (m, j) = vuelta.removeAt(0); if (m in listos) out.heard(m, j) }
        }
    }
    private fun junto(id: String) = buzon.trozosDe(id, B).map { JSONObject(it) }.sortedBy { it.getInt("i") }.joinToString("") { it.getString("d") }

    @Test fun llegaEnteraYSoloLaRetiraLaFirmada() {
        mete("msg_foto"); out.seed("m1", A)
        assertEquals(setOf(A), bg.outbox.nxs()); assertEquals(setOf(A), bg.outbox.unsentNxs())
        assertEquals(1, out.pump()); assertEquals(1, trozos.size, "primero, solo el primer trozo")
        assertEquals("s", trozos[0].getString("sl")); firma = false
        entrega(); assertEquals(d, junto("msg_foto")); assertEquals(1, bg.outbox.size(), "«entero» sin firma no la retira")
        val n = trozos.size; out.pump(); assertEquals(n, trozos.size, "espera su ✓✓")
        firma = true; t += 8_001; out.pump(); assertEquals(n + 1, trozos.size, "vuelve a preguntar con un solo trozo")
        entrega(); assertEquals(0, bg.outbox.size())
        assertTrue(trozos.all { it.getString("k") == TrozosBt.suma(it) }); assertTrue(trozos.filter { it.getInt("i") == 0 }.all { it.getString("kc") == TrozosBt.sumaCab(it) })
    }
    @Test fun conPerdidasLlegaIgual() {
        mete("msg_foto"); out.seed("m1", A); var k = 0; out.pump()
        for (v in 0 until 60) { entrega({ ++k % 5 == 0 }); if (bg.outbox.size() == 0) break; t += 10_000; out.pump() }
        assertEquals(0, bg.outbox.size()); assertEquals(d, junto("msg_foto"))
    }
    @Test fun seCortaYSigueDondeIbaPorOtroEnlace() {
        mete("msg_foto"); out.seed("m1", A); out.pump(); entrega(tope = 14); aire.clear()
        val antes = trozos.map { it.getInt("i") }.toSet().size; assertTrue(antes in 10..40)
        listos.clear(); listos.add("lan:$A"); out.closed("m1"); t += 2_000; out.seed("lan:$A", A); bg.outbox.bleFresh(A); trozos.clear(); out.pump(); entrega()
        assertEquals(d, junto("msg_foto")); assertEquals(0, bg.outbox.size())
        assertTrue(trozos.size < (d.length / 360 + 1) - 5, "no empieza de cero: ${trozos.size}")
    }
    @Test fun muereElProcesoYSeCargaDelDisco() {
        mete("msg_foto"); val o2 = NetOutbox().also { it.spool = BigSpool(disco) }
        assertEquals(1, o2.load(bg.outbox.toJson(), t)); assertTrue(o2.get("msg_foto")!!.bt && o2.get("msg_foto")!!.soloBt)
        assertTrue(o2.due(t).isEmpty(), "por internet no sale nada vacío")
        disco.m.clear(); assertEquals(0, NetOutbox().also { it.spool = BigSpool(disco) }.load(bg.outbox.toJson(), t))
    }
    @Test fun laAppLaEstaMandando_elNativoEspera() {
        mete("msg_foto"); out.seed("m1", A)
        out.heard("m1", """{"v":2,"t":"ba","m":"msg_foto","r":"0-3","n":999}"""); assertEquals(0, out.pump()); assertTrue(trozos.isEmpty())
        t += NetOutbox.FILE_GRACE_MS + 1; assertEquals(1, out.pump())
    }
    @Test fun unEnlaceSinComprobarNoRecibeNiMueveNada() {
        mete("msg_foto"); out.claim("m1", A); out.pump(); assertTrue(trozos.isEmpty(), "antes, el reto")
        out.heard("m1", """{"v":2,"t":"ba","m":"msg_foto","r":"0","n":26,"f":1}"""); assertEquals(1, bg.outbox.size()); assertTrue(trozos.isEmpty())
        out.seed("m1", A); out.pump(); out.heard("m1", """{"v":2,"t":"ba","m":"msg_foto","r":"0-2000000000","n":${trozos[0].getInt("n")}}"""); assertEquals(1, bg.outbox.size())
    }
    @Test fun elTextoCortoPasaYConLaColaLlenaSeReintenta() {
        assertTrue(bg.outbox.spool!!.putBt("msg_foto", cab("msg_foto"), d, t))
        bg.outboxSet(listOf(NetOutbox.Item("msg_foto", A, "", t).also { it.bt = true }, NetOutbox.Item("msg_txt", A, """{"msgId":"msg_txt"}""", t)), "", ""); t += 25_000
        out.seed("m1", A); lleno = true; assertEquals(0, out.pump()); lleno = false; assertEquals(2, out.pump()); assertEquals(listOf("msg_txt"), cortos)
    }
    @Test fun losRelesNoGuardanLosTrozos_quedaParaBluetooth() {
        mete("msg_foto", p = """{"x":1}"""); assertTrue(bg.outbox.quedaBt("msg_foto")); assertTrue(bg.outbox.due(t).isEmpty()); assertTrue(bg.outbox.hasFor(A))
        out.seed("m1", A); assertEquals(1, out.pump()); assertTrue(cortos.isEmpty(), "el aviso de internet no va por Bluetooth")
    }
    @Test fun loQueDaLaAppSeComprueba() {
        val s = bg.outbox.spool!!
        assertFalse(s.putBt("msg_1", cab("otro_id"), d, t)); assertFalse(s.putBt("msg_1", "no", d, t)); assertFalse(s.putBt("msg_1", cab("msg_1"), "", t))
        assertFalse(s.putBt("../x", cab("../x"), d, t)); assertFalse(NetOutbox.valid("msg_1", A, "")); assertTrue(NetOutbox.valid("msg_1", A, "", true))
        assertEquals(240, TrozosSalida.tamPara(20)); assertEquals(360, TrozosSalida.tamPara(244))
    }
    // ---- lectura en frío ----
    private fun hid(i: Int) = String.format("%064x", i + 1)
    private fun ev(i: Int) = """{"id":"${hid(i)}","pubkey":"${"b".repeat(64)}","created_at":1700000000,"kind":1064,"tags":[],"content":"${"QUJD".repeat(50)}","sig":"${"c".repeat(128)}"}"""
    private fun item(p: String, conEv: Boolean = false, ck: Int = 0) = NetOutbox.Item("msg_foto", A, p, t).also { it.bt = true; it.stub = ck; if (conEv) it.chunks = NetOutbox.chunksOf(listOf(ev(1), ev(2)))!! }
    @Test fun siSePierdeSuFirmada_laEsperaCrece() {
        mete("msg_foto"); out.seed("m1", A); firma = false; out.pump(); entrega(); val n = trozos.size
        for (i in 0 until 60) { t += 10_000; out.pump(); entrega() }
        assertTrue(trozos.size - n in 2..8, "en 10 min: ${trozos.size - n} preguntas"); assertEquals(1, bg.outbox.size())
    }
    @Test fun entroSoloPorBluetoothYLuegoTraeInternet_noSalePorNingunHueco() {
        mete("msg_foto"); assertTrue("msg_foto" !in bg.outbox.chunkFiles(), "no se dice que tiene trozos de internet")
        bg.outboxSet(listOf(item("{}", ck = 2)), "", ""); assertTrue(bg.outbox.get("msg_foto")!!.bt, "«ya los tienes» sin tenerlos: se queda el de Bluetooth")
        bg.outboxSet(listOf(item("{}", conEv = true)), "", ""); val x = bg.outbox.get("msg_foto")!!
        assertEquals(2, x.chunks.size); assertTrue(x.bt && !x.soloBt)
    }
    @Test fun losTrozosDeInternetSeGuardanAunqueYaEstuvieraPorBluetooth() {
        val g = HashMap<String, String?>(); val b2 = NetBg({ _, _, _, _, _, _ -> }, { }, onBlob = { id, j -> g[id] = j }).also { it.outbox.spool = BigSpool(disco) }
        assertTrue(b2.outbox.spool!!.putBt("msg_foto", cab("msg_foto"), d, t)); b2.outboxSet(listOf(item("")), "", ""); b2.outboxSet(listOf(item("{}", conEv = true)), "", "")
        assertNotNull(g["msg_foto"]); b2.outboxDrop("msg_foto"); assertTrue(g.containsKey("msg_foto") && g["msg_foto"] == null)
        b2.outboxSet(listOf(item("")), "", ""); g.clear(); b2.outboxDrop("msg_foto"); assertTrue(g.containsKey("msg_foto"), "también se borra el que solo iba por Bluetooth")
    }
    @Test fun sinLosTrozosDeInternetEnDisco_sigueElBluetooth() {
        mete("msg_foto"); bg.outboxSet(listOf(item("{}", conEv = true)), "", "")
        val o2 = NetOutbox().also { it.spool = BigSpool(disco) }; assertEquals(1, o2.load(bg.outbox.toJson(), t) { null }); assertTrue(o2.get("msg_foto")!!.soloBt); assertTrue(o2.due(t).isEmpty())
    }
    @Test fun trasRendirseConLosReles_laAppPuedeDarlosOtraVez() {
        mete("msg_foto"); bg.outboxSet(listOf(item("{}", conEv = true)), "", ""); assertTrue(bg.outbox.quedaBt("msg_foto")); assertTrue("msg_foto" !in bg.outbox.chunkFiles())
        bg.outboxSet(listOf(item("{}", conEv = true)), "", ""); assertFalse(bg.outbox.get("msg_foto")!!.soloBt)
    }
    @Test fun porUnEnlaceQueVolvioSinComprobarNoSaleNada() {
        listos.add("lan:$A"); mete("msg_foto"); out.seed("lan:$A", A); out.seed("m1", A); assertEquals(1, out.pump()); val l = aire.last().first; val otro = if (l == "m1") "lan:$A" else "m1"
        out.claim(l, A); val n = trozos.size; out.heard(otro, """{"v":2,"t":"ba","m":"msg_foto","r":"0","n":${trozos[0].getInt("n")}}"""); assertEquals(n, trozos.size)
    }
}
