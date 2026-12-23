import com.nexo.ble.AtRestStore
import com.nexo.ble.BgInbox
import com.nexo.ble.NetChunkSpool
import com.nexo.ble.NetForApp
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// F-73 (22-12): lo recibido con la app dormida sigue en disco hasta que la app dice que lo guardó
class LoDadoTest {
    private fun tmp() = File.createTempFile("lodado", "").let { it.delete(); it.mkdirs(); it }
    private fun ev(i: Int) = "{\"id\":\"e$i\"}"

    @Test fun internetNoSeBorraAlDarlo() {
        val d = tmp(); val k = NetForApp(File(d, NetForApp.FILE))
        k.add(ev(1)); k.add(ev(2))
        assertEquals(listOf(ev(1), ev(2)), NetForApp.daFile(d).evs)
        // la app murió antes de guardarlo: se le vuelve a dar
        val t = NetForApp.daFile(d)
        assertEquals(listOf(ev(1), ev(2)), t.evs)
        k.add(ev(3)) // llega mientras la app guarda
        NetForApp.guardadoFile(d, t.red)
        assertEquals(listOf(ev(3)), k.da().evs, "solo se quita lo que se le dio")
        NetForApp.guardadoFile(d, t.red)
        assertEquals(listOf(ev(3)), k.da().evs, "una confirmación repetida no quita nada")
    }

    @Test fun dosRecogidasSeguidas() {
        val k = NetForApp(File(tmp(), NetForApp.FILE))
        k.add(ev(1)); val a = k.da().red
        k.add(ev(2)); val b = k.da().red
        k.guardado(a); assertEquals(listOf(ev(2)), k.da().evs)
        k.add(ev(3)); k.guardado(b); assertEquals(listOf(ev(3)), k.da().evs)
    }

    @Test fun elTopeCuentaComoQuitado() {
        val k = NetForApp(File(tmp(), NetForApp.FILE), maxCount = 3, maxChars = 1_000_000)
        for (i in 1..3) k.add(ev(i))
        val m = k.da().red
        k.add(ev(4)); k.add(ev(5)) // el tope saca e1 y e2
        k.guardado(m)
        assertEquals(listOf(ev(4), ev(5)), k.da().evs, "lo que llegó después no se quita")
    }

    @Test fun siNoSePuedeEscribirSeQueda() {
        val k = NetForApp(File(tmp(), NetForApp.FILE))
        k.add(ev(1)); val m = k.da().red; k.add(ev(2))
        val antes = AtRestStore.ioHook
        AtRestStore.ioHook = { p -> if (p.startsWith("sync:")) throw java.io.IOException("lleno") }
        try { k.guardado(m) } finally { AtRestStore.ioHook = antes }
        assertEquals(listOf(ev(1), ev(2)), k.da().evs)
        k.guardado(m); assertEquals(listOf(ev(2)), k.da().evs)
    }

    // La app se llevó un envío a medias y se congeló; el nativo guardó el resto y dio la ✓✓: al confirmar lo primero no se parte
    @Test fun loQueSeCompletoDespuesNoSeParte() {
        val b = BgInbox(File(tmp(), BgInbox.FILE)); val fr = "nxaaaaaaaa"
        fun t(i: Int) = "{\"v\":1,\"t\":\"f\",\"m\":\"m1\",\"i\":$i,\"n\":3,\"a\":\"x\",\"fr\":\"$fr\"}"
        b.add("AA", ev(1)); b.addTrozos("AA", fr, listOf(t(0), t(1)))
        val (_, m) = b.da()
        b.addTrozos("AA", fr, listOf(t(2)))
        b.guardado(m)
        val (l, m2) = b.da()
        assertEquals(listOf(t(0), t(1), t(2)), l.map { it.json }); assertTrue(l.all { it.entero })
        b.guardado(m); assertEquals(3, b.da().first.size, "la marca vieja, repetida, tampoco")
        b.guardado(m2); assertEquals(0, b.size())
    }

    @Test fun buzonDeBluetoothConDosDueños() {
        val f = File(tmp(), BgInbox.FILE); val servicio = BgInbox(f); val app = BgInbox(f)
        servicio.add("AA", ev(1))
        val (l, m) = app.da(); assertEquals(1, l.size)
        // el servicio sigue guardando desde otro hilo mientras la app confirma: nada se pisa
        val t = Thread { for (i in 2..60) assertTrue(servicio.add("AA", ev(i))) }.apply { start() }
        app.guardado(m); t.join()
        assertEquals((2..60).map { ev(it) }, app.da().first.map { it.json })
    }

    @Test fun trozosDeArchivo() {
        val d = tmp(); val s = NetChunkSpool(d)
        fun f(i: Int) = NetChunkSpool.frameOf("{\"t\":\"f\",\"m\":\"msg123abc\",\"i\":$i,\"n\":3,\"a\":\"x\",\"d\":\"AA\"}")!!
        s.add("nxaaaaaaaa", f(0), "EV0"); s.add("nxaaaaaaaa", f(1), "EV1")
        val (l, m) = s.da(); assertEquals(listOf("EV0", "EV1"), l)
        assertEquals(l, NetChunkSpool(d).da().first, "la app murió: siguen en disco")
        s.add("nxaaaaaaaa", f(2), "EV2")
        s.guardado(m)
        assertEquals(listOf("EV2"), s.da().first, "el que llegó después se queda")
        s.guardado(s.da().second)
        assertTrue(d.listFiles()!!.isEmpty())
    }

    // hallazgo de la lectura en frío: los primeros trozos los tiene la app (y se borran al confirmar); con los que llegan después este disco
    // no tiene el archivo entero: la ✓✓ la da la app
    @Test fun loQueSeLlevoLaAppNoCuentaParaLaEntrega() {
        val d = tmp(); val s = NetChunkSpool(d)
        fun f(i: Int) = NetChunkSpool.frameOf("{\"t\":\"f\",\"m\":\"msg123abc\",\"i\":$i,\"n\":3,\"a\":\"x\",\"d\":\"AA\"}")!!
        s.add("nxaaaaaaaa", f(0), "EV0"); s.listo("nxaaaaaaaa", f(0), "msg123abc")
        s.add("nxaaaaaaaa", f(1), "EV1")
        val m = s.da().second
        s.add("nxaaaaaaaa", f(2), "EV2")
        assertTrue(!s.listo("nxaaaaaaaa", f(2), ""), "sin ✓✓ nativa: 0 y 1 se van a borrar")
        s.guardado(m)
        assertTrue(!s.listo("nxaaaaaaaa", f(2), "msg123abc"))
    }

    // F-125: la app guardó todo menos un envío a medias: se quita lo demás, también si llega algo mientras tanto
    @Test fun seQuedaSoloLoQueEstaAMedias() {
        val d = tmp(); val k = NetForApp(File(d, NetForApp.FILE), maxCount = 4)
        for (i in 1..4) k.add(ev(i))
        assertTrue(k.lleno(ev(5)))
        val m = k.da().red; NetForApp.guardadoFile(d, m, setOf("e2"))
        assertEquals(listOf(ev(2)), k.da().evs); assertTrue(!k.lleno(ev(5)), "vuelve a recibir")
        k.add(ev(5)); k.guardado(m, setOf("e2"))
        assertEquals(listOf(ev(2), ev(5)), k.da().evs, "repetida no quita nada")
        val m2 = k.da().red; k.add(ev(6)); k.guardado(m2)
        assertEquals(listOf(ev(6)), k.da().evs, "completo: fuera; lo que llegó después se queda")
    }

    @Test fun trozosDeUnArchivoAMedias() {
        val d = tmp(); val s = NetChunkSpool(d)
        fun f(m: String, i: Int) = NetChunkSpool.frameOf("{\"t\":\"f\",\"m\":\"$m\",\"i\":$i,\"n\":2,\"a\":\"x\",\"d\":\"AA\"}")!!
        s.add("nxaaaaaaaa", f("medio1abc", 0), ev(1)); s.add("nxaaaaaaaa", f("entero1ab", 0), ev(2)); s.add("nxaaaaaaaa", f("entero1ab", 1), ev(3))
        s.guardado(s.da().second, setOf("e1"))
        assertEquals(listOf(ev(1)), NetChunkSpool(d).da().first)
        s.add("nxaaaaaaaa", f("medio1abc", 1), ev(4)); assertEquals(listOf(ev(1), ev(4)), s.da().first)
        s.guardado(s.da().second); assertTrue(d.listFiles()!!.isEmpty())
    }
}
