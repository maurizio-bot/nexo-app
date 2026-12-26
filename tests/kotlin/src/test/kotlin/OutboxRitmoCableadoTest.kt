import com.nexo.ble.NetBg
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetOutbox
import com.nexo.ble.OutboxRitmo
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/**
 * F6 r1 (CAMBIOS r2 de la revisora): rojas de CABLEADO de NetBg.outboxKick / pumpOutboxLocked (NetBg real, no solo funciones puras).
 * Casos límite (FOCO 10): app muerta (NetBg solo, sin app), sin red, BT ON + red validada casi a la vez (dos caminos), relé con límite
 * (el relé dice «rate-limited»: no se le insiste ni se salta en ráfaga al otro), espera con jitter entre now+mitad y now+base.
 */
class OutboxRitmoCableadoTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"
    private val helper = File("netbg_helper.mjs").absoluteFile
    private class Proc(val p: Process) {
        val lines = CopyOnWriteArrayList<String>()
        private val w: BufferedWriter = p.outputStream.bufferedWriter()
        init {
            val rd = BufferedReader(InputStreamReader(p.inputStream))
            Thread { try { while (true) { val l = rd.readLine() ?: break; lines.add(l) } } catch (e: Exception) { } }.apply { isDaemon = true; start() }
        }
        fun send(s: String) { w.write(s + "\n"); w.flush() }
        fun await(prefix: String, from: Int = 0, ms: Long = 20000): String {
            val t0 = System.currentTimeMillis()
            while (System.currentTimeMillis() - t0 < ms) {
                for (i in from until lines.size) { val l = lines[i]; if (l.startsWith(prefix)) return l.removePrefix(prefix).trim() }
                lines.drop(from).firstOrNull { it.startsWith("ERROR ") }?.let { fail("el ayudante falló: $it") }
                Thread.sleep(50)
            }
            fail("no llegó «$prefix»: $lines")
        }
        fun ask(cmd: String, prefix: String): String { val n = lines.size; send(cmd); return await(prefix, n) }
        fun close() { try { w.close() } catch (e: Exception) { }; p.destroy() }
    }
    private fun node(vararg args: String) = Proc(ProcessBuilder(listOf("node", helper.path) + args).redirectError(ProcessBuilder.Redirect.INHERIT).start())
    private fun until(ms: Long, f: () -> Boolean): Boolean { val t0 = System.currentTimeMillis(); while (System.currentTimeMillis() - t0 < ms) { if (f()) return true; Thread.sleep(100) }; return f() }
    private fun repasos(logs: List<String>) = logs.count { it.contains("repaso ya") }

    private fun conBandeja(net: String, logs: CopyOnWriteArrayList<String>): NetBg {
        val bg = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) })
        bg.configure(B, listOf("ws://127.0.0.1:9"), 0L, emptyList()) // relé inexistente: nada sale, solo se miran los disparos
        val p = """{"v":1,"type":"chat","from":"$B","to":"","ts":1,"seq":7,"msgId":"msg_1","payload":{"text":"e2:AAAA"},"ss":1,"nt":1,"dn":"$A"}"""
        bg.outboxSet(listOf(NetOutbox.Item("msg_1", A, p, System.currentTimeMillis(), "tok")), "tokB", "https://toque.example/despierta")
        bg.setNet(net); bg.start()
        return bg
    }

    // app muerta (solo NetBg) + sin red: el disparo de BT encendido no gasta nada; con red, sí; bandeja vacía, nunca
    @Test fun sinRedNoDisparaConRedSiBandejaVaciaNunca() {
        val logs = CopyOnWriteArrayList<String>(); val bg = conBandeja("none", logs)
        try {
            bg.outboxKick("Bluetooth encendido"); Thread.sleep(300)
            assertEquals(0, repasos(logs), "sin red no hay repaso: $logs")
            bg.setNet("wifi"); bg.outboxKick("internet validado")
            assertTrue(until(3000) { repasos(logs) == 1 }, "con red sí: $logs")
        } finally { bg.stop() }
        val l2 = CopyOnWriteArrayList<String>(); val vacio = NetBg({ _, _, _, _, _, _ -> }, { l2.add(it) })
        vacio.configure(B, listOf("ws://127.0.0.1:9"), 0L, emptyList()); vacio.setNet("wifi"); vacio.start()
        try { vacio.outboxKick("internet validado"); Thread.sleep(300); assertEquals(0, repasos(l2), "bandeja vacía: $l2") } finally { vacio.stop() }
    }

    // dos caminos a la vez: BT ON y red validada casi juntos → un repaso ya y UNO más al cerrar la ventana (ninguno se pierde ni se duplica)
    @Test fun dosCaminosJuntosUnRepasoYElPendienteAlCerrarLaVentana() {
        val logs = CopyOnWriteArrayList<String>(); val bg = conBandeja("wifi", logs)
        try {
            bg.outboxKick("Bluetooth encendido"); bg.outboxKick("internet validado"); bg.outboxKick("internet validado")
            Thread.sleep(500)
            assertEquals(1, repasos(logs), "dentro de la ventana solo uno: $logs")
            assertTrue(until(OutboxRitmo.KICK_MIN_MS + 7_000L) { repasos(logs) == 2 }, "el disparo caído en la ventana sale al cerrarse: $logs")
            Thread.sleep(OutboxRitmo.KICK_MIN_MS + 1_000L)
            assertEquals(2, repasos(logs), "y no se repite: $logs")
        } finally { bg.stop() }
    }

    // la espera de un sobre que falló queda entre la mitad y el total de la base (equal jitter), con cualquier azar
    @Test fun esperaDelSobreFallidoEstaEntreLaMitadYLaBase() {
        for (rnd in listOf(0.0, 0.5, 0.999999)) {
            val f = OutboxRitmo.Fallos(); val otro = listOf("a", "b")
            f.marcar("a", 1_000L, rnd) // 1.ª falla: base 10 s
            assertEquals(listOf("b"), f.libres(otro, 1_000L + 4_999L) { it }, "antes de now+mitad sigue en espera (rnd=$rnd)")
            assertEquals(otro, f.libres(otro, 1_000L + 10_000L) { it }, "a now+base ya salió (rnd=$rnd)")
        }
    }

    // relé con límite (de punta a punta): el relé dice «rate-limited» → no se le insiste cada vuelta ni se salta en ráfaga al otro
    @Test fun releConLimiteNoSeInsisteNiSaltaEnRafaga() {
        val relays = node("multi", "2"); val peer = node("peer")
        var bg: NetBg? = null
        try {
            val urls = JSONArray(relays.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
            val pkA = relays.ask("PK", "PK "); val pkB = peer.await("PK ")
            val n0 = peer.lines.size
            peer.send(JSONObject().put("cfg", JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", System.currentTimeMillis() - 60_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0)))
            relays.ask(JSONObject().put("refuse", 0).put("msg", "rate-limited: too many gift wraps from this address").toString(), "REFUSE ")
            val logs = CopyOnWriteArrayList<String>()
            val b = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) }); bg = b
            b.configure(cfg.me, cfg.relays, cfg.since, cfg.contacts)
            val p = """{"v":1,"type":"chat","from":"$B","to":"","ts":1,"seq":7,"msgId":"msg_1","payload":{"text":"e2:AAAA"},"ss":1,"nt":1,"dn":"$A"}"""
            b.outboxSet(listOf(NetOutbox.Item("msg_1", A, p, System.currentTimeMillis(), "tok")), "tokB", "https://toque.example/despierta")
            b.setNet("wifi"); b.start()
            assertTrue(until(15000) { (b.outbox.get("msg_1")?.okAt ?: 0L) > 0 }, "sale por el relé que sí acepta: $logs")
            Thread.sleep(7_000L) // más de una vuelta entera del bucle (5 s)
            val pubs = JSONArray(relays.ask("PUBS", "PUBS ")).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
            assertTrue(pubs[0].getInt("no") <= 1, "al relé con límite no se le insiste cada vuelta: ${pubs[0]}")
            assertEquals(1, pubs[1].getInt("ok"), "al otro relé llega una sola vez (sin ráfaga): ${pubs[1]}")
        } finally { try { bg?.stop() } catch (e: Throwable) { }; relays.close(); peer.close() }
    }

    // F-197: con la app a la vista y el nativo aún escuchando, la bandeja la lleva la app: nada sale dos veces
    @Test fun enElRelevoDeVueltaPublicaLaAppNoElNativo() {
        val relays = node("multi", "2"); val peer = node("peer")
        var bg: NetBg? = null
        try {
            val urls = JSONArray(relays.await("URLS ")).let { a -> (0 until a.length()).map { a.getString(it) } }
            val pkA = relays.ask("PK", "PK "); val pkB = peer.await("PK ")
            val n0 = peer.lines.size
            peer.send(JSONObject().put("cfg", JSONObject().put("me", B).put("relays", JSONArray(urls)).put("lastSeen", System.currentTimeMillis() - 60_000)
                .put("contacts", JSONArray().put(JSONObject().put("nx", A).put("name", "Ana").put("pk", pkA)))).toString())
            val cfg = NetBgSaved.fromApp(JSONObject(peer.await("CFG ", n0)))
            val logs = CopyOnWriteArrayList<String>()
            val b = NetBg({ _, _, _, _, _, _ -> }, { logs.add(it) }); bg = b
            b.configure(cfg.me, cfg.relays, cfg.since, cfg.contacts)
            val p = """{"v":1,"type":"chat","from":"$B","to":"","ts":1,"seq":7,"msgId":"msg_1","payload":{"text":"e2:AAAA"},"ss":1,"nt":1,"dn":"$A"}"""
            b.outboxSet(listOf(NetOutbox.Item("msg_1", A, p, System.currentTimeMillis(), "tok")), "tokB", "https://toque.example/despierta")
            b.relevo = true; b.setNet("wifi"); b.start(); b.outboxKick("internet validado")
            fun ok() = JSONArray(relays.ask("PUBS", "PUBS ")).let { a -> (0 until a.length()).sumOf { a.getJSONObject(it).getInt("ok") } }
            Thread.sleep(6_000L) // más de una vuelta del bucle (5 s)
            assertEquals(0, ok(), "en el relevo no publica: $logs"); assertEquals(0L, b.outbox.get("msg_1")?.okAt ?: 0L)
            b.relevo = false; b.outboxKick("se ocultó otra vez")
            assertTrue(until(15000) { (b.outbox.get("msg_1")?.okAt ?: 0L) > 0 }, "de nuevo oculta, sale: $logs")
        } finally { try { bg?.stop() } catch (e: Throwable) { }; relays.close(); peer.close() }
    }
}
