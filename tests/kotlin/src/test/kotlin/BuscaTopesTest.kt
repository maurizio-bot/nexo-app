import com.nexo.ble.BuscaContesta
import com.nexo.ble.BuscaFormato
import com.nexo.ble.BuscaHora
import com.nexo.ble.BuscaPide
import com.nexo.ble.Secp256k1
import kotlin.test.*

/** F-165/F-166, pieza 5: cuánto se busca y cuánto se contesta, y no contestar dos veces la misma. La hora y el día entran a mano. */
class BuscaTopesTest {
    private val H = 3_600_000L; private val D = 24 * H
    private val T = 1_798_329_600_000L // 2026-12-27, 00:00 UTC
    private fun id(i: Int, n: Int = 16) = ByteArray(n).also { it[0] = (i shr 8).toByte(); it[1] = i.toByte(); it[2] = 1 }
    // Como SharedPreferences: aunque diga que no pudo escribir, lo que se lee ya cambió
    private var disco = ""; private var cabe = true
    private val lee = { disco }; private val guarda = { s: String -> disco = s; cabe }
    // El teléfono, encendido todo el rato salvo que se diga otra cosa: su reloj va con la hora
    private fun hora(ms: Long, hoy: Int, el: Long = ms - T + 1000 * D, boot: Int = 1) = BuscaHora(hoy, ms, el, boot)

    // ----- quien busca -----
    private fun pide() = BuscaPide(lee, guarda)
    private var creadas = 0
    private fun busca(quien: Int, ms: Long, hoy: Int = 10, clase: String = "correo", nueva: Int = 1000 + creadas, crea: Boolean = true, el: Long = ms - T + 1000 * D, boot: Int = 1) = pide().busca(clase, id(quien, 32), hora(ms, hoy, el, boot), id(nueva)) { creadas++; crea }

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

    @Test fun atrasarLaFechaNoRenuevaLasCincuenta() {
        for (i in 0 until 50) busca(i, T + i * 3000L, hoy = 10)
        // Un relé propio con la fecha atrasada y reiniciar: hacia atrás, de uno en uno, y de vuelta
        var boot = 2; for (hoy in listOf(9, 8, 7, 1, 2, 5, 9, 10)) assertEquals(BuscaPide.MANANA, busca(60, T + (hoy - 10) * D + H, hoy = hoy, el = H, boot = boot++).como, "$hoy")
        assertEquals(BuscaPide.NUEVA, busca(60, T + D, hoy = 11, el = H, boot = boot).como, "el día de verdad, sí")
    }

    @Test fun adelantarUnDiaYVolverNoRenuevaLasCincuenta() {
        var boot = 1; var otras = 0; for (i in 0 until 50) busca(i, T + i * 3000L, hoy = 10, el = i * 3000L)
        for (v in 1..4) { busca(100 * v, T + D + H, hoy = 11, el = H, boot = ++boot); boot++; for (i in 1..60) if (busca(100 * v + i, T + v * H + i * 3000L, hoy = 10, el = i * 3000L, boot = boot).como == BuscaPide.NUEVA) otras++ }
        assertEquals(0, otras)
    }

    @Test fun unaFechaMuyAdelantadaNoBloqueaParaSiempre() {
        for (i in 0 until 50) busca(i, T + 400 * D + i * 3000L, hoy = 410, el = i * 3000L)
        assertEquals(BuscaPide.MANANA, busca(60, T, hoy = 10, el = 10 * H).como)
        // Reiniciado: solo cuenta lo que lleva encendido de verdad
        assertEquals(BuscaPide.MANANA, busca(60, T + 5 * H, hoy = 10, el = 2 * H, boot = 2).como); assertEquals(BuscaPide.MANANA, busca(60, T + 900 * D, hoy = 409, el = 13 * H, boot = 2).como, "la fecha no cuenta")
        assertEquals(BuscaPide.NUEVA, busca(60, T + D, hoy = 11, el = 15 * H, boot = 2).como, "24 horas encendido"); for (i in 100 until 149) busca(i, T + D + i * 3000L, hoy = 11, el = 16 * H, boot = 2)
        assertEquals(BuscaPide.MANANA, busca(61, T + D + H, hoy = 12, el = 20 * H, boot = 2).como, "y son 50, no más")
    }

    @Test fun siNoSeGuardaOSeNoCreaNoHayPregunta() {
        cabe = false; assertEquals(BuscaPide.NO_PUDO, busca(1, T).como); assertEquals("", disco, "lo que no se escribió tampoco se lee"); cabe = true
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
        assertEquals(20, (0 until 30).count { pide().comprueba(id(1000), "r$it", T + H) }); assertTrue(pide().comprueba(id(1001), "r", T + D)); assertFalse(pide().comprueba(id(5), "r", T), "no es mía")
        assertEquals(listOf(2, 1), listOf(16 * D - 1, 16 * D).map { pide().guardadas(T + it).size })
        cabe = false; assertFalse(pide().comprueba(id(1001), "otra", T + D), "si no se apunta, no se comprueba")
    }

    @Test fun laMismaRespuestaRepetidaGastaUna() {
        busca(1, T); repeat(40) { assertTrue(pide().comprueba(id(1000), "la misma", T)) }; assertEquals(19, (0 until 30).count { pide().comprueba(id(1000), "r$it", T) })
    }

    @Test fun sePublica7DiasYSeEscucha16() { // más tarde nadie la abre
        busca(1, T); assertEquals(listOf(1, 0), listOf(7 * D - 1, 7 * D).map { pide().publicables(T + it).size }); assertEquals(1, pide().abiertas(T + 16 * D - 1).size)
        pide().cancela(id(1000), T); assertEquals(0, pide().publicables(T).size)
    }

    // ----- quien es buscado -----
    private fun con() = BuscaContesta(lee, guarda)
    private fun k(i: Int) = "reto $i"
    private fun pend(i: Int, clase: String = "correo") = BuscaContesta.Pendiente(k(i), id(i), clase, "2026-12-27", id(i, 32), id(i, 65), id(i + 1, 32))
    private fun toma(ms: Long, hoy: Int = 10, fase: Long = 0, enLinea: Boolean = true) = con().toma(hora(ms, hoy), fase, enLinea)
    /** Contesta todo lo que toque ahora y dice cuántas. */
    private fun todas(ms: Long, hoy: Int = 10, fase: Long = 0, enLinea: Boolean = true): Int { var n = 0; while (true) { val p = toma(ms, hoy, fase, enLinea) ?: return n; con().contestada(p.id, ms); n++; check(n < 1000) } }

    @Test fun unaPreguntaSeContestaUnaVez() {
        assertFalse(con().vista(k(1), T)); assertTrue(con().apunta(pend(1), T)); assertTrue(con().vista(k(1), T)); assertFalse(con().apunta(pend(1), T))
        val p = assertNotNull(toma(T)); assertContentEquals(id(1), p.rid); assertEquals("correo", p.clase); assertEquals("2026-12-27", p.dia); assertContentEquals(id(1, 32), p.etiqueta); assertContentEquals(id(1, 65), p.pkR); assertContentEquals(id(2, 32), p.buzR)
        con().contestada(p.id, T); assertNull(toma(T)); assertTrue(con().vista(k(1), T + 9 * D - 1)); assertFalse(con().vista(k(1), T + 9 * D)); assertFalse(con().apunta(pend(1), T + D))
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
        assertContentEquals(id(1), assertNotNull(toma(T + 100)).rid, "a la tercera se deja: algo de ella tumba la app"); assertTrue(con().vista(k(0), T + 100))
        con().contestada(k(1), T + 100); assertEquals(18, todas(T + 100), "de las 20, dos ya estaban gastadas")
    }

    @Test fun sinInternetNoCuentaComoCaida() {
        con().apunta(pend(1), T); con().apunta(pend(2), T)
        repeat(9) { val p = assertNotNull(toma(T)); con().noSalio(p.id, false, T) }
        assertEquals(2, todas(T)); assertNull(toma(T))
        // y no gasta dos veces
        for (i in 3 until 40) con().apunta(pend(i), T); assertEquals(18, todas(T))
    }

    /** Lo intenta [veces] con todas y no sale ninguna. */
    private fun fallan(ms: Long, hoy: Int, veces: Int, enviada: Boolean = false) { repeat(veces) { val p = toma(ms, hoy) ?: return; con().noSalio(p.id, enviada, ms) } }
    @Test fun loQueNoSalioUnDiaCuentaAlDiaSiguiente() {
        for (i in 0 until 250) con().apunta(pend(i), T); fallan(T + 2 * H, 10, 400)
        for (h in 0 until 23) assertTrue(todas(T + D + h * H, hoy = 11) == (if (h == 0) 100 else 0), "hora $h"); assertEquals(100, todas(T + 2 * D, hoy = 12)); assertEquals(50, todas(T + 3 * D, hoy = 13))
    }

    @Test fun conEnLineaApagadoLoQueNoSalioTampocoSaleAlVolverLaRed() {
        con().apunta(pend(1), T); val p = assertNotNull(toma(T + H, enLinea = false)); con().noSalio(p.id, false, T + H + 10)
        assertEquals(0, todas(T + H + 60_000L, enLinea = false), "se vería que acaba de volver"); assertEquals(1, todas(T + 2 * H, enLinea = false))
    }
    @Test fun conEnLineaApagadoLoQueSeQuedoAMediasEsperaASuHora() { con().apunta(pend(1), T); assertNotNull(toma(T + H, enLinea = false)); assertNull(toma(T + H + 60_000L, enLinea = false)); assertNotNull(toma(T + 2 * H, enLinea = false)) }

    @Test fun enviadaCincoVecesSinRespuestaSeDeja() {
        con().apunta(pend(1), T); fallan(T, 10, 30, enviada = true); assertTrue(con().vista(k(1), T)); assertNull(toma(T + D, hoy = 11))
        con().apunta(pend(2), T); fallan(T, 10, 4, enviada = true); assertNotNull(toma(T))
    }

    @Test fun adelantarUnDiaYVolverNoRenuevaLasCien() {
        for (i in 0 until 290) con().apunta(pend(i), T); assertEquals(100, todas(T + H)); assertNotNull(con().toma(BuscaHora(11, T + D, H, 2), 0, true)); var n = 0
        while (true) { val p = con().toma(BuscaHora(10, T + 3 * H, H, 3), 0, true) ?: break; con().contestada(p.id, T + 3 * H); n++ }; assertTrue(n <= 1, "la que se quedó a medias, y ninguna más: $n")
    }

    @Test fun atrasarLaFechaNoRenuevaLasCien() {
        for (i in 0 until 250) con().apunta(pend(i), T); assertEquals(100, todas(T + H))
        for (hoy in listOf(7, 8, 10)) assertEquals(0, todas(T + 2 * H, hoy = hoy), "$hoy")
    }

    @Test fun doscientasComprobacionesPorHora() {
        assertTrue(con().puede(T)); assertEquals(200, (0 until 300).count { con().tope(T + it) }); assertFalse(con().puede(T + H - 1)); assertTrue(con().puede(T + H)); assertFalse(con().tope(T + H - 1)); assertTrue(con().tope(T + H))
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
        for (i in 0 until BuscaContesta.PENDIENTES) assertTrue(con().apunta(pend(i, if (i < 5) "numero" else "correo"), T)); assertFalse(con().puede(T)); assertFalse(con().apunta(pend(999), T)); assertFalse(con().vista(k(999), T), "no se da por vista: volverá a llegar")
        con().olvida("correo", T); assertEquals(5, todas(T)); assertTrue(con().vista(k(50), T), "apagarlo y encenderlo no la contesta")
    }

    @Test fun siNoSeGuardaNoSeContesta() {
        cabe = false; assertFalse(con().apunta(pend(1), T)); cabe = true; con().apunta(pend(1), T); cabe = false; assertNull(toma(T)); cabe = true; assertNotNull(toma(T)); assertFalse(con().vista(k(9), T)); cabe = false; con().apunta(pend(9), T); assertFalse(con().vista(k(9), T), "lo que no se escribió tampoco se lee"); cabe = true
        disco = "roto"; assertFalse(con().vista(k(1), T)); assertNull(toma(T))
    }

    @Test fun laHoraCorregidaHaciaAtrasNoLasGuardaParaSiempre() {
        val lejos = T + 400 * D; con().apunta(pend(1), lejos); con().contestada(assertNotNull(toma(lejos)).id, lejos); con().apunta(pend(2), lejos)
        assertNotNull(toma(T)); con().contestada(k(2), T); assertTrue(con().vista(k(1), T + 9 * D - 1)); assertFalse(con().vista(k(1), T + 9 * D))
    }
}
