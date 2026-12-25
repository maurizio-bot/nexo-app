import com.nexo.ble.NombresWeb
import org.json.JSONObject
import java.io.File
import java.nio.file.Files
import kotlin.test.*

/**
 * I3 E1 (diseño docs/diseños_grandes/I3.md): la lista blanca de nombres del nativo (NombresWeb.kt) da EXACTAMENTE lo mismo que su gemelo
 * de la app (src/core/nombres_archivo.js) con los vectores compartidos tests/vectores/nombres_web.json (los mismos que usa
 * tests/sim/nombresweb.js). Si se cambia una tabla sin la otra, falla.
 */
class NombresWebTest {
    private val v = JSONObject(File("../vectores/nombres_web.json").readText())
    private fun lista(k: String) = v.getJSONArray(k).let { a -> (0 until a.length()).map { a.getString(it) } }

    @Test fun buenosPasan() { for (n in lista("buenos")) assertNull(NombresWeb.motivo(n), "debía pasar: $n") }
    @Test fun malosSeNiegan() { for (n in lista("malos")) assertNotNull(NombresWeb.motivo(n), "debía negarse: " + n.take(40)) }
    @Test fun tablaIdenticaALaDelJson() {
        val t = v.getJSONArray("tabla")
        assertEquals((0 until t.length()).map { t.getJSONObject(it).getString("t") to t.getJSONObject(it).getString("re") }, NombresWeb.TABLA)
        val n = v.getJSONObject("nativo")
        val ex = n.getJSONArray("exactos"); val pr = n.getJSONArray("prefijos")
        assertEquals((0 until ex.length()).map { ex.getString(it) }.toSet(), NombresWeb.NATIVO_EXACTOS)
        assertEquals((0 until pr.length()).map { pr.getString(it) }, NombresWeb.NATIVO_PREFIJOS)
        assertEquals(v.getJSONObject("durable").getInt("max_largo"), NombresWeb.MAX_LARGO)
    }
    @Test fun tiposDeMotivo() {
        assertEquals("lista_negra", NombresWeb.motivo("../x"))
        assertEquals("lista_negra", NombresWeb.motivo(""))
        assertEquals("lista_negra", NombresWeb.motivo("a\u0000b"))
        assertEquals("lista_negra", NombresWeb.motivo("C:x.json"))
        assertEquals("lista_negra", NombresWeb.motivo("nexo_" + "a".repeat(200) + ".json"))
        assertEquals("nativo", NombresWeb.motivo("nexo_tor_key.json"))
        assertEquals("nativo", NombresWeb.motivo("nexo_netbg_cfg.json")) // encaja en la regex de fijos: el nativo gana
        assertEquals("fuera_tabla", NombresWeb.motivo("otro.json"))
        assertNull(NombresWeb.motivo("nexo_att_AbC_12.b64"))
    }
    @Test fun ningunaRegexDeLaTablaDejaPasarUnNombreNativo() {
        // la lista negra y NATIVO_SOLO ganan siempre, aunque una regex de la tabla encaje con el nombre
        for (n in NombresWeb.NATIVO_EXACTOS) assertNotEquals(null, NombresWeb.motivo(n), n)
    }
    @Test fun enlaceSimbolico() {
        val d = Files.createTempDirectory("nombresweb").toFile()
        try {
            val real = File(d, "real.json").also { it.writeText("{}") }
            val enl = File(d, "enlace.json")
            Files.createSymbolicLink(enl.toPath(), real.toPath())
            assertTrue(NombresWeb.esEnlace(enl)); assertFalse(NombresWeb.esEnlace(real)); assertFalse(NombresWeb.esEnlace(File(d, "no_existe.json")))
            assertTrue(NombresWeb.enDirectorio(real, d)); assertFalse(NombresWeb.enDirectorio(File(File(d, "sub"), "a.json"), d))
        } finally { d.deleteRecursively() }
    }
    // SEG-A etapa 2 (apagada): negar es un ERROR con su tipo, nunca «no existe» (la app empezaría de cero encima del archivo de verdad)
    @Test fun negarEsUnErrorConSuTipoYSigueApagado() {
        assertFalse(NombresWeb.NIEGA, "la etapa que niega se enciende solo con la sombra en 0 en diagnósticos reales")
        assertTrue("sin_comprobar" in NombresWeb.TIPOS, "lo que no se pudo comprobar también se cuenta: encendida, se negaría")
        for (t in NombresWeb.TIPOS) {
            assertNull(NombresWeb.negado(t), "apagada: $t pasa")
            assertEquals("nombre no permitido ($t)", NombresWeb.negado(t, niega = true))
        }
        assertNull(NombresWeb.negado(null, niega = true)) // un nombre bueno pasa también encendida
        assertEquals("nombre no permitido (lista_negra)", NombresWeb.negado(NombresWeb.motivo("../x"), niega = true))
    }
    @Test fun laClaseNuncaLlevaElNombre() {
        assertEquals("fenix+copia", NombresWeb.clase("nexo_fenix_nueva_copia.json")); assertEquals("vault", NombresWeb.clase("nexo_vault_msgs_v2_nx1n36c283.otro.json"))
        assertEquals("otra", NombresWeb.clase("nexo_nxabcdefgh.json")); assertEquals("otra", NombresWeb.clase("nexo_ana.json")); assertEquals("otra", NombresWeb.clase("../nexo_fenix"))
    }
    @Test fun totalPorTipoDeLaSombra() {
        val cero = NombresWeb.totales(null)
        assertEquals("lista_negra=0 nativo=0 fuera_tabla=0 enlace=0 fuera_dir=0 sin_comprobar=0", cero)
        val t = NombresWeb.suma(NombresWeb.suma(NombresWeb.suma(null, "nativo"), "fuera_tabla"), "nativo")
        assertEquals("lista_negra=0 nativo=2 fuera_tabla=1 enlace=0 fuera_dir=0 sin_comprobar=0", t)
        assertEquals(t, NombresWeb.totales(t)) // lo guardado se lee igual
        assertEquals(t, NombresWeb.suma(t, "nexo_av_nxabcdefgh.json")) // un tipo que no existe (o un nombre) nunca entra
        assertEquals(cero, NombresWeb.totales("basura x=1 nativo=abc nativo=-4"))
    }
}
