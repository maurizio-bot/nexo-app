import com.nexo.ble.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.DataInputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import kotlin.concurrent.thread
import kotlin.test.*

/**
 * F-102 (26-12), lo de Android: con la app cerrada y la red muy lenta, un trozo de un archivo que AÚN está saliendo ni se da por perdido
 * (se subía otra vez entero) ni hace cortar la conexión por la que va. La escucha es la real; el relé, uno que no lee hasta que se le deja.
 */
class NetBgLentoTest {
    private val A = "nxaaaaaaaa"
    /** Lo que sale del teléfono se queda «en el aire» hasta [abre]. */
    private class Rele {
        val s = ServerSocket().also { it.receiveBufferSize = 4096; it.bind(java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 5) }; val aire = CountDownLatch(1)
        val evs = CopyOnWriteArrayList<JSONObject>(); val cons = CopyOnWriteArrayList<Socket>(); @Volatile var guarda = true; @Volatile var otrasLibres = false; val reqs = CopyOnWriteArrayList<String>()
        init { thread(isDaemon = true) { try { while (true) { val c = s.accept(); cons.add(c); thread(isDaemon = true) { try { atiende(c) } catch (e: Exception) { } } } } catch (e: Exception) { } } }
        private fun manda(c: Socket, op: Int, b: ByteArray) = synchronized(c) { val o = c.getOutputStream(); o.write(byteArrayOf((0x80 or op).toByte(), 126, (b.size shr 8).toByte(), b.size.toByte()) + b); o.flush() }
        private fun atiende(c: Socket) {
            val i = DataInputStream(c.getInputStream().buffered()); var key = ""
            while (true) { val b = StringBuilder(); while (true) { val ch = i.read(); if (ch < 0 || ch == '\n'.code) break; if (ch != '\r'.code) b.append(ch.toChar()) }; if (b.isEmpty()) break; if (b.startsWith("Sec-WebSocket-Key: ")) key = b.substring(19) }
            val acc = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray()))
            c.getOutputStream().write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: $acc\r\n\r\n".toByteArray())
            if (!(otrasLibres && cons.indexOf(c) > 0)) aire.await()
            while (true) {
                val h0 = i.readUnsignedByte(); val h1 = i.readUnsignedByte() and 0x7f
                val n = if (h1 == 126) i.readUnsignedShort() else if (h1 == 127) i.readLong().toInt() else h1
                val m = ByteArray(4); i.readFully(m); val d = ByteArray(n); i.readFully(d); for (k in d.indices) d[k] = (d[k].toInt() xor m[k % 4].toInt()).toByte()
                if (h0 and 0x0f == 9) manda(c, 10, d)
                if (h0 and 0x0f != 1) continue
                val a = JSONArray(String(d)); if (a.optString(0) == "REQ") reqs.add(a.optString(1)); if (a.optString(0) != "EVENT") continue
                val e = a.getJSONObject(1); evs.add(e); if (guarda) manda(c, 1, JSONArray(listOf("OK", e.getString("id"), true, "")).toString().toByteArray())
            }
        }
        fun trozos() = evs.count { it.getInt("kind") == NetOutbox.CHUNK_KIND }
        fun sobres() = evs.count { it.getInt("kind") != NetOutbox.CHUNK_KIND }
        fun url() = "ws://127.0.0.1:${s.localPort}"
        fun fin() { aire.countDown(); cons.forEach { try { it.close() } catch (e: Exception) { } }; s.close() }
    }
    private val logs = CopyOnWriteArrayList<String>(); private val r = Rele(); private val bg = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) })
    private fun espera(que: String, f: () -> Boolean) { val t0 = System.currentTimeMillis(); while (!f()) { assertTrue(System.currentTimeMillis() - t0 < 30_000, "$que: ${logs.joinToString("\n")}"); Thread.sleep(20) } }
    private fun p(id: String) = """{"v":1,"type":"chat","msgId":"$id","payload":{"text":"e2:cifrado"}}"""
    private fun texto(id: String) = NetOutbox.Item(id, A, p(id), System.currentTimeMillis())
    private val c get() = bg.outbox.get("foto_1")!!.chunks[0]
    /** El teléfono, sin la app, con una foto de un trozo guardada; vuelve cuando el trozo ya salió (y sigue en el aire). */
    private fun conFoto(n: Int = 1, con: List<NetOutbox.Item> = emptyList(), otro: Rele? = null, fotos: Int = 1) {
        val todas = (1..fotos).associate { f -> "foto_$f" to (0 until n).map { NetBg.event(ByteArray(32) { 9 }, NetOutbox.CHUNK_KIND, listOf(listOf("expiration", (System.currentTimeMillis() / 1000 + 600_000 + it + 100 * f).toString())), "QUJD".repeat(13_000)).toString() } }
        val antes = NetOutbox().also { it.set(todas.map { (id, evs) -> NetOutbox.Item(id, A, p(id), System.currentTimeMillis()).also { x -> x.chunks = NetOutbox.chunksOf(evs)!! } } + con) }
        assertEquals(fotos + con.size, bg.outboxLoad(antes.toJson()) { todas[it] })
        arranca(otro); espera("salen los que caben") { bg.outbox.get("foto_1")!!.chunks.count { it.tries == 1 } >= minOf(n, 3) }
    }
    private fun arranca(otro: Rele? = null) {
        val l = listOfNotNull(r, otro).map { it.url() }
        bg.configure("nxbbbbbbbb", l, System.currentTimeMillis() / 1000, listOf(NetBg.Contact(A, "Ana", ByteArray(32) { 7 }, if (otro == null) emptyList() else l)))
        bg.setNet("wifi"); bg.start(); espera("abre") { bg.openUrls().size == l.size }
    }
    @BeforeTest fun antes() { TorRoute.always = false }
    @AfterTest fun fin() { bg.stop(); r.fin() }

    @Test fun unTrozoQueAunSaleNoSeSubeOtraVez() {
        conFoto()
        c.sentAt -= 16_000 // pasó el plazo de respuesta, y el trozo sigue en el aire
        val foto = NetOutbox.Item("foto_1", A, p("foto_1"), System.currentTimeMillis()).also { it.stub = 1 }
        bg.outboxSet(listOf(foto, texto("txt_1")), "", ""); espera("el texto sale: hubo otro repaso, y los trozos van antes") { bg.outbox.get("txt_1")!!.tries > 0 }
        r.aire.countDown(); espera("llega el texto, y con el trozo guardado, el aviso de la foto") { r.sobres() >= 2 }
        assertEquals(1, r.trozos(), "el trozo se subió una sola vez"); assertEquals(1, r.cons.size)
    }

    // Con un trozo a medias no se sabe si la conexión va lenta o está muerta: se abre otra al lado (por ella se oye y salen los textos) y la de antes acaba
    @Test fun conUnTrozoSaliendoSeOyePorOtraYLaDeAntesAcaba() {
        r.otrasLibres = true; conFoto(); val t0 = System.currentTimeMillis()
        assertTrue(NetBgVida.repasa(bg, -1, 200)); espera("se oye por otra") { r.reqs.isNotEmpty() }
        assertTrue(System.currentTimeMillis() - t0 < 5_000, "en unos segundos, no en 54 a 90")
        bg.outboxSet(listOf(NetOutbox.Item("foto_1", A, p("foto_1"), System.currentTimeMillis()).also { it.stub = 1 }, texto("txt_1")), "", ""); espera("el texto, por la nueva") { r.sobres() == 1 }
        repeat(4) { NetBgVida.repasa(bg, -1, 200) }; assertEquals(2, r.cons.size, "una de más y no se multiplican"); assertFalse(r.cons[0].isClosed)
        r.aire.countDown(); espera("la foto entera") { r.sobres() == 2 }
        assertEquals(1, r.trozos(), "sin subirla otra vez"); assertEquals(2, r.evs.filter { !esTrozo(it) }.map { it.getString("id") }.toSet().size, "ningún mensaje dos veces")
    }
    @Test fun siEstabaMuertaElTextoQueHaciaColaSalePorLaNueva() {
        r.otrasLibres = true; conFoto(3); escribe("txt_1", 3); espera("hace cola detrás del trozo") { bg.outbox.get("txt_1")!!.tries > 0 }
        assertTrue(NetBgVida.repasa(bg, -1, 200)); val t0 = System.currentTimeMillis(); espera("el texto") { r.sobres() == 1 }
        assertTrue(System.currentTimeMillis() - t0 < 5_000); assertEquals(1, r.evs.count { !esTrozo(it) }, "una vez")
    }

    @Test fun unaConexionMudaSinNadaSaliendoSeRehaceComoAntes() {
        arranca(); assertTrue(NetBgVida.repasa(bg, -1, 200)); espera("otra conexión") { r.cons.size == 2 }
    }

    private fun escribe(id: String, trozos: Int, fotos: Int = 1) = bg.outboxSet((1..fotos).map { f -> NetOutbox.Item("foto_$f", A, p("foto_$f"), System.currentTimeMillis()).also { it.stub = trozos } } + texto(id), "", "")
    private fun esTrozo(e: JSONObject) = e.getInt("kind") == NetOutbox.CHUNK_KIND

    @Test fun elTextoPendienteSaleAntesQueLaFoto() {
        conFoto(3, listOf(texto("txt_1"))); r.aire.countDown(); espera("todo") { r.sobres() >= 2 }
        assertFalse(esTrozo(r.evs[0]), "primero el texto"); assertEquals(3, r.trozos())
    }
    @Test fun unTextoNuevoSeCuelaEntreTrozoYTrozo() {
        conFoto(3); escribe("txt_1", 3); espera("el texto sale") { bg.outbox.get("txt_1")!!.tries > 0 }
        r.aire.countDown(); espera("todo") { r.sobres() >= 2 }
        val van = r.evs.indexOfFirst { !esTrozo(it) }; assertTrue(van <= 1, "delante, solo el trozo que ya iba: $van")
        assertEquals(3, r.trozos(), "cada trozo, una vez"); assertEquals(1, r.cons.size)
    }
    @Test fun conUnReleMuertoElTextoNuevoLlegaPorElOtro() {
        val vivo = Rele(); vivo.aire.countDown()
        try {
            conFoto(26, otro = vivo, fotos = 4) // más de lo que cabe en la salida del teléfono: escribir ahí se queda parado
            repeat(4) { i -> escribe("txt_$i", 26, 4); espera("txt_$i por el vivo") { bg.outbox.get("txt_$i")?.let { it.okAt > 0 } == true } }
            espera("las fotos enteras, por el vivo") { vivo.trozos() == 104 }; escribe("txt_9", 26, 4); espera("y otro texto") { bg.outbox.get("txt_9")?.let { it.okAt > 0 } == true }
            assertEquals(104, vivo.trozos()); assertEquals(0, r.evs.size)
        } finally { vivo.fin() }
    }

    // ----- lectura en frío (26-12) -----
    @Test fun unReleLentoSeQuedaTambienConTodosLosTrozos() { // si no, casi toda la foto queda en un solo relé: si ese falla, no se puede bajar
        val vivo = Rele(); vivo.aire.countDown()
        try {
            conFoto(10, otro = vivo); espera("entera, por el rápido") { bg.outbox.chunkState("foto_1") == (10 to 10) }
            r.aire.countDown(); espera("y por el lento, cuando puede") { r.trozos() == 10 }
            assertEquals(10, r.evs.filter(::esTrozo).map { it.getString("id") }.toSet().size, "ninguno dos veces")
        } finally { vivo.fin() }
    }
    @Test fun conElUltimoTrozoYaEscritoUnReleMuertoTampocoParaLosTextos() {
        val vivo = Rele(); vivo.aire.countDown()
        try {
            conFoto(3, otro = vivo); val largo = "x".repeat(39_000) // lo que siga a los trozos llena la salida del teléfono
            repeat(14) { v -> // de a pocos, como los reparte la bandeja (y sin pasar de lo que admite un relé por minuto)
                val l = (0 until OutboxRitmo.TOPE_PASE).map { NetOutbox.Item("txt_${v}_$it", A, """{"v":1,"type":"chat","msgId":"txt_${v}_$it","payload":{"text":"e2:$largo"}}""", System.currentTimeMillis()) }
                espera("tanda $v, por el vivo") { bg.outboxSet(l, "", ""); l.all { (bg.outbox.get(it.id)?.okAt ?: 1L) > 0 } }
            }
        } finally { vivo.fin() }
    }

    @Test fun elAcuseQueLlegaConElEnvioAMediasCuentaIgual() { // por el camino real: el vivo contesta y el envío sigue parado en el otro relé, que no lee
        val vivo = Rele(); vivo.aire.countDown()
        try {
            val l = listOf(vivo, r).map { it.url() }; val largo = "x".repeat(39_000)
            bg.configure("nxbbbbbbbb", l, System.currentTimeMillis() / 1000, listOf(NetBg.Contact(A, "Ana", ByteArray(32) { 7 })))
            bg.setNet("wifi"); bg.start(); espera("abre") { bg.openUrls().size == 2 }
            val parado = { Thread.getAllStackTraces().values.any { p -> p.any { it.methodName == "pumpOutboxLocked" } && p.any { it.className == "com.nexo.ble.WsClient" && it.methodName == "frame" } && p.any { it.methodName.startsWith("socketWrite") || it.methodName == "park" || it.methodName == "implWrite" } } }
            var v = 0; var ids = emptyList<String>(); var quieto = 0; var antes = -1
            espera("un envío parado, con el vivo ya servido") {
                if (parado() && vivo.sobres() == antes) quieto++ else quieto = 0; antes = vivo.sobres()
                if (quieto == 0 && ids.all { (bg.outbox.get(it)?.okAt ?: 1L) > 0 }) { v++; ids = (0 until OutboxRitmo.TOPE_PASE).map { "txt_${v}_$it" }; val t = ids.map { NetOutbox.Item(it, A, """{"v":1,"type":"chat","msgId":"$it","payload":{"text":"e2:$largo"}}""", System.currentTimeMillis()) }; thread(isDaemon = true) { bg.outboxSet(t, "", "") } }
                quieto > 20
            }
            val n = vivo.sobres(); espera("lo que el vivo guardó tiene su ✓, también el que sigue a medias") { ids.count { (bg.outbox.get(it)?.okAt ?: 0L) > 0 } == n - (v - 1) * OutboxRitmo.TOPE_PASE }
            assertEquals(0, r.evs.size)
        } finally { r.aire.countDown(); vivo.fin() }
    }
    @Test fun elAcuseQueLlegaAntesDeAnotarElEnvioNoSePierde() { // si se pierde, el mensaje se sube otra vez y el toque al otro sale tarde
        val o = NetOutbox(); o.set(listOf(texto("txt_1"))); o.sale("txt_1", "ev1")
        assertNotNull(o.accepted("ev1", 1_000), "contestó con el envío a medias"); o.published("txt_1", "ev1", 1_001)
        assertEquals(1_000L, o.get("txt_1")!!.okAt); assertEquals(1, o.get("txt_1")!!.tries)
        o.sale("txt_1", o.sale("txt_1", "ev2")); assertEquals("ev1", o.get("txt_1")!!.evId, "si no salió, vale el de antes")
    }

    @Test fun elAcuseDelRelePromptoValeAunqueElOtroSigaRecibiendo() { // lo mismo, por el camino real: escribir en el lento se queda parado y el rápido ya contestó
        val vivo = Rele(); vivo.aire.countDown()
        try {
            arranca(vivo); val lento = bg.callados(-1, System.currentTimeMillis()).first { it.first.url == r.url() }.second
            thread(isDaemon = true) { lento.send("[\"x\",\"" + "x".repeat(12_000_000) + "\"]") }; Thread.sleep(300) // su salida, llena
            bg.outboxSet(listOf(texto("txt_1")), "", ""); espera("el rápido contesta con el envío a medias") { bg.outbox.get("txt_1")!!.okAt > 0 }
            assertEquals(0, bg.outbox.get("txt_1")!!.tries, "el envío aún no se había anotado"); r.aire.countDown()
            espera("anotado") { bg.outbox.get("txt_1")!!.tries == 1 }; assertTrue(bg.outbox.get("txt_1")!!.okAt > 0); assertEquals(1, vivo.sobres())
        } finally { vivo.fin() }
    }

    // ----- las cuentas, sin reloj -----
    @Test fun elPlazoEmpiezaCuandoElReleYaLoTiene() {
        val w = WsCarga(); val l = w.sale("a", 54_000, 1_000)
        assertTrue(w.sigue("a", 41_000)); assertTrue(w.saliendo(41_000)); assertFalse(w.sigue("b", 41_000), "otro trozo")
        w.contesta(l, 41_000); assertFalse(w.saliendo(41_000)); assertTrue(w.sigue("a", 56_000)); assertFalse(w.sigue("a", 56_001), "llegó y el relé no dijo nada")
    }
    @Test fun losQueVanDetrasEsperanSuTurnoYNadaEsperaSinFin() {
        val w = WsCarga(); val l1 = w.sale("a", 30_720, 0); w.sale("b", 30_720, 0)
        assertFalse(w.saliendo(30_001), "el primero, a 1 KB/s"); assertTrue(w.sigue("b", 60_000)); assertFalse(w.sigue("b", 60_001))
        w.contesta(l1, 20_000); assertTrue(w.saliendo(50_000), "al avanzar, su plazo empieza ahí"); assertFalse(w.saliendo(50_001))
        val g = WsCarga(); g.sale("c", 3_000_000, 0); assertTrue(g.saliendo(90_000)); assertFalse(g.saliendo(90_001), "el tope")
    }
    @Test fun conLaRedRapidaUnaMuertaSeVePronto() {
        val w = WsCarga(); w.contesta(w.sale("a", 54_000, 0), 200); w.sale("b", 54_000, 1_000)
        assertTrue(w.saliendo(5_000)); assertFalse(w.saliendo(5_001)); w.contesta(ByteArray(0), 6_000); w.contesta("nx-x".toByteArray(), 6_000); assertFalse(w.saliendo(6_000))
        assertFalse(w.saliendo(500), "el reloj hacia atrás no deja esperando")
    }
    @Test fun losTrozosVanDeUnoEnUnoSalvoConRedRapida() {
        val w = WsCarga(); assertTrue(w.cabe(50_000, 0)); val l = w.sale("a", 50_000, 0); assertTrue(w.enAire("a"))
        assertFalse(w.cabe(50_000, 10_000), "sin saber el ritmo, de uno en uno"); assertTrue(w.cabe(50_000, 60_000), "vencido: no se queda parada para siempre")
        w.contesta(l, 10_000); assertFalse(w.enAire("a")); w.sale("b", 50_000, 10_000); assertFalse(w.cabe(50_000, 10_100), "5 KB/s")
        val r = WsCarga(); val m = r.sale("a", 50_000, 0); r.contesta(m, 100); r.sale("b", 50_000, 100); assertTrue(r.cabe(50_000, 150), "500 KB/s: seguidos")
    }
}
