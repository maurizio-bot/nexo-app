import com.nexo.ble.BgInbox
import com.nexo.ble.TrozosDormida
import kotlin.test.Test
import kotlin.test.assertEquals

// F-37 parte 2 y F-68: con la app en segundo plano, ¿quién recibe los trozos? La web si corre; el nativo si el teléfono la congeló
class TrozosDormidaTest {
    private var t = 1_000L
    private val hechos = mutableListOf<String>(); private val plazos = mutableListOf<Pair<Long, () -> Unit>>()
    private var viva: (() -> Unit)? = null; private var preguntas = 0
    private val d = TrozosDormida(pregunta = { v -> preguntas++; viva = v }, luego = { ms, f -> plazos.add(t + ms to f) }, atiende = { hechos.add(it.json) }, log = {}, now = { t })
    private val info = BgInbox.Info(BgInbox.Kind.NOTIFY_ONLY, "nx12345678", "m1", false, "image")
    private fun llega(j: String) = d.llega(TrozosDormida.Trozo("aa", j, info, true))
    private fun pasa(ms: Long) { t += ms; val l = plazos.filter { it.first <= t }; plazos.removeAll(l); l.forEach { it.second() } }

    @Test fun laAppContesta_esCosaSuya_yNoSePreguntaPorCadaTrozo() {
        llega("a"); llega("b"); assertEquals(1, preguntas)
        viva!!(); llega("c"); pasa(1600); llega("d")
        assertEquals(emptyList<String>(), hechos); assertEquals(1, preguntas)
        pasa(1000); llega("e"); assertEquals(2, preguntas)
    }
    @Test fun congelada_loQueEsperabaYLoQueSigue_enOrden() {
        llega("a"); llega("b"); assertEquals(emptyList<String>(), hechos)
        pasa(1500); llega("c")
        assertEquals(listOf("a", "b", "c"), hechos); assertEquals(1, preguntas)
    }
    @Test fun seDescongela_dejaDeAtender_ySiSeVuelveACongelar_seDaCuenta() {
        llega("a"); pasa(1500); viva!!(); llega("b")
        assertEquals(listOf("a"), hechos)
        pasa(2100); llega("c"); pasa(1500)
        assertEquals(listOf("a", "c"), hechos)
    }
    @Test fun elPlazoDeUnaPreguntaYaContestada_noLaDaPorCongelada() {
        llega("a"); pasa(1000); viva!!(); pasa(2100 - 1600 + 0); llega("b")
        assertEquals(emptyList<String>(), hechos)
    }
    // F-173: mensajes enteros con la app congelada
    private var sitio = true; private val e2 = mutableListOf<String>()
    private val en = com.nexo.ble.EnterosDormida(guarda = { if (sitio) e2.add("disco ${it.json}"); sitio }, confirma = { e2.add("ok ${it.json}") })
    private fun entero(j: String, de: String = "nx12345678", id: String = "m1") = TrozosDormida.Trozo("aa", j, BgInbox.Info(BgInbox.Kind.MESSAGE, de, id, false, "text"), true, true)
    @Test fun entero_alDiscoYLuegoConfirmado_yLaCopiaSoloSeConfirma() {
        en.llega(entero("x")); en.llega(entero("x"))
        assertEquals(listOf("disco x", "ok x", "ok x"), e2)
        assertEquals(true, en.tiene(entero("x"))); assertEquals(false, en.tiene(entero("x", id = "m2")))
    }
    @Test fun entero_reenviadoConOtraHoraYOtroNumero_esLaMismaCopia_yConOtroTextoOMarcaNo() {
        fun sobre(ts: Int, texto: String = "hola", q: Int = 0) = "{\"v\":1,\"type\":\"chat\",\"msgId\":\"m1\",\"to\":\"nx1\",\"ts\":$ts,\"seq\":$ts,\"q\":$q,\"payload\":{\"text\":\"$texto\",\"timestamp\":$ts}}"
        en.llega(entero(sobre(1))); en.llega(entero(sobre(2))); assertEquals(1, e2.count { it.startsWith("disco") }); assertEquals(2, e2.count { it.startsWith("ok") })
        en.llega(entero(sobre(3, texto = "otro"))); en.llega(entero(sobre(4, q = 1))); assertEquals(3, e2.count { it.startsWith("disco") })
    }
    @Test fun entero_recienContestadaYYaCongelada_noSeQuedaSinAtender() {
        llega("a"); viva!!(); pasa(500)
        d.llega(entero("z")); assertEquals(2, preguntas); pasa(1500)
        assertEquals(listOf("z"), hechos)
    }
    @Test fun entero_sinSitio_noSeConfirma_yLaCopiaSiguienteSiCuandoCabe() {
        sitio = false; en.llega(entero("x")); assertEquals(emptyList<String>(), e2)
        sitio = true; en.llega(entero("x")); assertEquals(listOf("disco x", "ok x"), e2)
    }
    @Test fun entero_delMismoIdPeroOtroContenidoUOtroContacto_seGuardaTambien() {
        en.llega(entero("x")); en.llega(entero("y")); en.llega(entero("x", de = "nx87654321"))
        assertEquals(listOf("disco x", "ok x", "disco y", "ok y", "disco x", "ok x"), e2)
    }
    // F-273: la web contesta que corre y no confirma: a los ENTERO_MS lo hace el nativo, sin esperar a la copia siguiente. Si la app confirmó, nada
    @Test fun entero_laAppContestaYNoConfirma_loConfirmaElNativo_ySiConfirmoNo() {
        val dejo = mutableListOf<String>(); val ya = mutableSetOf<String>()
        val x = TrozosDormida(pregunta = { v -> v() }, luego = { ms, f -> plazos.add(t + ms to f) }, atiende = { hechos.add(it.json) }, log = {}, now = { t }, deLaApp = { dejo.add(it.json) }, confirmado = { it.json in ya })
        x.llega(entero("mudo")); x.llega(entero("dicho")); ya.add("dicho"); pasa(TrozosDormida.ENTERO_MS - 1); assertEquals(emptyList<String>(), hechos)
        pasa(1); assertEquals(listOf("mudo"), hechos); assertEquals(listOf("dicho"), dejo); pasa(2000); assertEquals(listOf("mudo"), hechos)
    }
    @Test fun loQueEspera_tieneTope() {
        val g = "x".repeat(1_500_000); repeat(4) { llega(g) }; pasa(1500)
        assertEquals(2, hechos.size)
    }
}
