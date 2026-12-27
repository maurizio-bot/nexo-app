import com.nexo.ble.PrioridadBt
import com.nexo.ble.PrioridadBt.Modo.ALTA
import com.nexo.ble.PrioridadBt.Modo.NORMAL
import com.nexo.ble.PrioridadesBt
import java.io.File
import kotlin.test.*

/**
 * F-210: cada enlace Bluetooth pedía velocidad ALTA al conectar y se quedaba así para siempre (PluginGatt, SinAppLinks). ALTA solo al
 * abrir, con un archivo, una ráfaga o una llamada por ese enlace; NORMAL al quedar quieto; sin repetir peticiones.
 */
class PrioridadBtTest {
    private class Gatt { init { vivos.add(this) } }
    private companion object { val vivos = java.util.Collections.synchronizedList(mutableListOf<Any>()) } // la tabla los guarda sin sujetarlos: aquí no se pierden
    /** Un teléfono de mentira: reloj, avisos y lo que Android recibe. */
    private class Tel(var acepta: Boolean = true) {
        var t = 1_000_000L
        val pedidos = mutableListOf<PrioridadBt.Modo>()
        var maxEnEspera = 0
        private val cola = mutableListOf<Pair<Long, () -> Unit>>()
        val p = PrioridadesBt<Gatt>({ _, m -> pedidos.add(m); acepta }, { ms, f -> cola.add(t + ms to f); maxEnEspera = maxOf(maxEnEspera, cola.size) }, { t })
        fun pasa(ms: Long) {
            val fin = t + ms
            while (true) { val x = cola.filter { it.first <= fin }.minByOrNull { it.first } ?: break; cola.remove(x); t = maxOf(t, x.first); x.second() }
            t = fin
        }
        fun enEspera() = cola.size
        /** Enlace abierto, listo a los 2 s y ya quieto. */
        fun quieto(g: Gatt, mac: String = "aa") { p.conectado(mac, g); pasa(2000); p.listo(mac, g); pasa(30_000) }
    }

    @Test fun altaAlAbrirYNormalAlQuedarQuieto() {
        val tel = Tel(); val g = Gatt()
        tel.p.conectado("aa", g)
        assertEquals(listOf(ALTA), tel.pedidos, "abrir va a toda velocidad, desde el primer momento")
        tel.pasa(3000); tel.p.listo("aa", g)
        tel.pasa(7000); assertEquals(ALTA, tel.p.modo("aa"), "aún se identifica")
        tel.pasa(1500); assertEquals(NORMAL, tel.p.modo("aa"))
        tel.pasa(24 * 3_600_000L)
        assertEquals(listOf(ALTA, NORMAL), tel.pedidos, "en un día quieto no se pide nada más")
        assertEquals(0, tel.enEspera(), "y no queda ningún aviso despertando el teléfono")
    }

    @Test fun aunqueNuncaQuedeListoBaja() {
        val tel = Tel(); val g = Gatt()
        tel.p.conectado("aa", g); tel.pasa(60_000)
        assertEquals(listOf(ALTA, NORMAL), tel.pedidos)
    }

    @Test fun textoSueltoNoSube() {
        val tel = Tel(); val g = Gatt(); tel.quieto(g); tel.pedidos.clear()
        repeat(20) { // un texto de 2,2 KB, su acuse y una prueba de vida cada 10 s
            tel.p.trafico("aa", g, 0, false, enCola = 2200)
            repeat(5) { tel.p.trafico("aa", g, 440, false) }
            tel.pasa(300); tel.p.trafico("aa", g, 500, false); tel.p.trafico("aa", g, 300, false)
            tel.pasa(9700)
        }
        assertEquals(emptyList(), tel.pedidos)
    }

    @Test fun archivoSubeEnSuPrimerTrozoYBajaAlAcabar() {
        val tel = Tel(); val g = Gatt(); tel.quieto(g); tel.pedidos.clear()
        tel.p.trafico("aa", g, 20, true)
        assertEquals(listOf(ALTA), tel.pedidos, "sin esperar a juntar bytes: el archivo no arranca despacio")
        repeat(200) { tel.pasa(100); tel.p.trafico("aa", g, 500, true) }
        tel.pasa(5000); tel.p.trafico("aa", g, 500, true) // una ventana perdida: 5 s callado y sigue
        assertEquals(listOf(ALTA), tel.pedidos, "ni una petición de más durante el archivo")
        tel.pasa(PrioridadBt.QUIETO_MS + 500)
        assertEquals(listOf(ALTA, NORMAL), tel.pedidos)
        assertTrue(tel.maxEnEspera <= 1, "un solo aviso en espera: ${tel.maxEnEspera}")
        tel.p.trafico("aa", g, 500, true)
        assertEquals(listOf(ALTA, NORMAL, ALTA), tel.pedidos, "otro archivo: arriba otra vez al momento")
    }

    @Test fun llamadaLargaPorBluetoothSigueEnAlta() {
        val tel = Tel(); val g = Gatt(); tel.quieto(g); tel.pedidos.clear()
        repeat(25 * 600) { tel.pasa(40); tel.p.trafico("aa", g, 190, true) } // 10 min de voz
        assertEquals(listOf(ALTA), tel.pedidos)
        tel.pasa(10_000); assertEquals(NORMAL, tel.p.modo("aa"))
    }

    @Test fun rafagaSubePorColaOPorLoQueLlega() {
        val a = Tel(); val g = Gatt(); a.quieto(g); a.pedidos.clear()
        a.p.trafico("aa", g, 0, false, enCola = PrioridadBt.RAFAGA)
        assertEquals(listOf(ALTA), a.pedidos, "mucho esperando para salir")
        val b = Tel(); val h = Gatt(); b.quieto(h); b.pedidos.clear()
        repeat(20) { b.pasa(50); b.p.trafico("aa", h, 500, false) }
        assertEquals(listOf(ALTA), b.pedidos, "mucho llegando")
        repeat(100) { b.pasa(200); b.p.trafico("aa", h, 180, false) } // la ráfaga sigue por un enlace lento (900 B/s)
        assertEquals(listOf(ALTA), b.pedidos)
        b.pasa(15_000); assertEquals(NORMAL, b.p.modo("aa"))
    }

    @Test fun loSueltoYaEnAltaNoLaAlarga() {
        val tel = Tel(); val g = Gatt(); tel.quieto(g); tel.p.trafico("aa", g, 500, true); tel.pasa(2000)
        repeat(4) { tel.pasa(3000); tel.p.trafico("aa", g, 300, false) } // acuses y pruebas de vida
        assertEquals(NORMAL, tel.p.modo("aa"))
    }

    @Test fun siAndroidDiceQueNoNoSeMachaca() {
        val tel = Tel(acepta = false); val g = Gatt()
        tel.p.conectado("aa", g); repeat(100) { tel.pasa(40); tel.p.trafico("aa", g, 500, true) } // 4 s
        assertEquals(1, tel.pedidos.size, "un no: se espera antes de repetir")
        tel.pasa(2000); tel.p.trafico("aa", g, 500, true); assertEquals(2, tel.pedidos.size, "y se repite si aún hace falta")
        tel.acepta = true; tel.pasa(6000); tel.p.trafico("aa", g, 500, true); assertEquals(ALTA, tel.p.modo("aa"))
        tel.acepta = false; tel.pedidos.clear(); tel.pasa(600_000)
        assertEquals(PrioridadBt.FALLOS, tel.pedidos.size, "volver a normal: unas veces y se deja")
        assertEquals(0, tel.enEspera()); assertEquals(ALTA, tel.p.modo("aa"))
    }

    @Test fun siAndroidRevientaTodoSigue() {
        val p = PrioridadesBt<Gatt>({ _, _ -> throw SecurityException("sin permiso") }, { _, _ -> }, { 5L }); val g = Gatt()
        p.conectado("aa", g); p.listo("aa", g); p.trafico("aa", g, 500, true)
        assertEquals(NORMAL, p.modo("aa"))
    }

    @Test fun soloElEnlaceQueLoNecesitaYSoloSiLoAbrimosNosotros() {
        val tel = Tel(); val g = Gatt(); val h = Gatt(); tel.quieto(g, "aa"); tel.quieto(h, "bb"); tel.pedidos.clear()
        tel.p.trafico("aa", g, 500, true)
        assertEquals(ALTA, tel.p.modo("aa")); assertEquals(NORMAL, tel.p.modo("bb"))
        tel.p.trafico("cc", null, 500, true); tel.p.trafico("bb", g, 500, true) // sin enlace nuestro, o de uno que ya no es ese
        assertEquals(1, tel.pedidos.size)
        tel.p.conectado("aa", h); assertEquals(2, tel.pedidos.size, "enlace nuevo a la misma dirección: empieza de cero")
        repeat(200) { tel.p.conectado("m$it", g) }; assertTrue(tel.p.cuantos() <= PrioridadesBt.MAX)
    }

    @Test fun queEsGrande() {
        fun si(s: String) = assertTrue(PrioridadBt.esGrande(s) && PrioridadBt.esGrande(s.toByteArray()), s)
        fun no(s: String) = assertFalse(PrioridadBt.esGrande(s) || PrioridadBt.esGrande(s.toByteArray()), s)
        si("{\"type\":\"vf\",\"c\":\"abc\",\"s\":1,\"d\":\"xx\"}"); si("{\"v\":1,\"t\":\"f\",\"m\":\"m1\",\"i\":0,\"n\":90}")
        no("{\"v\":1,\"t\":\"c\",\"m\":\"m1\",\"i\":0}"); no("{\"v\":1,\"type\":\"chat\",\"payload\":{\"text\":\"\\\"t\\\":\\\"f\\\"\"}}")
        no("{\"v\":1,\"type\":\"lp\",\"id\":\"1\"}"); no("{\"type\":\"vfx\"}".replace("vfx", "v")); no("Zm9vYmFyZm9vYmFy"); no("")
    }

    // El cableado (PluginGatt y SinAppLinks son Android: aquí solo se lee): nadie más que PrioridadBtHome le pide velocidad a Android
    private val dir = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble")
    private fun src(f: String) = File(dir, f).readText()
    @Test fun cableado() {
        val quien = dir.listFiles()!!.filter { it.name.endsWith(".kt") && it.readText().contains(".requestConnectionPriority(") }.map { it.name }
        assertEquals(listOf("PrioridadBtHome.kt"), quien)
        for (f in listOf("PluginGatt.kt", "SinAppLinks.kt")) for (x in listOf("PrioridadBtHome.conectado(", "PrioridadBtHome.listo(")) assertTrue(src(f).contains(x), "$f: $x")
        val g = src("PluginGatt.kt"); assertTrue(g.indexOf("PrioridadBtHome.conectado(") < g.indexOf("gatt.discoverServices()"), "ALTA antes de buscar servicios")
        for (f in listOf("PluginBleSend.kt", "PluginRx.kt", "SinAppLinks.kt")) assertTrue(src(f).contains("PrioridadBtHome.trafico("), f)
    }
}
