import com.nexo.ble.NetBg
import com.nexo.ble.NetBgDescansa
import com.nexo.ble.NetBgPrestadas
import com.nexo.ble.TorRoute
import com.nexo.ble.Secp256k1
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.*

/** F-240: cada paso de la app al teléfono volvía a identificar TODAS las etiquetas en el relé que las quiere todas (offchain.pub: 1.507 de las 2.073
 *  del teléfono en un día). La escucha de verdad (NetBg) con un relé que lo exige (netbg_helper.mjs relay): se para como al volver a la app y
 *  se arranca como al ocultarla. */
class NetBgDescansaTest {
    @BeforeTest fun mediodia() = Hecho.mediodia()
    @AfterTest fun horaReal() = Hecho.horaReal()
    private val helper = File("netbg_helper.mjs").takeIf { it.exists() } ?: File("tests/kotlin/netbg_helper.mjs")
    private val yo = "nxbbbbbbbb"
    private fun kraw(i: Int) = ByteArray(32) { (it * 7 + i).toByte() }
    private fun nx(i: Int) = "nxaaaaaa" + (10 + i)

    private inner class Mesa(val n: Int = 10) : AutoCloseable {
        val p = ProcessBuilder(listOf("node", helper.path, "relay")).start(); val lines = CopyOnWriteArrayList<String>(); val w = p.outputStream.bufferedWriter()
        init { val rd = p.inputStream.bufferedReader(); Thread { try { while (true) lines.add(rd.readLine() ?: break) } catch (e: Exception) { } }.apply { isDaemon = true; start() } }
        val url = espera("URL ")
        val got = CopyOnWriteArrayList<String>(); val log = CopyOnWriteArrayList<String>(); val bg = NetBg({ _, _, msgId, _, _, _ -> got.add(msgId) }, { log.add(it) }, { _, _ -> })
        fun espera(pre: String, de: Int = 0): String { assertTrue(Hecho.espera { lines.drop(de).any { it.startsWith(pre) } }, "no llegó $pre: $lines"); return lines.drop(de).first { it.startsWith(pre) }.removePrefix(pre).trim() }
        fun pide(c: String, pre: String): String { val k = lines.size; w.write(c + "\n"); w.flush(); return espera(pre, k) }
        fun rele(): JSONObject = JSONObject(pide("STATS", "STATS "))
        fun auths() = rele().getInt("auths")
        fun configura(k: Int = n) = bg.configure(yo, listOf(url), System.currentTimeMillis() - 60_000, (0 until k).map { NetBg.Contact(nx(it), "C$it", kraw(it)) })
        fun manda(i: Int, id: String) = pide(JSONObject().put("kraw", Secp256k1.hex(kraw(i))).put("from", nx(i)).put("to", yo).put("body", JSONObject().put("t", 1).put("p", "x").put("n", id)).toString(), "PUBLISHED ")
        /** Vuelve la app: tiene un relé vivo y el teléfono para (PluginRelevo). */
        fun vuelve() { bg.relevo = true; bg.stop() }
        fun seOculta(k: Int = n) { configura(k); bg.start(); assertTrue(Hecho.escucha(bg), "escucha: $log") }
        override fun close() { try { bg.stop() } catch (e: Exception) { }; p.destroy() }
    }

    @Test fun volverUnRatoALaAppNoIdentificaTodoOtraVez() = Mesa().use { m ->
        m.bg.setNet("wifi"); m.seOculta(); m.manda(0, "a"); assertTrue(Hecho.espera { "a" in m.got })
        val antes = m.auths(); assertTrue(antes >= 20, "una por etiqueta: $antes")
        for (v in 1..3) {
            m.vuelve(); Thread.sleep(2500); m.manda(v, "con la app $v"); Thread.sleep(300); assertFalse("con la app $v" in m.got, "con la app a la vista recibe ella, no el teléfono")
            m.seOculta(); m.manda(v, "detrás $v"); assertTrue(Hecho.espera { "detrás $v" in m.got && "con la app $v" in m.got }, "detrás llega todo: ${m.got} ${m.log}")
        }
        assertEquals(antes, m.auths(), "sin identificarse otra vez en cada paso")
    }

    private fun Mesa.lista(): Int { bg.setNet("wifi"); seOculta(); manda(0, "a"); assertTrue(Hecho.espera { "a" in got }); return auths() }
    private fun Mesa.llegaDetras(id: String) { manda(1, id); assertTrue(Hecho.espera(20_000) { id in got }, "detrás llega: $got $log") }

    @Test fun siSeCortoMientrasDescansabaSeAbreOtra() = Mesa().use { m ->
        val antes = m.lista(); m.vuelve(); Thread.sleep(2500); m.pide("CORTA", "HECHO"); m.manda(2, "sin nadie"); m.seOculta(); m.llegaDetras("b")
        assertTrue(Hecho.espera { "sin nadie" in m.got }); assertTrue(m.auths() - antes >= 20, "conexión nueva, identificada entera")
    }

    @Test fun siMurioCalladaSeAbreOtraEnSegundos() = Mesa().use { m ->
        m.lista(); m.vuelve(); Thread.sleep(2500); m.pide("MUDA", "HECHO"); m.manda(2, "callada"); val t0 = System.currentTimeMillis(); m.configura(); m.bg.start()
        assertTrue(Hecho.espera(20_000) { "callada" in m.got }, "llega por otra: ${m.log}"); assertTrue(System.currentTimeMillis() - t0 < 8_000, "sin la espera de un relé que falla: ${System.currentTimeMillis() - t0} ms")
    }

    @Test fun siSobraUnaEtiquetaConexionNueva() = Mesa().use { m -> // SEG-3: el relé no suma las de quien ya no está
        m.lista(); val c0 = m.rele().getInt("conns"); m.vuelve(); Thread.sleep(2500); m.seOculta(9); m.llegaDetras("b"); assertTrue(m.rele().getInt("conns") >= c0 + 2, "una nueva, además de la que publica")
        val a0 = m.auths(); m.vuelve(); Thread.sleep(2500); m.seOculta(10); m.manda(9, "nuevo"); assertTrue(Hecho.espera { "nuevo" in m.got }, "el añadido se oye")
        assertTrue(m.auths() - a0 in 1..2, "solo las del añadido: ${m.auths() - a0}")
    }

    @Test fun siCambiaLaRedOLaCuentaNoSeQuedaAbierta() = Mesa().use { m ->
        m.lista(); m.vuelve(); assertTrue(Hecho.espera { m.rele().getInt("open") == 1 }, "descansa"); m.bg.setNet("cell"); assertTrue(Hecho.espera { m.rele().getInt("open") == 0 }, "otra red")
        m.seOculta(); m.vuelve(); assertTrue(Hecho.espera { m.rele().getInt("open") == 1 }); m.bg.reabre(); assertTrue(Hecho.espera { m.rele().getInt("open") == 0 }, "la red de los datos")
        m.seOculta(); m.vuelve(); assertTrue(Hecho.espera { m.rele().getInt("open") == 1 }); m.bg.configure("", emptyList(), 0L, emptyList()); assertTrue(Hecho.espera { m.rele().getInt("open") == 0 }, "cuenta borrada")
    }

    @Test fun conTorSiempreYaPasadoElRatoSeCierra() = Mesa().use { m ->
        val dir = File.createTempFile("tor", "").let { it.delete(); it.mkdirs(); it }; val dura = NetBgDescansa.DURA_MS
        try {
            m.lista(); m.vuelve(); assertTrue(Hecho.espera { m.rele().getInt("open") == 1 }); TorRoute.save(dir, true); assertTrue(Hecho.espera { m.rele().getInt("open") == 0 }, "Usar Tor siempre: nada directo"); TorRoute.save(dir, false)
            NetBgDescansa.DURA_MS = 1_000L; m.seOculta(); m.vuelve(); assertTrue(Hecho.espera { m.rele().getInt("open") == 1 }); assertTrue(Hecho.espera(15_000) { m.rele().getInt("open") == 0 }, "no se queda para siempre")
        } finally { TorRoute.save(dir, false); NetBgDescansa.DURA_MS = dura; dir.deleteRecursively() }
    }

    private fun Mesa.presta(l: CopyOnWriteArrayList<String>) = bg.rele(url)?.presta { l.add(it ?: "CERRADA") }
    private fun pide(x: JSONObject) = "[\"REQ\",\"nxapp\",{\"kinds\":[1059],\"#p\":${x.getJSONArray("pubs")}}]"

    @Test fun laAppLaUsaSinFirmarNadaYElTelefonoLaRecupera() = Mesa().use { m -> // F-240: net_tor.js TelWs
        val antes = m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, x) = assertNotNull(m.presta(l)); assertEquals(antes, x.getJSONArray("pubs").length()); assertTrue(x.getString("reto").isNotEmpty())
        val ev = { l.count { it.startsWith("[\"EVENT\",\"nxapp\"") } }; assertTrue(p.manda(pide(x))); assertTrue(Hecho.espera { l.any { it.startsWith("[\"EOSE\",\"nxapp\"") } }, "$l"); l.clear()
        m.manda(1, "los dos"); assertTrue(Hecho.espera { "los dos" in m.got && ev() == 1 }, "mientras escuchan los dos, cada uno lo suyo: ${m.got} $l")
        m.vuelve(); Thread.sleep(2500); m.manda(2, "a la vista"); assertTrue(Hecho.espera { ev() == 2 }, "a la vista le llega a la app"); assertFalse("a la vista" in m.got, "y no al teléfono")
        m.seOculta(); m.manda(3, "detrás"); assertTrue(Hecho.espera { "detrás" in m.got && ev() == 3 }, "detrás, a los dos hasta que ella la deje: ${m.got}")
        p.acaba(true); assertFalse(p.manda(pide(x)), "ya no es suya"); m.manda(4, "sola"); assertTrue(Hecho.espera { "sola" in m.got }); assertEquals(3, ev())
        assertEquals(antes, m.auths(), "nadie firmó otra vez"); assertTrue(Hecho.espera { m.rele().getInt("open") == 1 }, "ni otra conexión"); assertFalse("CERRADA" in l)
    }

    @Test fun mientrasLaUsaLaAppNoCaducaYSiSeCortaSeLoDice() = Mesa().use { m ->
        val dura = NetBgDescansa.DURA_MS
        try {
            m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, x) = assertNotNull(m.presta(l)); p.manda(pide(x)); m.vuelve(); NetBgDescansa.DURA_MS = 1_000L; Thread.sleep(7_000)
            m.manda(1, "sigue"); assertTrue(Hecho.espera { l.any { it.startsWith("[\"EVENT\"") } }, "sigue abierta"); m.pide("CORTA", "HECHO"); assertTrue(Hecho.espera { l.last() == "CERRADA" }, "se lo dice: $l"); assertNull(m.presta(l), "ya no la hay")
        } finally { NetBgDescansa.DURA_MS = dura }
    }

    @Test fun siLaAppLaDaPorMuertaSeCortaDeVerdad() = Mesa().use { m ->
        m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, _) = assertNotNull(m.presta(l)); m.vuelve(); assertTrue(Hecho.espera { m.rele().getInt("open") == 1 }); p.acaba(false); assertTrue(Hecho.espera { m.rele().getInt("open") == 0 }, "cortada"); assertNull(m.presta(l))
        m.seOculta(); m.llegaDetras("b")
    }

    @Test fun elMismoRetoNoCambiaNadaYUnoNuevoSeLoDice() = Mesa().use { m ->
        val a0 = m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, x) = assertNotNull(m.presta(l)); p.manda(pide(x)); m.vuelve(); Thread.sleep(500); m.pide("REPITE", "HECHO"); assertTrue(Hecho.espera { l.any { it.startsWith("[\"AUTH\"") } }, "$l")
        assertTrue(p.manda("")); m.manda(1, "sigue"); assertTrue(Hecho.espera { l.any { it.startsWith("[\"EVENT\"") } }); assertEquals(a0, m.auths()); m.pide("RETO", "HECHO"); assertTrue(Hecho.espera { l.last() == "CERRADA" }, "lo firmado ya no vale: abre la suya. $l")
        m.seOculta(); m.llegaDetras("b")
    }

    @Test fun elLimiteQueLeDicenALaAppTambienLoSabeElTelefono() = Mesa().use { m ->
        m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, x) = assertNotNull(m.presta(l)); m.pide("LIMITE", "HECHO")
        val ev = NetBg.event(kraw(77), 22242, listOf(listOf("relay", m.url), listOf("challenge", x.getString("reto"))), ""); p.manda(org.json.JSONArray(listOf("AUTH", ev)).toString()); assertTrue(Hecho.espera { l.any { it.startsWith("[\"OK\",\"${ev.getString("id")}\",false") } }, "a la app: $l")
        assertTrue(Hecho.espera { m.bg.rele(m.url)!!.authHasta(System.currentTimeMillis()) > 0L }, "y al teléfono: ni se identifica ni reabre hasta que pase")
    }

    @Test fun siMurioCalladaNoSeLaDa() = Mesa().use { m ->
        m.lista(); m.pide("PARADA", "HECHO"); Thread.sleep(6_000); val t0 = System.currentTimeMillis(); assertNull(m.presta(CopyOnWriteArrayList()), "no contesta: que abra la suya"); assertTrue(System.currentTimeMillis() - t0 < 1_000, "y sin hacerla esperar")
    }

    @Test fun siLaAppDesapareceSinDecirloVuelveASerDelTelefono() = Mesa().use { m -> // su página se recargó o murió
        val olvida = NetBgDescansa.OLVIDA_MS
        try {
            m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, x) = assertNotNull(m.presta(l)); p.manda(pide(x)); m.vuelve(); NetBgDescansa.OLVIDA_MS = 1_000L; assertTrue(Hecho.espera(15_000) { "CERRADA" in l }, "$l"); assertFalse(p.manda(""))
            l.clear(); m.seOculta(); m.llegaDetras("b"); assertTrue(l.isEmpty(), "sus peticiones ya no se oyen: $l")
        } finally { NetBgDescansa.OLVIDA_MS = olvida }
    }

    @Test fun siParaPorOtraCosaLaAppLaConservaYAlDejarlaSeCierra() = Mesa().use { m -> // una llamada: recibe la app
        m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, x) = assertNotNull(m.presta(l)); p.manda(pide(x)); m.bg.stop(); Thread.sleep(500); l.clear(); m.manda(1, "en llamada"); assertTrue(Hecho.espera { l.any { it.startsWith("[\"EVENT\"") } }, "la app sigue oyendo")
        assertTrue(p.manda("[\"REQ\",\"at0123456789ab\",{\"kinds\":[1059],\"#p\":${x.getJSONArray("pubs")}}]"), "lo atrasado de la app también se pide"); assertTrue(Hecho.espera { l.any { it.startsWith("[\"EOSE\",\"at0123456789ab\"") } }, "$l"); assertFalse("CERRADA" in l)
    }

    @Test fun loQueFirmaLaAppPorEllaElTelefonoLoSabe() = Mesa(3).use { m -> // un contacto añadido con la app a la vista: al ocultarse no se firma otra vez
        val a0 = m.lista(); val l = CopyOnWriteArrayList<String>(); val (p, x) = assertNotNull(m.presta(l)); m.vuelve(); Thread.sleep(2500)
        val sk = kraw(77); val pub = Secp256k1.hex(Secp256k1.xOnly(sk)); val ev = NetBg.event(sk, 22242, listOf(listOf("relay", m.url), listOf("challenge", x.getString("reto"))), "")
        assertTrue(p.manda(org.json.JSONArray(listOf("AUTH", ev)).toString())); assertTrue(Hecho.espera { l.any { it.startsWith("[\"OK\",\"${ev.getString("id")}\",true") } }, "$l"); assertEquals(a0 + 1, m.auths())
        assertTrue(Hecho.espera { val y = m.presta(l)?.second?.getJSONArray("pubs")?.toString() ?: ""; pub in y }, "queda apuntada como firmada en esa conexión (SEG-3)")
    }

    @Test fun siParaPorOtraCosaSeCierraComoSiempre() = Mesa().use { m -> m.lista(); m.bg.stop(); assertTrue(Hecho.espera { m.rele().getInt("open") == 0 }, "sin la app a la vista no queda nada abierto") }

    @Test fun siSeCierraJustoAlMandarDiceQueNoSalio() { // la conexión se corta entre que la app la encuentra y le manda: antes, excepción en el hilo de los plugins (cierra la app)
        val h = java.util.concurrent.Executors.newSingleThreadExecutor(); val r = CopyOnWriteArrayList<Boolean>(); NetBgDescansa.enSuHilo(h, { true }) { r.add(it) }; assertTrue(Hecho.espera { r.toList() == listOf(true) })
        h.shutdown(); NetBgDescansa.enSuHilo(h, { true }) { r.add(it) }; assertTrue(Hecho.espera { r.toList() == listOf(true, false) }, "$r")
    }

    @Test fun conUnaParadaLasDemasSiguenYSoltarlaNoEspera() = Mesa().use { a -> Mesa().use { b -> // lo que hace PluginTor con torSend y torDrop
        a.lista(); b.lista(); val pr = NetBgPrestadas { r -> Thread(r).apply { isDaemon = true } }; val la = CopyOnWriteArrayList<String>(); val lb = CopyOnWriteArrayList<String>()
        val (pa, _) = assertNotNull(a.presta(la)); val (pb, x) = assertNotNull(b.presta(lb)); pr.pon("a", pa); pr.pon("b", pb)
        try { a.pide("PARADA", "HECHO"); val n = 40; val dichos = CopyOnWriteArrayList<Boolean>(); val gordo = "x".repeat(1_000_000)
        for (i in 0 until n) assertTrue(pr.manda("a", "[\"EVENT\",{\"id\":\"${"%064x".format(i)}\",\"content\":\"$gordo\"}]") { dichos.add(it) })
        var k = -1; while (k != dichos.size) { k = dichos.size; Thread.sleep(700) }; assertTrue(k < n, "parada de verdad: salieron $k de $n") // el relé no lee y ya no cabe más
        val t0 = System.currentTimeMillis(); val ok = CopyOnWriteArrayList<Boolean>(); assertTrue(pr.manda("b", pide(x)) { ok.add(it) }); assertTrue(Hecho.espera(3_000) { ok.toList() == listOf(true) && lb.any { it.startsWith("[\"EOSE\",\"nxapp\"") } }, "la otra manda y le contestan: $ok $lb")
        assertTrue(System.currentTimeMillis() - t0 < 3_000); val t1 = System.currentTimeMillis(); pr.suelta("a", false); assertTrue(System.currentTimeMillis() - t1 < 500, "soltarla no espera: ${System.currentTimeMillis() - t1} ms")
        assertTrue(Hecho.espera(5_000) { dichos.size == n }, "y a cada envío se le contesta: ${dichos.size}"); assertFalse(dichos.last()); assertFalse(pr.manda("a", "") { }, "ya no está"); assertTrue(pb.ws.open) } finally { pa.ws.corta() }
    } }

    @Test fun dejarUnaParadaTampocoEspera() = Mesa().use { m -> // la app se oculta: la conexión sigue siendo del teléfono, sin cortarla
        m.lista(); val pr = NetBgPrestadas { r -> Thread(r).apply { isDaemon = true } }; val (p, x) = assertNotNull(m.presta(CopyOnWriteArrayList())); pr.pon("a", p); pr.manda("a", pide(x)) { }; m.pide("PARADA", "HECHO"); val dichos = CopyOnWriteArrayList<Boolean>(); val gordo = "x".repeat(1_000_000)
        for (i in 0 until 40) pr.manda("a", "[\"EVENT\",{\"id\":\"${"%064x".format(i)}\",\"content\":\"$gordo\"}]") { dichos.add(it) }
        var k = -1; while (k != dichos.size) { k = dichos.size; Thread.sleep(700) }; assertTrue(k < 40, "parada de verdad: $k"); val t = System.currentTimeMillis(); pr.sueltaTodas(); assertTrue(System.currentTimeMillis() - t < 500, "${System.currentTimeMillis() - t} ms"); assertTrue(p.ws.open, "sin cortarla")
    }

    @Test fun conLaPrestadaParadaElTelefonoParaSinEsperar() = Mesa().use { m -> // al volver la app la para el hilo principal (PluginRelevo): esperar a la red ahí congela la app
        m.lista(); val l = CopyOnWriteArrayList<String>(); val pr = NetBgPrestadas { r -> Thread(r).apply { isDaemon = true } }; val (p, x) = assertNotNull(m.presta(l)); pr.pon("a", p); pr.manda("a", pide(x)) { }
        try {
            m.pide("PARADA", "HECHO"); val dichos = CopyOnWriteArrayList<Boolean>(); val gordo = "x".repeat(1_000_000); for (i in 0 until 40) pr.manda("a", "[\"EVENT\",{\"id\":\"${"%064x".format(i)}\",\"content\":\"$gordo\"}]") { dichos.add(it) }
            var k = -1; while (k != dichos.size) { k = dichos.size; Thread.sleep(700) }; assertTrue(k < 40, "parada de verdad: $k")
            val h = Thread { m.vuelve() }.apply { isDaemon = true; start() }; h.join(1_000); assertFalse(h.isAlive, "parar espera a la red: " + h.stackTrace.take(6).joinToString(" < ") { it.methodName })
            assertTrue(p.ws.open, "y la app la conserva"); assertNull(m.bg.rele(m.url)!!.descansa.toma(), "sin salir aún la despedida, no vale para volver a pedir por ella")
        } finally { p.ws.corta() }
    }
}
