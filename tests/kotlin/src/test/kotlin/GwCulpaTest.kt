import com.nexo.ble.GwCulpa
import com.nexo.ble.GwCulpa.Estado
import com.nexo.ble.GwCulpa.Vecino
import kotlin.test.*

/** F-150: me pidieron internet y no lo presté: ¿es culpa mía? Tabla aprobada por el dueño (nexo-private docs/F-150_HUECOS_25-12.md). */
class GwCulpaTest {
    private val yo = "33420"
    private val base = Estado(senal = true, datos = true, compania = yo, diasSinDatos = 0)
    private fun v(vararg x: Pair<String, Boolean>) = x.mapIndexed { i, (c, va) -> Vecino("enlace$i", c, va) }
    private fun si(e: Estado, m: String) = assertTrue(GwCulpa.cuenta(e), m)
    private fun no(e: Estado, m: String) = assertFalse(GwCulpa.cuenta(e), m)

    @Test fun datosApagadosPorElCuenta() {
        si(base.copy(datos = false), "Pedro: con señal y los datos apagados")
        si(base.copy(datos = false, wifi = true), "un Wi-Fi sin salida no es internet")
        si(base.copy(datos = false, vecinos = v(yo to false, yo to false)), "la caída no lo tapa: los tenía apagados")
    }

    @Test fun enRoamingNoCuenta() {
        no(base.copy(roaming = true, datos = false, diasSinDatos = 30), "de viaje, con los datos apagados"); no(base.copy(roaming = true, bateria = false, usoHoy = true), "aunque hoy usara internet de otros")
        no(base.copy(roaming = true, vecinos = v(yo to true, yo to true)), "digan lo que digan los vecinos")
    }

    @Test fun sinSaldoCuentaAunqueLosDatosEstenEncendidos() {
        si(base.copy(portadora = false), "la compañía le cortó los datos"); si(base.copy(cautivo = true), "la compañía pide pagar")
    }

    @Test fun dosVecinosDeSuCompaniaDicenSiEsUnaCaida() {
        si(base.copy(vecinos = v(yo to true, yo to true)), "a los de su compañía les va")
        no(base.copy(diasSinDatos = 30, vecinos = v(yo to false, yo to false)), "a los demás tampoco: caída")
        no(base.copy(vecinos = v(yo to true)), "uno solo no basta: puede mentir")
        no(base.copy(vecinos = v("33403" to true, "33403" to true)), "los de otra compañía no dicen nada")
        no(base.copy(compania = "", vecinos = v("" to true, "" to true)), "sin saber la compañía no se compara")
        no(base.copy(vecinos = listOf(Vecino("e", yo, true), Vecino("e", yo, true))), "el mismo enlace dos veces es un solo vecino")
        no(base.copy(vecinos = v(yo to true, yo to true, yo to false, yo to false)), "si no se ponen de acuerdo, decide su historial")
    }

    @Test fun sinVecinosDecideSuHistorial() {
        no(base.copy(diasSinDatos = 7), "le fueron hace 7 días"); si(base.copy(diasSinDatos = 8), "más de 7 días sin ir en ningún lado")
        no(base.copy(diasSinDatos = null), "no se sabe: a favor de la persona")
    }

    @Test fun lasExcusasSoloProtegenAQuienNoPidioHoy() {
        for ((q, e) in listOf("modo avión" to base.copy(avion = true), "sin señal" to base.copy(senal = false), "sin batería" to base.copy(bateria = false, datos = false))) {
            no(e, q); si(e.copy(usoHoy = true), "$q, pero hoy usó internet de otros")
        }
        si(base.copy(avion = true, datos = false, usoHoy = true), "avión y datos apagados")
        no(base.copy(avion = true, datos = false), "avión: no pidió")
    }

    @Test fun sinSenalYASusVecinosSiLesVa() {
        val e = base.copy(senal = false)
        si(e.copy(vecinos = v(yo to true, yo to true)), "quitó la señal a propósito")
        no(e.copy(usoHoy = true, vecinos = v(yo to false, yo to false)), "caída comprobada: ni aunque pidiera")
        no(e.copy(avion = true, vecinos = v(yo to true, yo to true)), "en modo avión los vecinos no dicen nada de él")
    }

    @Test fun bloquearleElInternetANexbeatEsComoApagarlo() {
        si(base.copy(cortado = true), "Android dice que la persona le cortó los datos: ahorro de datos o segundo plano restringido")
        no(base.copy(cortado = true, dormido = true), "Android la durmió: no es cosa suya")
        no(base.copy(cortado = true, bateria = false), "ahorro de batería: excusa si hoy no pidió")
        si(base.copy(cortado = true, senal = false), "con Wi-Fi que funciona, la señal no viene al caso")
    }

    @Test fun conRedQueFuncionaYNingunReleAbreNoSeAcusaSinMas() {
        val e = base.copy(validada = true)
        no(e, "relés caídos para todos")
        no(e.copy(datos = false), "un Wi-Fi que funciona donde no pasan los relés: no se los cortó él")
        no(e.copy(diasSinRele = 30, wifiAbre = false), "tapados en su país: ni por Wi-Fi ni por datos")
        no(e.copy(diasSinRele = 7, wifiAbre = true), "cortafuegos solo en los datos, día 7")
        si(e.copy(diasSinRele = 8, wifiAbre = true), "día 8 y por Wi-Fi sí abren")
        si(e.copy(vecinos = v(yo to true, yo to true)), "a dos de su compañía sí les abren por datos")
        no(e.copy(vecinos = v(yo to true)), "uno solo no basta")
        no(e.copy(diasSinRele = 8, wifiAbre = true, vecinos = v(yo to false, yo to false)), "a dos de su compañía tampoco: caída")
        no(e.copy(dormido = true, vecinos = v(yo to true, yo to true)), "dormida por Android")
        no(e.copy(diasSinDatos = 30), "la red funciona: el historial de los datos no viene al caso")
    }
}
