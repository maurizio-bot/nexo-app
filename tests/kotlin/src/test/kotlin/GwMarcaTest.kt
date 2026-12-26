import com.nexo.ble.GwMarca
import org.json.JSONObject
import java.util.Base64
import kotlin.test.*

/** F-192: la marca con la que internet prestado reconoce al mismo teléfono (GwMarca). Sin reloj: el día se le da. */
class GwMarcaTest {
    private val DIA = 20812
    private val kp = GwMarca.semilla("a1b2c3d4e5f60718"); private val kq = GwMarca.semilla("0f1e2d3c4b5a6978"); private val kr = GwMarca.semilla("1111222233334444")
    private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    /** Todo el saludo por un enlace; cada lado es otro proceso, y conoce el enlace por otro nombre. */
    private class Par(val pide: GwMarca.Saludos = GwMarca.Saludos(), val presta: GwMarca.Saludos = GwMarca.Saludos())
    private fun saluda(p: Par, a: ByteArray?, b: ByteArray?, mac: String, dia: Int = DIA, hoyPide: Int = dia, otro: Int = hoyPide): GwMarca.Respuesta? {
        val o = p.presta.ofrece(b, mac, p.pide.pregunta("yo-$mac"), dia) ?: return null
        val r = p.pide.responde(a, "yo-$mac", o.e, o.t, hoyPide, otro) ?: return null
        return if (p.presta.recibe(mac, r.d, dia)) r else null
    }
    private fun marcaDe(a: ByteArray?, b: ByteArray?, mac: String = "m1", dia: Int = DIA): String? { val p = Par(); saluda(p, a, b, mac, dia); return p.presta.marca(mac, dia) }

    @Test fun lasCuentasSonLasDelVectorComun() {
        val v = JSONObject(java.io.File("../vectores/gw_marca.json").readText()); val a = GwMarca.semilla(v.getString("pide"))!!; val b = GwMarca.semilla(v.getString("presta"))!!
        assertEquals(v.getString("kPide"), hex(a)); assertEquals(v.getString("kPresta"), hex(b))
        val t = GwMarca.t(b, v.getInt("dia")); assertEquals(v.getString("t"), hex(t)); assertEquals(v.getString("marca"), hex(GwMarca.marca(a, t, v.getInt("dia"))))
    }

    @Test fun alReconectarElMismoDiaEsElMismo() {
        val p = Par(); val r1 = assertNotNull(saluda(p, kp, kq, "m1")); val uno = assertNotNull(p.presta.marca("m1", DIA)); assertEquals(32, uno.length)
        p.pide.olvida("yo-m1"); p.presta.olvida("m1"); assertNull(p.presta.marca("m1", DIA), "se fue con el enlace")
        val r2 = assertNotNull(saluda(p, kp, kq, "m2")); assertEquals(uno, p.presta.marca("m2", DIA)); assertEquals(r1.quien, r2.quien, "y quien pide reconoce a quien presta")
        assertEquals(uno, marcaDe(kp, kq, "m3"), "con los dos procesos nuevos, también")
    }

    @Test fun conOtroTelefonoUOtroDiaEsOtra() {
        val todas = listOf(marcaDe(kp, kq), marcaDe(kp, kr), marcaDe(kr, kq), marcaDe(kp, kq, dia = DIA + 1), marcaDe(kq, kp)).map { assertNotNull(it) }
        assertEquals(todas.size, todas.toSet().size)
    }

    @Test fun aLaDeOtroDiaSoloSeContestaCercaDeLaMedianoche() {
        val p = Par(); val o = p.presta.ofrece(kq, "m1", p.pide.pregunta("x"), DIA + 1)!!
        assertNull(p.pide.responde(kp, "x", o.e, o.t, DIA)); assertNotNull(p.pide.responde(kp, "x", o.e, o.t, DIA, DIA + 1)); assertNull(p.pide.responde(kp, "x", o.e, o.t, DIA, DIA - 1))
    }

    @Test fun nadaFijoPorElAire() {
        val p = Par(); val q = Par(); val e1 = p.pide.pregunta("x"); val e2 = q.pide.pregunta("x"); assertNotEquals(e1, e2)
        assertEquals(e1, p.pide.pregunta("x"), "volver a preguntar por el mismo enlace no invalida lo que viene de camino")
        assertNotEquals(e1, p.pide.pregunta("y"), "una llave por enlace")
        val o1 = p.presta.ofrece(kq, "x", e1, DIA)!!; val o2 = q.presta.ofrece(kq, "x", e2, DIA)!!; assertNotEquals(o1.e, o2.e); assertNotEquals(o1.t, o2.t)
        val r1 = p.pide.responde(kp, "x", o1.e, o1.t, DIA)!!; val r2 = q.pide.responde(kp, "x", o2.e, o2.t, DIA)!!; assertNotEquals(r1.d, r2.d)
        assertEquals(o1.t.length, o2.t.length); assertEquals(r1.d.length, r2.d.length)
    }

    @Test fun loCopiadoDeOtraConexionNoVale() {
        val p = Par(); val r = assertNotNull(saluda(p, kp, kq, "m1"))
        val otro = GwMarca.Saludos(); p.presta.ofrece(kq, "m2", otro.pregunta("z"), DIA)
        assertFalse(p.presta.recibe("m2", r.d, DIA)); assertNull(p.presta.marca("m2", DIA))
        assertFalse(p.presta.recibe("m9", r.d, DIA), "a un enlace al que no se le ofreció nada")
        // Copiando también la llave: quien la copia no puede abrir T, y la respuesta vieja iba atada a la llave de quien presta en aquel enlace
        p.presta.ofrece(kq, "m3", p.pide.pregunta("yo-m1"), DIA); assertFalse(p.presta.recibe("m3", r.d, DIA)); assertNull(p.presta.marca("m3", DIA))
    }

    @Test fun conOtroPapelOTrasTocarloNoVale() {
        val p = Par(); val o = p.presta.ofrece(kq, "m1", p.pide.pregunta("y1"), DIA)!!
        assertFalse(p.presta.recibe("m1", o.t, DIA), "lo de quien presta, devuelto como de quien pide")
        val r = p.pide.responde(kp, "y1", o.e, o.t, DIA)!!; assertNull(p.pide.responde(kp, "y1", o.e, r.d, DIA), "y al revés")
        fun toca(s: String, i: Int) = Base64.getDecoder().decode(s).let { it[i] = (it[i].toInt() xor 1).toByte(); Base64.getEncoder().encodeToString(it) }
        for (i in listOf(0, 12, 20)) { assertNull(p.pide.responde(kp, "y1", o.e, toca(o.t, i), DIA)); assertFalse(p.presta.recibe("m1", toca(r.d, i), DIA)) }
        assertNull(p.presta.marca("m1", DIA)); assertTrue(p.presta.recibe("m1", r.d, DIA)); assertNotNull(p.presta.marca("m1", DIA))
    }

    @Test fun conLaLlaveDeOtroNoSeAbre() {
        val p = Par(); val o = p.presta.ofrece(kq, "m1", p.pide.pregunta("y1"), DIA)!!; val ajena = GwMarca.Saludos().pregunta("z")
        assertNull(p.pide.responde(kp, "y1", ajena, o.t, DIA)); assertNull(p.pide.responde(kp, "y2", o.e, o.t, DIA), "sin haber preguntado por ahí")
        assertNull(p.pide.responde(kp, "y1", p.pide.pregunta("y1"), o.t, DIA), "su propia llave de vuelta")
    }

    @Test fun unaLlaveQueNoEsDeLaCurvaSeIgnora() {
        val p = Par(); val b = Base64.getDecoder().decode(p.pide.pregunta("x")); assertEquals(65, b.size)
        val mala = b.copyOf().also { it[64] = (it[64].toInt() xor 1).toByte() }; val cero = ByteArray(65).also { it[0] = 4 }; val fuera = ByteArray(65) { -1 }.also { it[0] = 4 }
        for (x in listOf(mala, cero, fuera, b.copyOf(64), ByteArray(0))) assertNull(p.presta.ofrece(kq, "x", Base64.getEncoder().encodeToString(x), DIA))
        for (s in listOf("", "%%%", "A".repeat(100_000))) { assertNull(p.presta.ofrece(kq, "x", s, DIA)); assertNull(p.pide.responde(kp, "x", s, s, DIA)); assertFalse(p.presta.recibe("x", s, DIA)) }
        assertNotNull(p.presta.ofrece(kq, "x", p.pide.pregunta("x"), DIA), "y la buena sigue valiendo")
    }

    @Test fun sinAndroidIdNoHayMarca() {
        assertNull(GwMarca.semilla("")); assertNull(GwMarca.semilla("  ")); assertNull(marcaDe(null, kq)); assertNull(marcaDe(kp, null))
    }

    @Test fun cercaDeLaMedianocheElDiaPuedeDiferirEnUno() {
        for ((d, vale) in listOf(-2 to false, -1 to true, 0 to true, 1 to true, 2 to false)) { val p = Par(); assertEquals(vale, saluda(p, kp, kq, "m1", DIA, DIA + d, if (d > 0) DIA + d - 1 else DIA + d + 1) != null, "día $d"); assertEquals(vale, p.presta.marca("m1", DIA) != null) }
    }

    @Test fun aMedianocheHayQueVolverASaludar() {
        val p = Par(); saluda(p, kp, kq, "m1"); val ayer = assertNotNull(p.presta.marca("m1", DIA)); assertNull(p.presta.marca("m1", DIA + 1), "la de ayer no abre casilla hoy")
        val o = p.presta.ofrece(kq, "m1", p.pide.pregunta("yo-m1"), DIA)!!; val r = p.pide.responde(kp, "yo-m1", o.e, o.t, DIA)!!
        assertFalse(p.presta.recibe("m1", r.d, DIA + 1), "contestó a la de ayer")
        assertNotNull(saluda(p, kp, kq, "m1", DIA + 1)); assertNotEquals(ayer, assertNotNull(p.presta.marca("m1", DIA + 1)))
    }

    @Test fun laMismaDireccionEscritaDeOtraFormaEsElMismoEnlace() {
        val p = Par(); val o = p.presta.ofrece(kq, "AA:BB:CC:DD:EE:01", p.pide.pregunta("x"), DIA)!!; val r = p.pide.responde(kp, "x", o.e, o.t, DIA)!!
        assertTrue(p.presta.recibe("aabbccddee01", r.d, DIA)); assertNotNull(p.presta.marca("AA:BB:CC:DD:EE:01", DIA)); p.presta.olvida("aabbccddee01"); assertNull(p.presta.marca("AA:BB:CC:DD:EE:01", DIA))
    }

    @Test fun muchosEnlacesNoCrecenSinFin() {
        val p = Par(); val q = GwMarca.Saludos(); val e = q.pregunta("x")
        saluda(p, kp, kq, "primero"); repeat(130) { p.presta.ofrece(kq, "n$it", e, DIA) }
        assertNull(p.presta.marca("primero", DIA)); assertNotNull(saluda(p, kp, kq, "primero"), "y se rehace al volver a preguntar")
    }
}
