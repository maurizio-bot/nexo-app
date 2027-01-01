import com.nexo.ble.LibroRed
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// Dueño 30-12: el total de Android y las causas, medidos a la vez y por hora; lo que falta se dice, y una muerte del proceso no lo pierde.
class LibroRedTest {
    private val nada = { x: Long -> "t$x" }
    private fun f(b: Long, p: Long) = mapOf("rele" to longArrayOf(0, 0, p, b), "rele_rep" to longArrayOf(0, 0, 1, b / 2))
    @Test fun cadaHoraConSuCausaYLoQueFalta() {
        val l = LibroRed(); l.apunta("30-12 11 h Wi-Fi", longArrayOf(5_000_000, 9000), emptyMap(), 0, 0) // lo de antes no es de esta hora
        l.web(mapOf("rele_app" to longArrayOf(10, 102_400)))
        l.apunta("30-12 11 h Wi-Fi", longArrayOf(5_000_000 + 1_024_000, 10_000), f(409_600, 400), 10, 20)
        assertEquals("Libro de red por horas (lo cuenta el teléfono; bytes/paquetes):\n  30-12 11 h Wi-Fi: 1000 KB en 1000 paq. · rele 400 KB/400, rele_app 100 KB/10 · sin nombre 500 KB/590 (867 B cada uno) · rele_rep 200 KB · 2.0 en el Wi-Fi local", l.texto(0, nada))
        l.apunta("30-12 12 h datos", longArrayOf(5_000_000 + 1_024_000 + 102_400, 10_100), f(512_000, 500), 10, 20)
        assertTrue("30-12 12 h datos: 100 KB en 100 paq. · rele 100 KB/100 · sin nombre 0 KB/0" in l.texto(0, nada))
    }
    @Test fun siAndroidMataElProcesoNoSePierdeNiSeCuentaDosVeces() {
        val a = LibroRed(); a.apunta("h1", longArrayOf(1000, 10), emptyMap(), 0, 0); a.apunta("h1", longArrayOf(1000 + 204_800, 210), f(204_800, 200), 5, 5)
        val b = LibroRed(); b.carga(a.json()); b.apunta("h2", longArrayOf(1000 + 307_200, 310), f(51_200, 50), 1, 1) // cuentas nuevas desde cero
        val t = b.texto(0, nada); assertTrue("h1: 200 KB en 200 paq. · rele 200 KB/200 · sin nombre 0 KB/0" in t, t); assertTrue("h2: 100 KB en 100 paq. · rele 50 KB/50 · sin nombre 50 KB/50" in t, t)
        b.apunta("h3", longArrayOf(10, 1), f(51_200, 50), 1, 1); assertTrue("h3" !in b.texto(0, nada)) // el teléfono se reinició: no resta
    }
    // F-287: lo que la app apunta tarde (de una hora anterior) no es «sin nombre» negativo; y un mensaje que entregó la app no sigue «sin salir»
    @Test fun loApuntadoTardeSeDice_yLoQueEntregoLaAppNoQuedaSinSalir() {
        val l = LibroRed(); l.apunta("h1", longArrayOf(0, 0), emptyMap(), 0, 0); l.web(mapOf("rele_app" to longArrayOf(500, 447 * 1024L))); l.apunta("h1", longArrayOf(28 * 1024L, 351), emptyMap(), 0, 0)
        val t = l.texto(0, nada); assertTrue("sin nombre" !in t && "419 KB apuntados tarde, son de antes" in t, t)
        // F-278 (un texto a cargo del teléfono 52 min y nada decía si salió): cuándo se escribió por un enlace directo, cuántas veces, y cuándo llegó su ✓✓
        val q = LibroRed(); q.bandeja("msg1cccccc", false, 1000); q.enlace("msg1cccccc", 3000); q.enlace("msg1cccccc", 20_000); q.quita("msg1cccccc", 21_000, acuse = true)
        assertTrue("…cccccc entró 1, ✓✓ a los 20 s, escrito por enlace directo a los 2 s (2 veces)" in q.texto(30_000) { "${it / 1000}" }, q.texto(30_000) { "${it / 1000}" })
        q.bandeja("msg1dddddd", false, 1000); q.enlace("msg1dddddd", 5000)
        assertTrue("…dddddd entró 1, sin salir hace 29 s, escrito por enlace directo a los 4 s (1 vez)" in q.texto(30_000) { "${it / 1000}" }, q.texto(30_000) { "${it / 1000}" })
        q.bandeja("msg1eeeeee", false, 1000); q.bandeja("msg1eeeeee", true, 3000); q.quita("msg1eeeeee", 9000, acuse = true)
        assertTrue("…eeeeee entró 1, salió a los 2 s, ✓✓ a los 8 s" in q.texto(30_000) { "${it / 1000}" }, q.texto(30_000) { "${it / 1000}" })
        val m = LibroRed(); m.bandeja("msg1bbbbbb", false, 1000); m.quita("msg1bbbbbb", 4000); m.quita("msg1nadie", 4000)
        assertEquals("Bandeja del teléfono (sus últimas salidas):\n  …bbbbbb entró t1000, lo entregó la app o se quitó a los 3 s", m.texto(100_000, nada))
    }
    @Test fun porQueSeRepiteYCuandoSaleCadaMensaje() {
        val l = LibroRed(); l.repite(true, 5_000, 3_600_000, 2048); l.repite(true, 9_000, 3_600_000, 2048); l.repite(false, 900_000, 1_000, 1024)
        l.bandeja("msg1798654335007sn2qshxbg", false, 1000); l.bandeja("msg1798654335007sn2qshxbg", false, 9000); l.bandeja("msg1aaaaaa", false, 2000); l.bandeja("msg1798654335007sn2qshxbg", true, 61_000)
        assertEquals("Repetido desde que arrancó el proceso (por horas: rele_rep más rele_cop):\n  lo tenía la app, al abrir, de hoy: 2 (4 KB)\n  lo tenía el teléfono, después, de hace < 10 min: 1 (1 KB)\n" +
            "Bandeja del teléfono (sus últimas salidas):\n  …qshxbg entró t1000, salió a los 60 s\n  …aaaaaa entró t2000, sin salir hace 98 s", l.texto(100_000, nada))
    }
}
