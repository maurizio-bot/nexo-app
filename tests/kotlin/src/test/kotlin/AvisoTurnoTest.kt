import com.nexo.ble.AvisoTurno
import kotlin.test.*

/** D-8: el aviso con texto se lee aparte y sale una vez, pase lo que pase; con la app ya a la vista, no sale. */
class AvisoTurnoTest {
    private val hilo = ArrayList<() -> Unit>(); private val reloj = ArrayList<() -> Unit>(); private val puestos = ArrayList<String>(); private val fallos = ArrayList<String>()
    private var sobra = false; private var lecturas = 0
    private val t = AvisoTurno({ hilo.add(it) }, { _, f -> reloj.add(f) }, { fallos.add(it) })
    private fun pide(pon: (String) -> Unit = { puestos.add(it) }, lee: () -> String = { lecturas++; "hola" }) = t.pon({ sobra }, lee, pon)

    @Test fun saleConSuTextoUnaVez() { pide(); hilo[0](); reloj[0](); assertEquals(listOf("hola"), puestos) }
    @Test fun siTardaSaleSinTextoYYaNoSeLee() { pide(); reloj[0](); hilo[0](); assertEquals(listOf(""), puestos); assertEquals(0, lecturas) }
    @Test fun siFallaLeerSaleSinTexto() { pide(lee = { throw IllegalStateException("x") }); hilo[0](); assertEquals(listOf(""), puestos) }
    @Test fun conLaAppYaALaVistaNoSale() { pide(); sobra = true; hilo[0](); reloj[0](); assertTrue(puestos.isEmpty()) }
    @Test fun siSeAbrioMientrasSeLeiaNoSale() { pide(lee = { sobra = true; "hola" }); hilo[0](); assertTrue(puestos.isEmpty()) }
    @Test fun siElHiloNoAceptaSaleYa() { AvisoTurno({ throw java.util.concurrent.RejectedExecutionException() }, { _, _ -> }, { }).pon({ false }, { "hola" }) { puestos.add(it) }; assertEquals(listOf(""), puestos) }
    @Test fun siPonerloFallaQuedaElTipoDelError() { pide(pon = { throw IllegalStateException("texto secreto") }); hilo[0](); assertEquals(listOf("IllegalStateException"), fallos) }
}
