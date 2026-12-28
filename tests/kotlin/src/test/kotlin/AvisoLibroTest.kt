import com.nexo.ble.*
import com.nexo.ble.AvisoLibro.*
import kotlin.test.*

/** F-196: lo que hace el aviso de un mensaje al tocar sus botones, también cuando Android cerró el proceso entre medias. */
class AvisoLibroTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val H8 = 8 * 3600_000L
    private val LUEGO = "nb_later"; private val NO = "nb_no"

    /** El teléfono: el disco y los avisos puestos sobreviven al proceso; el libro de avisos (memoria) no. */
    private class T : Tel {
        var hora = 1_800_000_000_000L; var dado = 0; var viva = true; var cerrado = false; var sinLlave = false; var cargado = false; var sinPermiso = false; var alPoner = {}
        val disco = LinkedHashMap<String, String>(); val avisos = LinkedHashMap<String, Puesto>(); val botones = HashMap<String, Antes>()
        val libro = HashMap<String, List<String>>(); val textos = HashMap<String, List<String>>(); val ocultos = HashSet<String>(); var mudos = mapOf<String, Long>()
        val reloj = ArrayList<Pair<Long, () -> Unit>>(); val fallas = ArrayList<String>()
        lateinit var l: AvisoLibro
        fun proceso() { libro.clear(); textos.clear(); reloj.clear(); cargado = false; l = AvisoLibro(this) }
        /** Un mensaje: MsgNotifier.post. */
        fun llega(chat: String, id: String, texto: String) { libro[chat] = (libro[chat] ?: emptyList()) + id; textos[chat] = (textos[chat] ?: emptyList()) + texto; post(chat, true) }
        fun post(chat: String, suena: Boolean) { if (chat in libro) l.pone(chat, suena) { if (chat in libro) { val p = Puesto(chat, "Ana", if (oculto(chat)) listOf("msg_new") else textos[chat]!!, libro[chat]!!); alPoner(); pinta(p) } } }
        fun pasa(ms: Long) { hora += ms; while (true) { val x = reloj.filter { it.first <= hora }.minByOrNull { it.first } ?: return; reloj.remove(x); x.second() } }
        override fun ahora() = hora
        override fun azar(n: Int) = (dado++) % n
        override fun archivos() = disco.keys.toList()
        override fun lee(f: String) = disco[f]
        override fun escribe(f: String, texto: String) { if (sinLlave) throw IllegalStateException("sin llave"); disco[f] = texto }
        override fun borra(f: String) { disco.remove(f) }
        override fun avisaApp() = viva
        var llaves = 0; var red = true; val mandadas = ArrayList<String>(); val salidas = HashSet<String>(); var parte = false // F-233
        override fun manda(r: AvisoBotones.Resp): Int { if (llaves <= 0) return 0; llaves--; mandadas.add(r.id); if (red) salidas.add(r.id); return if (parte) 1 else 2 }
        override fun falta(id: String) = id !in salidas
        override fun puestos() = avisos.values.toList()
        override fun pinta(p: Puesto, deshacer: Antes?): Boolean { if (sinPermiso) return false; avisos[p.chat] = p; if (deshacer == null) botones.remove(p.chat) else botones[p.chat] = deshacer; return true }
        override fun quita(chat: String) { avisos.remove(chat); botones.remove(chat) }
        override fun repinta(chat: String) = post(chat, false)
        override fun ids(chat: String) = libro[chat]
        override fun leido(chat: String, vistos: List<String>) {
            val q = (libro[chat] ?: return) - vistos.toSet(); if (q.isEmpty()) { libro.remove(chat); textos.remove(chat) } else { textos[chat] = textos[chat]!!.takeLast(q.size); libro[chat] = q }
        }
        override fun carga() { cargado = true }
        override fun oculto(chat: String) = !cargado || chat in ocultos // sin saberlo, oculto (AvisoTexto)
        override fun bloqueado() = cerrado
        override fun texto(clave: String) = if (clave == "me") "Tú" else clave
        override fun mudo(chat: String) = mudos[chat]
        override fun mudos(m: List<AvisoBotones.Mudo>) { mudos = AvisoBotones.conMudos(mudos, m) }
        override fun enHilo(ms: Long, f: () -> Unit) { reloj.add(hora + ms to f) }
        override fun despierto(ms: Long) { }
        override fun log(s: String) { assertFalse("voy" in s, "lo escrito no va al registro") }
        override fun falla(que: String, e: Throwable) { fallas.add(que) }
    }
    private fun tel() = T().also { it.proceso(); it.carga() }
    private fun T.contesta(chat: String, t: String): () -> Int { var n = 0; l.responde(chat, "Ana", t) { n++ }; return { n } }
    private fun T.resp() = l.recoge(emptyList(), emptyList()).filterIsInstance<AvisoBotones.Resp>()
    private fun T.nota(c: String = A) = avisos[c]?.nota

    @Test fun `L16 silenciado en el aviso, la app que aun no lo sabe no avisa, salvo una mencion`() {
        val t = tel(); t.llega(A, "msg1", "uno"); assertFalse(t.l.callaApp(A, false)); t.l.silencia(A, "Ana")
        assertTrue(t.l.callaApp(A, false)); assertTrue(t.l.callaApp(A.uppercase(), false)); assertFalse(t.l.callaApp(A, true), "mención"); assertFalse(t.l.callaApp(B, false), "otro chat")
        t.l.deshace(A, t.botones[A]!!); assertFalse(t.l.callaApp(A, false), "deshecho")
    }
    @Test fun `L0 contestar con la app viva sale y el aviso lo enseña sin nota`() {
        val t = tel(); t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy")
        val r = t.resp().single(); assertEquals("voy", r.t); assertEquals(listOf("msg1"), r.vistos); assertEquals(1, t.disco.size)
        t.l.recoge(listOf(r.id), emptyList()); t.pasa(10_000)
        assertEquals(listOf("¿Vienes?", "Tú: voy"), t.avisos[A]!!.lineas); assertEquals("", t.nota()); assertTrue(t.disco.isEmpty())
    }
    @Test fun `L1 la nota Se enviará al abrir se quita al salir aunque Android cerrara el proceso`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); assertEquals(LUEGO, t.nota())
        t.proceso(); t.viva = true
        val r = t.resp().single(); t.l.recoge(listOf(r.id), emptyList()); t.pasa(1)
        assertEquals("", t.nota(), "ya salió"); assertEquals("Ana", t.avisos[A]!!.nombre)
        t.proceso(); t.l.aLaVista(); assertNull(t.avisos[A], "con la app a la vista, lo contestado se va")
    }
    // F-233 (dueño 27-12: «se tienen que enviar en el mismo momento y no hasta que se abra la app»)
    @Test fun `F1 con la app cerrada sale en el momento, una vez, y el aviso no dice que espere`() {
        val t = tel(); t.viva = false; t.llaves = 5; t.llega(A, "msg1", "¿Vienes?"); val fin = t.contesta(A, "voy")
        assertEquals(1, t.mandadas.size); assertEquals("", t.nota()); assertEquals(0, fin()); t.pasa(60_000); assertEquals(1, fin()); assertEquals("", t.nota()); assertEquals(1, t.mandadas.size)
        t.proceso(); t.l.reintenta(); assertEquals(1, t.mandadas.size, "otro proceso no la repite")
        t.viva = true; val r = t.resp().single(); assertEquals(t.mandadas[0], r.id, "la app la guarda con el mismo id"); assertEquals(2, r.sale); t.l.recoge(listOf(r.id), emptyList()); t.pasa(1); assertTrue(t.disco.isEmpty())
    }
    @Test fun `F2 sin conexion lo dice, y deja de decirlo al salir sin abrir la app`() {
        val t = tel(); t.viva = false; t.llaves = 5; t.red = false; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); t.pasa(5_000); assertEquals("nb_net", t.nota())
        t.l.alDia(); assertEquals("nb_net", t.nota()); t.proceso(); t.salidas.addAll(t.mandadas); t.l.alDia(); assertEquals("", t.nota()); assertFalse(t.l.enRed)
    }
    @Test fun `F3 el proceso muere antes de mandarla, el siguiente la manda`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); assertEquals(LUEGO, t.nota(), "sin llaves: la verdad"); t.proceso(); t.llaves = 1; t.l.reintenta()
        assertEquals(1, t.mandadas.size); assertEquals("", t.nota())
    }
    @Test fun `F4 la app vive pero duerme, sale sin ella al momento`() {
        val t = tel(); t.llaves = 5; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); assertEquals(0, t.mandadas.size); t.pasa(1_500); assertEquals(1, t.mandadas.size); t.pasa(10_000); assertEquals("", t.nota()); assertEquals(1, t.mandadas.size)
    }
    @Test fun `F5 la app viva la recoge, el telefono no la manda`() {
        val t = tel(); t.llaves = 5; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); val r = t.resp().single(); t.pasa(1_500); assertEquals(0, t.mandadas.size); t.l.recoge(listOf(r.id), emptyList()); t.pasa(10_000); assertEquals(0, t.mandadas.size)
        t.contesta(A, "ya"); t.resp(); t.pasa(10_000); assertEquals(1, t.mandadas.size, "la cogió y se durmió a medias")
    }
    @Test fun `F6 bloqueado no sale, y a parte de un grupo no se dice que ya salio`() {
        val t = tel(); t.viva = false; t.llaves = 5; t.cerrado = true; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); assertEquals(0, t.mandadas.size); assertEquals("nb_locked", t.nota()); t.proceso(); t.l.reintenta(); assertEquals(0, t.mandadas.size)
        t.cerrado = false; t.parte = true; t.llega(B, "msg2", "¿Y tú?"); t.contesta(B, "voy"); t.pasa(5_000); assertEquals(LUEGO, t.nota(B)); t.proceso(); t.l.reintenta(); assertEquals(1, t.mandadas.size)
    }
    @Test fun `L1b a la vista no se quita lo que no salió ni lo que espera ni lo que no contesté`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); t.llega(B, "msg2", "hola"); t.proceso(); t.l.aLaVista()
        assertEquals(LUEGO, t.nota()); assertNotNull(t.avisos[B])
        t.l.recoge(emptyList(), emptyList(), listOf(t.resp().single().id)); t.pasa(1); t.l.aLaVista(); assertEquals(NO, t.nota(), "lo escrito que no salió no desaparece")
    }
    @Test fun `L2 en un proceso nuevo contestar dice qué mensajes se vieron`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.llega(A, "msg2", "dos"); t.proceso(); t.contesta(A, "voy")
        assertEquals(listOf("msg1", "msg2"), t.resp().single().vistos)
    }
    @Test fun `L2b deshacer en un proceso nuevo devuelve el aviso con sus mensajes`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.llega(A, "msg2", "dos"); t.l.silencia(A, "Ana")
        assertEquals(listOf("nb_muted"), t.avisos[A]!!.lineas); assertEquals(t.hora + H8, t.mudos[A])
        t.proceso(); assertTrue(t.l.tapa(A), "sigue silenciado a la vista"); t.l.deshace(A, t.botones[A]!!)
        assertEquals(Puesto(A, "Ana", listOf("uno", "dos"), listOf("msg1", "msg2")), t.avisos[A]); assertNull(t.mudos[A])
        t.contesta(A, "voy"); assertEquals(listOf("msg1", "msg2"), t.resp().single().vistos)
    }
    @Test fun `L2c silenciar y deshacer no borran que lo contestado aún espera, ni que no salió`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "uno"); t.contesta(A, "voy"); t.l.silencia(A, "Ana"); t.proceso(); t.l.deshace(A, t.botones[A]!!)
        assertEquals(LUEGO, t.nota()); assertEquals(listOf("uno", "Tú: voy"), t.avisos[A]!!.lineas)
        t.l.silencia(A, "Ana"); t.l.recoge(listOf(t.resp().single().id), emptyList()); t.pasa(1); assertEquals(listOf("nb_muted"), t.avisos[A]!!.lineas)
        t.l.deshace(A, t.botones[A]!!); assertEquals("", t.nota(), "salió mientras estaba silenciado"); t.l.aLaVista(); assertNull(t.avisos[A])
        t.viva = true; t.contesta(A, "otra"); t.l.silencia(A, "Ana"); t.pasa(7_000); assertNotNull(t.botones[A], "la nota no quita Deshacer")
        t.l.recoge(emptyList(), emptyList(), listOf(t.resp().single().id)); t.pasa(1); assertEquals(NO, t.nota())
    }
    @Test fun `L3 la que no puede salir lo dice y se queda escrita en el aviso`() {
        val t = tel(); t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy")
        t.l.recoge(emptyList(), emptyList(), listOf(t.resp().single().id)); t.pasa(1)
        assertEquals(NO, t.nota()); assertEquals("Tú: voy", t.avisos[A]!!.lineas.last()); assertTrue(t.disco.isEmpty())
        t.pasa(20_000); assertEquals(NO, t.nota())
    }
    @Test fun `L3b sin aviso puesto también lo dice, con lo escrito`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); t.avisos.clear(); t.proceso()
        t.l.recoge(emptyList(), emptyList(), listOf(t.resp().single().id)); t.pasa(1)
        assertEquals(NO, t.nota()); assertEquals(listOf("Tú: voy"), t.avisos[A]!!.lineas)
    }
    @Test fun `L3c contestar otra vez no hace pasar por enviada la que no salió`() {
        val t = tel(); t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); t.l.recoge(emptyList(), emptyList(), listOf(t.resp().single().id)); t.pasa(1)
        t.contesta(A, ""); assertEquals(NO, t.nota(), "un envío vacío no la borra")
        t.contesta(A, "ya voy"); assertEquals(listOf("¿Vienes?", "Tú: voy", NO, "Tú: ya voy"), t.avisos[A]!!.lineas); assertEquals("", t.nota())
    }
    @Test fun `L4 el teléfono deja de esperar en cuanto la app la recogió, una sola vez`() {
        val t = tel(); t.llega(A, "msg1", "¿Vienes?"); val fin = t.contesta(A, "voy"); assertEquals(0, fin())
        t.l.recoge(listOf(t.resp().single().id), emptyList()); t.pasa(1); assertEquals(1, fin(), "sin esperar los 6 s")
        t.pasa(20_000); assertEquals(1, fin())
        val f2 = t.contesta(A, "voy ya"); t.pasa(5_900); assertEquals(0, f2()); t.pasa(200); assertEquals(1, f2()); assertEquals(LUEGO, t.nota())
    }
    @Test fun `L5 al ocultar el contenido, el aviso puesto deja de enseñarlo`() {
        val t = tel(); t.llega(A, "msg1", "secreto uno"); t.llega(B, "msg2", "secreto dos"); t.contesta(B, "voy"); t.ocultos.addAll(listOf(A, B)); t.l.cambianAvisos()
        assertEquals(listOf("msg_new"), t.avisos[A]!!.lineas); assertNull(t.avisos[B], "lo contestado ya no hace falta")
        val n = tel(); n.llega(A, "msg1", "secreto uno"); n.proceso(); n.ocultos.add(A); n.l.cambianAvisos()
        assertEquals(Puesto(A, "Ana", listOf("msg_new"), listOf("msg1")), n.avisos[A], "también el de un proceso anterior")
    }
    @Test fun `L5b oculto, lo que no salió lo dice sin enseñar lo escrito, y uno a la vista no se toca`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "secreto"); t.contesta(A, "voy"); t.llega(B, "msg2", "hola"); val b = t.avisos[B]
        t.ocultos.add(A); t.l.cambianAvisos(); assertEquals(LUEGO, t.nota()); assertTrue(t.avisos[A]!!.lineas.isEmpty()); assertSame(b, t.avisos[B])
        t.l.recoge(emptyList(), emptyList(), listOf(t.resp().single().id)); t.pasa(1); assertEquals(NO, t.nota()); assertTrue(t.avisos[A]!!.lineas.isEmpty())
        t.l.silencia(B, "Ana"); t.ocultos.add(B); t.proceso(); t.l.deshace(B, t.botones[B]!!); assertEquals(listOf("msg_new"), t.avisos[B]!!.lineas)
    }
    @Test fun `L6 bloqueado antes de Android 12, lo escrito se guarda para la barra del chat y no se manda`() {
        val t = tel(); t.cerrado = true; t.llega(A, "msg1", "¿Vienes?"); val fin = t.contesta(A, "voy"); assertEquals("nb_locked", t.nota()); assertEquals(1, fin())
        t.proceso(); val r = t.resp().single(); assertTrue(r.no); assertTrue(r.vistos.isEmpty(), "sin desbloquear no se da por leído")
        t.l.recoge(emptyList(), emptyList(), listOf(r.id)); t.pasa(1); assertEquals("nb_locked", t.nota())
    }
    @Test fun `L7 sin llave y sin app no sale luego por su cuenta`() {
        val t = tel(); t.viva = false; t.sinLlave = true; t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); assertEquals(NO, t.nota())
        assertTrue(t.resp().single().no, "no se pierde: la app la deja en la barra de su chat"); t.sinLlave = false; t.resp(); assertEquals(1, t.disco.size, "en cuanto se puede, al disco")
        t.proceso(); assertTrue(t.resp().single().no)
    }
    @Test fun `L7b sin poder guardar y con la app dormida, lo escrito se queda entero y un mensaje nuevo no se lo lleva`() {
        val t = tel(); t.sinLlave = true; t.llega(A, "msg1", "uno"); val l = "voy" + "x".repeat(700); t.contesta(A, l); t.pasa(7_000)
        assertEquals(NO, t.nota()); assertEquals("Tú: $l", t.avisos[A]!!.lineas.last()); t.llega(A, "msg2", "dos")
        val r = t.resp().single(); assertEquals(l, r.t); assertTrue(r.no, "dijo que no salió: ya no sale sola")
        t.l.recoge(emptyList(), emptyList(), listOf(r.id)); t.pasa(1); assertTrue(t.resp().isEmpty())
    }
    @Test fun `L8 al borrar la cuenta no queda ningún aviso contestado ni silenciado`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "x"); t.contesta(A, "voy"); t.llega(B, "msg2", "y"); t.l.silencia(B, "Ana"); t.proceso(); t.l.olvida()
        assertTrue(t.avisos.isEmpty()); assertTrue(t.disco.isEmpty())
    }
    @Test fun `L9 tocar un botón con el proceso muerto no le quita el texto al aviso`() {
        val t = tel(); t.llega(A, "msg1", "¿Vienes?"); t.proceso(); t.contesta(A, "voy"); assertEquals(listOf("¿Vienes?", "Tú: voy"), t.avisos[A]!!.lineas)
        t.l.silencia(A, "Ana"); t.proceso(); t.l.deshace(A, t.botones[A]!!); assertEquals(listOf("¿Vienes?", "Tú: voy"), t.avisos[A]!!.lineas)
        val o = tel(); o.llega(A, "msg1", "secreto"); o.ocultos.add(A); o.proceso(); o.contesta(A, "voy"); assertTrue(o.avisos[A]!!.lineas.isEmpty(), "el oculto sigue sin enseñarlo")
    }
    @Test fun `L10 lo que el aviso aún no enseñaba sigue sin leer`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.libro[A] = listOf("msg1", "msg2"); t.textos[A] = listOf("uno", "dos") // msg2 llegó y su aviso aún no salió
        t.contesta(A, "voy"); assertEquals(listOf("msg1"), t.resp().single().vistos); assertEquals(listOf("msg2"), t.libro[A])
        t.post(A, true); assertEquals(listOf("dos"), t.avisos[A]!!.lineas); assertEquals(listOf("msg2"), t.avisos[A]!!.ids)
    }
    @Test fun `L11 el aviso que se estaba poniendo al contestar no tapa lo contestado`() {
        val t = tel(); t.llega(A, "msg1", "uno"); var h: Thread? = null
        t.alPoner = { t.alPoner = {}; h = Thread { t.contesta(A, "voy") }.also { x -> x.start(); while (x.state != Thread.State.BLOCKED && x.state != Thread.State.TERMINATED) Thread.onSpinWait() } }
        t.post(A, false); h!!.join(); assertEquals(listOf("uno", "Tú: voy"), t.avisos[A]!!.lineas)
    }
    private fun T.sinChat() { l.recoge(emptyList(), emptyList(), emptyList(), listOf(resp().single().id)); pasa(1) }
    @Test fun `L12 sin chat, lo escrito no se borra hasta que el aviso lo enseña`() {
        val t = tel(); t.llega(A, "msg1", "¿Vienes?"); t.contesta(A, "voy"); t.sinPermiso = true; t.sinChat()
        assertTrue(t.resp().single().no, "ya no sale sola, aunque el contacto vuelva"); assertEquals(1, t.disco.size)
        t.proceso(); t.carga(); t.sinPermiso = false; t.sinChat(); assertEquals(NO, t.nota()); assertEquals("Tú: voy", t.avisos[A]!!.lineas.last())
        assertTrue(t.resp().single().di, "dicho una vez, y guardado por si el chat vuelve")
    }
    @Test fun `L12b sin chat y con un mensaje nuevo sin leer también lo dice`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.contesta(A, "voy"); t.llega(A, "msg2", "dos"); t.sinChat()
        assertEquals(NO, t.nota()); assertEquals(listOf("dos", "Tú: voy"), t.avisos[A]!!.lineas); assertEquals(listOf("msg2"), t.avisos[A]!!.ids)
    }
    @Test fun `L12c sin chat, larga sale entera, y la que no cabe u oculta se queda guardada y se dice una vez`() {
        val t = tel(); t.llega(A, "msg1", "uno"); val l = "x".repeat(800); t.contesta(A, l); t.sinChat(); assertEquals("Tú: $l", t.avisos[A]!!.lineas.last())
        for (caso in listOf("larga", "oculta")) {
            val o = tel(); o.llega(A, "msg1", "uno"); val s = if (caso == "larga") "y".repeat(3000) else "voy"; if (caso == "oculta") o.ocultos.add(A); o.contesta(A, s); o.sinChat()
            assertEquals(NO, o.nota(), caso); val r = o.resp().single(); assertEquals(s, r.t, caso); assertTrue(r.no && r.di, caso)
            o.avisos.clear(); o.proceso(); o.carga(); o.sinChat(); assertTrue(o.avisos.isEmpty(), "$caso: una vez"); assertEquals(1, o.disco.size)
            o.l.recoge(emptyList(), emptyList(), listOf(r.id)); o.pasa(1); assertTrue(o.disco.isEmpty(), "$caso: el chat volvió y quedó en su barra")
        }
    }
    @Test fun `L12d sin chat, dos largas - la que ya no cabe en el aviso no se borra`() {
        val t = tel(); t.viva = false; t.llega(A, "msg1", "uno"); val a = "a".repeat(900); val b = "b".repeat(200); t.contesta(A, a); t.contesta(A, b); t.proceso()
        t.l.recoge(emptyList(), emptyList(), emptyList(), t.resp().map { it.id }); t.pasa(1); t.proceso()
        assertEquals(listOf(a, b), t.resp().map { it.t }); assertTrue(t.resp().all { it.no && it.di })
    }
    @Test fun `L13 dicho que no salió, no sale luego aunque el disco fallara al apuntarlo`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.contesta(A, "voy"); t.sinLlave = true; t.sinChat(); val dijo = t.nota() == NO; t.sinLlave = false; t.proceso()
        assertFalse(dijo && t.resp().any { !it.no }, "el aviso dijo «No se envió» y en el disco sigue para salir")
        t.sinChat(); assertEquals(NO, t.nota()); t.sinLlave = true; val id = t.resp().single().id; t.l.recoge(emptyList(), emptyList(), listOf(id)); t.proceso(); assertTrue(t.resp().isEmpty(), "ya está en su barra")
    }
    @Test fun `L13b lo que falla al reescribirse se borra igual del disco`() {
        val t = tel(); t.cerrado = true; t.llega(A, "msg1", "uno"); t.contesta(A, "voy"); t.sinLlave = true; t.sinChat() // apuntar «dicho» falla: el archivo de antes sigue
        t.l.recoge(emptyList(), emptyList(), listOf(t.resp().single().id)); t.proceso(); assertTrue(t.resp().isEmpty())
    }
    @Test fun `L12e dicho que no salió, a los 6 s no promete que saldrá ni se va al abrir la app`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.contesta(A, "voy"); t.sinChat(); t.pasa(7_000); assertEquals(NO, t.nota()); t.l.aLaVista(); assertEquals(NO, t.nota())
        t.avisos.clear(); t.contesta(B, "voy"); t.l.recoge(emptyList(), emptyList(), emptyList(), listOf(t.resp().last().id)); t.pasa(1); t.avisos.clear(); t.pasa(7_000); assertTrue(t.avisos.isEmpty(), "si lo quité, no vuelve")
    }
    @Test fun `L15 quitar el aviso de lo leído no se lleva lo que se acaba de contestar`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.contesta(A, "voy"); t.l.quita(A) { t.quita(A) }; assertNotNull(t.avisos[A])
        t.llega(B, "msg2", "dos"); t.l.quita(B) { t.quita(B) }; assertNull(t.avisos[B])
    }
    @Test fun `L14 contestar un aviso con uno que puede ser de un grupo no le devuelve Responder`() {
        val t = tel(); t.llega(A, "msg1", "uno"); t.avisos[A] = t.avisos[A]!!.copy(lineas = listOf("uno", "del grupo"), ids = listOf("msg1", "gm2"), dudoso = true)
        t.contesta(A, "voy"); assertTrue(t.avisos[A]!!.dudoso); t.pasa(7_000); assertTrue(t.avisos[A]!!.dudoso)
    }
}
