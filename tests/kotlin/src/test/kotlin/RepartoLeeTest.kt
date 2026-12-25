import com.nexo.ble.NetOutbox
import com.nexo.ble.RelayPolicy
import kotlin.test.*

// SEG-3 (07-12, revisión «APK release delay», punto 3): el gemelo nativo de net_publish.myReads/_readsChanged y net_cal.calListaNueva.
// Si un relé del par de una etiqueta se cae, quien lee deja de anunciarlo (> 30 s, con otro abierto) y lo dice a todos (el mismo conjunto
// ≥ 15 s); quien escribe, al recibir la lista nueva, vuelve a sacar ya lo aceptado y sin ✓✓ (irá a donde lee de verdad).
class RepartoLeeTest {
    private val all = listOf("wss://a", "wss://b", "wss://c", "wss://d")

    @Test fun sinLosCaidosMasDe30s() {
        val v = RelayPolicy.LeeVigia()
        assertEquals(all, v.reads(all, setOf("wss://a", "wss://b", "wss://c", "wss://d"), 0L), "todos abiertos")
        assertEquals(all, v.reads(all, setOf("wss://b", "wss://c", "wss://d"), 1_000L), "a recién caído: sigue (que no baile)")
        assertEquals(all, v.reads(all, setOf("wss://b", "wss://c", "wss://d"), 31_000L), "30 s justos: sigue")
        assertEquals(listOf("wss://b", "wss://c", "wss://d"), v.reads(all, setOf("wss://b", "wss://c", "wss://d"), 31_001L), "> 30 s: fuera")
        assertEquals(all, v.reads(all, setOf("wss://a", "wss://b", "wss://c", "wss://d"), 40_000L), "vuelve a abrir: dentro otra vez")
        assertEquals(all, v.reads(all, setOf("wss://b"), 41_000L), "se cae otra vez: cuenta de nuevo desde 0")
        assertEquals(all, v.reads(all, emptySet(), 200_000L), "sin ninguno abierto (sin internet): no cambia")
        assertEquals(all, v.reads(all, setOf("wss://x"), 300_000L), "todos los míos caídos: la lista entera (nunca vacía)")
    }

    @Test fun seAnunciaATodosConFreno() {
        val v = RelayPolicy.LeeVigia()
        assertFalse(v.changed("a,b", true, 0L), "la primera vez solo se apunta")
        assertFalse(v.changed("a,b", true, 5_000L), "igual: nada")
        assertFalse(v.changed("b", true, 10_000L), "cambió: aún no (candidato)")
        assertFalse(v.changed("b", true, 20_000L), "< 15 s: aún no")
        assertTrue(v.changed("b", true, 25_000L), "15 s igual: se dice a todos")
        assertFalse(v.changed("b", true, 30_000L), "una sola vez")
        assertFalse(v.changed("a,b", true, 35_000L), "bailó")
        assertFalse(v.changed("b", true, 40_000L), "volvió antes de firme: nada que decir")
        assertFalse(v.changed("a,b", false, 60_000L), "sin internet: nada")
        assertFalse(v.changed("", true, 70_000L), "vacío: nunca")
    }

    private fun item(id: String, nx: String) = NetOutbox.Item(id, nx, "{\"v\":1,\"type\":\"chat\",\"msgId\":\"$id\",\"payload\":{\"text\":\"e2:x\"}}", 1_000L, "")

    @Test fun listaNuevaSacaYaLoAceptadoSinAcuse() {
        val A = "nxaaaaaaaa"; val B = "nxbbbbbbbb"
        val o = NetOutbox()
        o.set(listOf(item("msg_1", A), item("msg_2", A), item("msg_3", B)), t = 1_000L)
        o.published("msg_1", "e1", 2_000L); o.accepted("e1", 2_100L)
        o.published("msg_3", "e3", 2_000L); o.accepted("e3", 2_100L)
        val t = 60_000L
        assertTrue(o.due(t).none { it.id == "msg_1" }, "aceptado: su siguiente vuelta es a los 15 min")
        assertEquals(1, o.leeNueva(A, t), "solo lo aceptado de A")
        val d = o.due(t).map { it.id }
        assertTrue("msg_1" in d, "sale ya (irá a su lista nueva)")
        assertTrue("msg_3" !in d, "lo de otro contacto, no")
        assertEquals(0, o.leeNueva(A, t), "ya estaba para salir: no cuenta dos veces")
        assertTrue(o.confirmed(A, "msg_1")); assertEquals(0, o.leeNueva(A, t + 1), "con ✓✓: fuera")
    }

    // F-143: un relé que va y viene no se anuncia; si alguien se queda sin donde escribirme, pronto; si no, cuando se asienta (5 min)
    @Test fun seAnunciaCuandoSeAsienta() {
        val pares = listOf(listOf("a", "b"), listOf("c", "d")); val u = { d: List<String>, l: List<String> -> RelayPolicy.urgeDecirlo(d, l, pares) }
        val v = RelayPolicy.LeeVigia(); assertFalse(v.changed("a,b,c,d", true, 0L, u)); var t = 0L; var n = 0
        repeat(240) { i -> t += 5_000L; if (v.changed(if (i / 12 % 2 == 0) "b,c,d" else "a,b,c,d", true, t, u)) n++ }
        assertEquals(0, n, "20 min yendo y viniendo"); assertFalse(v.changed("a,b,c,d", true, t + 5_000L, u)); t += 10_000L
        assertFalse(v.changed("b,c,d", true, t, u)); assertFalse(v.changed("b,c,d", true, t + 299_000L, u)); assertTrue(v.changed("b,c,d", true, t + 300_000L, u), "asentado")
        t += 400_000L; assertFalse(v.changed("c,d", true, t, u)); assertFalse(v.changed("c,d", true, t + 14_000L, u)); assertTrue(v.changed("c,d", true, t + 15_000L, u), "sin ninguno del par: ya")
    }
    @Test fun cuandoUrge() {
        val d = listOf("a", "b", "c", "d"); val no = emptyList<String>()
        assertFalse(RelayPolicy.urgeDecirlo(d, d + "e", listOf(no)), "solo uno más"); assertTrue(RelayPolicy.urgeDecirlo(listOf("a", "c", "d"), d, listOf(listOf("a", "b"))), "vuelve el que faltaba de su par")
        assertFalse(RelayPolicy.urgeDecirlo(d, listOf("b", "c", "d"), listOf(no, listOf("a", "b"))))
        assertTrue(RelayPolicy.urgeDecirlo(d, listOf("c", "d"), listOf(no)), "sin reparto y faltan dos"); assertFalse(RelayPolicy.urgeDecirlo(d, listOf("b", "d"), listOf(listOf("a", "b"))))
        assertTrue(RelayPolicy.urgeDecirlo(listOf("a", "c"), listOf("c"), listOf(listOf("a", "b"))), "de su par solo leía ese"); assertTrue(RelayPolicy.urgeDecirlo(d, listOf("x"), emptyList()), "ninguno de los dichos")
    }
}
