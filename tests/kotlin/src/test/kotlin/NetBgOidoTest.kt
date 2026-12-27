import com.nexo.ble.NetBgOido
import com.nexo.ble.NetBgRele
import com.nexo.ble.WsClient
import org.json.JSONObject
import kotlin.test.*

/** F-215: cuándo se puede dar por oído un relé (NetBgRele.hasta) y qué marcas se le dan a la app (NetBgOido), sin red. */
class NetBgOidoTest {
    private val ahora = System.currentTimeMillis(); private val min = 60_000L
    private val base = ahora - 180 * min; private val since = ahora - 5 * min
    /** Un relé pedido desde [base], conectado y al día (sin reto). */
    private fun rele(url: String = "wss://uno"): NetBgRele = NetBgRele(url).apply { empieza(); debe(this@NetBgOidoTest.base); this.base = this@NetBgOidoTest.base; conecta(since); ws = WsClient(url, {}, {}) }
    private fun NetBgRele.pideYaCaba(p: List<String> = listOf("t1")) { quiere(p, ahora); pide("s", 1059, p, base, emptySet()); gapAsked = true; eose() }
    private fun oido(grupos: Boolean = false, at: Long = ahora, entera: Boolean = true) = NetBgOido().apply { assertTrue(config(false, 120_000, entera, grupos, at)); arranca() }

    @Test fun alDiaValeHastaLoUltimoQueEntrego() { val r = rele(); assertEquals(base, r.hasta(since, ahora), "sin su fin de lo guardado, no"); r.pideYaCaba(); assertEquals(since, r.hasta(since, ahora)) }
    @Test fun unFinDeLoGuardadoDeLaPeticionAnteriorNoVale() { val r = rele(); r.pide("s", 1059, listOf("t1"), base, emptySet()); r.pide("s", 1059, listOf("t1"), base, emptySet()); r.gapAsked = true; r.eose()
        assertEquals(-1L, r.hasta(since, System.currentTimeMillis()), "falta el de la segunda"); r.eose(); assertEquals(since, r.hasta(since, System.currentTimeMillis())) }
    @Test fun identificandoseNoSeDaPorOido() { val r = rele(); r.nuevoReto("reto"); r.firmada("t1", "ev1", ahora); r.pideYaCaba(); assertEquals(base, r.hasta(since, ahora), "dijo «no hay más» sin haber aceptado la etiqueta")
        assertTrue(r.authContesta("ev1", true)); r.pideYaCaba(); assertEquals(since, r.hasta(since, ahora), "ya aceptada y pedida otra vez") }
    // F-226: nos.lol y nostr.mom (F-170) aceptan una clave por conexión y dejan leer sin ninguna: rechazar las demás no quita lo ya oído
    @Test fun elDeUnaClavePorConexionTambienSeDaPorOido() { val r = rele(); r.nuevoReto("reto"); r.firmada("t1", "ev1", ahora); r.firmada("t2", "ev2", ahora); assertFalse(r.authContesta("ev1", true)); r.repide = true
        assertTrue(r.authContesta("ev2", false, "auth failed: already authenticated as different pubkey")); r.pideYaCaba(listOf("t1", "t2")); assertEquals(since, r.hasta(since, ahora))
        r.cerro("auth-required: x"); assertTrue(r.hasta(since, ahora) <= base, "si cierra la petición, no") }
    @Test fun unaEtiquetaQueGanaAMediasNoSeDaPorOida() { val r = rele(); r.pideYaCaba(); r.quiere(listOf("t1", "t2"), ahora); assertEquals(base, r.hasta(since, ahora))
        val s = rele(); s.pideYaCaba(); s.toca(); assertEquals(base, s.hasta(since, ahora), "un contacto nuevo") }
    @Test fun lasDelDiaNuevoSePidenDesdeLaMedianoche() { val r = rele(); r.pideYaCaba(); val man = ahora + 86_400_000L; r.margen = 120_000; r.quiere(listOf("t1", "t2"), man)
        assertEquals(minOf(man / 86_400_000L * 86_400_000L - 120_000, ahora + 86_400_000L), r.gapSince); assertEquals(r.gapSince, r.hasta(man, man)) }
    @Test fun alCaerseSePideDesdeLaUltimaTrama() { val r = rele(); r.pideYaCaba(); r.margen = 120_000
        r.ws!!.let { w -> w.javaClass.getDeclaredField("vida").apply { isAccessible = true }.setLong(w, ahora - 60 * min) }
        assertEquals(ahora - 60 * min, r.hasta(since, ahora)); r.deja(since, ahora - 90 * min); assertEquals(ahora - 62 * min, r.gapSince) }

    @Test fun sinMarcaDeLaAppNoSeDaNinguna() { val r = rele(); r.pideYaCaba(); r.base = -1L; assertTrue(oido().entrega(listOf(r), since).first.isEmpty(), "nunca lo oyó: le tocan sus 7 días") }
    @Test fun conLaConfiguracionIncompletaNinguna() { val r = rele(); r.pideYaCaba(); assertTrue(oido(entera = false).entrega(listOf(r), since).first.isEmpty())
        val o = oido(); assertFalse(o.config(true, 120_000, false, false, ahora)); assertTrue(o.entrega(listOf(r), since).first.isEmpty(), "ni si llega ya en marcha") }
    @Test fun lasDeGrupoSoloHastaElFinDeSuDia() { val r = rele(); r.pideYaCaba(); val ayer = ahora - 86_400_000L
        assertEquals(minOf(since, (ayer / 86_400_000L + 1) * 86_400_000L), oido(true, ayer).entrega(listOf(r), since).first["wss://uno"]); assertEquals(since, oido(false, ayer).entrega(listOf(r), since).first["wss://uno"]) }
    @Test fun loQueNoSeGuardoBajaLaMarcaYaDada() { val r = rele(); r.pideYaCaba(); val o = oido(); assertEquals(since, o.entrega(listOf(r), since).first["wss://uno"])
        o.pierde(ahora - 60 * min, "x1"); val (m, baja) = o.entrega(listOf(r), since); assertNull(m["wss://uno"]); assertEquals(ahora - 60 * min, baja["wss://uno"], "que la app se lo pida desde ahí")
        assertEquals(setOf("x1"), o.tomaPerdidos(), "y si el relé lo da otra vez, entra") }
    @Test fun loOidoAlPararEsperaASerRecogido() { val r = rele(); r.pideYaCaba(); val o = oido(); o.para(listOf(r), since); assertEquals(since, o.entrega(emptyList(), since).first["wss://uno"]); assertTrue(o.entrega(emptyList(), since).first.isEmpty()) }
    @Test fun unSaludoQueNoCabeSePideOtraVez() { val r = rele(); r.pideYaCaba(); val o = oido()
        for (i in 0..NetBgOido.SALUDOS) o.saludo(JSONObject().put("id", "s$i").put("created_at", (ahora - 7 * min) / 1000 + i / 100))
        assertEquals((ahora - 7 * min) / 1000 * 1000, o.entrega(listOf(r), since).first["wss://uno"]); assertEquals(NetBgOido.SALUDOS, o.daSaludos().size)
        val p = oido(); for (i in 0..NetBgOido.SALUDOS) p.saludo(JSONObject().put("id", "s$i").put("created_at", (ahora - 60 * min) / 1000))
        assertEquals(since, p.entrega(listOf(r), since).first["wss://uno"], "uno que en el relé ya caducó, no") }
}
