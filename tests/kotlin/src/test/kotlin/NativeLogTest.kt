import com.nexo.ble.NativeLog
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.assertFalse

// Registro nativo persistente (#87, ronda 2785): deja constancia en disco de lo que hace la parte nativa con la app
// cerrada, para que el diagnóstico del dueño lo muestre. Anillo por tamaño: no crece sin fin y conserva lo reciente.
class NativeLogTest {
    private fun tmp(): File = File.createTempFile("nativelog", ".txt").also { it.delete() }

    @Test fun guardaYLee() {
        val f = tmp()
        val log = NativeLog(f)
        log.add("INFO", "NET", "escuchando 2 relés")
        log.add("WARN", "WIFI", "WifiLock tomado")
        val txt = log.read()
        assertTrue(txt.contains("[INFO][NET] escuchando 2 relés"), "guarda la línea con nivel y etiqueta")
        assertTrue(txt.contains("[WARN][WIFI] WifiLock tomado"))
        assertEquals(2, txt.trim().lines().size, "una línea por evento")
    }

    @Test fun sinSaltosDeLinea() {
        val f = tmp()
        val log = NativeLog(f)
        log.add("INFO", "NET", "linea1\nlinea2\r\nlinea3")
        assertEquals(1, log.read().trim().lines().size, "un evento = una sola línea (no rompe el anillo)")
    }

    @Test fun anilloPorTamano() {
        val f = tmp()
        val log = NativeLog(f, maxBytes = 2000)
        for (i in 0 until 500) log.add("INFO", "NET", "evento numero $i con algo de relleno para ocupar")
        val txt = log.read()
        assertTrue(f.length() <= 2000, "no pasa del tope (${f.length()})")
        assertTrue(txt.contains("evento numero 499"), "conserva lo más reciente")
        assertFalse(txt.contains("evento numero 0 "), "tira lo más viejo")
        assertTrue(txt.trim().lines().all { it.contains("[INFO][NET]") }, "ninguna línea queda partida")
    }

    @Test fun lineaSueltaEnormeNoRompe() {
        val f = tmp()
        val log = NativeLog(f, maxBytes = 200)
        log.add("INFO", "NET", "x".repeat(5000))
        log.add("INFO", "NET", "ultima")
        assertTrue(log.read().contains("[INFO][NET] ultima"), "tras una línea gigante sigue registrando")
    }

    @Test fun limpia() {
        val f = tmp()
        val log = NativeLog(f)
        log.add("INFO", "NET", "algo")
        log.clear()
        assertEquals("", log.read(), "vacío tras limpiar")
    }

    // Orden del dueño 26-12: el diagnóstico no debe crecer. En el S24 (3895), 110 de las 162 líneas de esta parte eran el latido Bluetooth que
    // sale bien (llega, está entero, se contesta): va en una línea con la cuenta
    @Test fun elLatidoQueSaleBienVaEnUnaLinea() {
        val f = tmp(); val log = NativeLog(f); val t0 = 1_800_000_000_000L
        for (i in 0 until 40) {
            val t = t0 + i * 5000L
            log.add("INFO", "GATT_SERVER", "RX chunk from 59:47:62:57:BE:CE: len=84", t)
            log.add("INFO", "REASSEMBLY", "JSON extraído de 59476257bece len=84", t + 2)
            log.add("INFO", "SEND", "GATT Server chunk sent to 59476257bece len=79", t + 20)
        }
        log.add("INFO", "SCAN", "startScan", t0 + 200_000L)
        val ls = log.read().trim().split("\n"); val lat = ls.filter { it.contains("59476257bece") }
        assertEquals(1, lat.size); assertEquals(2, ls.size)
        assertTrue(lat[0].contains("40 recibidos") && lat[0].contains("40 enteros") && lat[0].contains("40 enviados"), lat[0])
        f.delete()
    }

    // Un fallo cierra la cuenta y queda después de ella; pasados 5 min, otra línea; y lo que no sale bien, siempre entero
    @Test fun laCuentaNoTapaUnFallo() {
        val f = tmp(); val log = NativeLog(f); val t0 = 1_800_000_000_000L
        log.add("INFO", "GATT_SERVER", "RX chunk from 59:47:62:57:BE:CE: len=177", t0)
        log.add("WARN", "SEND", "GATT Server chunk FAILED to 59476257bece", t0 + 100)
        log.add("INFO", "SEND", "GATT Server chunk sent to 59476257bece len=20", t0 + 200)
        log.add("INFO", "SEND", "GATT Server chunk sent to 59476257bece len=20", t0 + 301_000)
        log.add("INFO", "SEND", "GATT Server chunk sent to 59476257bece len=20", t0 + 302_000)
        val ls = log.read().trim().split("\n")
        assertEquals(4, ls.size, ls.toString())
        assertTrue(ls[0].contains("1 recibidos") && ls[0].contains("0 enteros"), ls[0]); assertTrue(ls[1].contains("FAILED"), ls[1])
        f.delete()
    }

    // Vivo 3902, 26-12: al agregar un contacto, más de 100 líneas en 1,3 s: los trozos por el lado que marca no entraban en la cuenta
    @Test fun losTrozosDelLadoQueMarcaTambienSeCuentan() {
        val f = tmp(); val log = NativeLog(f); val t0 = 1_800_000_000_000L
        for (i in 0 until 50) {
            log.add("INFO", "GATT_CLIENT_CB", "Received chunk (${if (i % 2 == 0) "API 33+" else "legacy"}) from 59:47:62:57:BE:CE: len=100", t0 + i * 20)
            log.add("INFO", "SEND", "GATT Client chunk sent (${listOf("NO_RESPONSE", "DEFAULT fallback", "DEFAULT fallback legacy", "NO_RESPONSE legacy")[i % 4]}) to 59476257bece len=10", t0 + i * 20 + 5)
        }
        log.add("WARN", "SEND", "GATT Client chunk FAILED to 59476257bece", t0 + 2000)
        val ls = log.read().trim().split("\n"); assertEquals(2, ls.size, ls.take(4).toString())
        assertTrue(ls[0].contains("50 recibidos") && ls[0].contains("50 enviados") && ls[0].contains("5500 B"), ls[0]); f.delete()
    }
}
