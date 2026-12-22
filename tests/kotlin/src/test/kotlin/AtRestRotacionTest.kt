import com.nexo.ble.*
import java.io.File
import java.nio.file.Files
import java.util.concurrent.atomic.AtomicBoolean
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.test.*

/**
 * V-2b (dueño 22-12: no perder datos): cambio de la clave de datos en reposo. El teléfono de prueba guarda en «disco» lo que guarda el de
 * verdad (carpeta, preferencias, Keystore) y muere en CADA operación que deja huella; al reabrir todo se lee y el cambio termina.
 */
class AtRestRotacionTest {
    private class Corte : Error("corte")
    private val dirs = mutableListOf<File>()
    @AfterTest fun limpiar() { AtRestStore.ioHook = null; dirs.forEach { it.deleteRecursively() } }

    /** Lo que sobrevive a un corte. */
    private inner class Disco { val dir: File = Files.createTempDirectory("nexo-rot").toFile().also { dirs.add(it) }
        val prefs = java.util.concurrent.ConcurrentHashMap<String, String>(); val chip = java.util.concurrent.ConcurrentHashMap<String, SecretKey>(); val libro = AtRestStore.MemBook() }
    private fun aes(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val B = "nexo_at_rest_wrap_v1"

    /** El proceso de la app: muere en la operación número [corte] (desde ahí, nada más llega al disco). */
    private inner class App(val d: Disco, val corte: Int = -1) {
        var n = 0; var muerto = false
        fun tic() { if (corte < 0) return; if (muerto || ++n == corte) { muerto = true; throw Corte() } }
        val chip = object : AtRestCaja.Chip {
            override fun hay(alias: String) = d.chip.containsKey(alias)
            override fun crear(alias: String) { tic(); d.chip[alias] = aes(); tic() }
            override fun envolver(alias: String, dek: ByteArray): String { val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, d.chip[alias]!!)
                return java.util.Base64.getEncoder().encodeToString(c.iv + c.doFinal(dek)) }
            override fun abrir(alias: String, blob: String): ByteArray { val b = java.util.Base64.getDecoder().decode(blob); val c = Cipher.getInstance("AES/GCM/NoPadding")
                c.init(Cipher.DECRYPT_MODE, d.chip[alias] ?: throw java.io.IOException("sin llave"), GCMParameterSpec(128, b, 0, 12)); return c.doFinal(b, 12, b.size - 12) }
            override fun borrar(alias: String) { tic(); d.chip.remove(alias); tic() }
        }
        val prefs = object : AtRestCaja.Prefs {
            override fun leer(k: String) = d.prefs[k]
            override fun guardar(cambios: Map<String, String?>) { tic(); cambios.forEach { (k, v) -> if (v == null) d.prefs.remove(k) else d.prefs[k] = v }; tic() }
        }
        val caja = AtRestCaja(prefs, chip, d.dir, B)
        @Volatile var llaves: Llavero? = null
        fun abrir() { llaves = caja.llavero(chip.abrir(d.prefs["wrap"] ?: B, d.prefs["dek"]!!)) }
        @Volatile var alPedir: () -> Unit = {}
        val st = AtRestStore.forApp(d.dir, d.libro, { true }) { val k = llaves; alPedir(); k }
        val rot = AtRestRotacion(st, { caja }, { abrir() }).also { it.pausa = {} }
        init {
            if (d.prefs["dek"] == null) { d.chip[B] = aes(); d.prefs["dek"] = chip.envolver(B, aes().encoded) } // de antes de V-2b: sin número ni fecha
            abrir(); if (corte >= 0) { AtRestStore.ioHook = { tic() }; st.trace = { tic() } }
        }
    }
    private val AHORA = 1_797_900_000_000L
    private val DATOS = mapOf("nexo_identity.json" to "yo", "nexo_ratchet_a.json" to "cadena", "nexo_vault_contacts.json" to "Beto", "nexo_groups.json" to "Familia", "nexo_att_1.bin" to "x".repeat(70_000))
    private fun lleno(): Disco { val d = Disco(); val a = App(d); DATOS.forEach { (k, v) -> a.st.write(k, v) }; a.st.write("nexo_borrado.json", "b"); a.st.delete("nexo_borrado.json")
        repeat(3) { a.st.migrate() }; assertTrue(d.libro.v3(), "la bóveda de prueba queda en v3"); return d }
    private fun kidDe(f: File) = f.readBytes()[4].toInt() and 0x7f
    private fun todoBien(d: Disco, datos: Map<String, String> = DATOS, cuando: String = "") { val a = App(d); datos.forEach { (k, v) -> assertEquals(v, a.st.read(k), "$cuando: $k") }; assertNull(a.st.read("nexo_borrado.json"), cuando) }
    private fun cambiada(d: Disco, cuando: String = "") {
        assertEquals("2", d.prefs["kid"], cuando); assertNull(d.prefs["dek_n"], cuando); assertNull(d.prefs["wrap_v"], cuando)
        d.dir.listFiles()!!.filter { it.isFile && AtRestStore.isEncrypted(it.readBytes()) }.forEach { assertEquals(2, kidDe(it), "$cuando: ${it.name}") }
        assertFalse(d.chip.containsKey(B), "$cuando: la llave de la clave vieja sigue"); assertEquals(1, d.chip.size, "$cuando: llaves sueltas ${d.chip.keys}")
    }

    @Test fun cambiaTodoYQuitaLaVieja() {
        val d = lleno(); val a = App(d); val r = a.rot.rotar(AHORA)
        assertTrue(r.startsWith("clave: cambiada"), r); cambiada(d); todoBien(d)
        a.st.write("nexo_groups.json", "otra"); assertEquals("otra", App(d).st.read("nexo_groups.json"))
        assertEquals("clave: vigente", App(d).rot.rotar(AHORA + 86400_000L)); assertTrue(App(d).rot.rotar(AHORA + AtRestCaja.ANIO).startsWith("clave: cambiada")); assertEquals("3", d.prefs["kid"])
        assertEquals("yo", App(d).st.read("nexo_identity.json"))
    }

    /** Un corte en cada operación que deja huella: al reabrir se lee todo; se puede escribir; y el cambio se termina. */
    @Test fun corteEnCadaPaso() {
        var corte = 1; var murio = 0
        while (true) {
            val d = lleno(); val a = App(d, corte); a.rot.rotar(AHORA); AtRestStore.ioHook = null
            if (!a.muerto) { cambiada(d); break }
            murio++; todoBien(d, cuando = "corte $corte")
            val b = App(d); b.st.write("nexo_groups.json", "tras $corte")
            val r = b.rot.rotar(AHORA + 1); assertTrue(r.startsWith("clave: cambiada") || r == "clave: vigente", "corte $corte: $r")
            // cortado justo antes de borrar la llave vieja: al siguiente arranque
            App(d).rot.rotar(AHORA + 2)
            d.chip.keys.filter { it != d.prefs["wrap"] && it != B }.forEach { d.chip.remove(it) } // la llave nueva que no llegó a usarse no abre nada
            cambiada(d, "corte $corte"); todoBien(d, DATOS + ("nexo_groups.json" to "tras $corte"), "corte $corte, terminado")
            corte++
        }
        assertTrue(murio > 30, "pasos con corte: $murio")
    }

    /** Dos cortes seguidos en sitios distintos. */
    @Test fun dosCortes() {
        for (c1 in 3..60 step 7) for (c2 in 1..40 step 6) { val d = lleno(); App(d, c1).rot.rotar(AHORA); AtRestStore.ioHook = null; App(d, c2).rot.rotar(AHORA); AtRestStore.ioHook = null
            todoBien(d, cuando = "$c1+$c2"); App(d).rot.rotar(AHORA); App(d).rot.rotar(AHORA); todoBien(d, cuando = "$c1+$c2 fin"); assertEquals("2", d.prefs["kid"]) }
    }

    @Test fun conUnoQueNoAbreNoEmpieza() {
        val d = lleno(); val f = File(d.dir, "nexo_groups.json"); val b = f.readBytes(); b[b.size - 1] = (b[b.size - 1] + 1).toByte(); f.writeBytes(b)
        val r = App(d).rot.rotar(AHORA); assertTrue(r.startsWith("clave: aún no"), r); assertNull(d.prefs["dek_n"]); assertTrue(d.chip.containsKey(B))
        assertEquals("yo", App(d).st.read("nexo_identity.json"))
    }

    @Test fun siUnoSeEstropeaAMitadQuedanLasDos() {
        val d = lleno(); val a = App(d); val f = File(d.dir, "nexo_att_1.bin")
        a.rot.paso = { if (it == "preparada") { val b = f.readBytes(); b[b.size - 1] = (b[b.size - 1] + 1).toByte(); f.writeBytes(b) } }
        val r = a.rot.rotar(AHORA); assertTrue(r.startsWith("clave: a medias"), r)
        assertNotNull(d.prefs["dek_n"]); assertTrue(d.chip.containsKey(B)); assertEquals("yo", App(d).st.read("nexo_identity.json"))
        // y uno ya pasado que se estropea antes de quitar la vieja
        val d2 = lleno(); val a2 = App(d2); a2.rot.paso = { if (it == "manifiesto") { val g = File(d2.dir, "nexo_groups.json"); val b = g.readBytes(); b[b.size - 1] = (b[b.size - 1] + 1).toByte(); g.writeBytes(b) } }
        val r2 = a2.rot.rotar(AHORA); assertTrue(r2.startsWith("clave: a medias"), r2); assertNotNull(d2.prefs["dek_n"]); assertTrue(d2.chip.containsKey(B))
    }

    @Test fun sinEspacioQuedanLasDosYSigueDespues() {
        val d = lleno(); val a = App(d); a.st.libre = { 1000L }; assertTrue(a.rot.rotar(AHORA).startsWith("clave: a medias")); todoBien(d)
        assertTrue(App(d).rot.rotar(AHORA).startsWith("clave: cambiada")); cambiada(d); todoBien(d)
    }

    /** La app escribe, lee y borra sin parar mientras se cambia la clave: nada se pierde ni da «dañado», y nada queda con la vieja. */
    @Test fun escribiendoALaVez() {
        repeat(8) { v ->
            val d = lleno(); val a = App(d); val fin = AtomicBoolean(); val malos = java.util.Collections.synchronizedList(ArrayList<String>()); val ult = java.util.concurrent.ConcurrentHashMap<String, String>()
            a.st.onDamaged = { malos.add("dañado $it") }
            val hs = (0 until 3).map { h -> Thread { var i = 0; while (!fin.get()) { i++; val k = "nexo_vault_h$h.json"; try { a.st.write(k, "$h-$i"); ult[k] = "$h-$i"
                if (a.st.read(k) != "$h-$i") malos.add("leído otro"); if (i % 7 == 0) { a.st.write("nexo_pend_$h.json", "p"); a.st.delete("nexo_pend_$h.json") }
                if (a.st.read("nexo_identity.json") != "yo") malos.add("identidad") } catch (e: Throwable) { malos.add("$k $i ${e.message}") } } } }
            hs.forEach { it.start() }
            var r = a.rot.rotar(AHORA); if (r.startsWith("clave: a medias") || r.startsWith("clave: aún no")) r = a.rot.rotar(AHORA)
            fin.set(true); hs.forEach { it.join() }
            assertEquals(emptyList<String>(), malos.take(3), "vuelta $v"); assertTrue(r.startsWith("clave: cambiada"), r)
            cambiada(d, "vuelta $v"); todoBien(d, DATOS + ult, "vuelta $v")
        }
    }

    /** Quien escribe pidió la clave antes del cambio y sigue después: lo suyo no puede quedar con la vieja, que ya no existe. */
    @Test fun escrituraEmpezadaAntesDelCambio() {
        val d = lleno(); val a = App(d); val lento = java.util.concurrent.CountDownLatch(1); val hecho = java.util.concurrent.CountDownLatch(1); var yo: Thread? = null; val una = AtomicBoolean()
        a.alPedir = { if (Thread.currentThread() === yo && una.compareAndSet(false, true)) { lento.countDown(); hecho.await() } }
        yo = Thread { a.st.write("nexo_vault_lento.json", "llegó") }; yo!!.start(); assertTrue(lento.await(20, java.util.concurrent.TimeUnit.SECONDS))
        assertTrue(a.rot.rotar(AHORA).startsWith("clave: cambiada")); hecho.countDown(); yo!!.join()
        todoBien(d, DATOS + ("nexo_vault_lento.json" to "llegó")); cambiada(d)
    }

    /** Quien lee tenía ya los bytes de antes: se vuelve a leer, no es «dañado». */
    @Test fun lecturaEmpezadaAntesDelCambio() {
        val d = lleno(); val a = App(d); val lento = java.util.concurrent.CountDownLatch(1); val hecho = java.util.concurrent.CountDownLatch(1); var yo: Thread? = null; val una = AtomicBoolean(); var leido: String? = null; val malos = ArrayList<String>()
        a.st.onDamaged = { malos.add(it) }
        a.st.onRead = { if (Thread.currentThread() === yo && una.compareAndSet(false, true)) { lento.countDown(); hecho.await() } }
        yo = Thread { leido = try { a.st.read("nexo_groups.json") } catch (e: Throwable) { e.message } }; yo!!.start(); assertTrue(lento.await(20, java.util.concurrent.TimeUnit.SECONDS))
        assertTrue(a.rot.rotar(AHORA).startsWith("clave: cambiada")); hecho.countDown(); yo!!.join()
        assertEquals("Familia", leido); assertEquals(emptyList<String>(), malos)
    }

    @Test fun loViejoYaNoAbre() {
        val d = lleno(); val copia = HashMap(d.prefs); val viejo = File(d.dir, "nexo_groups.json").readBytes()
        App(d).rot.rotar(AHORA)
        // las preferencias de antes: su llave del Keystore ya no está
        val act = HashMap(d.prefs); d.prefs.clear(); d.prefs.putAll(copia); assertFails { App(d) }; d.prefs.clear(); d.prefs.putAll(act)
        // un archivo de antes, puesto encima
        File(d.dir, "nexo_groups.json").writeBytes(viejo); assertFails { App(d).st.read("nexo_groups.json") }
    }

    @Test fun borrarLaCuentaAMitad() {
        val d = lleno(); val a = App(d); var n = 0
        a.rot.paso = { if (it == "archivo" && ++n == 2) { d.prefs.clear(); d.chip.clear(); d.dir.listFiles()!!.forEach { f -> f.delete() } } }
        a.rot.rotar(AHORA); assertTrue(d.prefs.isEmpty(), "${d.prefs.keys}"); assertTrue(d.chip.isEmpty())
        assertFails { a.caja.terminar(2, AHORA) }; assertTrue(d.prefs.isEmpty())
    }

    @Test fun loApartadoConservaSuLlave() {
        for (texto in listOf("blob\n$B", null)) {
            val d = lleno(); val ap = File(d.dir, "at_rest_perdido_5").also { it.mkdirs() }; if (texto != null) File(ap, "dek_vieja").writeText(texto)
            assertTrue(App(d).rot.rotar(AHORA).startsWith("clave: cambiada")); assertTrue(d.chip.containsKey(B)); todoBien(d)
        }
    }
}
