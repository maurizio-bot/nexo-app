import com.nexo.ble.NetBgBackoff
import com.nexo.ble.NetBg
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// 3069 (diagnóstico automático del Motorola 13-11 14:42): con la app en segundo plano, relay.damus.io abría y se cerraba a los
// pocos segundos, una y otra vez, y el nativo volvía a abrirlo a los ~10 s durante casi una hora (abrir ponía los fallos a cero).
class NetBgBackoffTest {
    // Simula N vueltas «abre, el relé la corta a los `lived` ms»: devuelve las esperas hasta el siguiente intento
    private fun waits(n: Int, lived: Long): List<Long> {
        var fails = 0
        val out = ArrayList<Long>()
        repeat(n) { fails = NetBgBackoff.failsAfterClose(fails, lived); out.add(NetBgBackoff.retryDelayMs(fails)) }
        return out
    }

    @Test fun releQueSeCaeEnseguidaEspaciaLosIntentos() {
        val w = waits(8, 15_000L)
        // antes: 10 s siempre; ahora crece hasta 5 min
        assertEquals(listOf(10_000L, 20_000L, 40_000L, 80_000L, 160_000L, 300_000L, 300_000L, 300_000L), w)
        // en una hora: antes ~144 reconexiones (cada ~25 s); ahora como mucho ~15
        var t = 0L; var n = 0; var fails = 0
        while (t < 3_600_000L) { fails = NetBgBackoff.failsAfterClose(fails, 15_000L); t += 15_000L + NetBgBackoff.retryDelayMs(fails); n++ }
        assertTrue(n <= 16, "reconexiones en 1 h: $n")
    }

    @Test fun releEstableNoSeCastiga() {
        // Una conexión que duró ≥ 1 min y luego se cayó: se vuelve a intentar pronto (10 s), sin arrastrar fallos viejos
        var fails = 5
        fails = NetBgBackoff.failsAfterClose(fails, 120_000L)
        assertEquals(1, fails)
        assertEquals(10_000L, NetBgBackoff.retryDelayMs(fails))
    }

    // 30-11 (diag. S24 29-11 noche: nostr.oxtr.dev, intento nº 72 cada 5 min durante horas): tras ~40 min fallando, 15 min y luego 30 min
    @Test fun releCaidoHorasSeEspaciaMas() {
        assertEquals(300_000L, NetBgBackoff.retryDelayMs(11))
        assertEquals(900_000L, NetBgBackoff.retryDelayMs(12))
        assertEquals(1_800_000L, NetBgBackoff.retryDelayMs(24))
        var t = 0L; var n = 0; var fails = 0
        while (t < 8 * 3_600_000L) { fails = NetBgBackoff.failsAfterClose(fails, 0L); t += NetBgBackoff.retryDelayMs(fails); n++ }
        assertTrue(n <= 35, "intentos en 8 h con el relé caído: $n (antes ~100)")
    }

    @Test fun sinRedNoLlegaAAbrir() {
        // Si ni siquiera abre (sin red), también crece la espera
        assertEquals(listOf(10_000L, 20_000L, 40_000L), waits(3, 0L))
    }
}

// 3188 (diagnóstico automático S24 3082 17-11 04:04): de noche se cerraron 3 de los 4 relés y el registro nativo no decía si volvían.
class NetBgReopenLogTest {
    @Test fun anotaLaVueltaConElTiempoCerrado() {
        assertEquals(null, NetBgBackoff.reopenNote(0L, 1_000L))            // primera conexión: nada que anotar
        assertEquals("abierta otra vez tras 10 s", NetBgBackoff.reopenNote(1_000L, 11_000L))
        assertEquals("abierta otra vez tras 89 min", NetBgBackoff.reopenNote(0L + 1L, 1L + 89L * 60_000L))
        assertEquals(null, NetBgBackoff.reopenNote(5_000L, 4_000L))        // reloj hacia atrás: no se inventa nada
    }

    @Test fun intentosFallidosSinLlenarElRegistro() {
        val anotados = (1..100).filter { NetBgBackoff.logFailedTry(it) }
        assertEquals(listOf(1, 2, 4, 8, 16, 32, 64), anotados)
        assertTrue(!NetBgBackoff.logFailedTry(0))
        // una noche entera con la red caída (esperas de hasta 5 min, ~8 h): ~100 intentos → 7 líneas por relé
        var t = 0L; var fails = 0; var lineas = 0
        while (t < 8 * 3_600_000L) { fails = NetBgBackoff.failsAfterClose(fails, 0L); if (NetBgBackoff.logFailedTry(fails)) lineas++; t += NetBgBackoff.retryDelayMs(fails) }
        assertTrue(lineas <= 8, "líneas en 8 h: $lineas")
    }
}
