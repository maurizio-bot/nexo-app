import com.nexo.ble.LinkConf
import com.nexo.ble.ScanHub
import com.nexo.ble.ScanPlan
import com.nexo.ble.ScanPlan.Action
import com.nexo.ble.ScanPlan.Who
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * M1c: el ÚNICO escáner de todo el proceso (paso B: ScanPlan decide). Quien ejecuta con Android (ScanRunner) solo aplica las acciones.
 * Aquí se ejecutan como lo haría él: `Start` → `started`; el reloj llama a `tick` a la hora de `WakeAt`.
 */
class ScanHubTest {
    private class Android(val h: ScanHub) {
        var arranques = ArrayList<Long>(); var escaneando = false; var wake = 0L
        fun aplica(a: List<Action>, now: Long) {
            var w = 0L
            for (x in a) when (x) {
                is Action.Start -> { escaneando = true; arranques.add(now); aplica(h.started(now), now); return }
                is Action.Stop -> escaneando = false
                is Action.WakeAt -> w = x.hora
                else -> {}
            }
            wake = w
        }
        fun hasta(t: Long, desde: Long) { var now = desde; while (wake in 1..t) { now = wake; aplica(h.tick(now), now) } }
        fun en30(now: Long) = arranques.count { now - it < LinkConf.SCAN_WINDOW_MS + LinkConf.SCAN_WINDOW_SLACK_MS }
    }

    @Test fun nadieArrancaPorSuCuentaYNuncaUnSexto() {
        val h = ScanHub(); val a = Android(h); val t = 1_000_000L
        // la app, la bandeja, el servicio sin la app y la búsqueda rápida piden seguido: un escaneo compartido, no cuatro
        a.aplica(h.request(Who.CALENDARIO, 0, t), t)
        a.aplica(h.request(Who.BANDEJA, 0, t + 500), t + 500)
        a.aplica(h.request(h.who("sinapp"), 0, t + 800), t + 800)
        a.aplica(h.request(Who.RAPIDA, 0, t + 1_000), t + 1_000)
        assertEquals(1, a.arranques.size, "un escaneo en marcha sirve a todos")
        assertTrue(h.dentro(Who.RAPIDA)); assertEquals(0L, h.waitMs(Who.RAPIDA, t + 1_000))
        // un aluvión de peticiones automáticas durante 2 min: nunca más de 4 arranques en 30 s; el usuario siempre tiene el 5.º
        var now = t + 7_000
        while (now < t + 120_000) {
            a.hasta(now, now - 1_000)
            a.aplica(h.request(Who.CALENDARIO, 0, now), now)
            assertTrue(a.en30(now) <= LinkConf.SCAN_PER_30S, "fondo: ≤ 4 en 30 s (${a.en30(now)})")
            now += 1_000
        }
        a.hasta(now, now - 1_000)
        a.aplica(h.request(Who.USUARIO, 0, now), now)
        assertTrue(h.dentro(Who.USUARIO), "«Agregar» entra al momento (si hay escaneo en marcha, dentro; si no, el 5.º hueco)")
        assertTrue(a.en30(now) <= LinkConf.SCAN_PER_30S + LinkConf.SCAN_USER_EXTRA, "nunca un 6.º")
        val s = h.stats(now)
        assertTrue((s["max30"] as Int) <= 5)
        @Suppress("UNCHECKED_CAST") assertTrue(((s["porQuien"] as Map<String, Int>)["calendario"] ?: 0) >= 1)
    }

    /** F-92 C33: los escaneos del día y su máximo en 30 s; el día nuevo empieza de cero. */
    @Test fun escaneosDelDia() {
        val DIA = 86_400_000L; val h = ScanHub(); h.diaDe = { it / DIA }; val a = Android(h); val t = 3 * DIA - 200_000
        for (i in 0..3) { a.aplica(h.request(Who.CALENDARIO, 0, t + i * 7_000), t + i * 7_000); a.hasta(t + i * 7_000 + 6_900, t + i * 7_000) }
        val n = a.arranques.size; assertTrue(n >= 3)
        var s = h.hoy(t + 60_000); assertEquals(n, s.n); assertEquals(a.en30(t + 27_900), s.max)
        s = h.hoy(3 * DIA); assertEquals(0, s.n); assertEquals(0, s.max)
        a.aplica(h.request(Who.USUARIO, 0, 3 * DIA + 1_000), 3 * DIA + 1_000)
        s = h.hoy(3 * DIA + 2_000); assertEquals(1, s.n); assertEquals(1, s.max); assertEquals(3L, s.dia)
    }

    @Test fun transferenciaFrenaSinPararYCaduca() {
        val h = ScanHub(); val a = Android(h); val t = 5_000_000L
        a.aplica(h.request(Who.CALENDARIO, 0, t), t); a.hasta(t + 10_000, t)
        assertEquals(1, a.arranques.size)
        // con transferencia, la siguiente vuelta del calendario espera a los 60 s del último arranque (antes: hasta 3 min)
        a.aplica(h.request(Who.CALENDARIO, 0, t + 20_000, xfer = true), t + 20_000)
        assertEquals(1, a.arranques.size); assertEquals("calendario: transferencia", h.stats(t + 20_000)["ultimoNo"])
        a.hasta(t + 59_000, t + 20_000); assertEquals(1, a.arranques.size)
        a.hasta(t + 61_000, t + 59_000); assertEquals(2, a.arranques.size, "a los 60 s busca igual")
        a.hasta(t + 70_000, t + 61_000)
        // nadie vuelve a decir que hay transferencia: a los 30 s deja de frenar
        a.aplica(h.request(Who.CALENDARIO, 0, t + 95_000), t + 95_000)
        assertEquals(3, a.arranques.size, "la transferencia caducó (30 s sin oír de ella)")
    }

    @Test fun fallosDeAndroidLosRecuperaElPlan() {
        val h = ScanHub(); val a = Android(h); val t = 9_000_000L
        a.aplica(h.request(Who.BANDEJA, 0, t), t)
        a.aplica(h.failed(6, t + 100), t + 100); a.escaneando = false
        a.aplica(h.request(Who.USUARIO, 0, t + 1_000), t + 1_000)
        assertEquals(1, a.arranques.size, "tras 6 ni el usuario arranca")
        assertTrue(h.waitMs(Who.USUARIO, t + 1_000) > 29_000)
        a.hasta(t + 32_000, t + 1_000)
        assertEquals(2, a.arranques.size, "el plan reintenta solo a los 31 s (y la bandeja entra en el del usuario)")
        assertTrue(h.dentro(Who.USUARIO) && h.dentro(Who.BANDEJA))
        a.aplica(h.failed(4, t + 40_000), t + 40_000)
        a.aplica(h.request(Who.CALENDARIO, 0, t + 50_000), t + 50_000)
        assertEquals(-1L, h.waitMs(Who.CALENDARIO, t + 50_000))
        a.aplica(h.btOn(t + 60_000), t + 60_000)
        a.aplica(h.request(Who.CALENDARIO, 0, t + 60_001), t + 60_001)
        assertEquals(3, a.arranques.size, "al encender el Bluetooth se vuelve a intentar")
    }

    @Test fun quienPide() {
        val h = ScanHub()
        assertEquals(Who.USUARIO, h.who("usuario")); assertEquals(Who.PRESENCIA, h.who("presencia")); assertEquals(Who.PUENTE, h.who("puente"))
        assertEquals(Who.BANDEJA, h.who("oculto")); assertEquals(Who.RAPIDA, h.who("rapida")); assertEquals(Who.CALENDARIO, h.who("auto")); assertEquals(Who.CALENDARIO, h.who(null))
        assertEquals(ScanPlan.Who.values().size, 8)
    }
}
