import com.nexo.ble.InviteLink
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

// 3129: enlace de invitación — solo nuestras direcciones, ID y código bien formados (la pantalla principal está exportada)
class InviteLinkTest {
    @Test fun aceptaLaPaginaYElEsquema() {
        assertEquals(Pair("nx1n36c283", "K7F3Q9WZ"), InviteLink.parse("https://maurizio-bot.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ"))
        assertEquals(Pair("nx1n36c283", "K7F3Q9WZ"), InviteLink.parse("https://maurizio-bot.github.io/nexo-app/i.html#nx1n36c283-k7f3q9wz"))
        assertEquals(Pair("nx1n36c283", "K7F3Q9WZ"), InviteLink.parse("https://Maurizio-Bot.github.io/nexo-app/i/?x=1#NX1N36C283-K7F3Q9WZ"))
        assertEquals(Pair("nx1n36c283", "K7F3Q9WZ"), InviteLink.parse("nexo://i/NX1N36C283-K7F3Q9WZ"))
        assertEquals(Pair("nx1n36c283", ""), InviteLink.parse("nexo://i/NX1N36C283"))
    }
    @Test fun rechazaLoAjeno() {
        assertNull(InviteLink.parse("https://otro.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ"))
        assertNull(InviteLink.parse("https://maurizio-bot.github.io.malo.com/nexo-app/i#NX1N36C283-K7F3Q9WZ"))
        assertNull(InviteLink.parse("https://maurizio-bot.github.io/otra/i#NX1N36C283-K7F3Q9WZ"))
        assertNull(InviteLink.parse("http://maurizio-bot.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ"))
        assertNull(InviteLink.parse("https://maurizio-bot.github.io/nexo-app/i#NX1N36C283-K7F3Q9W0")) // 0 no está en el alfabeto
        assertNull(InviteLink.parse("https://maurizio-bot.github.io/nexo-app/i#NX1N36C28-K7F3Q9WZ"))  // ID corto
        assertNull(InviteLink.parse("nexo://i/NX1N36C283-K7F3Q9WZ<script>"))
        assertNull(InviteLink.parse("nexo://x/NX1N36C283"))
        assertNull(InviteLink.parse(null))
        assertNull(InviteLink.parse("nexo://i/" + "A".repeat(400)))
    }
    // DOC2 #1/#2 (29-11): el nombre de quien invita tras «~» y el «referrer» de Google Play
    @Test fun nombreYReferrer() {
        val u = "https://maurizio-bot.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ~Ana%20L%C3%B3pez"
        assertEquals(Pair("nx1n36c283", "K7F3Q9WZ"), InviteLink.parse(u))
        assertEquals("Ana López", InviteLink.name(u))
        assertEquals("Ana", InviteLink.name("nexo://i/NX1N36C283-K7F3Q9WZ~Ana<b>1</b>").take(3))
        assertEquals("", InviteLink.name("https://maurizio-bot.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ"))
        assertEquals("", InviteLink.name("https://otro.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ~Ana"))
        assertEquals("nexo://i/NX1N36C283-K7F3Q9WZ~Ana", InviteLink.fromReferrer("inv%3DNX1N36C283-K7F3Q9WZ~Ana"))
        assertEquals("nexo://i/NX1N36C283-K7F3Q9WZ", InviteLink.fromReferrer("utm_source=x&inv=NX1N36C283-K7F3Q9WZ"))
        assertNull(InviteLink.fromReferrer("utm_source=google-play&utm_medium=organic"))
        assertNull(InviteLink.fromReferrer("inv=NX1N36C283-K7F3Q9W0"))
        assertNull(InviteLink.fromReferrer(null))
    }
    // Seguridad 07-12: tras «&2.» la clave de quien invita (80 cifras) y un secreto (39); el nombre no se lo come y el «referrer» lo conserva
    @Test fun claveYSecreto() {
        val k = "2" + "1".repeat(79); val sec = "3".repeat(39)
        val u = "https://maurizio-bot.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ~Ana&2.$k.$sec"
        assertEquals(Pair("nx1n36c283", "K7F3Q9WZ"), InviteLink.parse(u))
        assertEquals("Ana", InviteLink.name(u))
        assertEquals("$k.$sec", InviteLink.extra(u))
        assertEquals("$k.$sec", InviteLink.extra("nexo://i/NX1N36C283-K7F3Q9WZ~&2.$k.$sec"))
        assertEquals("", InviteLink.name("nexo://i/NX1N36C283-K7F3Q9WZ~&2.$k.$sec"))
        assertEquals("", InviteLink.extra("https://maurizio-bot.github.io/nexo-app/i#NX1N36C283-K7F3Q9WZ~Ana"))
        assertEquals("", InviteLink.extra("nexo://i/NX1N36C283-K7F3Q9WZ~Ana&2.$k.${sec}9"))
        val ref = "inv%3DNX1N36C283-K7F3Q9WZ~Ana%262.$k.$sec"
        assertEquals("nexo://i/NX1N36C283-K7F3Q9WZ~Ana&2.$k.$sec", InviteLink.fromReferrer(ref))
    }
}
