import com.nexo.ble.BuscaContesta
import com.nexo.ble.BuscaFormato
import com.nexo.ble.BuscaPide
import com.nexo.ble.Secp256k1
import kotlin.test.*

/** F-165/F-166, pieza 5: cuánto se busca y cuánto se contesta, y no contestar dos veces la misma. La hora y el día entran a mano. */
class BuscaTopesTest {
    private val H = 3_600_000L; private val D = 24 * H
    private val T = 1_798_329_600_000L // 2026-12-27, 00:00 UTC
    private fun id(i: Int, n: Int = 16) = ByteArray(n).also { it[0] = (i shr 8).toByte(); it[1] = i.toByte(); it[2] = 1 }
    private var disco = ""; private var cabe = true
    private val lee = { disco }; private val guarda = { s: String -> if (cabe) disco = s; cabe }

    // ----- quien busca -----
    private fun pide() = BuscaPide(lee, guarda)
    private var creadas = 0
    private fun busca(quien: Int, ms: Long, hoy: Int = 10, clase: String = "correo", nueva: Int = 1000 + creadas, crea: Boolean = true) = pide().busca(clase, id(quien, 32), hoy, ms, id(nueva)) { creadas++; crea }

    @Test fun laEtiquetaYLaLlaveSonLasDeLaApp() {
        for ((clase, dia, x) in listOf(
            Triple("numero", "2026-12-31", listOf("52fee16957523507e2eedae5727777cc98aa4c4a9dd6a221866677b3fdf0cfec", "afa377ccd14f7781dab14e97931d761806a5c963bce8c60b37997159e370fc63", "54c70c4ca103c951164bf94b1d43690e24d67a22d482281282e8c70d353524cf")),
            Triple("correo", "2026-12-31", listOf("4fcf344b9370da9ff3a4198e5e19c663bb9d45a9d7af1a1f60c9dd0f89c521d4", "b825d3c359897ef84695eb26508cb891f58cb73c11fab4398c88bacdce903a3a", "c418a90a286cc28c2b17372dc77867a3c915d25cb722a8185d5ce2d03ec521e0")),
            Triple("correo", "2027-01-01", listOf("ec7ac71ae510776088ba631a43a04d9f66fea30ca6a711a5e62518f702f70a58", "8778d162532de086c693a5318b0e6b8156f6aa18fb90fc6d22fb2be270e15b97", "c0acf5367fdaca80bed823f7c50c77d93eb85df63b2d5b2d70227757616c88cb")))) {
            val (sk, pub) = BuscaFormato.etiqueta(clase, Secp256k1.unhex(x[0]), dia)
            assertEquals(x[1], Secp256k1.hex(pub)); assertContentEquals(pub, Secp256k1.xOnly(sk)); assertEquals(x[2], Secp256k1.hex(BuscaFormato.llave(clase, Secp256k1.unhex(x[0]))))
        }
    }

    @Test fun cincuentaPersonasAlDiaYRepetirNoGasta() {
        for (i in 0 until 50) assertEquals(BuscaPide.NUEVA, busca(i, T + i * 3000L).como, "$i")
        assertEquals(BuscaPide.MANANA, busca(50, T + H).como); assertEquals(50, creadas, "la que no toca no crea nada")
        val r = busca(7, T + H); assertEquals(BuscaPide.YA, r.como); assertContentEquals(id(1007), r.rid, "la misma pregunta"); assertEquals(50, creadas)
        assertEquals(BuscaPide.MANANA, busca(7, T + H, clase = "numero").como, "por número es otra")
        // Al día siguiente (el de aquí), otras 50. El de la etiqueta es UTC y cambia a otra hora
        assertEquals(BuscaPide.NUEVA, busca(50, T + 2 * H, hoy = 11).como)
        // La misma persona con otra etiqueta y en el mismo día de aquí: otra pregunta, y no gasta
        assertEquals(BuscaPide.NUEVA, busca(50, T + D + H, hoy = 11).como); for (i in 100 until 149) assertEquals(BuscaPide.NUEVA, busca(i, T + D + 2 * H + i * 3000L, hoy = 11).como, "$i")
        assertEquals(BuscaPide.MANANA, busca(149, T + D + 9 * H, hoy = 11).como)
        assertEquals(BuscaPide.NUEVA, busca(120, T + 2 * D, hoy = 11).como, "con las 50 gastadas, una de ellas con otra etiqueta")
    }

    @Test fun tresSegundosEntreUnaYOtra() {
        assertEquals(BuscaPide.NUEVA, busca(1, T).como); val r = busca(2, T + 1000); assertEquals(BuscaPide.PRONTO, r.como); assertEquals(2000L, r.faltaMs)
        assertEquals(BuscaPide.YA, busca(1, T + 1000).como, "repetir no espera"); assertEquals(BuscaPide.NUEVA, busca(2, T + 3000).como)
        assertEquals(BuscaPide.NUEVA, busca(3, T - H).como, "con la hora corregida hacia atrás no se queda esperando")
    }

    @Test fun elDiaNoRetrocede() {
        for (i in 0 until 50) busca(i, T + i * 3000L, hoy = 10)
        for (hoy in listOf(9, 8)) assertEquals(BuscaPide.MANANA, busca(60, T + H, hoy = hoy).como, "cambiar de zona no da otras 50")
        assertEquals(BuscaPide.NUEVA, busca(60, T + H, hoy = 3).como, "una fecha que estaba muy adelantada no bloquea para siempre")
    }

    @Test fun siNoSeGuardaOSeNoCreaNoHayPregunta() {
        cabe = false; assertEquals(BuscaPide.NO_PUDO, busca(1, T).como); cabe = true
        assertEquals(BuscaPide.NO_PUDO, busca(1, T, crea = false).como); assertEquals("", disco, "no se apunta nada")
        assertEquals(BuscaPide.NUEVA, busca(1, T).como)
        disco = "roto"; assertEquals(BuscaPide.NUEVA, busca(1, T).como, "un archivo roto no deja sin buscar")
    }

    @Test fun cancelarNoPermiteOtraPreguntaElMismoDia() {
        busca(1, T); pide().cancela(id(1000), T); assertEquals(0, pide().abiertas(T).size)
        val r = busca(1, T + H); assertEquals(BuscaPide.YA, r.como); assertContentEquals(id(1000), r.rid); assertEquals(1, pide().abiertas(T).size, "y vuelve a estar abierta")
        pide().cancela(id(1000), T); assertEquals(listOf(true, false), listOf(T + D - 1, T + D).map { t -> pide().guardadas(t).any { it.contentEquals(id(1000)) } }, "sus llaves se tiran al acabar el día")
    }

    @Test fun laBusquedaVive16DiasYComprueba20Respuestas() {
        busca(1, T); busca(2, T + D)
        assertEquals(20, (0 until 30).count { pide().comprueba(id(1000), T + H) }); assertTrue(pide().comprueba(id(1001), T + D)); assertFalse(pide().comprueba(id(5), T), "no es mía")
        assertEquals(listOf(2, 1), listOf(16 * D - 1, 16 * D).map { pide().guardadas(T + it).size })
        cabe = false; assertFalse(pide().comprueba(id(1001), T + D), "si no se apunta, no se comprueba")
    }

    // ----- quien es buscado -----
    private fun con() = BuscaContesta(lee, guarda)
    private fun pend(i: Int, clase: String = "correo") = BuscaContesta.Pendiente(id(i), clase, "2026-12-27", id(i, 32), id(i, 65), id(i + 1, 32))
    private fun toma(ms: Long, hoy: Int = 10, fase: Long = 0, enLinea: Boolean = true) = con().toma(ms, hoy, fase, enLinea)
    /** Contesta todo lo que toque ahora y dice cuántas. */
    private fun todas(ms: Long, hoy: Int = 10, fase: Long = 0, enLinea: Boolean = true): Int { var n = 0; while (true) { val p = toma(ms, hoy, fase, enLinea) ?: return n; con().contestada(p.rid, ms); n++; check(n < 1000) } }

    @Test fun unaPreguntaSeContestaUnaVez() {
        assertFalse(con().vista(id(1), T)); assertTrue(con().apunta(pend(1), T)); assertTrue(con().vista(id(1), T)); assertFalse(con().apunta(pend(1), T))
        val p = assertNotNull(toma(T)); assertContentEquals(id(1), p.rid); assertEquals("correo", p.clase); assertEquals("2026-12-27", p.dia); assertContentEquals(id(1, 32), p.etiqueta); assertContentEquals(id(1, 65), p.pkR); assertContentEquals(id(2, 32), p.buzR)
        con().contestada(p.rid, T); assertNull(toma(T)); assertTrue(con().vista(id(1), T + 9 * D - 1)); assertFalse(con().vista(id(1), T + 9 * D)); assertFalse(con().apunta(pend(1), T + D))
    }

    @Test fun veinteAlMomentoLuegoCadaHoraHastaCienAlDia() {
        for (i in 0 until 130) assertTrue(con().apunta(pend(i), T + i))
        assertEquals(20, todas(T + 1000)); assertEquals(0, todas(T + H - 1), "la hora no ha pasado"); assertEquals(80, todas(T + H)); assertEquals(0, todas(T + 5 * H))
        for (h in listOf(9, 8)) assertEquals(0, todas(T + 5 * H, hoy = h), "el día no retrocede")
        assertEquals(30, todas(T + D, hoy = 11), "lo que sobró, al día siguiente")
    }

    @Test fun lasQueLleganTrasLasVeinteEsperanASuHora() {
        for (i in 0 until 20) con().apunta(pend(i), T); todas(T)
        con().apunta(pend(20), T + 10); con().apunta(pend(21), T + H + 10)
        assertEquals(1, todas(T + H + 20), "solo la de la hora de antes"); assertEquals(1, todas(T + 2 * H))
    }

    @Test fun conEnLineaApagadoTodoVaPorHoras() {
        val fase = 25 * 60_000L // las horas de cada teléfono empiezan en otro minuto
        con().apunta(pend(1), T); assertEquals(0, todas(T + 34 * 60_000L, fase = fase, enLinea = false)); assertEquals(1, todas(T + 35 * 60_000L, fase = fase, enLinea = false))
    }

    @Test fun siElProcesoMuereSeContestaAlVolverYNoGastaOtra() {
        for (i in 0 until 21) con().apunta(pend(i), T + i)
        repeat(3) { assertContentEquals(id(0), assertNotNull(toma(T + 100)).rid, "murió antes de acabar: la misma") }
        assertContentEquals(id(1), assertNotNull(toma(T + 100)).rid, "a la tercera se deja: algo de ella tumba la app"); assertTrue(con().vista(id(0), T + 100))
        con().contestada(id(1), T + 100); assertEquals(18, todas(T + 100), "de las 20, dos ya estaban gastadas")
    }

    @Test fun sinInternetNoCuentaComoCaida() {
        con().apunta(pend(1), T); con().apunta(pend(2), T)
        repeat(9) { val p = assertNotNull(toma(T)); con().noSalio(p.rid, T) }
        assertEquals(2, todas(T)); assertNull(toma(T))
        // y no gasta dos veces
        for (i in 3 until 40) con().apunta(pend(i), T); assertEquals(18, todas(T))
    }

    @Test fun doscientasComprobacionesPorHora() {
        assertEquals(200, (0 until 300).count { con().tope(T + it) }); assertFalse(con().tope(T + H - 1)); assertTrue(con().tope(T + H))
        disco = ""; repeat(200) { con().tope(T) }; assertTrue(con().tope(T - H), "la hora corregida hacia atrás no bloquea")
        cabe = false; assertFalse(con().tope(T + 9 * H), "si no se apunta, no se comprueba")
    }

    @Test fun lasQueEsperanSeGuardanConLimite() {
        fun e(i: Int) = BuscaContesta.Espera(Secp256k1.hex(id(i, 32)), "numero", "2026-12-27")
        for (i in 0 until BuscaContesta.ESPERAN) assertTrue(con().espera(e(i), T)); assertTrue(con().espera(e(0), T), "ya estaba"); assertFalse(con().espera(e(99), T), "llena: volverá a llegar")
        assertEquals(BuscaContesta.ESPERAN, con().esperan(T).size); assertEquals("numero", con().esperan(T)[0].clase); con().saca(e(0).id, T); assertTrue(con().espera(e(99), T)); assertEquals(e(1).id, con().esperan(T)[0].id, "la más antigua, primero")
        assertEquals(0, con().esperan(T + 9 * D).size)
    }

    @Test fun lasPendientesTienenLimiteYSeOlvidanPorClase() {
        for (i in 0 until BuscaContesta.PENDIENTES) assertTrue(con().apunta(pend(i, if (i < 5) "numero" else "correo"), T)); assertFalse(con().apunta(pend(999), T)); assertFalse(con().vista(id(999), T), "no se da por vista: volverá a llegar")
        con().olvida("correo", T); assertEquals(5, todas(T)); assertTrue(con().vista(id(50), T), "apagarlo y encenderlo no la contesta")
    }

    @Test fun siNoSeGuardaNoSeContesta() {
        cabe = false; assertFalse(con().apunta(pend(1), T)); cabe = true; con().apunta(pend(1), T); cabe = false; assertNull(toma(T)); cabe = true; assertNotNull(toma(T))
        disco = "roto"; assertFalse(con().vista(id(1), T)); assertNull(toma(T))
    }

    @Test fun laHoraCorregidaHaciaAtrasNoLasGuardaParaSiempre() {
        val lejos = T + 400 * D; con().apunta(pend(1), lejos); con().contestada(assertNotNull(toma(lejos)).rid, lejos); con().apunta(pend(2), lejos)
        assertNotNull(toma(T)); con().contestada(id(2), T); assertTrue(con().vista(id(1), T + 9 * D - 1)); assertFalse(con().vista(id(1), T + 9 * D))
    }
}
