import com.nexo.ble.AtRestManifiesto
import com.nexo.ble.AtRestStore
import java.io.File
import java.nio.file.Files
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import kotlin.test.*

/**
 * P7·S-4 a2 (A38, 21-12; diseño APR b2066ca + CONF 277b8d17 v1): «DEK perdida» (falta la preferencia con la DEK pero hay datos
 * cifrados, o la llave del Keystore quedó invalidada). Mientras el usuario no elige, nada se escribe en claro ni con DEK nueva; al
 * elegir «Empezar de nuevo» lo viejo se APARTA (no se borra) a una subcarpeta, junto con cualquier claro plantado, y solo entonces
 * se puede crear una DEK nueva. Las marcas cerrado/v2/v3 no se tocan: un claro plantado nunca se lee.
 */
class AtRestPerdidaTest {
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val dirs = mutableListOf<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-perdida").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear() }
    private fun libro() = AtRestStore.MemBook().also { it.setClosed(); it.setV2() }

    @Test fun perdidaSinEleccionNoCreaDekNiLeeClaro() {
        val d = tmp(); val k = key(); val s = AtRestStore.forApp(d, libro(), { true }) { k }
        s.write("nexo_identity.json", "yo")
        File(d, "nexo_plantado.json").writeText("{\"claro\":1}")
        assertFalse(AtRestStore.puedeCrearDek(d))
        // sin DEK (perdida): el claro plantado no se lee y nada se escribe en claro
        val sinK = AtRestStore.forApp(d, libro(), { true }) { null }
        assertFailsWith<java.io.IOException> { sinK.read("nexo_plantado.json") }
        assertFailsWith<java.io.IOException> { sinK.write("nexo_nuevo.json", "secreto") }
        assertFalse(File(d, "nexo_nuevo.json").exists())
    }

    @Test fun empezarDeNuevoApartaTodoYDejaCrearDek() {
        val d = tmp(); val k = key(); val s = AtRestStore.forApp(d, libro(), { true }) { k }
        s.write("nexo_identity.json", "yo"); s.write("nexo_netbg_x.json", "red")
        File(d, "nexo_plantado.json").writeText("{\"claro\":1}")
        File(d, "otra_cosa.txt").writeText("no es de la bóveda")
        val antes = d.listFiles()!!.filter { it.isFile && (it.name.startsWith("nexo_") || it.name == AtRestManifiesto.NOMBRE || it.name == AtRestManifiesto.BAK) }.map { it.name }.toSet()
        val dest = AtRestStore.apartarCifrado(d, 1234L)
        assertNotNull(dest)
        assertEquals(File(d, "at_rest_perdido_1234").absolutePath, dest.absolutePath)
        // todo lo de la bóveda (cifrado, manifiesto y claros plantados) está en la subcarpeta, nada borrado
        assertEquals(antes, dest.listFiles()!!.map { it.name }.toSet())
        assertTrue(d.listFiles()!!.none { it.isFile && (it.name.startsWith("nexo_") || it.name == AtRestManifiesto.NOMBRE || it.name == AtRestManifiesto.BAK) })
        assertTrue(File(d, "otra_cosa.txt").exists())
        assertFalse(AtRestStore.hayCifrado(d))
        assertTrue(AtRestStore.puedeCrearDek(d))
    }

    @Test fun cuentaNuevaTrasBorrarNoDaPerdida() {
        // w1 (validador): borrar la cuenta (AccountMove.wipe) no deja nada que cuente como cifrado: la cuenta nueva crea su DEK sin «perdida»
        val d = tmp(); val k = key(); val s = AtRestStore.forApp(d, libro(), { true }) { k }
        s.write("nexo_identity.json", "yo"); s.write("nexo_contacts.json", "[]")
        assertFalse(AtRestStore.puedeCrearDek(d))
        com.nexo.ble.AccountMove.wipe(d, emptySet(), null)
        assertTrue(AtRestStore.puedeCrearDek(d))
    }

    @Test fun lasCarpetaApartadaNoCuentaComoCifrado() {
        // w2: lo apartado (subcarpeta) no vuelve a dar «perdida» ni lo toca migrate (solo mira archivos de arriba)
        val d = tmp(); val k = key(); val s = AtRestStore.forApp(d, libro(), { true }) { k }
        s.write("nexo_identity.json", "yo")
        assertTrue(AtRestStore.activado(false, d))
        val dest = AtRestStore.apartarCifrado(d, 9L)
        assertTrue(File(dest, "nexo_identity.json").exists())
        assertFalse(AtRestStore.hayCifrado(d)); assertTrue(AtRestStore.puedeCrearDek(d))
        // revisión en frío V-2 (h1): tras empezar de nuevo el cifrado SIGUE exigido (si la DEK nueva no se crea, nada en claro)
        assertTrue(AtRestStore.activado(false, d))
    }

    @Test fun trasEmpezarDeNuevoSinDekNadaSeEscribeEnClaro() {
        // h1: «Empezar de nuevo» y la DEK nueva no se crea (Keystore caído) o el proceso sin la app no tiene clave: fail-closed
        val d = tmp(); val k = key(); val s = AtRestStore.forApp(d, libro(), { AtRestStore.activado(false, d) }) { k }
        s.write("nexo_identity.json", "yo")
        AtRestStore.apartarCifrado(d, 77L)
        AtRestStore.olvidarVisto(d) // otro proceso o reinicio: solo cuenta lo que hay en disco
        val sinK = AtRestStore.forApp(d, libro(), { AtRestStore.activado(false, d) }) { null }
        assertFailsWith<java.io.IOException> { sinK.write("nexo_nuevo.json", "secreto") }
        assertFalse(File(d, "nexo_nuevo.json").exists())
        assertTrue(AtRestStore.puedeCrearDek(d), "la DEK nueva se puede crear")
    }

    @Test fun empezarDeNuevoSinNadaQueApartarNoFalla() {
        val d = tmp()
        val dest = AtRestStore.apartarCifrado(d, 5L)
        assertNotNull(dest)
        assertTrue(AtRestStore.puedeCrearDek(d))
    }

    @Test fun aliasDeEnvolturaSoloElPropio() {
        // frío 2 (h5): la pref «wrap» se puede plantar; solo vale el alias propio o el de un «Empezar de nuevo» (nunca pisa otra llave)
        val base = "nexo_at_rest_wrap_v1"
        assertTrue(AtRestStore.aliasEnvolturaValido(base, base))
        assertTrue(AtRestStore.aliasEnvolturaValido(base + "_1734760000000", base))
        assertFalse(AtRestStore.aliasEnvolturaValido("nexo_fe_veto", base))
        assertFalse(AtRestStore.aliasEnvolturaValido(base + "_x", base))
        assertFalse(AtRestStore.aliasEnvolturaValido(base + "_", base))
    }

    @Test fun borrarCuentaQuitaLoApartado() {
        // frío 2 (h6): el borrado de cuenta quita también lo apartado (datos y DEK vieja); la cuenta nueva vuelve a empezar sin exigencia
        val d = tmp(); val k = key(); val s = AtRestStore.forApp(d, libro(), { true }) { k }
        s.write("nexo_identity.json", "yo")
        val dest = AtRestStore.apartarCifrado(d, 5L); File(dest, "dek_vieja").writeText("x")
        File(d, "otra").mkdirs()
        AtRestStore.borrarApartados(d); AtRestStore.olvidarVisto(d)
        assertFalse(dest.exists()); assertTrue(File(d, "otra").exists())
        assertFalse(AtRestStore.hayApartado(d)); assertFalse(AtRestStore.activado(false, d))
    }
}
