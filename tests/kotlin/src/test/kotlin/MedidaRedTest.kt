import com.nexo.ble.MedidaRed
import org.json.JSONArray
import org.json.JSONObject
import kotlin.test.*

/** F-85 paso 1 y F-88: solo medir. Conexiones de la escucha con cada relé, identificaciones y cambios de red, con un reloj de mentira. */
class MedidaRedTest {
    private var t = 1_800_000_000_000L
    private fun filas(k: String): List<List<Any>> = JSONObject(MedidaRed.texto()).getJSONArray(k).let { a -> (0 until a.length()).map { i -> a.getJSONArray(i).toList() } }
    private fun s(ms: Long = t) = ms / 1000
    @BeforeTest fun antes() { MedidaRed.limpia(); MedidaRed.ahora = { t } }
    @AfterTest fun fin() { MedidaRed.limpia(); MedidaRed.ahora = { System.currentTimeMillis() } }

    @Test fun conexionesConSuMotivoYSuUltimaSenal() {
        val u = "wss://uno.test"; val t0 = t; var vida = t
        MedidaRed.inicio(); MedidaRed.abre(u) { vida }; MedidaRed.auth(u, 12); MedidaRed.auth(u, 3); MedidaRed.auth(u, 2, true); MedidaRed.limite(u)
        t += 600_000; vida = t - 90_000; MedidaRed.cierra(u, "rele"); MedidaRed.cierra(u, "rele")
        assertEquals(listOf(listOf<Any>(0, s(t0), s(), s() - 90, "nativo", "rele")).toString(), filas("c").toString(), "una vez, con cuándo dio señal por última vez")
        assertEquals(listOf("nativo", "etiquetas", "lotes"), filas("a").map { it[3] }); assertEquals(1, filas("l").size)
        t += 5000; vida = t; MedidaRed.abre(u) { vida }; assertEquals("caida", filas("k")[0][3]); MedidaRed.auth(u, 12); assertEquals("caida", filas("a").last()[3])
        MedidaRed.cierra(u, "red"); MedidaRed.abre(u) { vida }; assertEquals("red", filas("k")[0][3])
        MedidaRed.cierra(u, "app"); MedidaRed.inicio(); MedidaRed.abre(u) { vida }; assertEquals("nativo", filas("k")[0][3])
        assertEquals(listOf("uno.test"), JSONObject(MedidaRed.texto()).getJSONArray("h").toList())
    }
    @Test fun siAndroidMataElProcesoSeSabeHastaDonde() {
        val u = "wss://uno.test"; val t0 = t; MedidaRed.inicio(); MedidaRed.abre(u) { t0 + 40_000 }; t += 60_000; val txt = MedidaRed.texto()
        MedidaRed.limpia(); t += 3_600_000; MedidaRed.carga(txt)
        assertEquals(listOf(listOf<Any>(0, s(t0), s(t0) + 40, s(t0) + 40, "nativo", "proceso")).toString(), filas("c").toString()); assertTrue(filas("k").isEmpty())
        t += 49 * 3_600_000L; assertTrue(filas("c").isEmpty(), "solo dos días")
        MedidaRed.limpia(); MedidaRed.carga("roto{"); assertTrue(filas("c").isEmpty())
    }
    @Test fun soloElNombreDelReleYNoSeEscribeSinNadaNuevo() {
        assertEquals(listOf("r.test:8443", "r.test"), listOf("wss://ana:clave@r.test:8443/x?token=1", "wss://r.test?token=1").map { MedidaRed.nombreDe(it) })
        var n = 0; MedidaRed.guarda = { n++ }
        try {
            MedidaRed.abre("wss://uno.test") { t }; repeat(4) { MedidaRed.latido(); t += 60_000 }; assertEquals(1, n)
            t += 60_000; MedidaRed.latido(); assertEquals(2, n, "a los 5 min, la última señal"); MedidaRed.auth("wss://uno.test", 1); MedidaRed.latido(); assertEquals(3, n)
        } finally { MedidaRed.guarda = null }
    }
    private class Tel : MedidaRed.Telefono { var x: MedidaRed.Lectura? = null; val cola = ArrayList<() -> Unit>(); override fun lee() = x; override fun luego(ms: Long, f: () -> Unit) { assertEquals(MedidaRed.CADA_MS, ms); cola.add(f) } }
    @Test fun cadaCambioDeRedConLoDeAntesYLoDeDespues() {
        val tel = Tel(); val casa = { k: Int, d: Int -> MedidaRed.Lectura("w1", "wifi", k, k / 1000, d, true) }
        MedidaRed.aviso(casa(80000, -60), tel); assertTrue(filas("r").isEmpty() && tel.cola.isEmpty(), "la primera no es un cambio")
        t += 100_000; MedidaRed.aviso(casa(30000, -75), tel); t += 1000; MedidaRed.aviso(casa(29000, -76), tel); t += 19_000; MedidaRed.aviso(casa(5000, -86), tel)
        // el relé cae antes de que Android avise del cambio
        MedidaRed.inicio(); MedidaRed.abre("wss://uno.test") { t }; t += 4000; MedidaRed.cierra("wss://uno.test", "rele"); t += 3000
        val datos = MedidaRed.Lectura("c1", "cell", 20000, -1, -95, true); tel.x = datos; MedidaRed.aviso(datos, tel)
        assertEquals("red", filas("c")[0][5])
        var n = 0; while (tel.cola.isNotEmpty()) { t += 15_000; tel.cola.removeAt(0)(); n++; if (n > 50) break }
        val f = filas("r").single(); assertEquals(listOf<Any>("Wi-Fi", "datos", 127), f.subList(1, 4).map { if (it is Number) it.toInt() else it })
        assertEquals("-127:80000:80:-60:sí -27:30000:30:-75:sí -7:5000:5:-86:sí", f[4]); assertEquals(8, n, "2 minutos cada 15 s")
        assertEquals("0:20000:-1:-95:sí 15:20000:-1:-95:sí", (f[5] as String).split(" ").take(2).joinToString(" ")); assertEquals(9, (f[5] as String).split(" ").size)
        // va y viene: la medida de antes se corta y cada cambio cuenta
        MedidaRed.aviso(casa(9000, -80), tel); t += 5000; MedidaRed.aviso(null, tel); val viejas = tel.cola.toList(); tel.cola.clear(); viejas.forEach { it() }; assertTrue(tel.cola.isEmpty())
        assertEquals(listOf("datos→Wi-Fi", "Wi-Fi→sin red"), filas("r").drop(1).map { "${it[1]}→${it[2]}" })
    }
}
