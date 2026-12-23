import com.nexo.ble.UnreadBook
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

// Cuentas de las notificaciones de mensajes (MsgNotifier)
class UnreadBookTest {
    @Test fun cuentaPorChatSinRepetidos() {
        val b = UnreadBook()
        assertTrue(b.add("NXAAAAAAAA", "Ana", "m1", "hola"))
        assertTrue(b.add("nxaaaaaaaa", "Ana", "m2", "¿qué tal?"))
        assertFalse(b.add("nxaaaaaaaa", "Ana", "m1", "hola"), "el mismo mensaje avisado por la app y por segundo plano cuenta una vez")
        assertTrue(b.add("nxbbbbbbbb", "Beto", "m1", ""))
        assertEquals(2, b.get("nxaaaaaaaa")!!.count)
        assertEquals("¿qué tal?", b.get("nxaaaaaaaa")!!.last)
        assertEquals(3, b.total())
    }

    @Test fun laAppMandaAlSincronizar() {
        val b = UnreadBook()
        b.add("nxaaaaaaaa", "Ana", "m1", ""); b.add("nxaaaaaaaa", "Ana", "m2", ""); b.add("nxbbbbbbbb", "Beto", "m9", "")
        val (remove, update) = b.sync(mapOf("nxaaaaaaaa" to 5))
        assertEquals(listOf("nxbbbbbbbb"), remove)
        assertEquals(listOf("nxaaaaaaaa"), update)
        assertEquals(5, b.get("nxaaaaaaaa")!!.count)
        assertNull(b.get("nxbbbbbbbb"))
        assertFalse(b.add("nxaaaaaaaa", "Ana", "m2", ""), "lo ya contado no vuelve a contar tras sincronizar")
        assertTrue(b.add("nxaaaaaaaa", "Ana", "m3", ""))
        assertEquals(6, b.get("nxaaaaaaaa")!!.count)
        val (r2, u2) = b.sync(mapOf("nxaaaaaaaa" to 6))
        assertTrue(r2.isEmpty()); assertEquals(listOf("nxaaaaaaaa"), u2)
    }

    @Test fun abrirElChatLoQuita() {
        val b = UnreadBook()
        b.add("nxaaaaaaaa", "Ana", "m1", "")
        assertTrue(b.clear("NXAAAAAAAA"))
        assertNull(b.get("nxaaaaaaaa"))
        assertEquals(0, b.total())
        assertFalse(b.clear("nxaaaaaaaa"))
    }

    // Ronda 2760: el nativo avisa en segundo plano con quien lo manda; la app, en el grupo: un solo aviso
    @Test fun pasaDeChatSinRepetir() {
        val b = UnreadBook()
        b.add("nxaaaaaaaa", "Ana", "g1", ""); b.add("nxaaaaaaaa", "Ana", "m2", "")
        assertTrue(b.hasMsg("g1")); assertFalse(b.hasMsg("zz"))
        // SEG-M5b: otro contacto con el mismo id: su aviso no cuenta como el mío ni me lo quita
        val s = UnreadBook(); assertTrue(s.add("nxaaaa0001", "C", "x1", "tapa")); assertFalse(s.esDe("x1", "nxbbbb0002")); assertTrue(s.esDe("x1", "nxaaaa0001")); assertTrue(s.esDe("x1", "")) // por Jump, sin remitente
        assertTrue(s.takeFromOthers("nxbbbb0002", "x1").isEmpty()); assertTrue(s.add("nxbbbb0002", "B", "x1", "")); assertEquals(1, s.get("nxaaaa0001")!!.count)
        assertEquals(listOf("nxaaaaaaaa"), b.takeFromOthers("grabcdefgh", "g1"))
        assertTrue(b.add("grabcdefgh", "Familia", "g1", "Ana: hola"))
        assertEquals(1, b.get("nxaaaaaaaa")!!.count, "en el chat de Ana queda solo m2")
        assertEquals(1, b.get("grabcdefgh")!!.count)
        assertTrue(b.takeFromOthers("grabcdefgh", "g1").isEmpty(), "ya está en el grupo")
        b.add("nxbbbbbbbb", "Beto", "g2", "")
        assertEquals(listOf("nxbbbbbbbb"), b.takeFromOthers("grabcdefgh", "g2"))
        assertNull(b.get("nxbbbbbbbb"), "sin nada más: fuera (se quita su aviso)")
    }

    @Test fun laAppCambiaElTextoSinContar() {
        val b = UnreadBook()
        assertTrue(b.add("grabcdefgh", "Familia", "f1", "Ana: Mensaje nuevo"))
        assertFalse(b.add("grabcdefgh", "Familia", "f1", "Ana: 📷 Foto"), "mismo mensaje: no cuenta otra vez")
        assertTrue(b.refreshText("grabcdefgh", "f1", "Ana: 📷 Foto"))
        assertEquals("Ana: 📷 Foto", b.get("grabcdefgh")!!.last)
        assertEquals(1, b.get("grabcdefgh")!!.count)
        assertFalse(b.refreshText("grabcdefgh", "f1", "Ana: 📷 Foto"), "sin cambio: no se vuelve a publicar")
        assertFalse(b.refreshText("grabcdefgh", "f1", ""))
        assertFalse(b.refreshText("nxaaaaaaaa", "f1", "otro"), "otro chat: no")
    }

    // 03-12 (dueño): el aviso deja leer los mensajes que llegan (hasta 10), no solo el primero
    @Test fun guardaLosUltimosDiezTextos() {
        val b = UnreadBook()
        for (i in 1..12) b.add("nxaaaaaaaa", "Ana", "m$i", "texto $i")
        val l = b.get("nxaaaaaaaa")!!.lines().map { it.second }
        assertEquals((3..12).map { "texto $it" }, l, "los 10 últimos, en orden")
        assertEquals(12, b.get("nxaaaaaaaa")!!.count, "la cuenta sigue siendo de todos")
        b.sync(mapOf("nxaaaaaaaa" to 4))
        assertEquals((9..12).map { "texto $it" }, b.get("nxaaaaaaaa")!!.lines().map { it.second }, "la app leyó los viejos: quedan los 4 sin leer")
        b.add("grabcdefgh", "Familia", "f1", "Ana: Mensaje nuevo"); b.add("grabcdefgh", "Familia", "f2", "Beto: hola")
        b.refreshText("grabcdefgh", "f1", "Ana: 📷 Foto")
        assertEquals(listOf("Ana: 📷 Foto", "Beto: hola"), b.get("grabcdefgh")!!.lines().map { it.second })
        assertEquals("Beto: hola", b.get("grabcdefgh")!!.last, "el último sigue siendo el último")
    }

    // 06-12 (diag. dueño 05-12 19:05): un sobre que la app descifra y resulta de control (el «mándame el estado» del grupo de builds
    // ≤ 3224) se quita del aviso: no cuenta como no leído; si era el único, el chat sale del libro (se quita el aviso)
    @Test fun dropQuitaElSobreDeControl() {
        val b = UnreadBook()
        b.add("grabcdefgh", "Familia", "ctl1", "Ana: Mensaje nuevo")
        assertEquals("grabcdefgh", b.drop("ctl1"))
        assertNull(b.get("grabcdefgh"), "solo era el de control: sin aviso")
        assertNull(b.drop("ctl1"), "dos veces: nada")
        assertFalse(b.hasMsg("ctl1"))
        b.add("grabcdefgh", "Familia", "m1", "Ana: hola"); b.add("grabcdefgh", "Familia", "ctl2", "Ana: Mensaje nuevo")
        assertEquals("grabcdefgh", b.drop("ctl2"))
        assertEquals(1, b.get("grabcdefgh")!!.count, "contraprueba: el mensaje de verdad sigue contando")
        assertEquals("Ana: hola", b.get("grabcdefgh")!!.last)
        assertEquals(listOf("Ana: hola"), b.get("grabcdefgh")!!.lines().map { it.second })
        assertNull(b.drop("nunca"), "msgId desconocido: nada")
        assertFalse(b.add("grabcdefgh", "Familia", "ctl2", "x"), "lo quitado no vuelve a avisar en el mismo chat")
    }

    @Test fun losRecordadosTienenLimite() {
        val b = UnreadBook(maxSeen = 10)
        for (i in 0 until 20) b.add("nxaaaaaaaa", "Ana", "m$i", "")
        assertTrue(b.add("nxaaaaaaaa", "Ana", "m0", ""), "el más antiguo se olvidó (memoria acotada)")
    }

    /** D-8: al ocultar un chat (o bloquear la app) sus textos ya avisados no vuelven a salir en el siguiente aviso; los demás, igual. */
    @Test fun alOcultarSeBorranSusTextos() {
        val b = com.nexo.ble.UnreadBook(); b.add("nxa", "Ana", "m1", "privado"); b.add("nxb", "Beto", "m2", "hola")
        b.ocultar { it == "nxa" }
        assertEquals("", b.get("nxa")!!.last); assertEquals(listOf(""), b.get("nxa")!!.lines().map { it.second }); assertEquals(1, b.get("nxa")!!.count)
        assertEquals("hola", b.get("nxb")!!.last)
    }

    // D-8b: el texto de un mensaje en trozos solo entra en un aviso que ya está puesto en ese chat
    @Test fun avisadoEnSoloSuChatYSinLeer() {
        val b = UnreadBook()
        assertFalse(b.avisadoEn("grabcdefgh", "m1"))
        b.add("grABCDEFGH", "Familia", "m1", "Ana: Mensaje nuevo")
        assertTrue(b.avisadoEn("grabcdefgh", "m1")); assertFalse(b.avisadoEn("nxaaaaaaaa", "m1"))
        assertTrue(b.refreshText("grabcdefgh", "m1", "Ana: hola")); assertEquals("Ana: hola", b.get("grabcdefgh")!!.last); assertEquals(1, b.total())
        b.clear("grabcdefgh"); assertFalse(b.avisadoEn("grabcdefgh", "m1"), "ya leído")
    }
}
