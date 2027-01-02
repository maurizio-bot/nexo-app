import com.nexo.ble.*
import org.json.JSONArray
import org.json.JSONObject
import java.security.*
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import kotlin.test.*

/** F-165/F-166: el nativo entero entre dos teléfonos y un relé: buscar, encontrar, solicitar, aceptar. Disco, chip, relé y Google, de mentira; lo demás, de verdad. */
class BuscaNodoTest {
    private val D = 86_400_000L; private val M = 60_000L; private var ms = 1_800_000_000_000L + 3_600_000L; private val T0 = ms
    private fun a64(x: ByteArray) = Base64.getEncoder().encodeToString(x)
    private fun un(s: String) = Base64.getDecoder().decode(s)
    private class Cuenta { val par = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        private fun f(n: java.math.BigInteger) = n.toByteArray().let { x -> ByteArray(maxOf(0, 32 - x.size)) + x.takeLast(32).toByteArray() }
        val k = (par.public as ECPublicKey).w.let { byteArrayOf(4) + f(it.affineX) + f(it.affineY) }; val id = BuscaFormato.idDe(k)
        fun firma(d: ByteArray): ByteArray = Signature.getInstance("SHA256withECDSAinP1363Format").run { initSign(par.private); update(d); sign() } }
    /** Guarda lo que le mandan y lo da a quien lo pide. */
    private inner class Rele { val evs = ArrayList<JSONObject>(); val cs = ArrayList<C>(); var va = true; var gota = false
        inner class C(val de: String, val texto: (String) -> Unit, val cierra: () -> Unit) : BuscaRed.Sock {
            var pide = emptySet<String>(); var cerrado = false; val todo = HashSet<String>(); var mando = 0
            private fun toca(e: JSONObject) = e.getJSONArray("tags").getJSONArray(0).getString(1) in pide
            fun da(e: JSONObject) { if (!cerrado && toca(e)) texto(JSONArray(listOf("EVENT", BuscaRed.SUB)).put(e).toString()) }
            override fun send(t: String): Boolean { if (cerrado || !va) return false; val j = JSONArray(t); when (j.getString(0)) {
                "REQ" -> { pide = (2 until j.length()).flatMap { i -> j.getJSONObject(i).getJSONArray("#p").let { p -> List(p.length()) { p.getString(it) } } }.toSet(); todo.addAll(pide); evs.toList().forEach { da(it) }; texto(JSONArray(listOf("EOSE", BuscaRed.SUB)).toString()) }
                "EVENT" -> { val e = JSONObject(j.getJSONObject(1).toString()); mando++; evs.add(e); texto(JSONArray(listOf("OK", e.getString("id"), true, "")).toString()); cs.toList().forEach { it.da(e) } } }; return true }
            var lista: ((Boolean) -> Unit)? = null; override fun conecta(lista: (Boolean) -> Unit) { if (gota) this.lista = lista else lista(true) }
            override fun close() { cerrado = true } } }
    private val rele = Rele(); private val otro = Rele()
    private val rsa = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair(); private val rsaP = rsa.public as java.security.interfaces.RSAPublicKey
    private fun b64u(x: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(x)
    private fun testigoDe(correo: String, k: ByteArray): String { val nonce = b64u(Secp256k1.sha256(("NEXBEAT-CORREO-NONCE-v1|" + a64(k)).toByteArray()))
        val t = b64u("""{"alg":"RS256","kid":"k1"}""".toByteArray()) + "." + b64u(JSONObject().put("iss", "accounts.google.com").put("aud", "x").put("email", correo).put("email_verified", true).put("nonce", nonce).put("iat", ms / 1000).toString().toByteArray())
        return t + "." + b64u(Signature.getInstance("SHA256withRSA").run { initSign(rsa.private); update(t.toByteArray()); sign() }) }
    private inner class Tel(val yo: String, val nombre: String) : BuscaNodo.Tel, BuscaCaja.Disco {
        val cta = Cuenta(); val disco = HashMap<String, String>(); val cola = ArrayDeque<() -> Unit>(); val avisos = ArrayList<String>(); var cambios = 0; var jwt: String? = null; val notas = ArrayList<String>(); var muertos = false
        val elegido = HashMap<String, String>(); override var busca = true; override var encontrar = true; var n = BuscaNodo(this, this); var parada = false; var chipVale: Boolean? = true
        var rota = ""; override fun lee(n: String): String? { if (rota.isNotEmpty() && n.startsWith(rota)) throw java.io.IOException("sin llave"); return disco[n] }; val orden = ArrayList<String>(); override fun escribe(n: String, t: String) { orden.add(n); disco[n] = t }; override fun llave() = true
        override fun hora() = BuscaHora(20_000 + Math.floorDiv(ms - T0, D).toInt(), ms, ms - T0 + 1_000, 1)
        val toco = ArrayList<String>(); var suena = emptySet<String>(); override fun timbra(h: String) { toco.add(h) }; override fun timbres(l: Set<String>) { suena = l }
        override fun azar(n: Int) = ByteArray(n).also { SecureRandom().nextBytes(it) }
        override fun certifica(reto: ByteArray) = listOf(reto)
        override fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean) = if (!cert[0].contentEquals(reto)) "no" else if (tope()) "" else GwPrueba.ESPERA
        var fallaLista = 0; override fun bajaRetiradas(): Set<String>? = if (fallaLista-- > 0) null else emptySet()
        /** "suyo" = el de verdad para esa llave. */
        var dado = ""; override fun testigo(correo: String, k: ByteArray) = if (jwt == "suyo") testigoDe(correo, k).also { dado = it } else jwt
        /** Las llaves de Google que hay guardadas, y las que da al bajarlas otra vez. */
        var guardadas = "k1"; var bajo = 0; var hayGoogle = true; override fun google(nuevas: Boolean): JSONObject? { bajo++; if (!hayGoogle) return null; if (nuevas) guardadas = "k1"; return JSONObject().put("aud", "x").put("keys", JSONArray(listOf(JSONObject().put("kid", guardadas).put("kty", "RSA").put("n", b64u(rsaP.modulus.toByteArray().let { if (it[0] == 0.toByte()) it.drop(1).toByteArray() else it })).put("e", b64u(rsaP.publicExponent.toByteArray()))))) }
        override fun elige(clase: String) = elegido[clase]
        var usa = listOf("wss://a"); override fun reles() = usa; var otra = 0L; override fun otraVez(ms: Long) { otra = ms }
        override fun abre(url: String, texto: (String) -> Unit, cierra: () -> Unit) = (if (url == "wss://b") otro else rele).let { r -> if (r.va) r.C(yo, texto, cierra).also { r.cs.add(it) } else null }
        override fun chip() = chipVale; override fun pais() = "MX";
        override fun lento(f: () -> Unit): Boolean { cola.add(f); return true }
        override fun rapido(f: () -> Unit): Boolean { f(); return true }
        override fun aviso(acepta: Boolean, id: String, nombre: String) { avisos.add("$acepta $id $nombre") }
        override fun cambio() { cambios++ }
        override fun nota(t: String) { notas.add(t) }; val trazas = ArrayList<String>(); override fun traza(t: String) { trazas.add(t) }
        fun corre() { if (!parada) while (cola.isNotEmpty()) cola.removeFirst()() }
        /** El proceso muere: queda solo el disco. */
        fun muere() { n.para(); cola.clear(); n = BuscaNodo(this, this) }
        fun pide(que: String, vararg o: Pair<String, Any>): JSONObject { var r: JSONObject? = null; n.pide(que, JSONObject(o.toMap())) { r = it }; if (r == null) corre(); return assertNotNull(r) }
        fun firma(r: JSONObject) = pide("firma", "ref" to r.getString("ref"), "sg" to a64(cta.firma(un(r.getString("dato"))))).getBoolean("ok")
    }
    private val ana = Tel("ana", "Ana"); private val beto = Tel("beto", "Beto"); private val mes = BuscaPide.utc(T0).substring(0, 7); private val base = "07".repeat(32)
    /** Cada minuto miran los dos y se vacía lo que les llegó. */
    private fun pasa(min: Int = 1) = repeat(min) { ms += M; for (x in listOf(ana, beto)) x.n.mira(); repeat(3) { ana.corre(); beto.corre() } }
    private fun mueren() { ana.muere(); beto.muere() }
    private fun aparece(clase: String, a: Int = 1, b: String = base, en: Int = 1) = beto.pide("ajustes", "a" to a, "en" to en, "ficha" to mapOf("nombre" to "Beto", "fotos" to listOf(a64(ByteArray(9) { 1 }))), "bases" to mapOf(clase to mapOf(mes to b)))
    private fun hay() = ana.pide("lista").getJSONArray("l").let { l -> if (l.length() == 0) JSONArray() else l.getJSONObject(0).getJSONArray("hay") }
    private fun busca(clase: String) = ana.pide("busca", "clase" to clase, "base" to base, "mes" to mes, "valor" to "beto@gmail.com").also { assertEquals("nueva", it.getString("como")) }.getString("rid")
    private fun manda(rid: String) = ana.pide("manda", "rid" to rid, "n" to 1, "k" to a64(ana.cta.k), "nombre" to "Ana", "foto" to "")
    private fun acepta() = beto.pide("acepta", "suK" to a64(ana.cta.k), "k" to a64(beto.cta.k), "nombre" to "Beto")

    @Test fun `N1 busca, encuentra, solicita, acepta y se tienen, muriendo el proceso entre paso y paso`() {
        for (clase in listOf("numero", "correo")) {
            ana.disco.clear(); beto.disco.clear(); mueren(); rele.evs.clear(); ana.avisos.clear(); beto.avisos.clear(); beto.jwt = "suyo"; beto.elegido["correo"] = "beto@gmail.com"
            if (clase == "correo") assertTrue(beto.pide("elige", "clase" to "correo").getBoolean("ok"))
            assertTrue(aparece(clase).getBoolean("ok")); mueren(); val rid = busca(clase); mueren(); pasa(2); mueren(); pasa(2)
            val x = hay().getJSONObject(0); assertEquals("Beto", x.getString("nombre")); assertEquals(a64(ByteArray(9) { 1 }), x.getString("foto")); assertFalse(x.getBoolean("enviada")); assertFalse(x.has("cm") || x.has("nm")); mueren()
            assertTrue(ana.firma(manda(rid))); mueren(); pasa(2); assertTrue(hay().getJSONObject(0).getBoolean("enviada")); assertTrue(manda(rid).getBoolean("ok"), "una sola")
            assertEquals(listOf("false ${ana.cta.id} Ana"), beto.avisos); mueren(); val s = beto.pide("llegadas").getJSONArray("l").getJSONObject(0); assertEquals(clase, s.getString("clase")); assertEquals(a64(ana.cta.k), s.getString("k")); assertFalse(s.getBoolean("acepta"))
            assertTrue(beto.pide("recogido", "ref" to s.getString("ref")).getBoolean("ok")); assertEquals(0, beto.pide("llegadas").getJSONArray("l").length()); mueren()
            assertTrue(beto.firma(acepta())); mueren(); assertTrue(acepta().getBoolean("ok"), "murió antes de apuntarlo: ya está dado"); pasa(2); assertEquals(listOf("true ${beto.cta.id} Beto"), ana.avisos); mueren()
            val y = ana.pide("llegadas").getJSONArray("l").getJSONObject(0); assertTrue(y.getBoolean("acepta")); assertEquals(a64(beto.cta.k), y.getString("k")); assertEquals("beto@gmail.com", y.getString("valor")); assertEquals(if (clase == "correo") beto.dado else "", y.getString("jwt"))
            assertTrue(ana.pide("recogido", "ref" to y.getString("ref")).getBoolean("ok")); mueren(); pasa(2); assertEquals(0, ana.pide("llegadas").getJSONArray("l").length()); assertEquals(1, ana.avisos.size); assertEquals(1, beto.avisos.size)
            assertTrue(ana.notas.isEmpty() && beto.notas.isEmpty(), "${ana.notas} ${beto.notas}")
        }
    }
    @Test fun `N2 cada cosa por su conexion`() {
        aparece("numero"); val rid = busca("numero"); pasa(2); ana.firma(manda(rid)); pasa(2); beto.firma(acepta()); pasa(2); ana.pide("ajustes", "a" to 1, "bases" to mapOf("correo" to mapOf(mes to "08".repeat(32)))); pasa(2)
        val et = BuscaFormato.etiqueta("correo", ByteArray(32) { 8 }, BuscaPide.utc(ms)).second.let { Secp256k1.hex(it) }; val suya = rele.cs.filter { it.de == "ana" && et in it.todo }; assertTrue(suya.isNotEmpty())
        assertTrue(suya.all { it.mando == 0 && it.todo.size == 4 }, "por la de mi etiqueta no sale ni se escucha nada de lo que busco"); assertTrue(rele.cs.any { it.de == "ana" && it.mando > 0 })
    }
    @Test fun `N3 un unico ajuste, y lo apagado ni contesta ni escucha`() {
        aparece("numero"); pasa(); assertTrue(rele.cs.any { it.de == "beto" && !it.cerrado }); aparece("numero", a = 0); pasa(); assertTrue(rele.cs.none { it.de == "beto" && !it.cerrado })
        busca("numero"); pasa(3); assertEquals(0, hay().length()); aparece("numero"); pasa(3); assertEquals(1, hay().length(), "vuelve a aparecer")
        aparece("numero", b = "09".repeat(32)); val antes = rele.evs.size; pasa(3); assertEquals(antes, rele.evs.size, "otro número: lo del anterior se olvida")
    }
    @Test fun `N7 sin ensenar que esta en linea no contesta al momento`() { aparece("numero", en = 0); pasa()
        // Su hora empieza donde diga su secreto, al azar: la prueba, siempre a los cinco minutos de empezada
        val fase = BuscaFormato.fase(Secp256k1.unhex(beto.disco.entries.single { "secreto" in it.key }.value), BuscaPide.utc(ms)); ms += 65 * M - Math.floorMod(ms + fase, 60 * M); busca("numero"); pasa(3); assertEquals(0, hay().length()); pasa(62); assertEquals(1, hay().length())
    }
    @Test fun `N4 el si sale aunque ya no aparezca`() {
        aparece("numero"); val rid = busca("numero"); pasa(2); ana.firma(manda(rid)); pasa(2); aparece("numero", a = 0); pasa(); beto.firma(acepta()); pasa(3)
        assertEquals(1, ana.avisos.size); assertTrue(rele.cs.none { it.de == "beto" && !it.cerrado }, "y luego cierra")
    }
    @Test fun `N5 sin testigo o ya caducada lo dice, y apagado no hace nada`() {
        beto.elegido["correo"] = "beto@gmail.com"; beto.pide("elige", "clase" to "correo"); assertEquals("beto@gmail.com", beto.pide("estado").getJSONObject("mio").getString("correo")); aparece("correo"); val rid = busca("correo"); pasa(2); ana.firma(manda(rid)); pasa(2)
        assertEquals("testigo", acepta().getString("falta")); ms += 4 * D; assertEquals("solicitud", acepta().getString("falta"))
        val c = Tel("caro", "Caro"); c.busca = false; c.encontrar = false; c.n.mira(); c.corre(); c.n.mira(); c.corre(); assertTrue(rele.cs.none { it.de == "caro" }); assertFalse(c.disco.keys.any { "secreto" in it }); assertEquals("no aquí", c.pide("busca", "clase" to "correo", "base" to base, "mes" to mes, "valor" to "x@y").getString("como"))
    }
    @Test fun `N6 lista, estado y llegadas no esperan a los reles`() {
        ana.n.mira(); ana.parada = true; for (q in listOf("estado", "lista", "llegadas")) { var r: JSONObject? = null; ana.n.pide(q, JSONObject()) { r = it }; assertNotNull(r, q) }
    }
    @Test fun `N11 al abrirse una conexion sale lo que la esperaba, sin aguardar al minuto, y en cola solo hay un repaso`() {
        rele.gota = true; val rid = busca("numero"); ana.corre(); val c = rele.cs.single { it.de == "ana" }; assertEquals(0, c.mando); assertEquals(1, ana.pide("lista").getJSONArray("l").length()); c.lista!!(true); ana.corre(); assertTrue(c.mando > 0, rid)
        repeat(50) { ana.n.mira() }; assertEquals(1, ana.cola.size); ana.corre(); ana.n.mira(); assertEquals(1, ana.cola.size)
    }
    @Test fun `N8 lo elegido tiene que ser 0 o 1`() {
        aparece("numero", a = 0); assertFalse(beto.pide("ajustes", "a" to mapOf("porCorreo" to 1)).getBoolean("ok")); assertFalse(beto.pide("ajustes").getBoolean("ok")); pasa(); assertTrue(rele.cs.none { it.de == "beto" && !it.cerrado })
    }
    @Test fun `N9 si ahora no se pueden leer mis solicitudes, se vuelve a mirar enseguida`() {
        aparece("numero"); val rid = busca("numero"); pasa(2); ana.firma(manda(rid)); pasa(2); ana.muere(); ana.rota = "nexo_busca_t_"; pasa(); ana.rota = ""; beto.firma(acepta()); pasa(3); assertEquals(1, ana.avisos.size)
    }
    @Test fun `N10 por correo, un si sin testigo ni se avisa`() {
        beto.elegido["correo"] = "beto@gmail.com"; beto.pide("elige", "clase" to "correo"); aparece("correo"); beto.jwt = ""; val rid = busca("correo"); pasa(2); ana.firma(manda(rid)); pasa(2); beto.firma(acepta()); pasa(2); assertTrue(ana.avisos.isEmpty())
    }
    private fun porCorreo() { beto.elegido["correo"] = "beto@gmail.com"; beto.pide("elige", "clase" to "correo"); aparece("correo"); val rid = busca("correo"); pasa(2); ana.firma(manda(rid)); pasa(2) }
    @Test fun `N12 por correo se avisa solo cuando Google dice que es suyo, aunque haya que esperarlo`() {
        beto.jwt = "suyo"; porCorreo(); ana.hayGoogle = false; ana.guardadas = "vieja"; beto.firma(acepta()); pasa(3); assertTrue(ana.avisos.isEmpty()); assertEquals(1, ana.pide("llegadas").getJSONArray("l").length()); mueren(); pasa(2); assertTrue(ana.avisos.isEmpty())
        ana.hayGoogle = true; pasa(5); assertEquals(listOf("true ${beto.cta.id} Beto"), ana.avisos); assertEquals("k1", ana.guardadas, "con la lista vieja, la baja otra vez"); val n = ana.bajo; pasa(5); assertEquals(1, ana.avisos.size); assertEquals(n, ana.bajo)
    }
    @Test fun `N13 el testigo de otra cuenta no se avisa, y la app se entera`() {
        beto.jwt = testigoDe("beto@gmail.com", ana.cta.k); porCorreo(); beto.firma(acepta()); val n = ana.cambios; pasa(4); assertTrue(ana.avisos.isEmpty()); assertTrue(ana.cambios > n); assertEquals(1, ana.pide("llegadas").getJSONArray("l").length())
    }
    @Test fun `N14 al apagar o cambiar se olvida lo de antes, y luego se apunta`() {
        aparece("numero"); pasa(); beto.orden.clear(); aparece("numero", a = 0); val i = beto.orden.indexOfFirst { "contesta" in it }; assertTrue(i >= 0 && i < beto.orden.indexOfFirst { "ajustes" in it }, "${beto.orden}")
    }
    @Test fun `N15 lo que se pidio y no llego a hacerse tambien contesta, una vez`() {
        var n = 0; var r: JSONObject? = null; ana.n.pide("busca", JSONObject()) { n++; r = it }; assertEquals(0, n); ana.n.para(); assertEquals(1, n); assertFalse(r!!.getBoolean("ok")); ana.corre(); assertEquals(1, n); ana.n.pide("busca", JSONObject()) { n++ }; assertEquals(2, n)
    }
    /** El reloj del teléfono: mira cuando el nodo dijo, sin pasar de [s] segundos. */
    private fun segundos(s: Int) = repeat(s) { ms += 1000; for (x in listOf(ana, beto)) { x.otra -= 1000; if (x.otra <= 0) { x.n.mira(); x.corre() } }; repeat(3) { ana.corre(); beto.corre() } }
    @Test fun `N18 la pregunta sale a cada rele en cuanto se abre, no a la hora`() {
        ana.usa = listOf("wss://a", "wss://b"); beto.usa = listOf("wss://b"); aparece("numero"); beto.corre(); otro.gota = true; busca("numero"); ana.corre(); assertEquals(1, rele.evs.size); assertEquals(0, otro.evs.size)
        otro.cs.single { it.de == "ana" }.lista!!(true); llegan(); assertEquals(1, hay().length())
    }
    @Test fun `N19 lo que falla se vuelve a intentar a los 5 segundos, en los dos lados`() {
        beto.fallaLista = 1; ana.fallaLista = 1; aparece("numero"); beto.corre(); assertTrue(beto.otra in 1..5_000, "${beto.otra}"); busca("numero"); llegan(); segundos(7); assertEquals(1, hay().length(), ana.trazas.joinToString("\n") + beto.trazas.joinToString("\n"))
    }
    @Test fun `N20 sin nada que falle mira al minuto, y tras 5 minutos fallando se espacia`() {
        aparece("numero"); pasa(2); assertEquals(60_000L, beto.otra); beto.muere(); beto.disco.keys.removeAll { "retiradas" in it }; beto.fallaLista = 10_000; beto.n.mira(); beto.corre(); segundos(290); val n = 10_000 - beto.fallaLista; assertTrue(n in 50..62, "$n"); segundos(900); assertTrue(10_000 - beto.fallaLista - n < 20, "${10_000 - beto.fallaLista - n}")
    }
    /** Los dos sin mirar: solo lo que traen las conexiones. */
    private fun llegan() = repeat(4) { ana.corre(); beto.corre() }
    @Test fun `N16 contesta en cuanto le llega, sin aguardar al minuto`() { aparece("numero"); pasa(2); busca("numero"); llegan(); assertEquals(1, hay().length()) }
    @Test fun `N21 sin internet no se cuenta nada, y en cuanto vuelve empieza de cero y mira el buzon`() {
        aparece("numero"); pasa(2)
        beto.n.red(null, false); beto.corre(); assertTrue(rele.cs.filter { it.de == "beto" }.all { it.cerrado }, "lo abierto por la red que se fue"); val antes = rele.cs.count { it.de == "beto" }
        busca("numero"); pasa(40); assertEquals(antes, rele.cs.count { it.de == "beto" }, "sin red no se intenta"); assertEquals(60_000L, beto.otra); assertEquals(0, hay().length())
        beto.n.red("wifi", false); llegan(); assertEquals(1, hay().length(), "la pregunta que llegó sin él estaba en el buzón: la contesta ya")
        // quien busca, lo mismo: lo que falló 40 minutos no cuenta
        rele.evs.clear(); mueren(); ana.disco.clear(); rele.va = false; busca("numero"); pasa(40); assertTrue(ana.otra > 5_000L, "${ana.otra}"); rele.va = true
        ana.n.red("datos", true); beto.n.red("wifi", true); llegan(); llegan(); assertEquals(1, hay().length(), "${ana.trazas.takeLast(4)}")
        // la misma red, sin nada nuevo que decir, no corta ni reabre
        val n = rele.cs.size; ana.n.red("datos", false); llegan(); assertEquals(n, rele.cs.size); ana.n.red("datos", true); llegan(); assertEquals(n, rele.cs.size); ana.n.red("wifi", false); llegan(); assertTrue(rele.cs.size > n, "otra red: lo de la vieja está muerto")
    }
    @Test fun `N22 al abrir la pantalla de buscar ya se conecta, la busqueda se queda esas conexiones, y sin buscar se cierran a los 2 minutos`() {
        aparece("numero"); pasa(2); fun de(q: String) = rele.cs.filter { it.de == q }
        assertTrue(ana.pide("prepara").getBoolean("ok")); ana.corre(); val c = de("ana").single(); assertFalse(c.cerrado); assertEquals(0, c.mando); assertEquals(0, rele.evs.size, "aún no se pregunta nada")
        ana.pide("prepara"); ana.corre(); assertEquals(1, de("ana").size, "una vez")
        busca("numero"); ana.corre(); assertEquals(1, de("ana").size, "por la misma"); assertEquals(1, c.mando); llegan(); assertEquals(1, hay().length())
        ana.disco.clear(); mueren(); rele.cs.clear(); ana.pide("prepara"); ana.corre(); pasa(1); assertFalse(de("ana").single().cerrado); pasa(2); assertTrue(de("ana").all { it.cerrado }, "sin buscar, se cierran"); pasa(3); assertEquals(1, de("ana").size)
        ana.chipVale = false; assertFalse(ana.pide("prepara").getBoolean("ok")); ana.corre(); assertEquals(1, de("ana").size, "este teléfono no puede buscar")
    }
    @Test fun `N23 me encuentran por mis dos numeros, cada uno por su conexion, y quitar o cambiar uno no toca al otro`() {
        val otra = "09".repeat(32); beto.elegido["numero"] = "+525511111111"; beto.elegido["numero2"] = "+525522222222"; for (c in listOf("numero", "numero2")) assertTrue(beto.pide("elige", "clase" to c).getBoolean("ok"))
        fun pon(b1: String, b2: String?) = beto.pide("ajustes", "a" to 1, "en" to 1, "ficha" to mapOf("nombre" to "Beto", "fotos" to listOf<String>()), "bases" to (mapOf("numero" to mapOf(mes to b1)) + (if (b2 == null) emptyMap() else mapOf("numero2" to mapOf(mes to b2)))))
        pon(base, otra); pasa(2); val e = beto.pide("estado"); assertTrue(e.getBoolean("numero") && e.getBoolean("numero2")); assertEquals(2, rele.cs.count { it.de == "beto" && !it.cerrado }); assertTrue(rele.cs.filter { it.de == "beto" }.let { l -> l[0].pide.intersect(l[1].pide).isEmpty() })
        fun porBase(b: String) = ana.pide("busca", "clase" to "numero", "base" to b, "mes" to mes, "valor" to "+525522222222").also { assertEquals("nueva", it.getString("como")) }.getString("rid")
        val rid = porBase(otra); pasa(2); assertEquals(1, hay().length()); assertTrue(ana.firma(manda(rid))); pasa(2)
        val s = beto.pide("llegadas").getJSONArray("l").getJSONObject(0); assertEquals("numero", s.getString("clase")); assertTrue(beto.firma(acepta())); pasa(2); assertTrue(ana.pide("llegadas").getJSONArray("l").getJSONObject(0).getBoolean("acepta"))
        ana.disco.clear(); mueren(); porBase(base); pasa(2); assertEquals(1, hay().length(), "el primero, también")
        pon(base, null); pasa(2); ana.disco.clear(); mueren(); porBase(otra); pasa(3); assertEquals(0, hay().length(), "el segundo, quitado"); assertTrue(beto.notas.isEmpty(), "${beto.notas}")
        val r = ana.pide("busca", "clase" to "numero2", "base" to otra, "mes" to mes, "valor" to "x"); assertFalse(r.has("rid"), "no se busca por «segundo»")
    }
    @Test fun `N24 con cada busqueda suena el despertador de quien se busca, uno, y al sonar contesta sin esperar al minuto`() {
        aparece("numero"); pasa(1); assertEquals(1, beto.suena.size); assertTrue(beto.suena.single().matches(Regex("[A-Za-z0-9_-]{43}")))
        rele.va = false; val rid = busca("numero"); pasa(1); assertEquals(0, ana.toco.size, "aún no hay nada que leer"); rele.va = true; pasa(3)
        assertEquals(beto.suena.toList(), ana.toco, "el suyo, una vez"); busca2(); mueren(); pasa(5); assertEquals(1, ana.toco.size, "la misma búsqueda abierta no vuelve a sonar"); assertNotNull(rid)
        // dormido, con lo abierto muerto: al sonar lo abre otra vez y contesta ya
        ana.disco.clear(); mueren(); rele.evs.clear(); beto.n.mira(); beto.corre(); rele.cs.filter { it.de == "beto" }.forEach { it.cerrado = true }; busca("numero"); ana.corre(); beto.corre(); assertEquals(0, hay().length()); beto.n.toque(); llegan(); assertEquals(1, hay().length())
        aparece("numero", a = 0); pasa(1); assertEquals(emptySet(), beto.suena, "quien no aparece no despierta")
    }
    private fun busca2() = assertEquals("ya", ana.pide("busca", "clase" to "numero", "base" to base, "mes" to mes, "valor" to "beto@gmail.com").getString("como"))
    @Test fun `N17 si no pudo bajar la lista de Google, vuelve a probar al minuto y no a la hora`() {
        beto.fallaLista = 2; ana.fallaLista = 1; aparece("numero"); busca("numero"); pasa(6); assertEquals(1, hay().length()); val t = beto.trazas.joinToString("\n") + ana.trazas.joinToString("\n")
        assertTrue("lista de Google: no se pudo" in t && "llegó una pregunta" in t && "respuesta: encontrada" in t, t); assertFalse("gmail" in t || base in t, "lo que se busca no va al registro")
    }
}
