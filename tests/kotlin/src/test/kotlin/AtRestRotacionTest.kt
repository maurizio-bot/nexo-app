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
    private inner class App(val d: Disco, val corte: Int = -1, etapa: Int = 3) {
        var ocupado = false; @Volatile var discoLleno = false
        var n = 0; var muerto = false
        fun tic() { if (corte < 0) return; if (muerto || ++n == corte) { muerto = true; throw Corte() } }
        val chip = object : AtRestCaja.Chip {
            override fun hay(alias: String) = d.chip.containsKey(alias)
            override fun crear(alias: String) { tic(); d.chip[alias] = aes(); tic() }
            override fun envolver(alias: String, dek: ByteArray): String { val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, d.chip[alias]!!)
                return java.util.Base64.getEncoder().encodeToString(c.iv + c.doFinal(dek)) }
            override fun abrir(alias: String, blob: String): ByteArray { if (ocupado) throw java.security.ProviderException("Keystore ocupado"); val b = java.util.Base64.getDecoder().decode(blob); val c = Cipher.getInstance("AES/GCM/NoPadding")
                c.init(Cipher.DECRYPT_MODE, d.chip[alias] ?: throw java.io.IOException("sin llave"), GCMParameterSpec(128, b, 0, 12)); return c.doFinal(b, 12, b.size - 12) }
            override fun borrar(alias: String) { tic(); d.chip.remove(alias); tic() }
        }
        val prefs = object : AtRestCaja.Prefs {
            override fun leer(k: String) = d.prefs[k]
            override fun guardar(cambios: Map<String, String?>) { if (discoLleno) throw java.io.IOException("No space left on device"); tic(); cambios.forEach { (k, v) -> if (v == null) d.prefs.remove(k) else d.prefs[k] = v }; tic() }
        }
        val caja = AtRestCaja(prefs, chip, d.dir, B, proceso = java.util.UUID.randomUUID().toString())
        @Volatile var llaves: Llavero? = null
        fun abrir() { llaves = caja.abrir() }
        @Volatile var alPedir: () -> Unit = {}
        val st = AtRestStore.forApp(d.dir, d.libro, { true }) { val k = llaves; alPedir(); k }
        val rot = AtRestRotacion(st, { caja }, etapa) { abrir() }.also { it.pausa = {} }
        init {
            if (d.prefs["dek"] == null) { d.chip[B] = aes(); d.prefs["dek"] = chip.envolver(B, aes().encoded) } // de antes de V-2b: sin número ni fecha
            abrir(); if (corte >= 0) { AtRestStore.ioHook = { tic() }; st.trace = { tic() } }
        }
    }
    private val AHORA = 1_797_900_000_000L
    private val DATOS = mapOf("nexo_identity.json" to "yo", "nexo_ratchet_a.json" to "cadena", "nexo_vault_contacts.json" to "Beto", "nexo_groups.json" to "Familia", "nexo_att_1.bin" to "x".repeat(70_000))
    private fun lleno(): Disco { val d = Disco(); val a = App(d); DATOS.forEach { (k, v) -> a.st.write(k, v) }; a.st.write("nexo_borrado.json", "b"); a.st.delete("nexo_borrado.json")
        repeat(3) { a.st.migrate() }; assertTrue(d.libro.v3(), "la bóveda de prueba queda en v3"); return d }
    private val D = AtRestCaja.DIA
    /** Los arranques que hacen falta: pasar todo, cumplir el plazo y quitar la vieja, borrar su llave. Devuelve lo que dijo cada uno. */
    private fun completo(d: Disco, desde: Long = AHORA) = listOf(0L, 7 * D, 8 * D).map { App(d).rot.rotar(desde + it) }
    private fun kidDe(f: File) = f.readBytes()[4].toInt() and 0x7f
    private fun todoBien(d: Disco, datos: Map<String, String> = DATOS, cuando: String = "") { val a = App(d); datos.forEach { (k, v) -> assertEquals(v, a.st.read(k), "$cuando: $k") }; assertNull(a.st.read("nexo_borrado.json"), cuando) }
    private fun cambiada(d: Disco, cuando: String = "") {
        assertEquals("2", d.prefs["kid"], cuando); assertNull(d.prefs["dek_n"], cuando); assertNull(d.prefs["wrap_v"], cuando)
        d.dir.listFiles()!!.filter { it.isFile && AtRestStore.isEncrypted(it.readBytes()) }.forEach { assertEquals(2, kidDe(it), "$cuando: ${it.name}") }
        assertFalse(d.chip.containsKey(B), "$cuando: la llave de la clave vieja sigue"); assertEquals(1, d.chip.size, "$cuando: llaves sueltas ${d.chip.keys}")
    }

    @Test fun cambiaTodoYQuitaLaVieja() {
        val d = lleno(); assertEquals("clave: 1", App(d, etapa = 1).rot.rotar(AHORA)); assertNull(d.prefs["dek_n"], "la etapa 1 solo sabe leer")
        val a = App(d); assertTrue(a.rot.rotar(AHORA).startsWith("clave: todo con la nueva")); todoBien(d); assertEquals("yo", App(d, etapa = 1).st.read("nexo_identity.json"))
        a.rot.rotar(AHORA + 9 * D); assertNotNull(d.prefs["dek_n"], "sin otro arranque no se quita")
        App(d).rot.rotar(AHORA + 6 * D); assertNotNull(d.prefs["dek_n"], "antes del plazo no se quita"); App(d, etapa = 2).rot.rotar(AHORA + 9 * D); assertNotNull(d.prefs["dek_n"], "la etapa 2 no la quita")
        val b = App(d); assertEquals("clave: cambiada", b.rot.rotar(AHORA + 7 * D)); assertNull(d.prefs["dek_n"]); b.rot.rotar(AHORA + 7 * D); assertTrue(d.chip.containsKey(B), "su llave, en otro arranque"); todoBien(d)
        assertEquals("clave: vigente", App(d).rot.rotar(AHORA + 8 * D)); cambiada(d); todoBien(d)
        App(d).st.write("nexo_groups.json", "otra"); assertEquals("otra", App(d).st.read("nexo_groups.json"))
        completo(d, AHORA + 7 * D + AtRestCaja.ANIO); assertEquals("3", d.prefs["kid"]); assertEquals("yo", App(d).st.read("nexo_identity.json"))
    }

    /** Un corte en cada operación que deja huella, en cada uno de los tres arranques: al reabrir se lee todo, se puede escribir y se termina. */
    @Test fun corteEnCadaPaso() {
        var murio = 0
        for (fase in 0..2) { var corte = 1
            while (true) {
                val d = lleno(); listOf(0L, 7 * D).take(fase).forEach { App(d).rot.rotar(AHORA + it) }
                val a = App(d, corte); a.rot.rotar(AHORA + listOf(0L, 7 * D, 8 * D)[fase]); AtRestStore.ioHook = null
                if (!a.muerto) break
                murio++; val c = "arranque $fase corte $corte"; todoBien(d, cuando = c)
                App(d).st.write("nexo_groups.json", "tras $corte"); completo(d, AHORA + 10 * D)
                d.chip.keys.filter { it != d.prefs["wrap"] && it != B }.forEach { d.chip.remove(it) } // la llave nueva que no llegó a usarse no abre nada
                cambiada(d, c); todoBien(d, DATOS + ("nexo_groups.json" to "tras $corte"), "$c, terminado"); corte++
            } }
        assertTrue(murio > 30, "pasos con corte: $murio")
    }

    private fun estropea(f: File) { val b = f.readBytes(); b[b.size - 1] = (b[b.size - 1] + 1).toByte(); f.writeBytes(b) }

    /** Uno que no abre (antes, a mitad o ya en plazo) o que no se sabe qué es: la vieja no se quita nunca. */
    @Test fun conUnoQueNoAbreQuedanLasDos() {
        val casos = mapOf<String, (Disco) -> Unit>("dañado" to { estropea(File(it.dir, "nexo_groups.json")) }, "nxe1" to { File(it.dir, "nexo_viejo.jsonl.nxe").writeBytes(AtRestStore.MAGIC + ByteArray(60)) },
            "subcarpeta" to { File(it.dir, "otra/x").also { f -> f.parentFile.mkdirs() }.writeBytes(AtRestStore.MAGIC2 + ByteArray(60)) }, "cuarentena" to { File(it.dir, "nexo_q.1" + AtRestStore.CUARENTENA).writeBytes(AtRestStore.MAGIC + ByteArray(60)) },
            "temporal ajeno" to { File(it.dir, "nexo_netbg_a.json.0a0b0c0d.nxtmp").writeBytes(AtRestStore.MAGIC2 + ByteArray(60)) })
        for ((n, mal) in casos) for (fase in 0..1) {
            val d = lleno(); if (fase == 1) App(d).rot.rotar(AHORA); mal(d)
            val r = (if (fase == 0) completo(d) else completo(d, AHORA + 7 * D)).joinToString()
            assertNotNull(d.prefs["dek_n"], "$n $fase: $r"); assertTrue(d.chip.containsKey(B), n); assertEquals("yo", App(d).st.read("nexo_identity.json"), n)
        }
    }

    @Test fun discoLlenoYKeystoreOcupado() {
        // sin sitio para otro archivo; el disco que falla al escribir; las preferencias que no se guardan
        val d = lleno(); val a = App(d); a.st.libre = { 1000L }; assertTrue(a.rot.rotar(AHORA).startsWith("clave: a medias")); todoBien(d)
        var k = 0; AtRestStore.ioHook = { if (++k > 4) throw java.io.IOException("No space left on device") }; App(d).rot.rotar(AHORA); AtRestStore.ioHook = null; todoBien(d)
        App(d).rot.rotar(AHORA); val b = App(d); b.rot.paso = { if (it == "comprobado") b.discoLleno = true }; assertTrue(b.rot.rotar(AHORA + 7 * D).startsWith("clave: a medias")); b.discoLleno = false; b.rot.rotar(AHORA + 7 * D)
        completo(d, AHORA + 20 * D); cambiada(d); todoBien(d)
        // ocupado: no es «DEK perdida», y quien ya tenía la clave sigue con ella
        val d2 = lleno(); val c = App(d2); c.rot.paso = { if (it == "preparada") c.ocupado = true }; assertTrue(c.rot.rotar(AHORA).startsWith("clave: a medias")); assertEquals("yo", c.st.read("nexo_identity.json"))
        assertFalse(assertFails { c.abrir() }.message!!.startsWith("DEK perdida")); todoBien(d2); completo(d2); cambiadaSalvoSueltas(d2); todoBien(d2)
    }
    private fun cambiadaSalvoSueltas(d: Disco) { assertEquals("2", d.prefs["kid"]); assertFalse(d.chip.containsKey(B)) }

    /** Se pierde la llave de una de las dos a mitad: lo que abre la otra se sigue leyendo; sin usar la nueva, se cancela y se vuelve a empezar. */
    @Test fun sePierdeUnaDeLasDos() {
        val d = lleno(); val a = App(d); a.rot.paso = { if (it == "preparada") throw Corte() }; a.rot.rotar(AHORA); d.chip.remove(d.prefs["wrap_n"]!!); todoBien(d)
        assertTrue(App(d).rot.rotar(AHORA).contains("cancelado")); assertNull(d.prefs["dek_n"]); completo(d); cambiada(d); todoBien(d)
        val e = lleno(); App(e).rot.rotar(AHORA); e.chip.remove(B); todoBien(e); assertTrue(App(e).rot.rotar(AHORA + 7 * D).contains("a medias"))
        e.chip.clear(); assertTrue(assertFails { App(e) }.message!!.startsWith("DEK perdida"))
    }

    @Test fun conLlamadaOPocaBateriaSeAplaza() {
        val d = lleno(); val a = App(d); var n = 0; a.rot.puede = { ++n < 3 }; assertEquals("clave: aplazado", a.rot.rotar(AHORA)); todoBien(d); completo(d); cambiada(d); todoBien(d)
    }

    /** Un borrado cortado tras la lápida y un temporal abandonado no impiden terminar; lo borrado no vuelve. */
    @Test fun borradoCortadoYTemporalViejo() {
        val d = lleno(); val f = File(d.dir, "nexo_pend_x.json"); App(d).st.write(f.name, "x"); val b = f.readBytes(); App(d).st.delete(f.name); f.writeBytes(b)
        val t = File(d.dir, "nexo_groups.json.0a0b0c0d.nxtmp"); t.writeBytes(File(d.dir, "nexo_groups.json").readBytes()); t.setLastModified(System.currentTimeMillis() - 2 * D)
        completo(d); cambiada(d); todoBien(d); assertFalse(f.exists()); assertFalse(t.exists())
    }

    /** La app escribe, lee y borra sin parar mientras se cambia la clave: nada se pierde ni da «dañado», y nada queda con la vieja. */
    @Test fun escribiendoALaVez() {
        repeat(8) { v ->
            val d = lleno(); val a = App(d); val fin = AtomicBoolean(); val malos = java.util.Collections.synchronizedList(ArrayList<String>()); val ult = java.util.concurrent.ConcurrentHashMap<String, String>()
            a.st.onDamaged = { malos.add("dañado $it") }; val sinApp = AtRestStore.forApp(d.dir, d.libro, { true }) { a.llaves }; sinApp.onDamaged = a.st.onDamaged
            val hs = (0 until 3).map { h -> Thread { val st = if (h == 2) sinApp else a.st; var i = 0; while (!fin.get()) { i++; val k = "nexo_vault_h$h.json"; try { st.write(k, "$h-$i"); ult[k] = "$h-$i"
                if (st.read(k) != "$h-$i") malos.add("leído otro"); if (i % 7 == 0) { st.write("nexo_pend_$h.json", "p"); st.delete("nexo_pend_$h.json") }
                if (st.read("nexo_identity.json") != "yo") malos.add("identidad") } catch (e: Throwable) { malos.add("$k $i ${e.message}") } } } }
            hs.forEach { it.start() }
            var r = a.rot.rotar(AHORA); if (r.contains("a medias")) r = a.rot.rotar(AHORA)
            val q = AtRestRotacion(a.st, { AtRestCaja(a.prefs, a.chip, d.dir, B, proceso = "otro") }, 3) { a.abrir() }.also { it.pausa = {} }
            for (i in 0..3) { if (r == "clave: cambiada") break; r = q.rotar(AHORA + (7 + 8 * i) * D) }
            fin.set(true); hs.forEach { it.join() }
            assertEquals(emptyList<String>(), malos.take(3), "vuelta $v"); assertEquals("clave: cambiada", r); App(d).rot.rotar(AHORA + 50 * D)
            cambiada(d, "vuelta $v"); todoBien(d, DATOS + ult, "vuelta $v")
        }
    }

    /** Quien escribe pidió la clave antes del cambio y sigue después: lo suyo no puede quedar con la vieja, que ya no existe. */
    @Test fun escrituraEmpezadaAntesDelCambio() {
        val d = lleno(); val a = App(d); val lento = java.util.concurrent.CountDownLatch(1); val hecho = java.util.concurrent.CountDownLatch(1); var yo: Thread? = null; val una = AtomicBoolean()
        a.alPedir = { if (Thread.currentThread() === yo && una.compareAndSet(false, true)) { lento.countDown(); hecho.await() } }
        yo = Thread { a.st.write("nexo_vault_lento.json", "llegó") }; yo!!.start(); assertTrue(lento.await(20, java.util.concurrent.TimeUnit.SECONDS))
        App(d).rot.rotar(AHORA); App(d).rot.rotar(AHORA + 7 * D).let { assertEquals("clave: cambiada", it) }; a.abrir(); hecho.countDown(); yo!!.join()
        todoBien(d, DATOS + ("nexo_vault_lento.json" to "llegó")); App(d).rot.rotar(AHORA + 8 * D); cambiada(d)
    }

    /** Quien lee tenía ya los bytes de antes: se vuelve a leer, no es «dañado». */
    @Test fun lecturaEmpezadaAntesDelCambio() {
        val d = lleno(); val a = App(d); val lento = java.util.concurrent.CountDownLatch(1); val hecho = java.util.concurrent.CountDownLatch(1); var yo: Thread? = null; val una = AtomicBoolean(); var leido: String? = null; val malos = ArrayList<String>()
        a.st.onDamaged = { malos.add(it) }
        a.st.onRead = { if (Thread.currentThread() === yo && una.compareAndSet(false, true)) { lento.countDown(); hecho.await() } }
        yo = Thread { leido = try { a.st.read("nexo_groups.json") } catch (e: Throwable) { e.message } }; yo!!.start(); assertTrue(lento.await(20, java.util.concurrent.TimeUnit.SECONDS))
        App(d).rot.rotar(AHORA); App(d).rot.rotar(AHORA + 7 * D).let { assertEquals("clave: cambiada", it) }; a.abrir(); hecho.countDown(); yo!!.join()
        assertEquals("Familia", leido); assertEquals(emptyList<String>(), malos)
    }

    @Test fun loViejoYaNoAbre() {
        val d = lleno(); val copia = HashMap(d.prefs); val viejo = File(d.dir, "nexo_groups.json").readBytes()
        completo(d)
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
            completo(d); assertEquals("2", d.prefs["kid"]); assertTrue(d.chip.containsKey(B)); todoBien(d)
        }
    }
}
