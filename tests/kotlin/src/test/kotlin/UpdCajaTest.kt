import com.nexo.ble.BigFile
import com.nexo.ble.UpdCaja
import com.nexo.ble.UpdError
import com.nexo.ble.UpdPedidos
import com.nexo.ble.UpdateSpec
import org.junit.Test
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import java.io.File
import java.nio.file.Files

// F-109, parte 2: qué se pidió (UpdPedidos) y el archivo que sale y que llega (UpdCaja). Lo no pedido no abre canal ni se descifra.
class UpdCajaTest {
    private val h1 = "1".repeat(64); private val h2 = "2".repeat(64)
    private val hora = 3600_000L

    @Test fun loNoPedidoNoAbreCanal() {
        val p = UpdPedidos()
        assertEquals("no_pedida", p.rechazoCanal("ana", "upd-0123", h1, 0))
        val id = p.pedir("ana", 0)
        assertTrue(id.startsWith("upd-")); assertTrue(Regex("^[A-Za-z0-9_-]{1,64}$").matches(id))
        assertEquals("sin_oferta", p.rechazoCanal("ana", id, h1, 1))            // pedida, pero sin tamaño ni hash sellados todavía
        assertTrue(p.oferta("ana", id, 43_000_000, h1, 2))
        assertNull(p.rechazoCanal("ana", id, h1, 3))
        assertNull(p.rechazoCanal("ana", id, h1.uppercase(), 3))
        assertEquals("no_pedida", p.rechazoCanal("beto", id, h1, 3))            // otro contacto con el mismo id
        assertEquals("no_pedida", p.rechazoCanal("", id, h1, 3))
        assertEquals("hash", p.rechazoCanal("ana", id, null, 3))
        assertEquals("hash", p.rechazoCanal("ana", id, h2, 3))
        assertNull(p.rechazoCanal("quien sea", "m123", null, 3))               // lo que no es una actualización sigue como siempre
    }

    @Test fun laOfertaSoloUnaVezYDeQuienSePidio() {
        val p = UpdPedidos(); val id = p.pedir("ana", 0)
        assertFalse(p.oferta("beto", id, 1000, h1, 1))
        assertFalse(p.oferta("ana", "upd-otra", 1000, h1, 1))
        assertFalse(p.oferta("ana", id, 0, h1, 1)); assertFalse(p.oferta("ana", id, UpdateSpec.MAX_APK_BYTES + 1, h1, 1))
        assertFalse(p.oferta("ana", id, 1000, "no es hash", 1))
        assertTrue(p.oferta("ana", id, 1000, h1, 1)); assertTrue(p.oferta("ana", id, 1000, h1, 2))   // la misma repetida (reintento) vale
        assertFalse(p.oferta("ana", id, 1000, h2, 3)); assertFalse(p.oferta("ana", id, 1001, h1, 3)) // cambiarla, no
        assertNull(p.rechazoCanal("ana", id, h1, 4))
    }

    @Test fun caducaYSoloHayUna() {
        val p = UpdPedidos(); val a = p.pedir("ana", 0); assertTrue(p.oferta("ana", a, 1000, h1, 0))
        assertNull(p.rechazoCanal("ana", a, h1, 24 * hora - 1)); assertEquals("no_pedida", p.rechazoCanal("ana", a, h1, 24 * hora))
        val b = p.pedir("ana", 25 * hora); val c = p.pedir("beto", 25 * hora)
        assertFalse(p.oferta("ana", b, 1000, h1, 25 * hora)); assertTrue(p.oferta("beto", c, 1000, h1, 25 * hora))
        p.quitar(c); assertEquals("no_pedida", p.rechazoCanal("beto", c, h1, 25 * hora))
    }

    @Test fun elTopeDelCanalEsElTamanoDicho() {
        val p = UpdPedidos(); val id = p.pedir("ana", 0)
        assertEquals(0L, p.tope(id, 0)); assertEquals(0L, p.tope("upd-otra", 0))
        p.oferta("ana", id, 600_000, h1, 0)
        assertEquals(BigFile.encLen(600_000), p.tope(id, 1)); assertEquals(BigFile.MAX_BYTES * 11 / 10, p.tope("m1", 1))
    }

    // ---- el archivo ----
    private val key = ByteArray(32) { it.toByte() }
    private class Mesa(val dir: File = Files.createTempDirectory("upd").toFile()) { val big = File(dir, "big").also { it.mkdirs() }; val upd = File(dir, "upd").also { it.mkdirs() } }
    private fun apk(m: Mesa, n: Int) = File(m.dir, "base.apk").also { it.writeBytes(ByteArray(n) { i -> (i * 31 + i / 700).toByte() }) }
    private fun motivo(f: () -> Unit): String { try { f() } catch (e: UpdError) { return e.motivo }; fail("no falló"); return "" }
    private fun mandada(m: Mesa, n: Int, p: UpdPedidos): Triple<String, File, UpdCaja.Hecho> {
        val id = p.pedir("ana", 0); val enc = BigFile.encFile(m.big, id); val h = UpdCaja.cifrar(apk(m, n), enc, key, id)
        assertTrue(p.oferta("ana", id, h.size, h.sha, 0)); return Triple(id, enc, h)
    }

    @Test fun vaYVuelveIgual() {
        for (n in intArrayOf(1, 512 * 1024, 512 * 1024 + 1, 1_300_000)) {
            val m = Mesa(); val p = UpdPedidos(); val (id, enc, h) = mandada(m, n, p)
            assertEquals(n.toLong(), h.size); assertEquals(BigFile.encLen(n.toLong()), enc.length()); assertEquals(BigFile.sha256Archivo(enc), h.sha)
            val out = UpdCaja.abrir(p.vigente("ana", id, 1)!!, enc, key, m.upd, { null }, { 3830L })
            assertEquals("nexo-cerca-3830.apk", out.name); assertArrayEquals(File(m.dir, "base.apk").readBytes(), out.readBytes())
            assertFalse(enc.exists()); assertEquals(listOf("nexo-cerca-3830.apk"), m.upd.list()!!.toList())
            assertEquals(out, UpdCaja.lista(m.upd, 3830)); assertNull(UpdCaja.lista(m.upd, 3831))
        }
    }

    @Test fun loQueNoValeSeBorra() {
        fun con(esperado: String, k: ByteArray = key, rechazo: String? = null, version: Long? = 3830L, tocar: (File) -> Unit = {}) {
            val m = Mesa(); val p = UpdPedidos(); val (id, enc, _) = mandada(m, 700_000, p); tocar(enc)
            assertEquals(esperado, motivo { UpdCaja.abrir(p.vigente("ana", id, 1)!!, enc, k, m.upd, { rechazo }, { version }) })
            assertFalse(enc.exists()); assertEquals(0, m.upd.list()!!.size)
        }
        con("firma", rechazo = "firma"); con("ilegible", version = null); con("descifrar", k = ByteArray(32))
        con("hash") { f -> val b = f.readBytes(); b[1000] = (b[1000] + 1).toByte(); f.writeBytes(b) }
        con("hash") { f -> f.appendBytes(byteArrayOf(1)) }
    }

    @Test fun elTamanoDichoManda() {
        val m = Mesa(); val p = UpdPedidos(); val id = p.pedir("ana", 0); val enc = BigFile.encFile(m.big, id)
        val h = UpdCaja.cifrar(apk(m, 700_000), enc, key, id); assertTrue(p.oferta("ana", id, 500_000, h.sha, 0))
        assertEquals("tamano", motivo { UpdCaja.abrir(p.vigente("ana", id, 1)!!, enc, key, m.upd, { null }, { 3830L }) })
        assertEquals(0, m.upd.list()!!.size)
    }

    @Test fun faltaElArchivoOSobraLaVieja() {
        val m = Mesa(); val p = UpdPedidos(); val (id, enc, _) = mandada(m, 1000, p)
        File(m.upd, "nexo-cerca-3829.apk").writeText("vieja"); File(m.upd, "nexo-update-3831.apk").writeText("de GitHub"); File(m.upd, "nexo-update-3832.part").writeText("bajando")
        UpdCaja.abrir(p.vigente("ana", id, 1)!!, enc, key, m.upd, { null }, { 3830L })
        assertEquals(setOf("nexo-cerca-3830.apk", "nexo-update-3831.apk", "nexo-update-3832.part"), m.upd.list()!!.toSet())   // lo de GitHub no se toca
        assertEquals("falta", motivo { UpdCaja.abrir(p.vigente("ana", id, 1)!!, enc, key, m.upd, { null }, { 3830L }) })
    }

    @Test fun seBorraALas24HorasOSiYaEstaInstalada() {
        val m = Mesa(); val ahora = 1_900_000_000_000L
        fun pon(d: File, n: String, edad: Long) = File(d, n).also { it.writeText("x"); it.setLastModified(ahora - edad) }
        pon(m.upd, "nexo-cerca-3830.apk", 23 * hora); pon(m.upd, "nexo-cerca-3831.apk", 25 * hora); pon(m.upd, "nexo-cerca-3824.apk", hora)
        pon(m.upd, "nexo-cerca.part", hora); pon(m.upd, "nexo-update-3700.apk", 99 * hora)
        pon(m.big, "upd-aa.enc", 25 * hora); pon(m.big, "upd-bb.enc", hora); pon(m.big, "m1.enc", 99 * hora)
        UpdCaja.barrer(m.upd, m.big, 3824, ahora)
        assertEquals(setOf("nexo-cerca-3830.apk", "nexo-update-3700.apk"), m.upd.list()!!.toSet())
        assertEquals(setOf("upd-bb.enc", "m1.enc"), m.big.list()!!.toSet())
    }

    @Test fun siNoSePuedeLeerNoQuedaNadaAMedias() {
        val m = Mesa(); val enc = File(m.big, "upd-cc.enc")
        assertEquals("falta", motivo { UpdCaja.cifrar(File(m.dir, "no-esta.apk"), enc, key, "upd-cc") }); assertFalse(enc.exists())
        assertNotNull(enc.parentFile)
    }

    @Test fun elEspacioCuentaLaCopiaDelInstalador() {
        val apk = 43_000_000L
        assertFalse(UpdCaja.cabe(apk, apk * 2)); assertTrue(UpdCaja.cabe(apk, BigFile.encLen(apk) + apk * 2 + (32L shl 20)))
    }

    // ---- lectura en frío 25-12 ----
    @Test fun recibidaDosVecesSoloLaAbreUna() {
        val p = UpdPedidos(); val id = p.pedir("ana", 0)
        assertNull(p.tomar("ana", id, 1))                       // sin tamaño ni hash todavía
        p.oferta("ana", id, 1000, h1, 1); assertNull(p.tomar("beto", id, 1))
        assertNotNull(p.tomar("ana", id, 1)); assertNull(p.tomar("ana", id, 1)); assertTrue(p.sigue(id))
        assertEquals("no_pedida", p.rechazoCanal("ana", id, h1, 1))   // ya llegó entera: no se abre otro canal
        p.quitar(id); assertFalse(p.sigue(id))
        val b = p.pedir("ana", 2); p.oferta("ana", b, 1000, h1, 2); p.tomar("ana", b, 2); p.pedir("beto", 3); assertFalse(p.sigue(b))
    }

    @Test fun canceladaMientrasSeAbreNoQuedaLista() {
        val m = Mesa(); val p = UpdPedidos(); val (id, enc, _) = mandada(m, 700_000, p); val ped = p.tomar("ana", id, 1)!!
        assertEquals("cancelada", motivo { UpdCaja.abrir(ped, enc, key, m.upd, { p.quitar(id); null }, { 3830L }, { p.sigue(id) }) })
        assertFalse(enc.exists()); assertEquals(0, m.upd.list()!!.size)
    }

    @Test fun elNombreDeLaCarpetaNoSePuedeOcupar() {
        assertEquals("upd_", com.nexo.ble.OpenType.safeName("upd")); assertEquals("upd_", com.nexo.ble.OpenType.safeName("a/../upd"))
        assertEquals("upd.pdf", com.nexo.ble.OpenType.safeName("upd.pdf"))
    }

    @Test fun alPasarLaCuentaNoViaja() {
        val m = Mesa(); File(m.big, "upd-aa.enc").writeText("x"); File(m.big, "m1.enc").writeText("x")
        assertEquals(listOf("m1.enc"), com.nexo.ble.AccountMove.grandesQueViajan(m.big).map { it.name })
    }
}
