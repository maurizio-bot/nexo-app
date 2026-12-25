import com.nexo.ble.GwHora
import java.util.TimeZone
import kotlin.test.*

/** F-150: cambiar la fecha, la zona o reiniciar no acaba la semana de recorte ni renueva los 50 KB. */
class GwHoraTest {
    private val H = 3_600_000L; private val D = 24 * H
    private val T = 1_798_200_000_000L // 25-12-2026 12:00 UTC
    private val utc = TimeZone.getTimeZone("UTC")
    private val hoy = (T / D).toInt()

    @Test fun adelantarLaFechaNoAdelantaElDia() {
        val h = GwHora("")
        assertEquals(hoy, h.dia(T, 1000, 5, utc))
        assertEquals(hoy, h.dia(T + 8 * D, 1000 + H, 5, utc), "fecha adelantada 8 días")
        assertEquals(hoy, h.dia(T - 8 * D, 1000 + 2 * H, 5, utc), "y atrasada")
        assertEquals(hoy + 1, h.dia(T, 1000 + D, 5, utc), "pasa un día de verdad")
    }

    @Test fun trasReiniciarSigueDesdeLaUltimaHoraSabida() {
        var h = GwHora(""); h.dia(T, 1000, 5, utc)
        h = GwHora(h.texto())
        assertEquals(hoy, h.dia(T + 8 * D, 500, 6, utc), "reinicia y adelanta la fecha")
        h.dicha(T + 8 * D, T + H, 600, 6); assertEquals(hoy, h.dia(T + H, 600, 6, utc), "quien presta miente: no pasa de la hora de este teléfono")
        h.dicha(T + H, T + 8 * D, 700, 6); assertEquals(hoy, h.dia(T + 8 * D, 700, 6, utc), "este teléfono miente: no pasa de la de quien presta")
        h.dicha(T + D, T + D, 800, 6); assertEquals(hoy + 1, h.dia(T + D, 800, 6, utc), "estuvo un día apagado: coinciden y avanza")
    }

    @Test fun sinContadorDeArranquesSeVeEnElReloj() {
        val h = GwHora(""); h.dia(T, 90 * H, -1, utc)
        assertEquals(hoy, h.dia(T + 8 * D, 500, -1, utc))
    }

    @Test fun laDeUnReleManda() {
        val h = GwHora(""); h.dia(T + 400 * D, 1000, 5, utc) // estrenada con la fecha mal
        h.comprobada(T, T + 400 * D, 2000, 5)
        assertEquals(hoy, h.dia(T + 400 * D, 2000, 5, utc))
        h.comprobada(T + 9 * D, T, 3000, 5); assertEquals(hoy, h.dia(T, 3000, 5, utc), "un relé propio adelantado no gana a los demás")
        h.dicha(T + 9 * D, T + 9 * D, 4000, 5); assertEquals(hoy, h.dia(T, 4000, 5, utc), "comprobada, lo que diga otro no cuenta")
        h.comprobada(1000, T, 5000, 5); assertEquals(hoy, h.dia(T, 5000, 5, utc), "un relé sin hora")
        h.ahora(T, 100, 6); h.comprobada(T + D, T, 200, 6); assertEquals(hoy + 1, h.dia(T, 200, 6, utc), "en otro arranque se vuelve a comprobar")
    }

    @Test fun cambiarDeZonaNoDaDosDias() {
        val h = GwHora(""); val lejos = TimeZone.getTimeZone("GMT+14:00"); val atras = TimeZone.getTimeZone("GMT-12:00")
        assertEquals(hoy + 1, h.dia(T, 1000, 5, lejos))
        assertEquals(hoy + 1, h.dia(T, 2000, 5, atras), "volver no lo deshace")
        assertEquals(hoy + 1, h.dia(T, 3000, 5, lejos), "ni da otro")
        assertEquals(hoy + 2, h.dia(T, 1000 + 2 * D, 5, utc))
    }

    @Test fun cabeceraDate() {
        assertEquals(T, GwHora.cabecera("Date: Fri, 25 Dec 2026 12:00:00 GMT"))
        assertEquals(0L, GwHora.cabecera("Date: ayer")); assertEquals(0L, GwHora.cabecera("Server: x"))
    }

    @Test fun textoRotoEmpiezaDeCero() { assertEquals(hoy, GwHora("{roto").dia(T, 1000, 5, utc)) }
}
