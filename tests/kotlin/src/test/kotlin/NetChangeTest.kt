import com.nexo.ble.NetChange
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

// 3085 (dueño 14-11: «el S24 cambia de Wi-Fi a datos muy rápido, ¿por qué nosotros somos lentos?»)
class NetChangeTest {
    @Test fun tipoDeRed() {
        assertEquals("wifi", NetChange.typeOf(true, false, false, false))
        assertEquals("cell", NetChange.typeOf(false, true, false, false))
        assertEquals("wifi", NetChange.typeOf(true, true, false, false), "con los dos, manda el Wi-Fi")
        assertEquals("eth", NetChange.typeOf(false, false, true, false))
        assertEquals("vpn", NetChange.typeOf(false, false, false, true))
        assertEquals("other", NetChange.typeOf(false, false, false, false))
    }
    @Test fun satelite() { // F-39
        assertEquals("cell", NetChange.typeOf(false, false, false, false, true), "para la parte nativa, datos")
        assertEquals(true, NetChange.esSat(false, false, true, false)); assertEquals(true, NetChange.esSat(false, false, false, true))
        assertEquals(false, NetChange.esSat(true, false, false, true), "un Wi-Fi nunca"); assertEquals(false, NetChange.esSat(false, true, true, true)); assertEquals(false, NetChange.esSat(false, false, false, false))
        val t = NetChange.Tracker(); t.update("cell")
        assertEquals("cell", t.update(NetChange.paraApp("cell", true)), "de datos a satélite sí avisa"); assertEquals(null, t.update("sat")); assertEquals("sat", t.update(NetChange.paraApp("cell", false)))
    }

    // F-BTSINRED-b: Wi-Fi sin validar 12 s = sin internet; conectar (unos segundos sin validar) y los datos móviles, no
    @Test fun wifiSinSalidaCuentaComoSinInternet() {
        val s = NetChange.Salida(); val m = NetChange.MARGEN_MS
        assertEquals(false, s.sinInternet(0), "sin avisos no se sabe")
        s.nota("wifi", false, 1000); assertEquals(false, s.sinInternet(1000 + m - 1))
        s.nota("wifi", false, 5000); assertEquals(true, s.sinInternet(1000 + m), "repetir el aviso no reinicia la cuenta")
        s.nota("wifi", true, 20000); assertEquals(false, s.sinInternet(90000))
        s.nota("wifi", false, 100000); s.nota("eth", false, 110000); assertEquals(false, s.sinInternet(100000 + m), "otra red: cuenta nueva")
        s.nota("cell", false, 120000); assertEquals(false, s.sinInternet(200000))
        s.nota("none", false, 200000); assertEquals(true, s.sinInternet(200000))
    }

    @Test fun alQuedarseSinInternetSeRepasaLaBusquedaUnaVezYTrasElMargenDelWifi() {
        val s = NetChange.Salida(); val a = NetChange.Aviso(); val m = NetChange.MARGEN_MS + 500L
        fun toca(t: Long) = a.toca(s.sinInternet(t), s.enDuda())
        s.nota("cell", true, 0L); assertEquals(NetChange.Aviso.NADA, toca(0L))
        s.nota("none", false, 10L); assertEquals(NetChange.Aviso.YA, toca(10L)); a.dado(true); assertEquals(NetChange.Aviso.NADA, toca(20L))
        // sin red → datos → sin red: otra vez
        s.nota("cell", true, 30L); toca(30L); s.nota("none", false, 40L); assertEquals(NetChange.Aviso.YA, toca(40L)); a.dado(false)
        assertEquals(NetChange.Aviso.YA, toca(50L), "si aún no había nadie a quien buscar, se vuelve a mirar")
        // Wi-Fi bueno: nada, aunque Android lo repita; el que se queda sin validar, tras el margen
        s.nota("wifi", true, 100L); assertEquals(NetChange.Aviso.NADA, toca(100L))
        s.nota("wifi", false, 200L); assertEquals(NetChange.Aviso.ESPERA, toca(200L)); assertEquals(NetChange.Aviso.NADA, toca(300L), "una espera a la vez")
        // valida y se pierde otra vez dentro de la espera: al vencer se programa otra
        s.nota("wifi", true, 3_000L); toca(3_000L); s.nota("wifi", false, 6_000L); toca(6_000L)
        a.vencio(); assertEquals(NetChange.Aviso.ESPERA, toca(200L + m)); a.vencio(); assertEquals(NetChange.Aviso.YA, toca(200L + 2 * m))
    }

    @Test fun soloAvisaEnUnCambioDeTipo() {
        val t = NetChange.Tracker()
        assertNull(t.update("wifi"), "lo primero que se ve no es un cambio")
        assertNull(t.update("wifi"), "Android repite el aviso con cada cambio de señal: no es un cambio")
        assertEquals("wifi", t.update("cell"), "Wi-Fi → datos")
        assertNull(t.update("cell"))
        assertEquals("cell", t.update("none"), "datos → sin red")
        assertEquals("none", t.update("wifi"), "sin red → Wi-Fi")
        assertNull(t.update(""), "vacío: nada")
        assertEquals("wifi", t.last)
    }
}
