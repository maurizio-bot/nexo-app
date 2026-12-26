import com.nexo.ble.UpdateSpec
import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse

// Lógica PURA del actualizador automático (10-11): qué lanzamiento es «el último», cuándo ofrecer, qué URL se acepta.
class UpdateSpecTest {
    private val base = "https://github.com/maurizio-bot/nexo-app/releases/download"

    @Test fun parseaElNumeroDeBuild() {
        assertEquals(2984, UpdateSpec.parseBuild("nightly-2984"))
        assertNull(UpdateSpec.parseBuild("nightly-"))
        assertNull(UpdateSpec.parseBuild("v1.2.3"))
        assertNull(UpdateSpec.parseBuild("nightly-12a"))
        assertNull(UpdateSpec.parseBuild("nightly-99999999"))
        assertNull(UpdateSpec.parseBuild(null))
    }

    @Test fun soloOfreceUnoEstrictamenteMasNuevoConNumeroPropio() {
        assertTrue(UpdateSpec.isNewer(2984, 2985))
        assertFalse(UpdateSpec.isNewer(2985, 2985))
        assertFalse(UpdateSpec.isNewer(2986, 2985))
        assertFalse(UpdateSpec.isNewer(null, 2985))   // compilación local/«dev»: nunca se ofrece
        assertFalse(UpdateSpec.isNewer(2984, null))
    }

    @Test fun urlDePartidaSoloDeEsteRepositorio() {
        assertTrue(UpdateSpec.isAllowedStartUrl("$base/nightly-2985/nexo-nightly-2985-abc1234.apk"))
        assertFalse(UpdateSpec.isAllowedStartUrl("http://github.com/maurizio-bot/nexo-app/releases/download/nightly-2985/a.apk"))      // sin https
        assertFalse(UpdateSpec.isAllowedStartUrl("https://github.com/otro/nexo-app/releases/download/nightly-2985/a.apk"))             // otro repositorio
        assertFalse(UpdateSpec.isAllowedStartUrl("https://evil.com/maurizio-bot/nexo-app/releases/download/nightly-2985/a.apk"))      // otro host
        assertFalse(UpdateSpec.isAllowedStartUrl("https://github.com.evil.com/maurizio-bot/nexo-app/releases/download/nightly-1/a.apk"))
        assertFalse(UpdateSpec.isAllowedStartUrl("https://github.com/maurizio-bot/nexo-app/releases/download/nightly-2985/a.zip"))    // no es .apk
        assertFalse(UpdateSpec.isAllowedStartUrl("https://user@github.com/maurizio-bot/nexo-app/releases/download/nightly-1/a.apk"))  // con usuario
        assertFalse(UpdateSpec.isAllowedStartUrl("https://github.com:8443/maurizio-bot/nexo-app/releases/download/nightly-1/a.apk"))  // con puerto
        assertFalse(UpdateSpec.isAllowedStartUrl("$base/nightly-1/../../x.apk"))
        assertFalse(UpdateSpec.isAllowedStartUrl(null))
        assertFalse(UpdateSpec.isAllowedStartUrl("no es una url"))
    }

    @Test fun redireccionesSoloAHostsDeGithubPorHttps() {
        assertTrue(UpdateSpec.isAllowedRedirect("https://objects.githubusercontent.com/github-production-release-asset/abc?x=1"))
        assertTrue(UpdateSpec.isAllowedRedirect("https://release-assets.githubusercontent.com/github-production-release-asset/abc"))
        assertFalse(UpdateSpec.isAllowedRedirect("http://objects.githubusercontent.com/abc"))
        assertFalse(UpdateSpec.isAllowedRedirect("https://objects.githubusercontent.com.evil.com/abc"))
        assertFalse(UpdateSpec.isAllowedRedirect("https://evil.com/abc"))
        assertFalse(UpdateSpec.isAllowedRedirect(null))
    }

    private fun rel(tag: String, name: String = "nexo-$tag.apk", size: Long = 25_000_000, draft: Boolean = false, url: String? = null, body: String? = null): String {
        val u = url ?: "$base/$tag/$name"
        val b = if (body == null) "" else ",\"body\":" + org.json.JSONObject.quote(body)
        return """{"tag_name":"$tag","draft":$draft,"prerelease":true$b,"assets":[{"name":"$name","size":$size,"browser_download_url":"$u"}]}"""
    }

    // 3105 (dueño 15-11): novedades de cada versión (descripción del lanzamiento, formato de Google Play por idioma)
    @Test fun novedadesSoloEnFormatoDeGooglePlay() {
        val play = "<es-419>\n- Dos llamadas a la vez\n</es-419>\n<en-US>\n- Two calls at once\n</en-US>"
        val json = "[" + listOf(rel("nightly-3060", body = play), rel("nightly-3059", body = "**Full Changelog**: https://github.com/x/y/compare/a...b")).joinToString(",") + "]"
        val l = UpdateSpec.pickLatest(json)!!
        assertEquals(3060, l.build)
        assertTrue(l.notes.contains("Dos llamadas a la vez"))
        assertEquals("", UpdateSpec.notesOf(json, 3059))          // notas automáticas de GitHub: no son para el usuario
        assertTrue(UpdateSpec.notesOf(json, 3060).contains("Two calls"))
        assertEquals("", UpdateSpec.notesOf(json, 3001))          // no está en la lista
        assertEquals("", UpdateSpec.notesOf(json, null))
        assertEquals("", UpdateSpec.cleanNotes(null))
        assertEquals(UpdateSpec.MAX_NOTES_CHARS, UpdateSpec.cleanNotes("<es>" + "x".repeat(9000)).length)  // recortada
        assertFalse(UpdateSpec.cleanNotes("<es>\u0007hola\r\n</es>").contains("\u0007"))                  // sin caracteres de control
        assertEquals("", UpdateSpec.pickLatest("[" + rel("nightly-3061") + "]")!!.notes)                     // sin descripción
    }

    @Test fun eligeElNightlyDeNumeroMasAlto() {
        val json = "[" + listOf(rel("nightly-2983"), rel("nightly-2985"), rel("nightly-2984")).joinToString(",") + "]"
        val l = UpdateSpec.pickLatest(json)!!
        assertEquals(2985, l.build)
        assertEquals("nightly-2985", l.tag)
        assertEquals(25_000_000L, l.size)
        assertTrue(l.url.endsWith("/nightly-2985/nexo-nightly-2985.apk"))
    }

    @Test fun ignoraBorradoresEtiquetasAjenasYAdjuntosRaros() {
        assertNull(UpdateSpec.pickLatest("[" + rel("nightly-3000", draft = true) + "]"))                                  // borrador
        assertNull(UpdateSpec.pickLatest("[" + rel("v9") + "]"))                                                            // etiqueta ajena
        assertNull(UpdateSpec.pickLatest("[" + rel("nightly-3000", name = "x.zip") + "]"))                                  // sin .apk
        assertNull(UpdateSpec.pickLatest("[" + rel("nightly-3000", size = UpdateSpec.MAX_APK_BYTES + 1) + "]"))             // demasiado grande
        assertNull(UpdateSpec.pickLatest("[" + rel("nightly-3000", size = 0) + "]"))                                        // sin tamaño
        assertNull(UpdateSpec.pickLatest("[" + rel("nightly-3000", url = "https://evil.com/a.apk") + "]"))                  // URL de otro lado
        // uno malo con número alto no tapa a uno bueno
        val l = UpdateSpec.pickLatest("[" + rel("nightly-3000", url = "https://evil.com/a.apk") + "," + rel("nightly-2985") + "]")!!
        assertEquals(2985, l.build)
    }

    @Test fun jsonRotoOVacioNoRompe() {
        assertNull(UpdateSpec.pickLatest(null))
        assertNull(UpdateSpec.pickLatest(""))
        assertNull(UpdateSpec.pickLatest("{no es json"))
        assertNull(UpdateSpec.pickLatest("{}"))
        assertNull(UpdateSpec.pickLatest("[]"))
        assertNull(UpdateSpec.pickLatest("[1,2,null,\"x\"]"))
        assertNull(UpdateSpec.pickLatest("[" + "x".repeat(UpdateSpec.MAX_JSON_BYTES + 1) + "]"))
    }

    // F-214 (dueño 26-12: actualización más chica para los teléfonos de 64 bits). La de 64 bits se publica como «…-arm64.apk64».
    private val normal = "nexo-nightly-3930-abc1234.apk"
    private val chica = "nexo-nightly-3930-abc1234-arm64.apk64"
    private fun adj(name: String, size: Long, url: String = "$base/nightly-3930/$name") = """{"name":"$name","size":$size,"browser_download_url":"$url"}"""
    private fun lanz(vararg a: String) = """[{"tag_name":"nightly-3930","draft":false,"assets":[${a.joinToString(",")}]}]"""
    private val n = adj(normal, 44_000_000)
    private val c = adj(chica, 32_000_000)

    @Test fun losDeSesentaYCuatroBajanLaChicaEnCualquierOrden() {
        for (json in listOf(lanz(n, c), lanz(c, n))) {
            val l = UpdateSpec.pickLatest(json, true)!!
            assertEquals("$base/nightly-3930/$chica", l.url)
            assertEquals(32_000_000L, l.size)
            assertEquals(3930, l.build)
        }
    }

    @Test fun losDeTreintaYDosSiguenConLaNormalEnCualquierOrden() {
        for (json in listOf(lanz(n, c), lanz(c, n))) {
            val l = UpdateSpec.pickLatest(json, false)!!
            assertEquals("$base/nightly-3930/$normal", l.url)
            assertEquals(44_000_000L, l.size)
        }
    }

    @Test fun elProcesadorDecide() {
        assertTrue(UpdateSpec.esArm64(arrayOf("arm64-v8a")))
        assertFalse(UpdateSpec.esArm64(emptyArray()))              // 32 bits, o procesador de 64 con Android de 32
        assertFalse(UpdateSpec.esArm64(arrayOf("x86_64")))         // emulador: la chica no trae sus librerías
        assertFalse(UpdateSpec.esArm64(null))
    }

    @Test fun sinLaChicaONoValidaSeUsaLaNormal() {
        val malas = listOf(
            adj(chica, 0), adj(chica, UpdateSpec.MAX_APK_BYTES + 1),                                                       // tamaño
            adj(chica, 32_000_000, "https://evil.com/maurizio-bot/nexo-app/releases/download/nightly-3930/$chica"),        // otro sitio
            adj(chica, 32_000_000, "$base/nightly-3929/$chica"),                                                           // de otro lanzamiento
            adj(chica, 32_000_000, "$base/nightly-3930/nexo-nightly-3930-fffffff-arm64.apk64"),                            // nombre y dirección no cuadran
            adj("nexo-nightly-3930-fffffff-arm64.apk64", 32_000_000), adj("nexo-nightly-3929-abc1234-arm64.apk64", 32_000_000),
            adj("x-$chica", 32_000_000), adj("$chica.exe", 32_000_000), adj("nexo-nightly-3930-abc1234-ARM64.apk64", 32_000_000),
            adj("nexo-nightly-3930-abc1234-arm64.apk64 ", 32_000_000), adj("nexo-nightly-3930-abc1234.apk64", 32_000_000))
        assertEquals("$base/nightly-3930/$normal", UpdateSpec.pickLatest(lanz(n), true)!!.url)
        for (m in malas) for (json in listOf(lanz(n, m), lanz(m, n))) assertEquals(m, "$base/nightly-3930/$normal", UpdateSpec.pickLatest(json, true)!!.url)
        for (m in malas) assertEquals(m, "$base/nightly-3930/$chica", UpdateSpec.pickLatest(lanz(m, c, n), true)!!.url)   // una mala no tapa a la buena
        assertNull(UpdateSpec.pickLatest(lanz(c), true))   // sin la normal no hay a qué volver: no se ofrece
    }

    @Test fun urlDePartidaDeLaChicaSoloConSuNombreExacto() {
        assertTrue(UpdateSpec.isAllowedStartUrl("$base/nightly-3930/$chica"))
        for (u in listOf(
            "$base/nightly-3930/a.apk64", "$base/nightly-3930/x-arm64.apk64", "$base/nightly-3930/$chica/", "$base/nightly-3930/$chica.exe",
            "$base/nightly-3929/$chica", "$base/nightly-3930/x/$chica", "$base/nightly-3930/../$chica", "$base/nightly-3930/$chica%0A", "$base/nightly-3930/%6eexo-nightly-3930-abc1234-arm64.apk64",
            "$base/nightly-3930/nexo-nightly-3930-ABC1234-arm64.apk64", "$base/nightly-3930/nexo-nightly-3930-abc12345-arm64.apk64",
            "http://github.com/maurizio-bot/nexo-app/releases/download/nightly-3930/$chica", "https://github.com/otro/nexo-app/releases/download/nightly-3930/$chica",
            "https://github.com.evil.com/maurizio-bot/nexo-app/releases/download/nightly-3930/$chica", "https://user@github.com/maurizio-bot/nexo-app/releases/download/nightly-3930/$chica"))
            assertFalse(u, UpdateSpec.isAllowedStartUrl(u))
    }

    @Test fun siFallaLaChicaSeBajaLaNormalYSiFallaLaNormalSeDice() {
        val uc = "$base/nightly-3930/$chica"; val un = "$base/nightly-3930/$normal"
        val pedidas = ArrayList<String>()
        fun baja(url: String, r: (String) -> String?): String? { pedidas.clear(); return UpdateSpec.conRespaldo(url) { pedidas.add(it); r(it) } }
        assertNull(baja(uc) { null }); assertEquals(listOf(uc), pedidas)                                                 // bien a la primera: una sola bajada
        for (m in listOf("http_404", "incomplete", "bad_redirect", "not_ours", "net")) {
            assertNull(baja(uc) { if (it == uc) m else null }); assertEquals(listOf(uc, un), pedidas)
        }
        assertEquals("net", baja(uc) { "net" }); assertEquals(listOf(uc, un), pedidas)
        assertEquals("http_404", baja(un) { "http_404" }); assertEquals(listOf(un), pedidas)                             // la normal no tiene respaldo
        assertTrue(UpdateSpec.isAllowedStartUrl(un))
    }

    // Las versiones YA instaladas (≤ 3922): copia literal de cómo eligen. No ven la chica, esté donde esté.
    @Test fun lasVersionesViejasSiguenConLaNormal() {
        fun viejaElige(json: String): String? {
            val a = org.json.JSONArray(json).getJSONObject(0).getJSONArray("assets")
            for (i in 0 until a.length()) { val o = a.optJSONObject(i) ?: continue; if (o.optString("name", "").lowercase().endsWith(".apk")) return o.optString("browser_download_url", "") }
            return null
        }
        for (json in listOf(lanz(n, c), lanz(c, n))) assertEquals("$base/nightly-3930/$normal", viejaElige(json))
    }
}
