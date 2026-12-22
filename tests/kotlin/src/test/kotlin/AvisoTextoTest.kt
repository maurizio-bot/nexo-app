import com.nexo.ble.AvisoTexto
import org.json.JSONObject
import java.io.IOException
import kotlin.test.*

/** F-72: «Ocultar el texto en los avisos» y el bloqueo de la app también en los avisos que pone el nativo (app congelada o cerrada). */
class AvisoTextoTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val G = "gr12345678"
    @BeforeTest @AfterTest fun limpiar() { AvisoTexto.clear() }
    private fun app(s: String) = AvisoTexto.fromApp(JSONObject(s))!!

    @Test fun sinSaberloOculto() {
        assertTrue(AvisoTexto.oculto(A))
        AvisoTexto.ensureLoaded { throw IOException("Keystore") }; assertTrue(AvisoTexto.oculto(A))
        AvisoTexto.ensureLoaded { null }; assertTrue(AvisoTexto.oculto(A))
        AvisoTexto.ensureLoaded { "roto" }; assertTrue(AvisoTexto.oculto(A))
        AvisoTexto.ensureLoaded { """{"all":false,"hid":["$B"]}""" }; assertFalse(AvisoTexto.oculto(A)); assertTrue(AvisoTexto.oculto(B))
    }
    @Test fun porChatYPorBloqueo() {
        AvisoTexto.set(app("""{"all":false,"hid":["${A.uppercase()}","$G","<x>"]}"""))
        assertTrue(AvisoTexto.oculto(A)); assertTrue(AvisoTexto.oculto("NXAAAAAAAA")); assertTrue(AvisoTexto.oculto(G)); assertFalse(AvisoTexto.oculto(B))
        assertTrue(AvisoTexto.oculto(""), "sin remitente y con algún chat oculto")
        AvisoTexto.set(app("""{"all":true,"hid":[]}""")); assertTrue(AvisoTexto.oculto(B))
        AvisoTexto.set(app("{}")); assertTrue(AvisoTexto.oculto(B), "sin decir nada claro: oculto")
        AvisoTexto.set(app("""{"all":false}""")); assertTrue(AvisoTexto.oculto(B), "sin la lista de chats: oculto")
    }
    @Test fun guardadoYLeido() {
        val t = AvisoTexto.json(app("""{"all":false,"hid":["$A"]}"""))
        AvisoTexto.ensureLoaded { t }; assertTrue(AvisoTexto.oculto(A)); assertFalse(AvisoTexto.oculto(B))
    }
    @Test fun muchosChatsNoSeRecortan() {
        val ids = (0 until 900).map { "nx" + it.toString().padStart(8, '0') }
        AvisoTexto.set(app(JSONObject().put("all", false).put("hid", org.json.JSONArray(ids)).toString())); assertTrue(ids.all { AvisoTexto.oculto(it) })
    }

    /** D-8: con qué clave se puede abrir el texto de cada contacto, y mi NEXO ID; sin saberlo o mal formado, nada (aviso genérico). */
    @Test fun clavesDeLosContactos() {
        assertEquals("", AvisoTexto.clave(A)); assertEquals("", AvisoTexto.yo)
        val t = AvisoTexto.json(app("""{"all":false,"hid":[],"yo":"${B.uppercase()}","k":{"$A":"BKe+/=","$G":"x","raro":"y","$B":""}}"""))
        AvisoTexto.ensureLoaded { t }
        assertEquals("BKe+/=", AvisoTexto.clave(A.uppercase())); assertEquals(B, AvisoTexto.yo)
        assertEquals("", AvisoTexto.clave(G)); assertEquals("", AvisoTexto.clave("raro")); assertEquals("", AvisoTexto.clave(B))
        AvisoTexto.set(app("""{"all":false,"hid":[],"yo":"<x>"}""")); assertEquals("", AvisoTexto.clave(A)); assertEquals("", AvisoTexto.yo)
    }
}
