import com.nexo.ble.BuscaContesta
import com.nexo.ble.BuscaFormato
import com.nexo.ble.BuscaRecibe
import com.nexo.ble.GwPrueba
import org.json.JSONObject
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.test.*

/** F-165/F-166, pieza 5: lo que hace el nativo con una pregunta, en orden. El comprobante, el disco y el relé son de mentira. */
class BuscaRecibeTest {
    private val v = JSONObject(java.io.File("../vectores/busca_formato.json").readText()); private val q = v.getJSONObject("pregunta")
    private val claro = JSONObject(q.getString("claro")); private val H = 3_600_000L
    private val BASE = ByteArray(32) { 7 }; private val DIA = q.getString("dia"); private val T = claro.getLong("ts") * 1000
    private fun un(s: String) = Base64.getDecoder().decode(s)
    private fun a64(b: ByteArray) = Base64.getEncoder().encodeToString(b)
    private fun sha(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray())

    private fun pregunta(i: Int, clase: String = "correo", dia: String = DIA, iv: Int = i): String {
        val texto = q.getString("claro").replace(claro.getString("rid"), a64(sha("rid $i").copyOf(16))).toByteArray()
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(BuscaFormato.llave(clase, BASE), "AES"), GCMParameterSpec(128, sha("iv $iv").copyOf(12))); updateAAD(BuscaFormato.lv("nexo-bq-1", BuscaFormato.etiqueta(clase, BASE, dia).second, dia)) }
        return a64(byteArrayOf(1) + sha("iv $iv").copyOf(12) + c.doFinal(ByteBuffer.allocate(24576).putInt(texto.size).put(texto).array()))
    }

    // ----- el teléfono de mentira -----
    private var disco = ""; private val cajon = LinkedHashMap<String, String>(); private var retiradas: Set<String>? = setOf("ab"); private var malo = ""; private var primeraMala = false; private var miradas = 0
    private var red = true; private val publicado = ArrayList<Pair<String, String>>(); private val retos = ArrayList<String>(); private var certs = listOf(ByteArray(900)); private var fichas: BuscaRecibe.Ficha? = BuscaRecibe.Ficha("Ana", listOf(ByteArray(3000), ByteArray(0)), "a…@example.com", "")
    private var azares = 0; private val azar = { n: Int -> sha("azar ${azares++}").copyOf(n) }
    private val cuenta get() = BuscaContesta({ disco }, { disco = it; true })
    private val tel = object : BuscaRecibe.Telefono {
        override fun base(clase: String, dia: String) = if (dia.startsWith("2026-12")) BASE else null
        override fun retiradas() = this@BuscaRecibeTest.retiradas
        override fun comprueba(cert: List<ByteArray>, reto: ByteArray, retiradas: Set<String>, tope: () -> Boolean): String { miradas++; if (primeraMala) return "raíz desconocida"; if (!tope()) return GwPrueba.ESPERA; return malo }
        override fun guarda(id: String, contenido: String): Boolean { cajon[id] = contenido; return true }
        override fun lee(id: String) = cajon[id]
        override fun tira(id: String) { cajon.remove(id) }
        override fun cajon() = cajon.keys.toList()
        override fun ficha(clase: String) = fichas
        override fun certifica(reto: ByteArray): List<ByteArray>? { retos.add(a64(reto)); return certs.ifEmpty { null } }
        override fun secreto() = ByteArray(32) { 5 }
        override fun azar(n: Int) = this@BuscaRecibeTest.azar(n)
        override fun publica(buzon: ByteArray, contenido: String): Boolean { if (red) publicado.add(a64(buzon) to contenido); return red }
    }
    private val r get() = BuscaRecibe(cuenta, tel)
    private fun contesta(ms: Long = T, enLinea: Boolean = true) = r.contesta(ms, 10, 0, enLinea)

    @Test fun laBuenaQuedaPendienteYSeContestaUnaVez() {
        assertEquals(BuscaRecibe.PENDIENTE, r.llega(pregunta(1), "correo", DIA, T)); assertEquals(1, contesta()); assertEquals(claro.getString("buzR"), publicado.single().first)
        assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "correo", DIA, T)); assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1, iv = 99), "correo", DIA, T), "la misma, vuelta a cerrar"); assertEquals(1, miradas, "ni se comprueba"); assertEquals(0, contesta())
        assertEquals(listOf("correo" to java.time.Instant.ofEpochMilli(T).toString().substring(0, 10)), cuenta.puertas(T))
    }

    @Test fun loQueNoValeSeTiraSinDejarRastro() {
        malo = "otro reto"; assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "correo", DIA, T)); malo = ""
        assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "numero", DIA, T), "otra clase"); assertEquals(BuscaRecibe.FUERA, r.llega("AAAA", "correo", DIA, T)); assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "correo", "2027-01-05", T), "sin la base de ese mes")
        assertEquals(1, miradas); assertTrue(cajon.isEmpty()); assertEquals(0, contesta()); assertEquals(BuscaRecibe.PENDIENTE, r.llega(pregunta(1), "correo", DIA, T), "la buena con esa rid no se pierde")
    }

    @Test fun sinListaDeRetiradasEsperaYNoGasta() {
        retiradas = null; assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1), "correo", DIA, T)); assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1), "correo", DIA, T)); assertEquals(1, cajon.size); assertEquals(0, miradas)
        r.repasa(T); assertEquals(1, cajon.size); retiradas = setOf("ab"); r.repasa(T); assertTrue(cajon.isEmpty()); assertTrue(cuenta.esperan(T).isEmpty()); assertEquals(1, contesta())
    }

    @Test fun conElTopeDeLaHoraEsperaYLuegoSigue() {
        repeat(199) { cuenta.tope(T) }; for (i in 0 until 3) r.llega(pregunta(i), "correo", DIA, T)
        assertEquals(2, cajon.size); miradas = 0; r.repasa(T + 1000); assertEquals(1, miradas, "gastado: no se prueban las demás"); assertEquals(2, cajon.size)
        r.repasa(T + H); assertTrue(cajon.isEmpty()); assertEquals(3, contesta(T + H))
    }

    @Test fun laBasuraNoGastaDelTope() { primeraMala = true; for (i in 0 until 250) assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(i), "correo", DIA, T)); primeraMala = false; assertEquals(BuscaRecibe.PENDIENTE, r.llega(pregunta(300), "correo", DIA, T)) }

    @Test fun conLaColaLlenaNoSeGuardaMas() {
        retiradas = null; for (i in 0 until BuscaContesta.ESPERAN) r.llega(pregunta(i), "correo", DIA, T); assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(200), "correo", DIA, T)); assertEquals(BuscaContesta.ESPERAN, cajon.size)
        cajon["huérfana"] = "x"; r.repasa(T); assertEquals(BuscaContesta.ESPERAN, cajon.size, "lo que no está en la lista se tira")
        r.repasa(T + 9 * 24 * H); assertTrue(cajon.isEmpty())
    }

    @Test fun siLaClaseSeApagaNoSeContesta() { r.llega(pregunta(1), "correo", DIA, T); fichas = null; assertEquals(0, contesta()); fichas = BuscaRecibe.Ficha("Ana", listOf(ByteArray(0)), "", ""); assertEquals(0, contesta(), "tampoco si lo vuelve a encender"); assertTrue(publicado.isEmpty()) }

    @Test fun sinInternetSeParaYSigueLuego() {
        for (i in 0 until 3) r.llega(pregunta(i), "correo", DIA, T); red = false; assertEquals(0, contesta()); assertEquals(1, retos.size, "a la primera que no sale se deja"); red = true; assertEquals(3, contesta())
        certs = emptyList(); r.llega(pregunta(9), "correo", DIA, T); assertEquals(0, contesta(), "el chip no pudo"); certs = listOf(ByteArray(900)); assertEquals(1, contesta())
    }

    @Test fun siNoCabeBajaLaFotoYSiNoSeDeja() {
        certs = listOf(ByteArray(16_000)); r.llega(pregunta(1), "correo", DIA, T); assertEquals(1, contesta()); assertEquals(2, retos.toSet().size, "otro comprobante: ata la ficha entera")
        certs = listOf(ByteArray(20_000)); r.llega(pregunta(2), "correo", DIA, T); assertEquals(0, contesta()); certs = listOf(ByteArray(900)); assertEquals(0, contesta(), "no se queda dando vueltas")
    }

    @Test fun laRespuestaSeAbreConLaLlaveDeQuienBusca() { // el mismo cierre que los ejemplos, con el azar de aquí
        r.llega(pregunta(1), "correo", DIA, T); contesta(); val dia = java.time.Instant.ofEpochMilli(T).toString().substring(0, 10); val rid = sha("rid 1").copyOf(16)
        val p = BuscaFormato.puerta(ByteArray(32) { 5 }, "correo", dia); val x = BuscaFormato.Respuesta(rid, "Ana", ByteArray(3000), "a…@example.com", "", p.pb, p.pk, BuscaFormato.boleto(ByteArray(32) { 5 }, "correo", dia, rid))
        val et = BuscaFormato.etiqueta("correo", BASE, DIA).second; assertEquals(a64(BuscaFormato.reto(x, et, un(claro.getString("pkR")), un(claro.getString("buzR")))), retos.single())
        assertEquals(BuscaFormato.cierraRespuesta(x, certs, un(claro.getString("pkR")), un(claro.getString("buzR")), sha("azar 0"), sha("azar 1").copyOf(12)), publicado.single().second)
    }
}
