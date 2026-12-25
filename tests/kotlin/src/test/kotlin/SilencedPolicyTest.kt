import com.nexo.ble.SilencedPolicy
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// COLA 22 (22-11): «tu teléfono silencia a NEXO»: canales de avisos apagados o sin sonido y «No molestar»
class SilencedPolicyTest {
    @Test fun canalSanoNoDiceNada() {
        assertEquals("ok", SilencedPolicy.channelState(4, true, false, false))
        assertEquals("ok", SilencedPolicy.channelState(4, true, false, true))
        assertEquals("ok", SilencedPolicy.channelState(3, true, false, false), "mensajes con sonido sin ventana: llegan bien")
        assertEquals("ok", SilencedPolicy.channelState(-1, false, false, false), "canal que aún no existe")
    }
    @Test fun canalApagadoOSilenciado() {
        assertEquals("off", SilencedPolicy.channelState(0, true, false, false))
        assertEquals("off", SilencedPolicy.channelState(4, true, true, false), "el grupo del canal bloqueado")
        assertEquals("quiet", SilencedPolicy.channelState(2, true, false, false), "importancia baja: sin sonido")
        assertEquals("quiet", SilencedPolicy.channelState(4, false, false, false), "sin sonido elegido")
        assertEquals("quiet", SilencedPolicy.channelState(3, true, false, true), "llamadas sin ventana")
    }
    @Test fun noMolestar() {
        assertTrue(!SilencedPolicy.dndActive(1)); assertTrue(!SilencedPolicy.dndActive(0))
        assertTrue(SilencedPolicy.dndActive(2)); assertTrue(SilencedPolicy.dndActive(3)); assertTrue(SilencedPolicy.dndActive(4))
        assertEquals("total", SilencedPolicy.dndKind(3)); assertEquals("total", SilencedPolicy.dndKind(4))
        assertEquals("priority", SilencedPolicy.dndKind(2)); assertEquals("none", SilencedPolicy.dndKind(1))
        assertTrue(!SilencedPolicy.dndSilences(3, true), "canal que se salta el DND")
    }
    @Test fun listaDeProblemas() {
        assertEquals(emptyList(), SilencedPolicy.issues("ok", "ok", 1, false, false))
        assertEquals(listOf("msg_off", "call_quiet", "dnd_priority"), SilencedPolicy.issues("off", "quiet", 2, false, false))
        assertEquals(listOf("dnd_total"), SilencedPolicy.issues("ok", "ok", 4, false, false))
        assertEquals(emptyList(), SilencedPolicy.issues("ok", "ok", 3, true, true), "ambos canales saltan el DND")
        assertEquals(listOf("dnd_total"), SilencedPolicy.issues("ok", "ok", 3, true, false), "solo uno salta el DND: se avisa")
    }
    // 23-11 (COLA 23): lo que se apunta en el registro al publicar un aviso de mensaje
    @Test fun elRegistroDicePorQueNoSuena() {
        assertEquals("suena", SilencedPolicy.alertVerdict("ok", 1, false, 2, true))
        assertEquals("suena", SilencedPolicy.alertVerdict("ok", 1, false, 2, null))            // no se pudo saber si quedó publicado: no se inventa
        assertEquals("suena", SilencedPolicy.alertVerdict("ok", 2, true, 2, true))             // «No molestar», pero el canal se lo salta
        assertTrue(SilencedPolicy.alertVerdict("ok", 2, false, 2, true).contains("solo prioritarias"))
        assertTrue(SilencedPolicy.alertVerdict("ok", 3, false, 2, true).contains("«No molestar» total"))
        assertTrue(SilencedPolicy.alertVerdict("quiet", 1, false, 2, true).contains("sin sonido"))
        assertTrue(SilencedPolicy.alertVerdict("off", 1, false, 2, true).contains("apagado"))
        assertTrue(SilencedPolicy.alertVerdict("ok", 1, false, 0, true).contains("en silencio"))
        assertTrue(SilencedPolicy.alertVerdict("ok", 1, false, 1, true).contains("en vibración"))
        assertTrue(SilencedPolicy.alertVerdict("ok", 1, false, 2, false).contains("no lo dejó publicado"))
        val varios = SilencedPolicy.alertVerdict("quiet", 3, false, 0, true)
        assertTrue(varios.startsWith("NO suena: ") && varios.contains("sin sonido") && varios.contains("total") && varios.contains("en silencio"))
    }

    // F-170: Android tarda en publicarlo: se mira 1 s después, no en el mismo instante; si ya se quitó por leerlo, no se culpa al sistema
    @Test fun elAvisoSeCompruebaUnSegundoDespues() {
        val cola = ArrayList<Pair<Long, () -> Unit>>(); var publicado = false; var sigue = true; val dicho = ArrayList<Boolean?>()
        fun mira() = SilencedPolicy.quedo({ ms, f -> cola.add(Pair(ms, f)) }, { publicado }, { sigue }, { dicho.add(it) })
        mira(); assertTrue(dicho.isEmpty(), "aún no"); assertEquals(1000L, cola[0].first); publicado = true; cola[0].second(); assertEquals(listOf<Boolean?>(true), dicho)
        publicado = false; mira(); cola[1].second(); assertEquals(false, dicho.last(), "de verdad no quedó"); sigue = false; mira(); cola[2].second(); assertEquals(null, dicho.last(), "se leyó antes")
    }
}
