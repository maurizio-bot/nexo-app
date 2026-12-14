import com.nexo.ble.AtRestStore
import com.nexo.ble.NetChunkSpool
import com.nexo.ble.NetForApp
import java.io.File
import java.nio.file.Files
import java.security.MessageDigest
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Grande 15 E1 (docs/diseños_grandes/15_i2_hermanos.md §4; APROBADO revisora 13-12 22:25 con 3 condiciones): ROJA de los casos hermanos
 * de I2 fuera de AtRestStore. Contrato nuevo: `AtRestStore.replaceSynced(f) { out -> … }` = temporal único → escribir → fd.sync() →
 * mover; si falla, borra el temporal y LANZA (nunca escribe encima). Gancho de prueba `AtRestStore.ioHook: ((String) -> Unit)?` que
 * recibe «write:<nombre>», «sync:<nombre>», «move:<nombre>» (nombre = archivo destino) y puede lanzar para simular el fallo.
 * Se busca por reflexión: sin el gancho (hoy) cada caso FALLA en vez de no compilar, y el resto de las pruebas Kotlin sigue midiendo.
 *  (i)   NetForApp.trim: escribir → sync → mover (hoy sin sync)
 *  (ii)  mover que falla en trim: el archivo viejo queda entero y no queda temporal (hoy «plan B» escribe encima)
 *  (vii) condición 2: si replaceSynced lanza en trim, el mensaje que llegaba NO se pierde (add = true, sale en drain) y se cuenta
 *        (NetForApp.trimFallos)
 *  (iii) NetChunkSpool: si la escritura del trozo falla, no cuenta como «tengo» ni se confirma
 *  (v5)  cond. 5 del validador: dos objetos sobre el mismo archivo (drainFile abre otro) comparten cerrojo: 500 add contra drain en
 *        paralelo → lo drenado + lo que queda = 500 exactos, sin repetidos
 *  (vi)  condición 1: un trozo ya dañado en disco por una build anterior (vacío/corto o de otro índice) NO cuenta como «tengo» al
 *        arrancar: se vuelve a pedir (hoy cuenta cualquier archivo con nombre de número)
 *  (c3)  condición 3 de la revisora: el sync se MIDE y se dice en el diagnóstico (`REPOSO t=`: cuántos, máximo y total en ms) y un
 *        sync en el hilo principal se cuenta (`principal=`), con los recortes que fallaron (`trimFallos=`)
 */
class AtRestHermanosTest {
    private val dirs = ArrayList<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-g15").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { setHook(null); dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear() }

    private fun setHook(h: ((String) -> Unit)?): Boolean = try {
        AtRestStore.Companion::class.java.getMethod("setIoHook", Function1::class.java).invoke(AtRestStore.Companion, h); true
    } catch (e: NoSuchMethodException) { false }
    private fun trimFallos(): Int = try {
        (NetForApp.Companion::class.java.getMethod("getTrimFallos").invoke(NetForApp.Companion) as Number).toInt()
    } catch (e: NoSuchMethodException) { -1 }
    private fun ev(i: Int) = "{\"id\":\"e$i\",\"x\":\"" + "a".repeat(20) + "\"}"
    private fun f(i: Int, n: Int, m: String = "msg123abc") = "{\"v\":1,\"t\":\"f\",\"m\":\"$m\",\"i\":$i,\"n\":$n,\"d\":\"QUJD\"}"
    private fun spoolKey(nx: String, m: String) =
        MessageDigest.getInstance("SHA-256").digest("$nx|$m".toByteArray()).joinToString("") { "%02x".format(it) }.substring(0, 24)

    @Test fun i_netForAppTrimEscribeSincronizaYMueve() {
        val log = ArrayList<String>()
        assertTrue(setHook { log.add(it) }, "falta AtRestStore.ioHook / replaceSynced (I2 hermanos)")
        val file = File(tmp(), NetForApp.FILE); val q = NetForApp(file, maxCount = 2)
        (1..3).forEach { q.add(ev(it)) }
        val n = NetForApp.FILE
        val w = log.indexOf("write:$n"); val s = log.indexOf("sync:$n"); val m = log.indexOf("move:$n")
        assertTrue(w >= 0 && s > w && m > s, "orden escribir→sync→mover en trim: $log")
        val sd = log.indexOf("syncdir:${file.parentFile.name}")
        assertTrue(sd > m, "cond. 4 del validador: fsync de la carpeta DESPUÉS de mover: $log")
        assertEquals(listOf(ev(2), ev(3)), q.drain())
    }

    @Test fun ii_moverQueFallaDejaElViejoEnteroYSinTemporal() {
        val d = tmp(); val file = File(d, NetForApp.FILE); val q = NetForApp(file, maxCount = 2)
        q.add(ev(1)); q.add(ev(2))
        assertTrue(setHook { if (it == "move:${NetForApp.FILE}") throw java.io.IOException("simulado") }, "falta AtRestStore.ioHook")
        q.add(ev(3))
        val quedan = d.listFiles()!!.map { it.name }.filter { it != NetForApp.FILE }
        assertTrue(quedan.isEmpty(), "sin temporales tras el fallo: $quedan")
        val lineas = file.readLines().filter { it.startsWith("{") }
        assertTrue(lineas.containsAll(listOf(ev(1), ev(2))), "el viejo entero: $lineas")
    }

    @Test fun vii_siTrimFallaElMensajeQueLlegaNoSePierdeYSeCuenta() {
        val antes = trimFallos()
        assertTrue(antes >= 0, "falta NetForApp.trimFallos")
        val file = File(tmp(), NetForApp.FILE); val q = NetForApp(file, maxCount = 2)
        q.add(ev(1)); q.add(ev(2))
        // Prueba-cambiada (15 E2, cond. 7 del validador): `add` ya hace su propio fsync (sin él devuelve false); el fallo del RECORTE se
        // simula al mover, que es solo de trim
        assertTrue(setHook { if (it.startsWith("move:")) throw java.io.IOException("simulado") }, "falta AtRestStore.ioHook")
        assertTrue(q.add(ev(3)), "add devuelve true: el evento está en disco")
        setHook(null)
        assertTrue(q.drain().contains(ev(3)), "el mensaje que llegaba no se pierde")
        assertEquals(antes + 1, trimFallos(), "el fallo se cuenta (diagnóstico REPOSO)")
    }

    @Test fun iii_trozoQueNoSeEscribeNoCuentaNiSeConfirma() {
        val sp = NetChunkSpool(tmp())
        assertTrue(setHook { if (it.startsWith("sync:")) throw java.io.IOException("simulado") }, "falta AtRestStore.ioHook")
        val fr = NetChunkSpool.frameOf(f(0, 3))!!
        val r = sp.add("nxaaaa1111", fr, f(0, 3))
        assertEquals(null, r, "sin guardar no se confirma")
        assertEquals(0, sp.count(), "sin guardar no cuenta como «tengo»")
    }

    @Test fun vi_trozoDanadoPorBuildAnteriorNoCuentaAlArrancar() {
        val d = tmp(); val nx = "nxaaaa1111"; val m = "msg123abc"
        val td = File(d, spoolKey(nx, m)).apply { mkdirs() }
        // Prueba-cambiada: lo guardado es el EVENTO del relé (cifrado), no el trozo: el índice va en la cabecera de envolver()
        val ev = "{\"id\":\"e1\",\"content\":\"cifrado\"}"
        File(td, "1").writeText("")                 // vacío: el rename llegó al disco antes que los datos
        File(td, "2").writeText(NetChunkSpool.envolver(NetChunkSpool.frameOf(f(0, 4, m))!!, ev))  // entero pero de OTRO índice
        File(td, "3").writeText(NetChunkSpool.envolver(NetChunkSpool.frameOf(f(3, 4, m))!!, ev).dropLast(3) + "\u0000\u0000\u0000") // ceros al final
        val sp = NetChunkSpool(d)
        sp.add(nx, NetChunkSpool.frameOf(f(0, 4, m))!!, ev)
        assertEquals(1, sp.count(), "solo el trozo 0 cuenta; 1, 2 y 3 se vuelven a pedir")
    }

    @Test fun vi_b_trozoDeBuildAnteriorEnteroSigueContando() {
        val d = tmp(); val nx = "nxaaaa1111"; val m = "msg123abc"
        val td = File(d, spoolKey(nx, m)).apply { mkdirs() }
        File(td, "1").writeText("{\"id\":\"viejo\"}")   // sin cabecera (build anterior) pero entero: no se pierde
        val sp = NetChunkSpool(d)
        sp.add(nx, NetChunkSpool.frameOf(f(0, 2, m))!!, "{\"id\":\"e0\"}")
        assertEquals(2, sp.count(), "el trozo viejo entero cuenta")
        assertEquals(listOf("{\"id\":\"e0\"}", "{\"id\":\"viejo\"}"), sp.drain(), "drain entrega el evento sin la cabecera")
    }

    @Test fun v5_dosObjetosSobreElMismoArchivoNoPierdenNada() {
        val file = File(tmp(), NetForApp.FILE)
        val a = NetForApp(file, maxCount = 100000, maxChars = 100_000_000L); val b = NetForApp(file, maxCount = 100000, maxChars = 100_000_000L)
        val got = java.util.Collections.synchronizedList(ArrayList<String>())
        val t = Thread { (1..500).forEach { a.add(ev(it)) } }
        t.start()
        while (t.isAlive) got.addAll(b.drain())
        t.join(); got.addAll(b.drain())
        assertEquals(500, got.size, "500 exactos (sin perder ni repetir)")
        assertEquals(500, got.toSet().size)
    }

    @Test fun c3_syncMedidoYHiloPrincipalContado() {
        val c = AtRestStore.Companion::class.java
        val setHilo = try { c.getMethod("setHiloPrincipal", Thread::class.java) } catch (e: NoSuchMethodException) { null }
        val linea = try { c.getMethod("syncLinea") } catch (e: NoSuchMethodException) { null }
        assertTrue(setHilo != null && linea != null, "falta AtRestStore.hiloPrincipal / syncLinea() (cond. 3)")
        val antes = linea!!.invoke(AtRestStore.Companion) as String
        val p0 = Regex("principal=(\\d+)").find(antes)?.groupValues?.get(1)?.toInt() ?: -1
        setHilo!!.invoke(AtRestStore.Companion, Thread.currentThread())
        try { AtRestStore.replaceSynced(File(tmp(), "x")) { it.write(1) } } finally { setHilo.invoke(AtRestStore.Companion, null) }
        val l = linea.invoke(AtRestStore.Companion) as String
        assertTrue(l.startsWith("REPOSO t="), l)
        assertTrue(Regex("max=\\d+ms").containsMatchIn(l) && l.contains("trimFallos="), l)
        assertEquals(p0 + 1, Regex("principal=(\\d+)").find(l)!!.groupValues[1].toInt(), "el sync en el hilo principal se cuenta")
    }
}
