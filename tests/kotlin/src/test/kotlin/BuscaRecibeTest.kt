import com.nexo.ble.BuscaContesta
import com.nexo.ble.BuscaFormato
import com.nexo.ble.BuscaHora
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

/** F-165/F-166, pieza 5: lo que hace el nativo con una pregunta, en orden. El disco y el relé son de mentira; el comprobante, también, salvo donde se dice. */
class BuscaRecibeTest : FabricaChip() {
    private val v = JSONObject(java.io.File("../vectores/busca_formato.json").readText()); private val q = v.getJSONObject("pregunta")
    private val claro = JSONObject(q.getString("claro")); private val H = 3_600_000L; private val D = 24 * H
    private val BASE = ByteArray(32) { 7 }; private val FECHA = q.getString("dia"); private val T = claro.getLong("ts") * 1000
    private fun un(s: String) = Base64.getDecoder().decode(s)
    private fun a64(b: ByteArray) = Base64.getEncoder().encodeToString(b)
    private fun sha(s: String) = MessageDigest.getInstance("SHA-256").digest(s.toByteArray())

    /** [ts]: su hora. [cert]: los del chip para su reto; null = los del ejemplo. */
    private fun pregunta(i: Int, clase: String = "correo", dia: String = FECHA, iv: Int = i, ts: Long = T / 1000, buz: String = claro.getString("buzR"), cert: ((ByteArray) -> List<ByteArray>)? = null): String {
        val rid = sha("rid $i").copyOf(16); var t = q.getString("claro").replace(claro.getString("rid"), a64(rid)).replace("\"ts\":${T / 1000},", "\"ts\":$ts,").replace(claro.getString("buzR"), buz)
        if (cert != null) t = t.substringBefore("\"cert\":") + "\"cert\":[" + cert(MessageDigest.getInstance("SHA-256").digest(BuscaFormato.lv("nexo-bq-1", BuscaFormato.etiqueta(clase, BASE, dia).second, dia, rid, ts, un(claro.getString("pkR")), un(buz)))).joinToString(",") { "\"" + a64(it) + "\"" } + "]}"
        val texto = t.toByteArray()
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, SecretKeySpec(BuscaFormato.llave(clase, BASE), "AES"), GCMParameterSpec(128, sha("iv $iv").copyOf(12))); updateAAD(BuscaFormato.lv("nexo-bq-1", BuscaFormato.etiqueta(clase, BASE, dia).second, dia)) }
        return a64(byteArrayOf(1) + sha("iv $iv").copyOf(12) + c.doFinal(ByteBuffer.allocate(24576).putInt(texto.size).put(texto).array()))
    }

    // ----- el teléfono de mentira -----
    private var disco = ""; private val cajon = LinkedHashMap<String, String>(); private var retiradas: Set<String>? = setOf("ab"); private var malo = ""; private var miradas = 0
    private var red = BuscaRecibe.Salida.SI; private var conectado = true; private var desdeRed = 0L; private var sinLlaves = false; private var escribe = true; private var cuando = 0L; private var deVerdad = false; private var falla = false; private var rompe = false; private var lanza = false; private var mirando = false; private var guardada = ""; private val publicado = ArrayList<Pair<String, String>>(); private val retos = ArrayList<String>(); private var certs = listOf(ByteArray(900)); private var fichas: BuscaRecibe.Ficha? = BuscaRecibe.Ficha("Ana", listOf(ByteArray(3000), ByteArray(0)), "a…@example.com", "")
    private var azares = 0; private val azar = { n: Int -> sha("azar ${azares++}").copyOf(n) }
    private val cuenta get() = BuscaContesta({ if (lanza && mirando) throw IllegalStateException("disco sin abrir"); disco }, { if (escribe) disco = it; escribe })
    private val tel = object : BuscaRecibe.Telefono {
        override fun base(clase: String, dia: String) = if (sinLlaves) throw IllegalStateException("llaves sin abrir") else if (dia.startsWith("2026-12")) BASE else null
        override fun retiradas() = this@BuscaRecibeTest.retiradas
        override fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean): String {
            miradas++; this@BuscaRecibeTest.cuando = cuando
            if (deVerdad) { mirando = true; try { return GwPrueba.comprueba(cert, reto, AHORA, listOf(raiz.public), NUESTRAS, retiradas, tope = tope) } finally { mirando = false } }
            return malo.ifEmpty { if (!tope()) GwPrueba.ESPERA else "" }
        }
        override fun guarda(id: String, contenido: String): Boolean { cajon[id] = contenido; if (id.startsWith("r-")) guardada = contenido; return true }
        override fun lee(id: String) = cajon[id]
        override fun tira(id: String) { cajon.remove(id) }
        override fun cajon() = cajon.keys.toList()
        override fun ficha(clase: String) = if (falla) throw IllegalStateException("llaves sin abrir") else fichas
        override fun certifica(reto: ByteArray): List<ByteArray>? { retos.add(a64(reto)); return certs }
        override fun secreto() = ByteArray(32) { 5 }
        override fun azar(n: Int) = this@BuscaRecibeTest.azar(n)
        override fun conectado() = if (conectado) desdeRed else null
        override fun publica(clase: String, buzon: ByteArray, contenido: String): BuscaRecibe.Salida { if (rompe) escribe = false; if (red != BuscaRecibe.Salida.NO) publicado.add(a64(buzon) to contenido); return red }
    }
    private var r = BuscaRecibe(cuenta, tel)
    private fun h(ms: Long, el: Long = ms) = BuscaHora(Math.floorDiv(ms, D).toInt(), ms, el, 1)
    private fun contesta(ms: Long = T, enLinea: Boolean = true) = r.contesta(h(ms), enLinea)
    private fun BuscaRecibe.llega(c: String, clase: String, dia: String, ms: Long) = llega(c, clase, dia, h(ms)); private fun BuscaRecibe.repasa(ms: Long) = repasa(h(ms))
    private fun BuscaContesta.puertas(ms: Long) = puertas(h(ms)); private fun BuscaContesta.tope(ms: Long) = tope(h(ms)); private fun BuscaContesta.esperan(ms: Long) = esperan(h(ms)); private fun BuscaContesta.pendientes(ms: Long) = pendientes(h(ms))
    private fun BuscaContesta.apunta(p: BuscaContesta.Pendiente, ms: Long) = apunta(p, h(ms)); private fun BuscaContesta.contestada(id: String, ms: Long) = contestada(id, h(ms))

    @Test fun unSaltoDeLaHoraNoVaciaElCajon() {
        for (dias in listOf(8, 20, 400, -20)) {
            disco = ""; cajon.clear(); publicado.clear(); r = BuscaRecibe(cuenta, tel); retiradas = null; r.llega(pregunta(1), "correo", FECHA, T); retiradas = setOf("ab"); r.llega(pregunta(2), "correo", FECHA, T); red = BuscaRecibe.Salida.SIN_OK; contesta(); red = BuscaRecibe.Salida.SI
            assertEquals(2, cajon.size); val s = h(T + dias * D, T + H); cuenta.tope(s); r.repasa(s); assertEquals(2, cajon.size, "$dias: la que espera y la respuesta ya cerrada")
            val bien = h(T + 2 * H); r.repasa(bien); assertEquals(2, r.contesta(bien, true), "$dias"); assertEquals(2, publicado.drop(1).size); assertTrue(publicado[0] in publicado.drop(1), "la misma"); r.repasa(bien); assertTrue(cajon.isEmpty())
        }
    }
    @Test fun conLaHoraDeAquiMuyAtrasadaLoQueEsperaNoCaducaAlPonerseEnHora() { val antes = T - 20 * D; assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1), "correo", FECHA, antes)); r.repasa(h(T, antes + H)); assertEquals(1, contesta()) }

    @Test fun laBuenaQuedaPendienteYSeContestaUnaVez() {
        assertEquals(BuscaRecibe.PENDIENTE, r.llega(pregunta(1), "correo", FECHA, T)); assertEquals(1, contesta()); assertEquals(claro.getString("buzR"), publicado.single().first)
        assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "correo", FECHA, T)); assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1, iv = 99), "correo", FECHA, T), "la misma, vuelta a cerrar"); assertEquals(1, miradas, "ni se comprueba"); assertEquals(0, contesta())
        assertEquals(listOf("correo" to java.time.Instant.ofEpochMilli(T).toString().substring(0, 10)), cuenta.puertas(T))
    }

    @Test fun loQueNoValeSeTiraSinDejarRastro() {
        malo = "otro reto"; assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "correo", FECHA, T)); malo = ""
        assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "numero", FECHA, T), "otra clase"); assertEquals(BuscaRecibe.FUERA, r.llega("AAAA", "correo", FECHA, T)); assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(1), "correo", "2027-01-05", T), "sin la base de ese mes")
        assertEquals(1, miradas); assertTrue(cajon.isEmpty()); assertEquals(0, contesta()); assertEquals(BuscaRecibe.PENDIENTE, r.llega(pregunta(1, iv = 5), "correo", FECHA, T), "la buena con esa rid no se pierde")
    }

    @Test fun sinListaDeRetiradasEsperaYNoGasta() {
        retiradas = null; repeat(3) { assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1), "correo", FECHA, T)) }; assertEquals(1, cajon.size); assertTrue(cuenta.tope(T)); assertEquals(1, miradas, "la que ya espera no se mira otra vez")
        r.repasa(T); assertEquals(1, cajon.size); retiradas = setOf("ab"); r.repasa(T); assertTrue(cajon.isEmpty()); assertTrue(cuenta.esperan(T).isEmpty()); assertEquals(1, contesta())
    }

    @Test fun sinListaDeRetiradasLaBasuraNoLlenaLaCola() {
        retiradas = null; malo = "otro reto"; for (i in 0 until 60) assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(i), "correo", FECHA, T)); malo = ""
        for (i in 0 until 60) assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1, iv = 100 + i), "correo", FECHA, T)); assertEquals(1, cajon.size, "la misma, vuelta a cerrar, no ocupa otro sitio")
        assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(2, iv = 200), "correo", FECHA, T))
    }

    @Test fun conElTopeDeLaHoraEsperaYLuegoSigue() {
        repeat(199) { cuenta.tope(T) }; for (i in 0 until 3) r.llega(pregunta(i), "correo", FECHA, T)
        assertEquals(2, cajon.size); miradas = 0; r.repasa(T + 1000); assertEquals(0, miradas, "gastado: no se prueban"); assertEquals(2, cajon.size)
        r.repasa(T + H); assertTrue(cajon.isEmpty()); assertEquals(3, contesta(T + H))
    }

    private fun cadena(reto: ByteArray, firma: java.security.KeyPair = medio, serie: Long = 7) = listOf(cert(hoja, firma, desc(reto)), cert(medio, raiz, serie = serie), cert(raiz, raiz))
    // Con GwPrueba de verdad: una hoja falsa con el reto exacto y los de encima buenos, que son públicos
    @Test fun laBasuraNoGastaDelTope() {
        deVerdad = true; val falsa = ec(); for (i in 0 until 210) assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(i) { cadena(it, falsa) }, "correo", FECHA, T))
        assertEquals(BuscaRecibe.PENDIENTE, r.llega(pregunta(300) { cadena(it) }, "correo", FECHA, T)); assertEquals(1, contesta())
    }
    @Test fun laBasuraRepetidaNoSeMiraOtraVez() { malo = "otro reto"; repeat(20) { for (i in 0 until 5) r.llega(pregunta(i), "correo", FECHA, T) }; assertEquals(5, miradas) }
    @Test fun laRetiradaQueEsperabaNoSeContesta() {
        deVerdad = true; retiradas = null; assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1) { cadena(it, serie = 0xabcd) }, "correo", FECHA, T)); assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(2) { cadena(it) }, "correo", FECHA, T))
        retiradas = setOf("abcd"); r.repasa(T); assertEquals(1, contesta())
    }

    @Test fun conTrescientasPorContestarLasQueEsperanNoSePierden() {
        for (i in 0 until BuscaContesta.PENDIENTES) assertTrue(cuenta.apunta(BuscaContesta.Pendiente("x$i", ByteArray(16), "correo", FECHA, ByteArray(32), ByteArray(65), ByteArray(32)), T))
        assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1), "correo", FECHA, T)); r.repasa(T + H); assertEquals(1, cajon.size)
        for (i in 0 until BuscaContesta.PENDIENTES) cuenta.contestada("x$i", T); r.repasa(T + 2 * H); assertTrue(cajon.isEmpty()); assertEquals(1, contesta(T + 2 * H))
    }

    @Test fun conLaHoraDeAquiAtrasadaEsperaYNoSePierde() {
        val antes = T - 20 * H; assertEquals(BuscaRecibe.ESPERA, r.llega(pregunta(1), "correo", FECHA, antes)); r.repasa(antes + H); assertEquals(1, cajon.size); assertEquals(0, contesta(antes + H))
        r.repasa(T); assertTrue(cajon.isEmpty()); assertEquals(1, contesta())
    }

    @Test fun losCertificadosSeMiranALaHoraDeLaPregunta() { retiradas = null; r.llega(pregunta(1), "correo", FECHA, T); retiradas = setOf("ab"); r.repasa(T + 5 * D); assertEquals(T, cuando); assertEquals(1, contesta(T + 5 * D)) }

    @Test fun otraConLaMismaRidNoTapaLaBuena() { // con una llave filtrada se copia la rid en una pregunta propia
        val mia = a64(ByteArray(32) { 9 }); r.llega(pregunta(1, buz = mia), "correo", FECHA, T); assertEquals(BuscaRecibe.PENDIENTE, r.llega(pregunta(1), "correo", FECHA, T)); assertEquals(2, contesta()); assertEquals(setOf(mia, claro.getString("buzR")), publicado.map { it.first }.toSet())
    }

    @Test fun conLaColaLlenaNoSeGuardaMas() {
        retiradas = null; for (i in 0 until BuscaContesta.ESPERAN) r.llega(pregunta(i), "correo", FECHA, T); assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(200), "correo", FECHA, T)); assertEquals(BuscaContesta.ESPERAN, cajon.size)
        cajon["huérfana"] = "x"; r.repasa(T); assertEquals(BuscaContesta.ESPERAN, cajon.size, "lo que no está en la lista se tira")
        r.repasa(T + 9 * D); assertEquals(BuscaContesta.ESPERAN, cajon.size, "escondidas"); r.repasa(T + 10 * D); assertTrue(cajon.isEmpty())
    }

    @Test fun siLaClaseSeApagaNoSeContesta() { r.llega(pregunta(1), "correo", FECHA, T); fichas = null; assertEquals(0, contesta()); fichas = BuscaRecibe.Ficha("Ana", listOf(ByteArray(0)), "", ""); assertEquals(0, contesta(), "tampoco si lo vuelve a encender"); assertTrue(publicado.isEmpty()) }

    @Test fun sinInternetNoSeEmpiezaYSigueLuego() {
        for (i in 0 until 3) r.llega(pregunta(i), "correo", FECHA, T); conectado = false; assertEquals(0, contesta()); assertEquals(0, retos.size, "ni se crea la llave"); conectado = true
        red = BuscaRecibe.Salida.NO; assertEquals(0, contesta()); assertEquals(1, retos.size, "a la primera que no sale se deja"); red = BuscaRecibe.Salida.SI; assertEquals(3, contesta())
    }

    @Test fun siElChipNoPuedeNoSePierde() {
        r.llega(pregunta(9), "correo", FECHA, T); for (c in listOf(emptyList(), listOf(ByteArray(0)), List(11) { ByteArray(9) })) { certs = c; repeat(4) { assertEquals(0, contesta()) } }
        certs = listOf(ByteArray(900)); assertEquals(1, contesta())
    }

    @Test fun conEnLineaApagadoNoSeNotaCuandoVuelveLaRed() {
        r.llega(pregunta(1), "correo", FECHA, T); desdeRed = T + 5 * H + 1; assertEquals(0, contesta(T + 5 * H + 2, enLinea = false)); assertEquals(1, contesta(T + 6 * H + 2, enLinea = false))
    }
    @Test fun siElDiscoFallaDespuesDePublicarSaleLaMisma() {
        r.llega(pregunta(1), "correo", FECHA, T); rompe = true; contesta(); rompe = false; escribe = true; contesta(); assertEquals(2, publicado.size); assertEquals(1, publicado.toSet().size)
    }
    @Test fun sinFotoVaciaEnLaListaTambienSePruebaSinFoto() { fichas = BuscaRecibe.Ficha("Ana", listOf(ByteArray(8000)), "", ""); certs = listOf(ByteArray(12_000)); r.llega(pregunta(1), "correo", FECHA, T); assertEquals(1, contesta()) }
    @Test fun conLasLlavesSinAbrirLoQueEsperaSigue() {
        retiradas = null; r.llega(pregunta(1), "correo", FECHA, T); retiradas = setOf("ab"); sinLlaves = true; try { r.repasa(T) } catch (_: IllegalStateException) {}; assertEquals(1, cajon.size); assertEquals(BuscaRecibe.FUERA, r.llega(pregunta(2), "correo", FECHA, T))
        sinLlaves = false; r.repasa(T); assertEquals(1, contesta())
    }

    @Test fun unFalloDelTelefonoNoPierdeLaPregunta() { r.llega(pregunta(1), "correo", FECHA, T); falla = true; repeat(5) { assertEquals(0, contesta()) }; falla = false; assertEquals(1, contesta()) }

    @Test fun unaFichaQueNoCabeSeRecorta() {
        fichas = BuscaRecibe.Ficha("ñ".repeat(59) + "a😀b\ud83d", listOf(ByteArray(9000), ByteArray(100)), "a".repeat(400), "1".repeat(99)); r.llega(pregunta(1), "correo", FECHA, T); assertEquals(1, contesta())
        assertEquals("ñ".repeat(59) + "a", BuscaFormato.corta("ñ".repeat(59) + "a😀b", 120)); assertEquals("a😀", BuscaFormato.corta("a\udc00😀\ud83d", 120)); assertEquals("ab", BuscaFormato.corta("abc", 2))
    }

    @Test fun siElReleNoContestaSeMandaLaMismaYConTope() {
        r.llega(pregunta(1), "correo", FECHA, T); red = BuscaRecibe.Salida.SIN_OK; repeat(3) { contesta() }; r = BuscaRecibe(cuenta, tel); r.repasa(T); repeat(9) { contesta() }
        assertEquals(5, publicado.size); assertEquals(1, publicado.toSet().size, "otra distinta gastaría de lo que comprueba quien busca"); assertEquals(1, retos.size); r.repasa(T); assertTrue(cajon.isEmpty())
    }
    @Test fun siSeCierraEntrePublicarYApuntarSaleLaMisma() {
        r.llega(pregunta(1), "correo", FECHA, T); val antes = disco; contesta(); val tomada = publicado.single(); disco = antes; cajon["r-" + cuenta.pendientes(T).single()] = guardada
        assertEquals(1, contesta(T + D)); assertEquals(tomada, publicado.last())
    }
    @Test fun siApagaAlgoMientrasNoSeMandaLaVieja() {
        r.llega(pregunta(1), "correo", FECHA, T); red = BuscaRecibe.Salida.SIN_OK; contesta(); fichas = BuscaRecibe.Ficha("Ana", listOf(ByteArray(0)), "", ""); contesta(); assertEquals(2, publicado.toSet().size); assertEquals(2, retos.toSet().size)
    }

    @Test fun siNoCabeBajaLaFotoYSiNoSeDeja() {
        certs = listOf(ByteArray(16_000)); r.llega(pregunta(1), "correo", FECHA, T); assertEquals(1, contesta()); assertEquals(2, retos.toSet().size, "otro comprobante: ata la ficha entera")
        certs = listOf(ByteArray(20_000)); r.llega(pregunta(2), "correo", FECHA, T); assertEquals(0, contesta()); certs = listOf(ByteArray(900)); assertEquals(0, contesta(), "no se queda dando vueltas")
    }

    @Test fun laRespuestaSeAbreConLaLlaveDeQuienBusca() { // el mismo cierre que los ejemplos, con el azar de aquí
        r.llega(pregunta(1), "correo", FECHA, T); contesta(); val dia = java.time.Instant.ofEpochMilli(T).toString().substring(0, 10); val rid = sha("rid 1").copyOf(16)
        val p = BuscaFormato.puerta(ByteArray(32) { 5 }, "correo", dia); val x = BuscaFormato.Respuesta(rid, "Ana", ByteArray(3000), "a…@example.com", "", p.pb, p.pk, BuscaFormato.boleto(ByteArray(32) { 5 }, "correo", dia, rid))
        val et = BuscaFormato.etiqueta("correo", BASE, FECHA).second; assertEquals(a64(BuscaFormato.reto(x, et, un(claro.getString("pkR")), un(claro.getString("buzR")))), retos.single())
        assertEquals(BuscaFormato.cierraRespuesta(x, certs, un(claro.getString("pkR")), un(claro.getString("buzR")), sha("azar 0"), sha("azar 1").copyOf(12)), publicado.single().second)
    }

    // La red se cuenta con el tiempo encendido, no con la hora: pudo corregirse después de conectar
    @Test fun corregirLaHoraAlConectarNoDelataLaRed() {
        r.llega(pregunta(1), "correo", FECHA, h(T, 0)); desdeRed = 5 * H; assertEquals(0, r.contesta(h(T + 5 * H + 1000, 5 * H + 1000), false), "acaba de conectar"); assertEquals(1, r.contesta(h(T + 6 * H + 1000, 6 * H + 1000), false))
    }
    @Test fun unFalloDelDiscoAlGastarDelTopeNoTiraLaPregunta() {
        deVerdad = true; lanza = true; val p = pregunta(1) { cadena(it) }; assertEquals(BuscaRecibe.ESPERA, r.llega(p, "correo", FECHA, T)); lanza = false; r.repasa(T); assertEquals(1, contesta())
    }
}
