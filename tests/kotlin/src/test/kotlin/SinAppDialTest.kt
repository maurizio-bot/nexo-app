import com.nexo.ble.LinkConf
import com.nexo.ble.AdvertisedId
import com.nexo.ble.BgInbox
import com.nexo.ble.NetBg
import com.nexo.ble.NetOutbox
import com.nexo.ble.OutboxBle
import com.nexo.ble.OutboxDial
import com.nexo.ble.OutboxRid
import com.nexo.ble.RidToken
import com.nexo.ble.SinAppCore
import com.nexo.ble.SinRedCuenta
import org.json.JSONObject
import kotlin.test.*

/**
 * 3280 (remate de la fase 3): el servicio SIN la app también abre enlaces. NEXO volvió sola (Android la cerró, reinicio, actualización)
 * con mensajes en la bandeja y los dos teléfonos duermen: antes nadie conectaba. Aquí, las piezas sin Android unidas como en BleSinApp:
 * bandeja guardada → a quién buscar → lo anunciado (código rotativo) → a quién conectar → escribir → su ✓✓ firmada lo retira.
 */
class SinAppDialTest {
    private val ME = "nxbbbbbbbb"; private val A = "nxaaaaaaaa"
    private val keyA = ByteArray(32) { (it + 1).toByte() }
    private val ridA = "ab".repeat(32)
    private fun p(id: String) = """{"v":1,"type":"chat","from":"$ME","msgId":"$id","payload":{"text":"e2:cifrado"},"ss":1,"dn":"$A"}"""
    private fun adv(s: String) = byteArrayOf(0x4E, 0x58) + s.toByteArray(Charsets.UTF_8)

    @Test fun elServicioSinLaAppBuscaConectaEscribeYLaConfirmacionLoRetira() {
        var t = 1_700_000_000_000L
        // lo que dejó la app antes de morir: la bandeja con la clave de los códigos de A (cifrada en reposo en el teléfono)
        val saved = NetOutbox().also { it.set(listOf(NetOutbox.Item("msg_1", A, p("msg_1"), t)), ridKeys = mapOf(A to ridA), epochS = 900) }.toJson()
        // NEXO vuelve sola: la escucha carga lo guardado (NetBgSaved.apply → outboxLoad)
        val bg = NetBg({ _, _, _, _, _, _ -> }, { })
        assertEquals(1, bg.outboxLoad(saved))
        val ready = HashSet<String>(); val written = ArrayList<String>()
        val out = OutboxBle({ ME }, { bg }, { if (it == A) keyA else null }, object : OutboxBle.Link {
            override fun ready(mac: String) = mac in ready
            override fun send(mac: String, json: String): Boolean { written.add("$mac|" + JSONObject(json).optString("msgId")); return true }
            override fun log(msg: String) {}
        }) { t }
        val dial = OutboxDial { t }; val rid = OutboxRid { t }
        val core = SinAppCore(ME, object : SinAppCore.Sink {
            override fun send(link: String, json: String) {}
            override fun store(link: String, json: String) = true
            override fun notify(info: BgInbox.Info, only: Boolean) {}
            override fun callEnded(from: String, offer: String) {}
            override fun intact(msgId: String, from: String, marca: String, n: Int) = true
            override fun kxCard(): String? = null
            override fun ackSign(from: String, fields: String): String? = null
            override fun log(level: String, msg: String) {}
            override fun heard(link: String, json: String): Boolean = out.heard(link, json)
        }) { t }

        // 1) a quién buscar: A tiene algo y ningún enlace; corre prisa (ningún relé lo aceptó: el Bluetooth es su único camino)
        val want = out.wanting()
        assertEquals(setOf(A), want)
        assertTrue(out.urgent(want))
        assertFalse(dial.scanDue(want, true)); t += OutboxDial.FIRST_MS
        assertEquals(OutboxDial.WAKE_MIN_MS, dial.wakeInMs(want, true).also { assertTrue(it > 0) }, "el despertador, para el próximo repaso")
        assertTrue(dial.scanDue(want, true), "primer escaneo")

        // 2) lo que se ve en el aire: A anuncia su código rotativo (no su NEXO ID); un extraño, el suyo; y basura
        val seen = HashMap<String, Pair<String, Long>>()
        val tokA = RidToken.token(ridA, RidToken.epoch(t, 900))
        fun onScan(mac: String, data: ByteArray) {
            val said = AdvertisedId.fromManufacturerData(data) ?: return
            val nx = rid.resolve(said, bg.outbox.ridKeys(), bg.outbox.ridEpochS) ?: return
            seen[nx] = mac to t
        }
        onScan("aa0000000001", adv(RidToken.token("cd".repeat(32), RidToken.epoch(t, 900)))) // otro NEXO que no es contacto con pendientes
        onScan("aa0000000002", byteArrayOf(0x4E, 0x58, 0x01, 0x02))                         // basura con la marca de NEXO
        onScan("aa0000000003", byteArrayOf(0x01, 0x02, 0x03, 0x04, 0x05))                   // otro fabricante
        assertTrue(seen.isEmpty())
        onScan("aa00000000aa", adv(tokA))
        assertEquals("aa00000000aa", seen[A]?.first)

        // 3) a conectar: solo A, por la dirección en que se le vio
        t += OutboxDial.SCAN_MS
        val picks = dial.pick(want, seen, 0) { false }
        assertEquals(listOf(A to "aa00000000aa"), picks)
        assertTrue(dial.pick(want, seen, 0) { false }.isEmpty(), "no se insiste en la misma dirección antes de 30 s")

        // 4) el enlace de cliente queda listo (MTU y notificaciones): es de A y lo suyo sale ya
        val link = "out:aa00000000aa"
        ready.add(link); out.seed(link, A)
        assertEquals(1, out.pump())
        assertEquals(listOf("$link|msg_1"), written)
        assertTrue(out.wanting().isEmpty(), "ya tiene enlace: no se le busca más")

        // 5) A (dormido) guarda, avisa y confirma con su ✓✓ firmada, que llega por el mismo enlace (una notificación)
        val ack = JSONObject().put("v", 1).put("type", "ack").put("msgId", "msg_1").put("from", A).put("ts", 1).put("a", NetBg.ackMac(keyA, "ack|msg_1|$A|$ME")).toString()
        core.onBytes(link, ack.toByteArray(Charsets.UTF_8))
        assertEquals(0, bg.outbox.size(), "confirmado: fuera de la bandeja")
        assertTrue(bg.outbox.ridKeys().isEmpty(), "y la clave de sus códigos ya no se guarda")
        assertFalse(out.pending())
        assertEquals(-1L, dial.wakeInMs(out.wanting(), false), "sin nada que buscar no hay despertador")
    }

    @Test fun loQueYaEstaEnElBuzonDeInternetSeBuscaConCalmaYNoSePara() {
        var t = 1_000_000L
        val bg = NetBg({ _, _, _, _, _, _ -> }, { })
        bg.outboxSet(listOf(NetOutbox.Item("msg_1", A, p("msg_1"), t)), "", "", mapOf(A to ridA), 900)
        val out = OutboxBle({ ME }, { bg }, { null }, object : OutboxBle.Link {
            override fun ready(mac: String) = false
            override fun send(mac: String, json: String) = false
            override fun log(msg: String) {}
        }) { t }
        val want = out.wanting()
        assertTrue(out.urgent(want), "sin aceptar por ningún relé: corre prisa")
        // un relé lo acepta: a salvo en el buzón (solo falta que el otro lo baje)
        bg.outbox.published("msg_1", "ev1", t); assertNotNull(bg.outbox.accepted("ev1", t))
        assertEquals(setOf(A), out.wanting(), "se le sigue buscando por Bluetooth (puede estar al lado y sin internet)")
        assertFalse(out.urgent(out.wanting()))
        val d = OutboxDial { t }
        assertEquals(OutboxDial.WAKE_MIN_MS, d.wakeInMs(want, false), "esperas eternas: también con calma lleva despertador (dormido del todo no habría escaneo)")
        assertFalse(d.scanDue(want, false)); t += OutboxDial.FIRST_MS
        assertTrue(d.scanDue(want, false))
        t += OutboxDial.SCAN_MS + 30_000L - 1; assertFalse(d.scanDue(want, false))
        t += 1; assertTrue(d.scanDue(want, false), "escalón 3: el segundo a los 30 s (calendario del dueño)")
        assertEquals(listOf(30_000L, 30_000L, 60_000L, 120_000L, 540_000L, 300_000L, 300_000L), listOf(1, 9, 10, 11, 18, 19, 40).map { OutboxDial.calmGapMs(it) }, "30 s ~5 min, luego 1…9 min y cada 5 min (el tope de 30 min lo pone scanDue)")
        // dueño 06-12: la búsqueda calmada PARA a los 30 min de empezar la racha (esperas eternas la dejó cada 5 min sin fin)
        val t0 = t - OutboxDial.SCAN_MS - 30_000L - OutboxDial.FIRST_MS // empezó la racha (el primer scanDue)
        while (t < t0 + OutboxDial.CALM_MAX_MS - 600_000L) { t += 600_000L; assertTrue(d.scanDue(want, false), "dentro de los 30 min sigue (${(t - t0) / 60_000} min)") }
        t = t0 + OutboxDial.CALM_MAX_MS
        assertFalse(d.scanDue(want, false), "a los 30 min la calmada para"); t += 3_600_000L; assertFalse(d.scanDue(want, false), "y no vuelve sola")
        assertEquals(-1L, d.wakeInMs(want, false), "sin despertador")
        assertTrue(d.scanDue(want, true), "lo que corre prisa no tiene tope")
        d.restart(); assertFalse(d.scanDue(want, false)); t += OutboxDial.FIRST_MS; assertTrue(d.scanDue(want, false), "ocasión nueva (la app se abrió): otra racha")
        d.restart(); d.scanDue(emptySet(), false)
        assertTrue(d.scanDue(want + "nx0nuevo01", false) || run { t += OutboxDial.FIRST_MS; d.scanDue(want + "nx0nuevo01", false) }, "a alguien nuevo se le busca otra vez")
        // con prisa: el despertador apunta al próximo escaneo, entre 15 s y 5 min
        val d2 = OutboxDial { t }
        assertFalse(d2.scanDue(want, true)); t += OutboxDial.FIRST_MS; assertTrue(d2.scanDue(want, true))
        assertEquals(OutboxDial.SCAN_MS + 20_000L, d2.wakeInMs(want, true))
        repeat(6) { t += 400_000L; assertTrue(d2.scanDue(want, true)) }
        assertEquals(OutboxDial.WAKE_MAX_MS, d2.wakeInMs(want, true))
        assertEquals(-1L, d2.wakeInMs(emptySet(), true))
    }

    // esperas eternas, puntos 1 y 2 (diag. 04-12: 3 archivos al S23 en su buzón, ✓ sin ✓✓, 3 h sin buscarlo por Bluetooth): lo que la app
    // pide buscar (seek) se busca aunque la bandeja esté vacía, con sus claves de código; enlazado, no; pasado un día, tampoco
    @Test fun loQueLaAppPideBuscarSeBuscaAunqueLaBandejaEsteVacia() {
        var t = System.currentTimeMillis() // (NetBg.outboxSet mira la hora de verdad)
        val bg = NetBg({ _, _, _, _, _, _ -> }, { })
        val ready = HashSet<String>()
        val out = OutboxBle({ ME }, { bg }, { null }, object : OutboxBle.Link {
            override fun ready(mac: String) = mac in ready
            override fun send(mac: String, json: String) = false
            override fun log(msg: String) {}
        }) { t }
        assertTrue(out.wanting().isEmpty()); assertFalse(out.pending())
        bg.outbox.setSeek(listOf(A.uppercase(), "basura"), t)
        bg.outboxSet(emptyList(), "", "", mapOf(A to ridA), 900)
        assertEquals(setOf(A), out.wanting(), "se le busca aunque no haya nada en la bandeja")
        assertTrue(out.pending()); assertFalse(out.urgent(out.wanting()), "con calma (lo suyo está en su buzón)")
        assertEquals(mapOf(A to ridA), bg.outbox.ridKeys(), "y se le reconoce en el aire (su clave de códigos se guarda)")
        ready.add("aa01"); out.seed("aa01", A)
        assertTrue(out.wanting().isEmpty(), "con enlace listo: no se le busca")
        ready.clear(); out.closed("aa01")
        t += NetOutbox.SEEK_TTL_MS
        assertTrue(out.wanting().isEmpty(), "pasado un día: ya no"); assertFalse(out.pending())
        bg.outbox.setSeek(emptyList(), t); assertTrue(bg.outbox.ridKeys().isEmpty())
    }

    // F-BTSINRED-c (dueño 21-12): sin internet, a mis contactos se les busca aunque no haya nada pendiente, también con la app oculta o cerrada
    @Test fun sinInternetSeBuscaALosContactosAunqueNoHayaNadaPendiente() {
        var t = 1_000_000L; var sinRed = false
        val bg = NetBg({ _, _, _, _, _, _ -> }, { }); bg.outbox.sinRed = { sinRed }
        val ready = HashSet<String>()
        val out = OutboxBle({ ME }, { bg }, { null }, object : OutboxBle.Link {
            override fun ready(mac: String) = mac in ready
            override fun send(mac: String, json: String) = false
            override fun log(msg: String) {}
        }) { t }
        bg.outbox.setNear(listOf(A.uppercase(), "basura"))
        bg.outboxSet(emptyList(), "", "", mapOf(A to ridA), 900)
        assertTrue(out.wanting().isEmpty(), "con internet, igual que hoy"); assertFalse(out.pending()); assertTrue(bg.outbox.ridKeys().isEmpty())
        // lo guardado vuelve tras morir el proceso, con su clave de códigos y sin caducar
        val otro = NetOutbox(); otro.load(bg.outbox.toJson(), t + 30L * 86_400_000L); otro.sinRed = { true }
        assertEquals(setOf(A), otro.nearNxs()); assertEquals(mapOf(A to ridA), otro.ridKeys()); assertTrue(otro.busca())
        sinRed = true
        assertEquals(setOf(A), out.wanting()); assertTrue(out.pending()); assertFalse(out.urgent(out.wanting()))
        assertEquals(setOf(A), out.cerca(out.wanting()), "sin nada pendiente: solo por cercanía")
        assertEquals(mapOf(A to ridA), bg.outbox.ridKeys(), "se le reconoce en el aire")
        ready.add("aa01"); out.seed("aa01", A); assertTrue(out.wanting().isEmpty(), "enlazado: no se le busca"); assertEquals(listOf("aa01"), out.enlacesDe(A))
        ready.clear(); out.closed("aa01")
        bg.outboxSet(listOf(NetOutbox.Item("msg_1", A, p("msg_1"), System.currentTimeMillis())), "", "", mapOf(A to ridA), 900)
        assertTrue(out.cerca(out.wanting()).isEmpty(), "con algo suyo pendiente manda lo pendiente")
        bg.outbox.setNear(emptyList()); bg.outboxSet(emptyList(), "", "", emptyMap(), 900)
        assertTrue(out.wanting().isEmpty(), "contacto borrado: ya no")
    }

    // quien copie del aire el código de un contacto no puede hacer que se le deje de buscar: el enlace pasa el reto
    @Test fun elEnlaceAbiertoPorCercaniaPasaElReto() {
        val mandado = ArrayList<String>()
        val bg = NetBg({ _, _, _, _, _, _ -> }, { }); bg.outbox.sinRed = { true }
        val out = OutboxBle({ ME }, { bg }, { ByteArray(32) { 7 } }, object : OutboxBle.Link {
            override fun ready(mac: String) = true
            override fun send(mac: String, json: String): Boolean { mandado.add(JSONObject(json).optString("type")); return true }
            override fun log(msg: String) {}
        })
        bg.outbox.setNear(listOf(A)); bg.outboxSet(emptyList(), "", "", mapOf(A to ridA), 900)
        out.abierto("aa01", A)
        assertEquals(listOf("oc"), mandado, "se le pide que demuestre quién es")
        assertEquals(setOf(A), out.wanting(), "sin demostrarlo se le sigue buscando"); assertTrue(out.enlacesDe(A).isEmpty())
    }

    @Test fun laBusquedaSinInternetEsCada30sDiezVecesYLuegoCada5MinSinParar() {
        var t = 1_000_000L; val d = OutboxDial { t }; val nadie = emptySet<String>()
        assertEquals(-1L, d.wakeInMs(nadie, false, false)); assertEquals(OutboxDial.WAKE_MIN_MS, d.wakeInMs(nadie, false, true))
        fun cuenta(ms: Long): Int { var n = 0; val fin = t + ms; while (t < fin) { if (d.scanDue(nadie, false, true)) n++; t += 1_000L }; return n }
        assertEquals(20, cuenta(3_600_000L), "la primera hora")
        assertEquals(12, cuenta(3_600_000L), "cada hora de después, sin el tope de 30 min")
        assertTrue(d.wakeInMs(nadie, false, true) in OutboxDial.WAKE_MIN_MS..OutboxDial.WAKE_MAX_MS, "con despertador")
        // la red parpadea: no vuelve a empezar la ráfaga
        d.scanDue(nadie, false, false); t += 60_000L; assertTrue(cuenta(300_000L) <= 2)
        d.restart(); t += 60_000L; assertTrue(cuenta(300_000L) <= 2, "ni al abrir y ocultar la app")
        // más de 5 min con internet: ocasión nueva
        d.scanDue(nadie, false, false); t += OutboxDial.CERCA_RESTART_MS; assertTrue(cuenta(300_000L) >= 8)
        // con algo pendiente a la vez, un escaneo sirve para los dos: no se suman
        val e = OutboxDial { t }; var n = 0; val fin = t + 3_600_000L
        while (t < fin) { if (e.scanDue(setOf(A), true, true)) n++; t += 1_000L }
        assertTrue(n <= 26, "pendiente + sin internet: $n la primera hora")
        // tope de enlaces por cercanía
        assertTrue(e.pick(setOf(A), mapOf(A to ("aa01" to t)), LinkConf.CAP_NEAR, LinkConf.CAP_NEAR) { false }.isEmpty())
    }

    @Test fun seCuentaCuantoGastaBuscarSinInternetPorDia() {
        val h = "2026-12-22"; val m = "2026-12-23"
        val c = SinRedCuenta("basura;$h:5:600000;x:1:2")
        assertFalse(c.paso(m, 1_000L, false, false), "parada: nada que contar")
        assertTrue(c.paso(m, 10_000L, true, true)); assertFalse(c.paso(m, 70_000L, true, false)); assertTrue(c.paso(m, 130_000L, true, true))
        assertTrue(c.paso(m, 190_000L, false, false), "para: se guarda el rato")
        assertEquals(mapOf(h to listOf(5L, 10L), m to listOf(2L, 3L)), SinRedCuenta(c.texto()).porDia(), "y sobrevive a que muera el proceso")
    }

    @Test fun loAnunciadoSaleDeLosDatosDeFabricanteSoloSiEsDeNexoYBienFormado() {
        assertEquals("NXAB12CD34", AdvertisedId.fromManufacturerData(adv("NXAB12CD34")))
        assertEquals("Rabcdefghi", AdvertisedId.fromManufacturerData(adv("Rabcdefghi")))
        assertNull(AdvertisedId.fromManufacturerData(null))
        assertNull(AdvertisedId.fromManufacturerData(byteArrayOf(0x4E, 0x58)))
        assertNull(AdvertisedId.fromManufacturerData(byteArrayOf(0x4E, 0x59) + "NXAB12CD34".toByteArray()), "otra marca")
        assertNull(AdvertisedId.fromManufacturerData(adv("NX<script>")), "mal formado")
        assertNull(AdvertisedId.fromManufacturerData(adv("R".repeat(60))), "demasiado largo")
    }
}
