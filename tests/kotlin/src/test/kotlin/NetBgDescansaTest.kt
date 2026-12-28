import com.nexo.ble.NetBg
import com.nexo.ble.NetBgDescansa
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

    @Test fun siParaPorOtraCosaSeCierraComoSiempre() = Mesa().use { m -> m.lista(); m.bg.stop(); assertTrue(Hecho.espera { m.rele().getInt("open") == 0 }, "sin la app a la vista no queda nada abierto") }
}
