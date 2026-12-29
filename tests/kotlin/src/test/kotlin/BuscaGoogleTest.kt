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
    private fun testigo(c: JSONObject) = listOf(JSONObject().put("alg", "RS256").toString(), c.toString(), "x").joinToString(".") { Base64.getUrlEncoder().withoutPadding().encodeToString(it.toByteArray()) }
    private fun mio(vararg de: Pair<String, Any>) = BuscaGoogle.mio(testigo(JSONObject().put("iss", "https://accounts.google.com").put("aud", "A").put("email_verified", true).put("nonce", "N").put("email", "Yo.Mismo+x@Gmail.com").also { o -> de.forEach { o.put(it.first, it.second) } }), "A", "N")
    @Test fun `de la hoja sale mi correo en su forma unica, y solo si vale`() {
        assertEquals("yomismo@gmail.com" to "", mio()); assertEquals("ana@empresa.mx" to "", mio("email" to "ana@empresa.mx", "hd" to "empresa.mx"))
        assertEquals("" to "dominio", mio("email" to "ana@hotmail.com")); assertEquals("" to "aud", mio("aud" to "B")); assertEquals("" to "nonce", mio("nonce" to "otro")); assertEquals("" to "verificado", mio("email_verified" to "true"))
        assertEquals("" to "forma", BuscaGoogle.mio("no", "A", "N")); assertEquals("nonce", BuscaGoogle.mio(testigo(JSONObject().put("iss", "accounts.google.com").put("aud", "A").put("email_verified", true).put("email", "a@gmail.com")), "A", "").second)
    }
    @Test fun `el cliente web es el de la consola, en las dos versiones`() {
        val aud = Regex("AUD = \"([^\"]+)\"").find(File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/BuscaHome.kt").readText())!!.groupValues[1]
        for (f in listOf("google-services.json", "src/release/google-services.json")) { val l = JSONObject(File("../../android/app/$f").readText()).getJSONArray("client"); assertTrue(l.length() > 0)
            for (i in 0 until l.length()) assertEquals(aud, l.getJSONObject(i).getJSONArray("oauth_client").let { o -> (0 until o.length()).map { o.getJSONObject(it) }.first { it.getInt("client_type") == 3 }.getString("client_id") }) }
    }
}
