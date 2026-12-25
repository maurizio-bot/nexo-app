import com.nexo.ble.BgInbox
import com.nexo.ble.TrozosBt
import org.json.JSONObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

// F-37 (segunda lectura en frío): dos remitentes con el mismo id, un envío que crece más de lo que dijo y uno olvidado un día en memoria
class TrozosBtTest {
    private val ana = "nx11111111"; private val leo = "nx22222222"; private var t = 1_000_000L
    private val b = BgInbox(java.io.File.createTempFile("buzon", ".jsonl").apply { delete() })
    private val salio = mutableListOf<Pair<String, JSONObject>>(); private val enteros = mutableListOf<String>()
    private val tr = TrozosBt(b::addTrozos, b::trozosDe, { f, m, marca, s, x -> b.cabe(f, m, marca, s, x) }, { l, j -> salio.add(l to JSONObject(j)) }, ::integro,
        { l, i -> enteros.add(l + "|" + i.from) }, { _, f -> f() }, { _, _ -> }, { t })
    private val yo = "nx00000001"; private val firma = { f: String -> "firma($f)" }
    private fun integro(m: String, de: String, marca: String, n: Int) = b.integro(m, de, marca, n, yo, firma)
    private fun llega(link: String, from: String, m: String, i: Int, n: Int, a: String = "a", d: String = "QUJD") = tr.llega(link,
        JSONObject().put("v", 1).put("t", "f").put("m", m).put("i", i).put("n", n).put("a", a).put("d", d).toString(),
        if (i == 0) BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, from, m, false, "image") else null, i == 0)

    @Test fun elMismoIdDeOtro_niTapaNiConfirmaElSuyo() {
        llega("aa", ana, "m1", 0, 1); assertEquals(listOf("aa|$ana"), enteros)
        llega("bb", leo, "m1", 1, 2); assertTrue(salio.none { it.first == "bb" && it.second.has("f") }, "lo de Ana no confirma lo de Leo")
        llega("bb", leo, "m1", 0, 2); assertEquals(1, enteros.size); llega("bb", leo, "m1", 1, 2)
        assertEquals(listOf("aa|$ana", "bb|$leo"), enteros); assertEquals(2, b.trozosDe("m1", leo).size)
        llega("aa", ana, "m2", 0, 3); llega("bb", leo, "m2", 0, 2); llega("bb", leo, "m2", 1, 2); llega("aa", ana, "m2", 1, 3); llega("aa", ana, "m2", 2, 3)
        assertEquals(listOf("bb|$leo", "aa|$ana"), enteros.drop(2), "los dos a la vez")
    }
    @Test fun creceMasDeLoQueDijo_noSeQuedaConElBuzon() {
        val g = "x".repeat(60_000)
        llega("aa", ana, "m1", 0, 200, d = "x"); for (i in 1 until 200) llega("aa", ana, "m1", i, 200, d = g)
        assertTrue(b.trozosDe("m1", ana).sumOf { it.length } < 200_000); assertTrue(enteros.isEmpty())
        assertTrue(b.cabe(leo, "m9", "a|2", 2_000_000, 2_000_000))
        // uno normal, con el primero algo más corto (lleva la cabecera larga), sí entra
        llega("aa", ana, "m3", 0, 40, d = "x".repeat(300)); for (i in 1 until 40) llega("aa", ana, "m3", i, 40, d = "x".repeat(400 + i))
        assertEquals(listOf("aa|$ana"), enteros); assertEquals(40, b.trozosDe("m3", ana).size)
    }
    @Test fun olvidadoEnMemoria_vuelveAMirarElDisco() {
        llega("aa", ana, "m1", 0, 3); llega("aa", ana, "m1", 1, 3); t += 25 * 3600_000L
        b.guardaVacio(); salio.clear()
        llega("aa", ana, "m1", 2, 3); assertEquals("0", salio.single().second.getString("r")); llega("aa", ana, "m1", 0, 3); llega("aa", ana, "m1", 2, 3)
        assertTrue(enteros.isEmpty(), "el 1 ya no está en disco"); llega("aa", ana, "m1", 1, 3)
        assertEquals(1, enteros.size); assertEquals(3, b.trozosDe("m1", ana).size)
    }
    // La app dice que guardó lo que se le dio (rxGuardado) con otra vez trozos llegando sin ella: lo que se quita ya no está en disco
    @Test fun laAppQuitaLoSuyoAMedias_noSeConfirmaLoQueYaNoEsta() {
        llega("aa", ana, "m1", 0, 3); llega("aa", ana, "m1", 1, 3); b.guardaTodo()
        val marca = b.da().second
        // congelada otra vez: retoma lo que hay en disco, y entonces llega el «ya lo guardé» de antes
        val otra = TrozosBt(b::addTrozos, b::trozosDe, { f, m, x, s, y -> b.cabe(f, m, x, s, y) }, { l, j -> salio.add(l to JSONObject(j)) }, ::integro,
            { l, i -> enteros.add(l + "|" + i.from) }, { _, f -> f() }, { _, _ -> }, { t }, b::vez)
        fun manda(i: Int) = otra.llega("aa", JSONObject().put("v", 1).put("t", "f").put("m", "m1").put("i", i).put("n", 3).put("a", "a").put("d", "QUJD").toString(),
            if (i == 0) BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, ana, "m1", false, "image") else null, i == 0)
        manda(0); b.guardado(marca); salio.clear()
        manda(2)
        assertTrue(enteros.isEmpty(), "0 y 1 ya no están en disco"); assertTrue(salio.none { it.second.has("f") })
        assertEquals("0", salio.last().second.getString("r"), "pide el primero")
        manda(0); manda(1); manda(2)
        assertEquals(1, enteros.size); assertEquals(3, b.trozosDe("m1", ana).size)
    }
    private fun BgInbox.guardaTodo() { assertEquals(2, trozosDe("m1", ana).size) }
    private fun BgInbox.guardaVacio() { drain() } // el buzón soltó lo que quedó a medias
    @Test fun laAppSabeQueIntentoEstaEntero() {
        llega("aa", ana, "m1", 0, 2); llega("aa", ana, "m1", 1, 2); llega("aa", ana, "m2", 0, 2); b.add("aa", """{"v":1}""")
        assertEquals(listOf(true, true, false, false), b.drain().map { it.entero })
        assertFalse(b.drain().any())
    }

    // F-149: la misma suma que la app (vectores comunes con trozocab.js); con un pedazo de la cabecera perdido, se vuelve a pedir y no se guarda
    @Test fun cabecera_mismaSumaQueLaApp() {
        val l = JSONObject(java.io.File("../vectores/trozo_cabecera.json").readText()).getJSONArray("casos")
        assertTrue(l.length() > 0); for (i in 0 until l.length()) { val c = l.getJSONObject(i); assertEquals(c.getString("kc"), TrozosBt.sumaCab(c.getJSONObject("o")), c.getString("n")) }
    }
    @Test fun leFaltaUnPedazoDeLaCabecera_seVuelveAPedir() {
        fun con(xs: String) = va("aa", 0) { it.put("xs", "E2:QUJDREVG"); it.put("kc", TrozosBt.sumaCab(it)); it.put("k", TrozosBt.suma(it)); it.put("xs", xs) }
        con("E2:QUEVG"); assertEquals("0", salio.single().second.getString("r")); assertTrue(b.trozosDe("m1", ana).isEmpty())
        con("E2:QUJDREVG"); for (i in 1 until partes.size) va("aa", i); assertEquals(listOf("aa|$ana"), enteros); assertEquals(texto, junto())
    }

    // ---- lo que se confirma es lo que mandó ----
    private val texto = "E2:" + "QUJDREVG".repeat(40); private val partes = texto.chunked(60)
    private fun s3(a: String, t: String = texto) = firma("msg3|f|m1|$ana|$yo|${a.substringBefore('n')}|${t.length}|" + java.security.MessageDigest.getInstance("SHA-256").digest(t.toByteArray()).joinToString("") { "%02x".format(it) })
    private fun va(link: String, i: Int, a: String = "Hq1", n: Int = partes.size, d: String = partes[i], s: String? = s3(a), con: (JSONObject) -> Unit = {}) = tr.llega(link,
        JSONObject().put("v", 2).put("t", "f").put("m", "m1").put("i", i).put("n", n).put("a", a).put("d", d).also { if (i == 0 && s != null) it.put("s3", s); con(it) }.toString(),
        if (i == 0) BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, ana, "m1", false, "image") else null, i == 0)
    private fun junto() = b.trozosDe("m1", ana).map { JSONObject(it) }.distinctBy { it.getInt("i") }.sortedBy { it.getInt("i") }.joinToString("") { it.getString("d") }
    private fun nadaConfirmado() { assertTrue(enteros.isEmpty()); assertTrue(salio.none { it.second.has("f") }) }

    @Test fun enteroYSuyo_seConfirma() { for (a in listOf("Hq1", "Hq1n60")) { val otro = TrozosBtTest(); for (i in partes.indices) otro.va("aa", i, a); assertEquals(listOf("aa|$ana"), otro.enteros); assertEquals(texto, otro.junto()) } }
    @Test fun unSoloTrozoQueDiceTraerloTodo_noSeConfirmaYLoDeVerdadLlega() {
        va("aa", 0); va("aa", 1); va("bb", 0, n = 1, d = "E2:AAAA"); nadaConfirmado()
        assertTrue(b.trozosDe("m1", ana).none { JSONObject(it).getInt("n") == 1 }, "no queda en disco")
        assertEquals("0", salio.last { it.first == "bb" }.second.getString("r"))
        t += 2_000; va("aa", 2); assertEquals("0", salio.last().second.getString("r")); for (i in partes.indices) va("aa", i)
        assertEquals(listOf("aa|$ana"), enteros); assertEquals(texto, junto())
    }
    @Test fun unTrozoCambiado_seQuitaTodoYSePideOtraVez() {
        va("aa", 0); va("bb", 0); for (i in 1..4) va("bb", i, d = "A".repeat(60)); va("aa", 0); for (i in 5 until partes.size) va("aa", i)
        nadaConfirmado(); assertTrue(b.trozosDe("m1", ana).isEmpty())
        assertEquals(setOf("aa", "bb"), salio.filter { it.second.getString("t") == "n" && it.second.getString("r") == "0-${partes.size - 1}" }.map { it.first }.toSet(), "se pide a quien lo trajo")
        for (i in partes.indices) va("aa", i); assertEquals(listOf("aa|$ana"), enteros); assertEquals(texto, junto())
    }
    @Test fun sinSuSelloOConLoDeAntesQuitado_niSeGuarda() {
        assertFalse(va("aa", 0, s = null)); for (i in 1 until partes.size) va("aa", i, s = null); nadaConfirmado(); assertTrue(b.trozosDe("m1", ana).isEmpty())
        // sigue un intento anterior y le quitan que lo decía: le falta el principio
        for (i in 0 until 3) va("aa", i, a = "Hz9", n = 3, d = partes[i + 2]); nadaConfirmado()
    }
    @Test fun elPrimeroDiceQueSigueDeOtro_noSeConfirma() {
        for (i in 1..4) { if (i == 1) va("aa", 0); va("aa", i) }
        val o = b.trozosDe("m1", ana).map { JSONObject(it) }; assertTrue(com.nexo.ble.SelloMarcas.entero(partes.indices.map { i -> JSONObject().put("t", "f").put("m", "m1").put("i", i).put("n", partes.size).put("a", "Hq1").put("d", partes[i]).put("s3", s3("Hq1")) }, partes.size, ana, yo, firma))
        assertFalse(com.nexo.ble.SelloMarcas.entero(partes.indices.map { i -> JSONObject().put("t", "f").put("m", "m1").put("i", i).put("n", partes.size).put("a", "Hq1").put("d", partes[i]).put("s3", s3("Hq1")).put("ro", 5) }, partes.size, ana, yo, firma)); assertEquals(5, o.size)
    }
    @Test fun variasVecesSinCuadrar_unRatoSoloAviso_yLuegoOtraVez() {
        for (v in 1..3) assertTrue(va("bb", 0, n = 1, d = "x$v")); assertFalse(va("aa", 0), "la app lo recibirá al abrirse"); nadaConfirmado()
        t += TrozosBt.MALOS_MS + 1; for (i in partes.indices) va("aa", i); assertEquals(listOf("aa|$ana"), enteros)
    }
    @Test fun versionAnterior_comoSiempre() { for (i in partes.indices) va("aa", i, a = "q1z", s = null); assertEquals(listOf("aa|$ana"), enteros); assertEquals(texto, junto()) }
    @Test fun noEscritoComoLaApp_noSeGuarda() {
        val raros = listOf<(JSONObject) -> Unit>({ it.put("ro", 0) }, { it.put("data", "x") }, { it.put("total", 9) }, { it.put("idx", 1) }, { it.put("from", ana) }, { it.put("type", "x") },
            { it.put("n", partes.size.toString()) }, { it.put("i", "0") }, { it.put("d", "") }, { it.put("k", 5) })
        for (r in raros) va("bb", 0, con = r)
        assertTrue(b.trozosDe("m1", ana).isEmpty()); nadaConfirmado()
        for (i in partes.indices) va("aa", i); assertEquals(listOf("aa|$ana"), enteros); assertEquals(texto, junto())
    }
    @Test fun loGuardadoEsJsonQueLaAppEntiende() {
        tr.llega("aa", "{v:2,\"t\":\"f\",m:'m1',i:0,n:1,a:'Hq1',d:'$texto',s3:'${s3("Hq1")}'}", BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, ana, "m1", false, "image"), true)
        assertTrue(b.trozosDe("m1", ana).all { it.startsWith("{\"") })
    }
}
