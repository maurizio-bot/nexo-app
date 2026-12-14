import com.nexo.ble.LinkCore
import com.nexo.ble.LinkDial
import com.nexo.ble.LinkFsm
import com.nexo.ble.LinkHost
import com.nexo.ble.LinkLp
import kotlin.test.*

/** Fase 2 de Bluetooth: LinkHost avisa a quien esté enganchado de cada contacto que cambia, con su foto ya al día, y sin nadie
 *  enganchado no se pierde nada (la foto se pide después). Paso 2: además reparte lo que la máquina manda hacer (la pregunta `lp`,
 *  el corte) a quien lo ejecuta, lleva UN despertador y pasa por la máquina las preguntas y respuestas que llegan, ya comprobadas. */
class LinkHostTest {
    private val B = "nxbbbbbbbb"; private val ME = "nxaaaaaaaa"
    /** Firma de mentira: solo hay «clave» con quien esté en `con`. */
    private fun sign(con: Set<String>): (String, String) -> String? = { nx, f -> if (nx in con) "F" + ((nx + "|" + f).hashCode().toLong() and 0xffffffffL).toString(16).padStart(8, '0') else null }

    @Test fun avisaYGuarda() {
        val got = ArrayList<LinkCore.Snap>(); val acts = ArrayList<LinkCore.Out>(); val wakes = ArrayList<Long>()
        LinkHost.sink = null; LinkHost.actor = null; LinkHost.timer = null; LinkHost.saver = null
        LinkHost.resetForTest()
        LinkHost.sync(emptyList(), emptyList(), 1)
        LinkHost.setMy(ME, 1)
        // sin nadie enganchado: no avisa ni manda hacer nada, pero lo sabe (un contacto sin verificar NO está listo)
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, B)), emptyList(), 1000)
        assertEquals("VERIFICANDO", LinkHost.snap(B, 1001).state)
        LinkHost.sink = { got.add(it) }; LinkHost.actor = { acts.add(it) }; LinkHost.timer = { wakes.add(it) }
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, B)), emptyList(), 1100)
        assertTrue(got.isEmpty() && acts.isEmpty(), "sin cambios no se avisa ni se manda nada")
        assertEquals(listOf(5900L), wakes, "el despertador: lo que falta para el plazo de la pregunta en vuelo (7000)")
        // entra un anónimo: espera T_ANON y el despertador lo sabe
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, B)), listOf(LinkFsm.In("11:22:33:44:55:66", true, true, 0)), 2000)
        assertEquals(listOf("a:112233445566"), got.map { it.base.nx }); assertEquals("VERIFICANDO", got[0].state)
        assertEquals(400L, wakes.last())
        got.clear()
        LinkHost.tick(2400)
        assertEquals(listOf("a:112233445566" to "LISTO"), got.map { it.base.nx to it.state })
        assertTrue(got[0].base.mtuExplicit && got[0].base.mtu == 23)
        got.clear()
        LinkHost.identified("112233445566", "nxcccccccc", 2500)
        assertEquals(listOf("a:112233445566", "nxcccccccc"), got.map { it.base.nx })
        assertEquals("nxcccccccc", LinkHost.contactOf("11:22:33:44:55:66"))
        val lp = acts.filterIsInstance<LinkCore.Out.SendLp>().single()
        assertEquals("112233445566" to "nxcccccccc", lp.mac to lp.nx)
        // quien escucha o quien ejecuta falla: no rompe a quien llama
        LinkHost.sink = { throw IllegalStateException("x") }; LinkHost.actor = { throw IllegalStateException("y") }; LinkHost.timer = { throw IllegalStateException("z") }
        LinkHost.btOff(3000)
        assertEquals("SIN_ENLACE", LinkHost.snap("nxcccccccc", 3001).state)
        LinkHost.sink = null; LinkHost.actor = null; LinkHost.timer = null; LinkHost.btOn(3002)
    }

    /** La ida y vuelta entera por LinkHost: sale la pregunta firmada, llega la respuesta firmada → listo y despierto; una respuesta
     *  que no lo prueba deja el enlace sin dueño; y la pregunta firmada del otro dice de quién es un enlace entrante. */
    @Test fun preguntaYRespuesta() {
        val got = ArrayList<LinkCore.Snap>(); val acts = ArrayList<LinkCore.Out>()
        LinkHost.resetForTest(); LinkHost.setMy(ME, 1)
        LinkHost.sink = { got.add(it) }; LinkHost.actor = { acts.add(it) }; LinkHost.timer = null
        val mio = sign(setOf(B)); val suyo = sign(setOf(ME))
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, B)), emptyList(), 1000)
        val q = acts.filterIsInstance<LinkCore.Out.SendLp>().single()
        val pregunta = LinkHost.lpJson(q, ME, true, mio)
        assertTrue(pregunta.contains("\"fr\":\"$ME\"") && pregunta.contains("\"aw\":1") && pregunta.contains("\"t\":\"F"))
        // el otro lado (un LinkLp con SUS claves: la firma de mentira no es simétrica, así que se contesta a mano con la mía)
        val p = LinkLp.read(pregunta)!!
        val respuesta = "{\"v\":1,\"type\":\"lpa\",\"id\":\"${p.id}\",\"fr\":\"$B\",\"aw\":1,\"t\":\"${mio(B, "lpa|${p.id}|$B|$ME|1")}\"}"
        // una respuesta a una pregunta que no hice no hace nada
        assertNull(LinkHost.lpRx("c", "AA:BB:CC:DD:EE:01", respuesta.replace(p.id, "0000dead"), ME, true, true, mio, 1050))
        assertEquals("VERIFICANDO", LinkHost.snap(B, 1051).state)
        assertNull(LinkHost.lpRx("c", "AA:BB:CC:DD:EE:01", respuesta, ME, true, true, mio, 1080))
        val s = LinkHost.snap(B, 1081)
        assertEquals("LISTO", s.state); assertTrue(s.base.awake); assertEquals(80, s.base.rttMs)
        assertEquals("LISTO", got.last().state)
        // callado 15 s → otra pregunta; ahora la respuesta llega SIN firma: deja de ser de B (anónimo, listo) y no se corta
        acts.clear(); LinkHost.tick(16080)
        val q2 = acts.filterIsInstance<LinkCore.Out.SendLp>().single()
        assertNull(LinkHost.lpRx("c", "AA:BB:CC:DD:EE:01", "{\"v\":1,\"type\":\"lpa\",\"id\":\"${q2.id}\",\"fr\":\"$B\",\"aw\":1}", ME, true, true, mio, 16100))
        assertEquals("EN_PAUSA", LinkHost.snap(B, 16101).state); assertEquals("identidad", LinkHost.snap(B, 16101).base.lostWhy) // paso 3: la memoria apunta el fallo de identidad
        val a = LinkHost.snap("a:aabbccddee01", 16101)
        assertEquals("LISTO", a.state); assertEquals(B, a.base.idFail)
        assertTrue(acts.none { it is LinkCore.Out.Cut }, "por identidad no se corta")
        // llega por ese enlace una pregunta FIRMADA por B: vuelve a ser suyo, se le contesta firmado y sale mi pregunta
        acts.clear()
        val suPregunta = "{\"v\":1,\"type\":\"lp\",\"id\":\"0000beef\",\"fr\":\"$B\",\"aw\":0,\"t\":\"${mio(B, "lp|0000beef|$B|$ME|0")}\"}"
        val miRespuesta = LinkHost.lpRx("c", "AA:BB:CC:DD:EE:01", suPregunta, ME, false, true, mio, 17000)!!
        assertTrue(miRespuesta.contains("\"type\":\"lpa\"") && miRespuesta.contains("\"fr\":\"$ME\"") && miRespuesta.contains("\"aw\":0") && miRespuesta.contains("\"t\":\""))
        assertEquals(B, LinkHost.contactOf("AA:BB:CC:DD:EE:01"))
        assertEquals(B, acts.filterIsInstance<LinkCore.Out.SendLp>().single().nx)
        // a quien no prueba ser un contacto se le contesta sin decir quién soy (12A)
        val anon = LinkHost.lpRx("s", "99:99:99:99:99:99", "{\"v\":1,\"type\":\"lp\",\"id\":\"0000cafe\",\"fr\":\"nxdddddddd\"}", ME, true, true, mio, 17100)
        assertEquals("{\"v\":1,\"type\":\"lpa\",\"id\":\"0000cafe\"}", anon)
        assertNull(LinkHost.lpRx("s", "99:99:99:99:99:99", "{\"v\":1,\"type\":\"chat\"}", ME, true, true, mio, 17200))
        assertNotNull(suyo)
        LinkHost.sink = null; LinkHost.actor = null; LinkHost.btOff(18000); LinkHost.btOn(18001)
    }

    /** La foto que cruza a la app lleva TODOS los campos que la app lee (los del nativo simulado, lista «campos» de los vectores):
     *  en el paso 1 faltó `all` y solo se habría visto en el teléfono. Y las horas pasan por el reloj de pared; `all` no (es identidad). */
    @Test fun laFotoQueCruzaALaAppNoSeDejaCampos() {
        val campos = org.json.JSONObject(java.io.File("../vectores/link_dial.json").readText()).getJSONArray("campos").let { a -> (0 until a.length()).map { a.getString(it) } }
        val f = LinkCore(ME, 0L) { 0.5 }
        f.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, B)), emptyList(), 1000)
        f.lpAck("AA:BB:CC:DD:EE:01", "00000001", "ok", true, 1100); f.heard("c", "AA:BB:CC:DD:EE:01", 1200)
        val m = LinkHost.snapMap(f.snap(B, 1300)) { if (it <= 0L) 0L else it + 1_000_000 }
        assertEquals(campos.toSet(), m.keys, "campos de la foto: el nativo y el simulador no mandan lo mismo")
        assertEquals(listOf("c:aabbccddee01|LISTO|247|1100|1"), m["all"])
        assertEquals(1_001_100L, m["readySince"]); assertEquals(1_001_200L, m["heardAt"]); assertEquals(1_001_100L, m["awakeAt"])
        assertEquals("LISTO", m["state"]); assertEquals(true, m["awake"]); assertEquals(100, m["rttMs"]); assertEquals("", m["idFail"])
        assertEquals(0L, m["pausedUntil"]); assertEquals(0L, m["frozenUntil"]); assertEquals("", m["why"]); assertEquals(-1, m["want"])
    }

    /** Paso 3 por LinkHost: un deseo + verlo = UNA orden de conectar a quien ejecuta; soltarlo = corte «suelta» y EN_PAUSA en la foto;
     *  y la memoria del reconector se ofrece a quien la guarda solo cuando cambia. */
    @Test fun deseosConectarSoltarYGuardar() {
        val got = ArrayList<LinkCore.Snap>(); val acts = ArrayList<LinkCore.Out>(); val saved = ArrayList<String>()
        LinkHost.resetForTest(); LinkHost.setMy(ME, 1)
        LinkHost.sink = { got.add(it) }; LinkHost.actor = { acts.add(it) }; LinkHost.timer = null; LinkHost.saver = { saved.add(it) }
        LinkHost.setWants("app", listOf(LinkDial.WantIn(B, 3)), 1000)
        assertTrue(acts.isEmpty(), "sin verlo no se le llama")
        LinkHost.seen(B, "AA:BB:CC:DD:EE:01", -60, false, 1100)
        assertEquals(listOf<LinkCore.Out>(LinkCore.Out.Connect("aabbccddee01", B, false)), acts)
        LinkHost.seen(B, "AA:BB:CC:DD:EE:01", -60, false, 1200)
        assertEquals(1, acts.size, "una sola llamada mientras la primera no sale en las tablas")
        assertTrue(saved.isEmpty(), "sin fallos no hay nada que guardar")
        // la llamada sale en las tablas y se cae sin conectar: fallo apuntado, EN_PAUSA y la memoria se guarda una vez
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", false, false, 0, false, B)), emptyList(), 1300)
        LinkHost.sync(emptyList(), emptyList(), 1500)
        assertEquals("EN_PAUSA", LinkHost.snap(B, 1501).state); assertEquals("fallo", LinkHost.snap(B, 1501).why); assertEquals(1, LinkHost.snap(B, 1501).fails)
        assertEquals(1, saved.size); assertTrue(saved[0].contains(B))
        LinkHost.sync(emptyList(), emptyList(), 1600)
        assertEquals(1, saved.size, "sin cambios en la memoria no se vuelve a guardar")
        // listo y se suelta: corte de los dos papeles con motivo «suelta»
        LinkHost.sync(listOf(LinkFsm.In("AA:BB:CC:DD:EE:01", true, true, 247, false, B)), emptyList(), 5000)
        val q = acts.filterIsInstance<LinkCore.Out.SendLp>().last()
        LinkHost.lpRx("c", "AA:BB:CC:DD:EE:01", "{\"v\":1,\"type\":\"lpa\",\"id\":\"${q.id}\",\"fr\":\"$B\",\"aw\":1}", ME, true, false, { _, _ -> null }, 5100)
        assertEquals("LISTO", LinkHost.snap(B, 5101).state)
        acts.clear()
        LinkHost.drop(B, "camara", 6000)
        assertEquals(listOf<LinkCore.Out>(LinkCore.Out.Cut("aabbccddee01", "suelta")), acts)
        assertEquals("EN_PAUSA", LinkHost.snap(B, 6001).state); assertEquals("cerrado_por_nosotros", LinkHost.snap(B, 6001).why)
        LinkHost.sink = null; LinkHost.actor = null; LinkHost.saver = null; LinkHost.resetForTest()
    }
}
