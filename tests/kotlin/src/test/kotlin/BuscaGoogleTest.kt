import com.nexo.ble.*
import org.json.JSONObject
import java.io.File
import java.util.Base64
import kotlin.test.*

/** F-165: el testigo de Google, comprobado en el nativo con los mismos ejemplos que la app (tests/vectores/correo_google.gen.cjs). */
class BuscaGoogleTest {
    @Test fun `de cada testigo dice lo mismo que la app`() {
        val v = JSONObject(File("../vectores/correo_google.json").readText()); val l = v.getJSONArray("casos"); assertTrue(l.length() > 30)
        for (i in 0 until l.length()) l.getJSONObject(i).let { c -> assertEquals(c.getString("motivo"), BuscaGoogle.motivo(c.getString("jwt"), v.getJSONArray("keys"), c.getString("aud"), Base64.getDecoder().decode(c.getString("pk")), c.getString("correo"), c.getLong("ms")), c.getString("nombre")) }
    }
}
