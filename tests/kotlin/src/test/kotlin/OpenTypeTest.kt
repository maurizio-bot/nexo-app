import com.nexo.ble.OpenType
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// I-S1 + T-A1 (auditoría 23-11): nombre saneado, «es APK» y tipo al abrir. Los casos son los MISMOS que comprueba la
// interfaz (tests/sim/abrirtipo.js con store_flag.js), así el nativo y la tienda deciden igual.
class OpenTypeTest {
    private val vec = JSONObject(File("../sim/opentype_vectors.json").readText())
    private val byExt = vec.getJSONObject("byExt")

    @Test fun casosCompartidos() {
        val casos = vec.getJSONArray("casos")
        assertTrue(casos.length() >= 20)
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i)
            val safe = OpenType.safeName(c.getString("name"))
            val tag = "caso $i (" + c.getString("name").take(30) + ")"
            assertEquals(c.getString("safe"), safe, "$tag nombre")
            assertTrue(safe.length <= 80, "$tag largo")
            assertEquals(c.getBoolean("apk"), OpenType.isApk(safe), "$tag apk")
            val open = OpenType.mimeFor(safe, c.getString("mime")) { e -> if (byExt.has(e)) byExt.getString(e) else null }
            assertEquals(c.getString("open"), open, "$tag tipo")
            // Solo una APK de nombre llega al instalador
            assertEquals(OpenType.isApk(safe), open == OpenType.APK, "$tag instalador")
        }
    }

    // 04-12: el contenido real manda (revisar adjuntos por su contenido real, aprobado 16-11)
    private fun b(vararg x: Int) = ByteArray(x.size) { x[it].toByte() }
    private fun s(t: String) = t.toByteArray(Charsets.ISO_8859_1)

    @Test fun contenidoReal() {
        val zip = b(0x50, 0x4B, 3, 4, 20, 0)
        val jpg = b(0xFF, 0xD8, 0xFF, 0xE0, 0, 16)
        val pdf = s("%PDF-1.7\n")
        val html = b(0xEF, 0xBB, 0xBF) + s("  <!DOCTYPE html><html><script>x</script>")
        val mp4 = b(0, 0, 0, 0x20) + s("ftypisom")
        val elf = b(0x7F) + s("ELF")
        // APK de verdad (ZIP) → instalador; «.apk» que no es ZIP → nunca al instalador
        assertEquals(OpenType.APK, OpenType.forContent(OpenType.APK, zip))
        assertEquals(OpenType.OCTET, OpenType.forContent(OpenType.APK, pdf))
        // foto/PDF/vídeo que lo son de verdad → igual
        assertEquals("image/jpeg", OpenType.forContent("image/jpeg", jpg))
        assertEquals("application/pdf", OpenType.forContent("application/pdf", pdf))
        assertEquals("video/mp4", OpenType.forContent("video/mp4", mp4))
        assertEquals("audio/mp4", OpenType.forContent("audio/mp4", mp4))
        assertEquals("image/heic", OpenType.forContent("image/heic", mp4))
        // disfrazados → octet-stream
        assertEquals(OpenType.OCTET, OpenType.forContent("image/jpeg", html))
        assertEquals(OpenType.OCTET, OpenType.forContent("application/pdf", zip))
        assertEquals(OpenType.OCTET, OpenType.forContent("image/png", pdf))
        assertEquals(OpenType.OCTET, OpenType.forContent("video/mp4", jpg))
        assertEquals(OpenType.OCTET, OpenType.forContent("application/zip", elf))
        // .txt con HTML se abre como texto (se ve el código, no se ejecuta)
        assertEquals("text/plain", OpenType.forContent("text/plain", html))
        // desconocido o sin bytes → no cambia (formatos raros no se rompen)
        assertEquals("image/bmp", OpenType.forContent("image/bmp", s("BM6\u0000")))
        assertEquals("application/pdf", OpenType.forContent("application/pdf", ByteArray(0)))
        // docx (ZIP) sigue como docx
        val docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        assertEquals(docx, OpenType.forContent(docx, zip))
    }
}
