import com.nexo.ble.*
import org.json.JSONArray
import org.json.JSONObject
import kotlin.test.*

/** F-165/F-166, pieza 6: los relés de las búsquedas. Relés de mentira, sin red y con las horas puestas a mano. */
class BuscaRedTest {
    private class S(val url: String, val texto: (String) -> Unit, val cierra: () -> Unit) : BuscaRed.Sock {
        val dicho = ArrayList<JSONArray>(); var cerrado = false; var alEnviar: (JSONArray) -> Unit = {}; var va = true
        override fun send(t: String): Boolean { if (!va) return false; val j = JSONArray(t); dicho.add(j); alEnviar(j); return true }
        override fun close() { cerrado = true }; var pings = 0; var mudo = 0L; var sirve = true; override fun ping() { pings++ }; override fun callado() = mudo; override fun vale() = sirve
        fun de(q: String) = dicho.filter { it.getString(0) == q }
        fun ok(id: String, si: Boolean) = texto(JSONArray(listOf("OK", id, si, "")).toString())
    }
    private var ms = 1_800_000_000_000L; private var el = 5_000L; private var urls = listOf("wss://a", "wss://b"); private val ss = ArrayList<S>(); private val llego = ArrayList<String>(); private var alAbrir: (S) -> Unit = {}; private var cabe = true; private var luego = false
    private val red = BuscaRed({ urls }, { u, t, c -> S(u, t, c).also { ss.add(it); alAbrir(it) } }, { ms }, { el }, { f -> if (cabe) f(); cabe }, { d, c -> llego.add("$d:$c"); !luego })
    private fun oye(n: Int): BuscaRed.Oye { val sk = ByteArray(32) { n.toByte() }; return BuscaRed.Oye("dia$n", Secp256k1.hex(Secp256k1.xOnly(sk)), sk) }
    private fun ev(a: String, c: String, n: Int = 1) = JSONObject(NetBg.event(ByteArray(32) { n.toByte() }, 1059, listOf(listOf("p", a)), c, ms / 1000).toString())
    private fun S.manda(e: JSONObject, sub: String = BuscaRed.SUB) = texto(JSONArray(listOf("EVENT", sub)).put(e).toString())
    private fun pubs(j: JSONArray) = (2 until j.length()).flatMap { i -> j.getJSONObject(i).getJSONArray("#p").let { p -> List(p.length()) { p.getString(it) } } }

    @Test fun `R1 apagada no abre nada, y al apagarse cierra`() {
        red.mantiene(); red.escucha(emptyList()); assertTrue(ss.isEmpty()); assertNull(red.conectado())
        assertEquals(BuscaRecibe.Salida.NO, red.publica(ByteArray(32) { 1 }, "x", ByteArray(32) { 3 }))
        red.escucha(listOf(oye(1))); assertEquals(2, ss.size); assertEquals(5_000L, red.conectado()); red.escucha(emptyList()); assertTrue(ss.all { it.cerrado }); assertNull(red.conectado())
        el += 1_000_000; red.mantiene(); assertEquals(2, ss.size)
    }
    @Test fun `R2 pide sus etiquetas, y solo entrega lo que es para ellas, una vez`() {
        red.escucha(listOf(oye(1), oye(2))); assertEquals(setOf(oye(1).pub, oye(2).pub), pubs(ss[0].de("REQ").single()).toSet())
        val e = ev(oye(2).pub, "hola"); ss[0].manda(e); ss[1].manda(e); assertEquals(listOf("dia2:hola"), llego)
        ss[0].manda(ev(oye(3).pub, "de otro")); ss[0].manda(ev(oye(1).pub, "otra sub"), "nexobg"); ss[0].manda(ev(oye(1).pub, "x").put("kind", 1)); ss[0].texto("basura"); ss[0].texto("[\"EVENT\"]"); ss[0].texto("[".repeat(200)); assertEquals(1, llego.size)
        cabe = false; val f = ev(oye(1).pub, "lleno"); ss[0].manda(f); assertEquals(1, llego.size); cabe = true; ss[1].manda(f); assertEquals("dia1:lleno", llego.last(), "si no cupo, no se da por visto")
    }
    @Test fun `R3 lo guardado se pide entero una vez, y al volver solo lo de despues`() {
        red.escucha(listOf(oye(1))); val s = ss[0]; val todo = s.de("REQ").single().getJSONObject(2).getLong("since"); assertEquals(ms / 1000 - 5 * 86_400, todo, "más atrás el relé ya no guarda nada")
        ms += 60_000; el += 60_000; s.texto("[\"EOSE\",\"nxb\"]"); val pedido = ms - 60_000; s.cierra(); el += 600_000; ms += 600_000; red.mantiene()
        val v = ss.last { it.url == "wss://a" }; assertNotSame(s, v); val since = v.de("REQ").single().getJSONObject(2).getLong("since"); assertTrue(since in (pedido / 1000 - 86_400)..(pedido / 1000), "$since")
        red.escucha(listOf(oye(1), oye(2))); val r = v.de("REQ").last(); assertEquals(setOf(oye(1).pub, oye(2).pub), pubs(r).toSet())
        for (i in 2 until r.length()) r.getJSONObject(i).let { assertEquals(it.getJSONArray("#p").getString(0) == oye(2).pub, it.getLong("since") <= ms / 1000 - 4 * 86_400, "la nueva, entera; la otra, no") }
        red.escucha(listOf(oye(1), oye(2))); assertEquals(2, v.de("REQ").size, "sin cambios no se vuelve a pedir")
    }
    @Test fun `R4 se identifica con sus etiquetas y vuelve a pedir`() {
        red.escucha(listOf(oye(1), oye(2))); val s = ss[0]; s.texto("[\"AUTH\",\"reto1\"]"); val a = s.de("AUTH").map { it.getJSONObject(1) }
        assertEquals(setOf(oye(1).pub, oye(2).pub), a.map { it.getString("pubkey") }.toSet()); assertTrue(a.all { it.getInt("kind") == 22242 && it.getJSONArray("tags").toString() == "[[\"relay\",\"wss://a\"],[\"challenge\",\"reto1\"]]" })
        s.ok(a[0].getString("id"), true); assertEquals(1, s.de("REQ").size); s.ok(a[1].getString("id"), false); assertEquals(2, s.de("REQ").size, "cuando ya contestó a todas")
        red.escucha(listOf(oye(1), oye(2), oye(3))); assertEquals(oye(3).pub, s.de("AUTH").last().getJSONObject(1).getString("pubkey")); assertEquals(3, s.de("AUTH").size, "solo la nueva")
    }
    @Test fun `R5 publicar dice si alguno la acepto, si ninguno contesto o si no salio`() {
        val sk = ByteArray(32) { 9 }; val b = ByteArray(32) { 4 }; red.escucha(listOf(oye(1)))
        fun va(f: (S, String) -> Unit): BuscaRecibe.Salida { ss.forEach { s -> s.alEnviar = { j -> if (j.getString(0) == "EVENT") f(s, j.getJSONObject(1).getString("id")) } }; return red.publica(b, "c", sk) }
        assertEquals(BuscaRecibe.Salida.SI, va { s, id -> s.ok(id, s.url == "wss://b") }); val e = ss[0].de("EVENT").single().getJSONObject(1)
        assertEquals(Secp256k1.hex(Secp256k1.xOnly(sk)), e.getString("pubkey")); assertEquals(1059, e.getInt("kind")); assertEquals("c", e.getString("content")); assertEquals(ms / 1000, e.getLong("created_at"))
        assertEquals(listOf("p", Secp256k1.hex(b)), e.getJSONArray("tags").getJSONArray(0).toList()); assertEquals(listOf("p", "expiration"), List(e.getJSONArray("tags").length()) { e.getJSONArray("tags").getJSONArray(it).getString(0) })
        assertEquals((ms / 1000 + 3 * 86_400).toString(), e.getJSONArray("tags").getJSONArray(1).getString(1), "en el relé, 3 días")
        assertEquals(BuscaRecibe.Salida.NO, va { s, id -> s.ok(id, false) }, "todos dijeron que no: no la tiene nadie"); assertEquals(BuscaRecibe.Salida.SIN_OK, va { s, _ -> s.cierra() }, "se cayeron con ella dentro")
        assertEquals(BuscaRecibe.Salida.NO, red.publica(b, "c", sk)); assertNull(red.conectado())
        el += 1_000_000; red.mantiene(); ss.forEach { it.va = false }; assertEquals(BuscaRecibe.Salida.NO, red.publica(b, "c", sk))
    }
    @Test fun `R6 el rele que corta espera cada vez mas, y lo tardio de una conexion vieja no cuenta`() {
        urls = listOf("wss://a"); red.escucha(listOf(oye(1))); val v = ss[0]; v.cierra(); assertNull(red.conectado()); red.mantiene(); assertEquals(1, ss.size)
        val esperas = ArrayList<Long>(); repeat(3) { val n = ss.size; val t = el; while (ss.size == n) { el += 1_000; red.mantiene() }; esperas.add(el - t); assertEquals(el, red.conectado()); if (it < 2) ss.last().cierra() }
        assertTrue(esperas[0] < esperas[1] && esperas[1] < esperas[2], "$esperas")
        v.cierra(); assertNotNull(red.conectado()); v.manda(ev(oye(1).pub, "vieja")); assertTrue(llego.isEmpty()); urls = listOf("wss://c"); red.mantiene(); assertTrue(ss.last { it.url == "wss://a" }.cerrado); assertEquals("wss://c", ss.last().url)
    }
    @Test fun `R7 lo que el rele diga mientras se abre no se pierde`() {
        urls = listOf("wss://a"); alAbrir = { it.texto("[\"AUTH\",\"pronto\"]") }; red.escucha(listOf(oye(1))); assertEquals(1, ss[0].de("AUTH").size)
        urls = listOf("wss://b"); alAbrir = { it.cierra() }; red.mantiene(); assertNull(red.conectado(), "se cerró antes de acabar de abrir"); assertTrue(ss.last().cerrado)
    }
    private val S.todo get() = de("REQ").last().getJSONObject(2).getLong("since") <= ms / 1000 - 4 * 86_400
    @Test fun `R8 otra con el id de la buena no la tapa, y lo enorme no entra`() {
        red.escucha(listOf(oye(1))); val e = ev(oye(1).pub, "buena"); ss[0].manda(JSONObject(e.toString()).put("content", "basura")); ss[1].manda(e); assertEquals(listOf("dia1:basura", "dia1:buena"), llego)
        ss[0].manda(ev(oye(1).pub, "x".repeat(60_001))); assertEquals(2, llego.size)
    }
    @Test fun `R9 lo que ahora no cabe se vuelve a pedir a los 5 segundos, entero, aunque el rele diga que ya acabo`() {
        for (como in listOf("cola", "luego")) { ss.clear(); llego.clear(); val red = BuscaRed({ listOf("wss://a") }, { u, t, c -> S(u, t, c).also { ss.add(it) } }, { ms }, { el }, { f -> if (cabe) f(); cabe }, { d, c -> llego.add("$d:$c"); !luego })
            red.escucha(listOf(oye(1))); if (como == "cola") cabe = false else luego = true; val s = ss[0]; val f = ev(oye(1).pub, "llena"); s.manda(f); s.texto("[\"EOSE\",\"nxb\"]"); cabe = true; luego = false; llego.clear()
            el += 4_000; s.mudo = 0; red.mantiene(); assertEquals(1, s.de("REQ").size, como); el += 2_000; red.mantiene(); assertEquals(2, s.de("REQ").size, como); assertTrue(s.todo, como); s.manda(f); assertEquals(listOf("dia1:llena"), llego, como)
            s.texto("[\"EOSE\",\"nxb\"]"); el += 7_200_000; red.mantiene(); assertEquals(2, s.de("REQ").size, "una vez") }
    }
    @Test fun `R10 un acabe antes de identificarse no cuenta`() {
        urls = listOf("wss://a"); red.escucha(listOf(oye(1))); val s = ss[0]; s.texto("[\"AUTH\",\"r\"]"); s.texto("[\"EOSE\",\"nxb\"]"); s.ok(s.de("AUTH").single().getJSONObject(1).getString("id"), true); assertEquals(2, s.de("REQ").size); assertTrue(s.todo)
        s.texto("[\"EOSE\",\"nxb\"]"); s.cierra(); el += 600_000; ms += 600_000; red.mantiene(); assertFalse(ss.last().todo, "después sí")
    }
    @Test fun `R11 cerrada del todo no vuelve a abrir`() { red.escucha(listOf(oye(1))); red.cierra(); el += 1_000_000; red.mantiene(); red.escucha(listOf(oye(2))); assertEquals(2, ss.size); assertNull(red.conectado()) }
    @Test fun `R12 si ya no vale por donde sale, se corta antes de mandar nada mas`() {
        urls = listOf("wss://a"); red.escucha(listOf(oye(1))); val s = ss[0]; s.sirve = false; assertEquals(BuscaRecibe.Salida.NO, red.publica(ByteArray(32) { 4 }, "c", ByteArray(32) { 9 })); assertTrue(s.de("EVENT").isEmpty()); red.mantiene(); assertTrue(s.cerrado)
        red.escucha(listOf(oye(1), oye(2))); assertEquals(1, s.de("REQ").size)
    }
    @Test fun `R13 si el rele cierra la suscripcion se repite con espera, y la conexion callada se corta`() {
        urls = listOf("wss://a"); red.escucha(listOf(oye(1))); val s = ss[0]; s.texto("[\"CLOSED\",\"nxb\",\"error\"]"); red.mantiene(); assertEquals(1, s.de("REQ").size); el += 40_000; red.mantiene(); assertEquals(2, s.de("REQ").size)
        el += 60_000; red.mantiene(); assertTrue(s.pings >= 1); assertFalse(s.cerrado); s.mudo = 200_000; el += 60_000; red.mantiene(); assertTrue(s.cerrado); assertNull(red.conectado())
    }
    @Test fun `R14 sin camino todavia no es un fallo del rele`() {
        var hay = false; val red = BuscaRed({ listOf("wss://a") }, { u, t, c -> if (hay) S(u, t, c).also { ss.add(it) } else null }, { ms }, { el }, { true }, { _, _ -> true })
        red.escucha(listOf(oye(1))); repeat(20) { el += 30_000; red.mantiene() }; hay = true; el += 30_000; red.mantiene(); assertEquals(1, ss.size)
    }
    @Test fun `R20 publicaEn dice cuales la aceptaron, no se la manda a los que ya la tienen y caduca cuando se le dice`() {
        val sk = ByteArray(32) { 9 }; val b = ByteArray(32) { 4 }; assertNull(red.publicaEn(b, "c", sk, emptySet(), 7)); red.escucha(listOf(oye(1)))
        ss.forEach { s -> s.alEnviar = { j -> if (j.getString(0) == "EVENT") s.ok(j.getJSONObject(1).getString("id"), s.url == "wss://b") } }
        assertEquals(setOf("wss://b"), red.publicaEn(b, "c", sk, emptySet(), 777)); assertEquals("777", ss[0].de("EVENT").single().getJSONObject(1).getJSONArray("tags").getJSONArray(1).getString(1))
        assertEquals(emptySet(), red.publicaEn(b, "c", sk, setOf("wss://b"), 777)); assertEquals(1, ss[1].de("EVENT").size); assertEquals(2, ss[0].de("EVENT").size)
        assertEquals(emptySet(), red.publicaEn(b, "c", sk, setOf("wss://a", "wss://b"), 777)); assertEquals(2, ss[0].de("EVENT").size); ss.forEach { it.va = false }; assertNull(red.publicaEn(b, "c", sk, emptySet(), 777))
    }
    @Test fun `R30 un envio atascado no para a quien manda, y lo que sigue sale en orden`() {
        val puerta = java.util.concurrent.CountDownLatch(1); val dicho = java.util.Collections.synchronizedList(ArrayList<String>()); val cerro = java.util.concurrent.CountDownLatch(1); val salio = java.util.concurrent.CountDownLatch(3)
        val x = BuscaRed.Aparte(object : BuscaRed.Sock { override fun send(t: String): Boolean { puerta.await(); dicho.add(t); salio.countDown(); return t != "3" }; override fun close() { cerro.countDown() }; override fun callado() = 7L; override fun vale() = false })
        val hecho = java.util.concurrent.CompletableFuture.supplyAsync { listOf(x.send("1"), x.send("2"), x.send("3")).also { x.ping() } }
        assertEquals(listOf(true, true, true), hecho.get(20, java.util.concurrent.TimeUnit.SECONDS), "no espera"); assertEquals(7L, x.callado()); assertFalse(x.vale())
        puerta.countDown(); assertTrue(salio.await(20, java.util.concurrent.TimeUnit.SECONDS)); assertEquals(listOf("1", "2", "3"), dicho.take(3)); assertTrue(cerro.await(20, java.util.concurrent.TimeUnit.SECONDS), "si no salió, se corta"); assertFalse(x.send("4"))
        val nunca = java.util.concurrent.CountDownLatch(1); var corto = false; val y = BuscaRed.Aparte(object : BuscaRed.Sock { override fun send(t: String): Boolean { nunca.await(); return true }; override fun close() { corto = true } })
        var cabe = 0; while (cabe < 1000 && y.send("n")) cabe++; assertTrue(cabe < 100 && corto && !y.vale(), "con límite, y se corta"); nunca.countDown()
    }
    @Test fun `R31 al volver a escuchar un buzon lo que ya se vio vuelve a llegar`() {
        red.escucha(listOf(oye(1), oye(2))); val a = ev(oye(1).pub, "hola"); val b = ev(oye(2).pub, "otra"); ss[0].manda(a); ss[0].manda(b); assertEquals(2, llego.size)
        red.escucha(listOf(oye(2))); red.escucha(listOf(oye(1), oye(2))); ss[0].manda(a); ss[0].manda(b); assertEquals(listOf("dia1:hola", "dia2:otra", "dia1:hola"), llego)
    }
    @Test fun `R32 si el rele corta, lo suyo se cierra`() { red.escucha(listOf(oye(1))); ss[0].cierra(); assertTrue(ss[0].cerrado); assertFalse(ss[1].cerrado) }
    /** Un relé que no acaba de abrir, como uno que contesta gota a gota. */
    private class Lenta(val s: BuscaRed.Sock) : BuscaRed.Sock by s { var lista: ((Boolean) -> Unit)? = null; var cerrada = false; override fun conecta(lista: (Boolean) -> Unit) { this.lista = lista }; override fun close() { cerrada = true; s.close() } }
    @Test fun `R33 mientras conecta no cuenta como abierta, no para a los demas y tiene un plazo entero`() {
        val ls = ArrayList<Lenta>(); var abrio = 0; val red = BuscaRed({ urls }, { u, t, c -> val s = S(u, t, c).also { ss.add(it) }; if (u == "wss://a") Lenta(s).also { ls.add(it) } else s }, { ms }, { el }, { f -> f(); true }, { d, c -> llego.add("$d:$c"); true }, { abrio++ })
        red.escucha(listOf(oye(1))); assertEquals(1, abrio); assertEquals(1, ss[1].de("REQ").size, "el otro, abierto"); assertTrue(ss[0].dicho.isEmpty()); urls = listOf("wss://a"); red.mantiene(); assertNull(red.conectado())
        assertEquals(BuscaRecibe.Salida.NO, red.publica(ByteArray(32) { 4 }, "c", ByteArray(32) { 9 })); assertTrue(ss[0].dicho.isEmpty()); el += 30_000; red.mantiene(); assertEquals(1, ls.size, "una a la vez"); assertFalse(ls[0].cerrada)
        el += 30_000; red.mantiene(); assertTrue(ls[0].cerrada, "plazo"); ls[0].lista!!(true); assertNull(red.conectado(), "la que ya se dejó no vuelve"); assertTrue(ss[0].dicho.isEmpty()); assertEquals(1, abrio)
        el += 600_000; red.mantiene(); assertEquals(2, ls.size); ls[1].lista!!(true); assertEquals(2, abrio); assertEquals(el, red.conectado()); assertEquals(1, ss.last().de("REQ").size)
        ss.last().cierra(); el += 600_000; red.mantiene(); ls[2].lista!!(false); assertTrue(ls[2].cerrada); red.mantiene(); assertEquals(3, ls.size, "si no pudo, espera"); el += 600_000; red.mantiene(); red.escucha(emptyList()); assertTrue(ls[3].cerrada, "al apagar, también la que conecta")
    }
    @Test fun `R34 conectar va por su propio hilo`() {
        val puerta = java.util.concurrent.CountDownLatch(1); val como = java.util.concurrent.LinkedBlockingQueue<Boolean>(); val cerro = java.util.concurrent.CountDownLatch(1)
        fun nueva(va: Boolean) = BuscaRed.Aparte(object : BuscaRed.Sock { override fun conecta(lista: (Boolean) -> Unit) { puerta.await(); if (!va) throw java.io.IOException("no"); lista(true) }; override fun send(t: String) = true; override fun close() { cerro.countDown() } })
        val a = nueva(true); val b = nueva(false); java.util.concurrent.CompletableFuture.runAsync { a.conecta { como.add(it) } }.get(20, java.util.concurrent.TimeUnit.SECONDS); assertTrue(como.isEmpty()); puerta.countDown()
        assertEquals(true, como.poll(20, java.util.concurrent.TimeUnit.SECONDS)); assertTrue(a.vale()); b.conecta { como.add(it) }; assertEquals(false, como.poll(20, java.util.concurrent.TimeUnit.SECONDS)); assertTrue(cerro.await(20, java.util.concurrent.TimeUnit.SECONDS)); assertFalse(b.vale())
    }
    @Test fun `R35 lo que se quedo en la cola no cuenta como salido`() {
        val nunca = java.util.concurrent.CountDownLatch(1); val as2 = ArrayList<BuscaRed.Aparte>(); urls = listOf("wss://a")
        val red = BuscaRed({ urls }, { u, t, c -> val s = S(u, t, c); BuscaRed.Aparte(object : BuscaRed.Sock by s { override fun send(t: String): Boolean { nunca.await(); return true }; override fun conecta(lista: (Boolean) -> Unit) { lista(true); listo.countDown() } }).also { as2.add(it) } }, { ms }, { el }, { f -> f(); true }, { _, _ -> true })
        red.escucha(listOf(oye(1))); assertTrue(listo.await(20, java.util.concurrent.TimeUnit.SECONDS)); assertTrue(Hecho.espera { red.conectado() != null }) // cuenta como abierta justo DESPUÉS de conecta(), en su hilo (roja en rev/a64a517)
        val como = java.util.concurrent.CompletableFuture.supplyAsync { Pair(red.publica(ByteArray(32) { 4 }, "c", ByteArray(32) { 9 }), red.publicaEn(ByteArray(32) { 4 }, "c", ByteArray(32) { 9 }, emptySet(), 7)) }.get(40, java.util.concurrent.TimeUnit.SECONDS)
        assertEquals(BuscaRecibe.Salida.NO, como.first); assertNull(como.second); nunca.countDown()
    }
    private val listo = java.util.concurrent.CountDownLatch(1)
    /** Un relé que no contesta mientras no se le diga. */
    private class L(val s: S) : BuscaRed.Sock by s { var lista: ((Boolean) -> Unit)? = null; override fun conecta(lista: (Boolean) -> Unit) { this.lista = lista } }
    @Test fun `R25 el que no abre deja su sitio al siguiente, y con los que hacen falta no abre mas`() {
        val ls = ArrayList<L>(); urls = (1..9).map { "wss://r$it" }; val red = BuscaRed({ urls }, { u, t, c -> L(S(u, t, c)).also { ls.add(it) } }, { ms }, { el }, { f -> f(); true }, { _, _ -> true })
        fun de(n: Int) = ls.last { it.s.url == "wss://r$n" }
        red.escucha(listOf(oye(1))); assertEquals(listOf("wss://r1", "wss://r2", "wss://r3", "wss://r4"), ls.map { it.s.url }); de(3).lista!!(true); de(1).lista!!(false); red.mantiene(); assertEquals("wss://r5", ls.last().s.url, "uno no abrió: el siguiente, ya")
        assertEquals(5_000L, red.falta()); el += 5_000; red.mantiene(); assertEquals(8, ls.size, "los que se quedan colgados también dejan sitio"); de(6).lista!!(true); de(7).lista!!(true); de(8).lista!!(true); assertEquals(4, red.cuantos())
        red.mantiene(); assertTrue(listOf(2, 4, 5).all { de(it).s.cerrado }, "ya hay cuatro"); el += 1_000_000; red.mantiene(); assertEquals(8, ls.size); assertNull(red.falta())
        de(3).s.cierra(); red.mantiene(); assertEquals(9, ls.size); assertTrue(ls.last().s.url != "wss://r3", ls.last().s.url)
    }
}
