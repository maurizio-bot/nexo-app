package com.nexo.ble

/**
 * F-196: qué pasa al tocar «Responder», «Silenciar» o «Deshacer» en el aviso de un mensaje y qué enseña ese aviso después. Lo que hay que
 * recordar va en el propio aviso ([Puesto]) y en el disco, no solo en memoria: Android cierra el proceso cuando quiere y el aviso sigue ahí.
 * Lo de Android está detrás de [Tel] (AvisoBotonesHome): esto se prueba en JVM (AvisoLibroTest). Nunca registra lo escrito.
 */
class AvisoLibro(private val t: Tel) {
    enum class Que { MENSAJE, CONTESTADO, CALLADO }
    /** Lo que enseña el aviso de un chat. ids = mensajes sin leer que muestra; nota = clave de NativeText o "". */
    data class Puesto(val chat: String, val nombre: String, val lineas: List<String>, val ids: List<String> = emptyList(), val nota: String = "", val que: Que = Que.MENSAJE, val dudoso: Boolean = false)
    /** Lo que «Deshacer» devuelve: hasta cuándo estaba silenciado y el aviso que había. */
    data class Antes(val until: Long, val p: Puesto?)

    interface Tel {
        fun ahora(): Long
        fun azar(n: Int): Int
        fun archivos(): List<String>
        fun lee(f: String): String?
        fun escribe(f: String, texto: String)
        fun borra(f: String)
        /** false = la app no vive en este proceso. */
        fun avisaApp(): Boolean
        /** F-233: la cifra y la deja en la bandeja del teléfono, sin la app. 0 = no se puede · 1 = solo para parte del grupo · 2 = para todos. */
        fun manda(r: AvisoBotones.Resp): Int = 0
        /** ¿Sigue en la bandeja sin que haya salido? (sin conexión) */
        fun falta(id: String): Boolean = false
        fun puestos(): List<Puesto>
        /** deshacer != null: el aviso lleva solo ese botón; si no, los de siempre. */
        fun pinta(p: Puesto, deshacer: Antes? = null): Boolean
        fun quita(chat: String)
        /** Vuelve a poner, sin sonar, el aviso de los mensajes sin leer que este proceso conoce. */
        fun repinta(chat: String)
        /** Los mensajes sin leer de ese chat que conoce este proceso; null = ninguno. */
        fun ids(chat: String): List<String>?
        /** Esos mensajes de ese chat ya se vieron: los que llegaron después siguen sin leer. */
        fun leido(chat: String, vistos: List<String>)
        /** Lee del disco lo que este proceso aún no sepa: silenciados, ocultos y qué chats enseñan su texto. */
        fun carga()
        fun oculto(chat: String): Boolean
        /** Bloqueado y sin que Android pida desbloquear él mismo. */
        fun bloqueado(): Boolean
        fun texto(clave: String): String
        fun mudo(chat: String): Long?
        fun mudos(m: List<AvisoBotones.Mudo>)
        fun enHilo(ms: Long, f: () -> Unit)
        fun despierto(ms: Long)
        fun log(s: String)
        fun falla(que: String, e: Throwable)
    }
    companion object { const val ESPERA_APP_MS = 6_000L; private val NO_SALIO = setOf("nb_no", "nb_locked"); private val ESPERA = setOf("nb_later", "nb_net")
        const val ESPERA_SOLA_MS = 1_500L; const val MIRA_MS = 4_000L } // F-233: la app viva pero dormida no la recoge: a este rato sale sin ella. MIRA: lo que se le da para llegar a un relé o al otro teléfono // la app viva tiene este rato para mandarla; si duerme, el aviso dice cuándo sale

    private val pend = LinkedHashMap<String, AvisoBotones.Cosa>() // lo que la app aún no cuida (en el disco, salvo lo de sinDisco)
    private val sinDisco = HashSet<String>(); private val dadas = HashSet<String>() // dadas: la app ya las tiene en la mano
    private val contestados = HashSet<String>(); private val callados = HashSet<String>()
    private val fines = HashMap<String, () -> Unit>() // respuesta → soltar el teléfono
    private var leido = false; private var mirado = false

    /** Los avisos que dejó puestos un proceso anterior: contestados o silenciados. */
    private fun mira() {
        t.carga()
        if (mirado) return
        mirado = true; t.puestos().forEach { if (it.que == Que.CONTESTADO) contestados.add(it.chat) else if (it.que == Que.CALLADO) callados.add(it.chat) }
    }
    /** Lo guardado por un proceso anterior. Lo que hoy no se puede leer se queda en el disco y se intenta la próxima vez. */
    private fun lee() {
        mira(); sinDisco.toList().forEach { id -> pend[id]?.let { guarda(it) } } // lo que no se pudo guardar, otra vez
        if (leido) return
        var todo = true
        t.archivos().mapNotNull { AvisoBotones.idDe(it) }.filter { it !in pend }.forEach { id ->
            try { AvisoBotones.de(t.lee(AvisoBotones.archivo(id)))?.let { pend[id] = it } } catch (e: Throwable) { todo = false; t.falla("leer", e) }
        }
        leido = todo
    }
    /** false = no quedó en el disco (sin la llave no se escribe en claro): solo en memoria. */
    private fun guarda(c: AvisoBotones.Cosa): Boolean {
        pend[c.id] = c
        if (c is AvisoBotones.Mudo) pend.values.filter { it is AvisoBotones.Mudo && it.chat == c.chat && it.id != c.id }.forEach { borra(it.id) }
        return try { t.escribe(AvisoBotones.archivo(c.id), AvisoBotones.json(c)); sinDisco.remove(c.id); true }
            catch (e: Throwable) { if (AvisoBotones.archivo(c.id) !in t.archivos()) sinDisco.add(c.id); t.falla("guardar", e); false } // al reescribir, lo de antes sigue en el disco
    }
    private fun borra(id: String) {
        // si no se puede borrar se queda en la lista: la app lo vuelve a ver, comprueba que ya está en su chat y lo pide otra vez
        try { if (!sinDisco.remove(id)) t.borra(AvisoBotones.archivo(id)); pend.remove(id); dadas.remove(id) } catch (e: Throwable) { t.falla("borrar", e) }
    }
    private fun puesto(chat: String) = t.puestos().firstOrNull { it.chat == chat }
    private fun esperan(chat: String) = pend.values.any { it is AvisoBotones.Resp && !it.no && it.chat == chat }

    /** ¿Se pudo leer todo lo que dejó el proceso anterior? */
    @Synchronized fun entero(): Boolean = leido
    /** Lo elegido en los avisos, encima de la lista que acaba de dar la app: con el cerrojo, para no poner una vieja sobre lo que se toca a la vez. */
    @Synchronized fun otraVezMudos() { mudos().let { if (it.isNotEmpty()) t.mudos(it) } }
    /** La app pide un aviso y aún no sabe que ese chat se silenció en un aviso (D-1: lo que me menciona sí avisa). */
    @Synchronized fun callaApp(chat: String, mencion: Boolean): Boolean = !mencion && t.ahora().let { now -> mudos().filter { it.chat.equals(chat, true) }.maxByOrNull { it.at }?.let { it.until == 0L || it.until > now } == true }
    @Synchronized fun mudos(): List<AvisoBotones.Mudo> { lee(); return pend.values.filterIsInstance<AvisoBotones.Mudo>() }

    /** Lo que la app recoge; hechas = respuestas ya guardadas en su chat; noSalen = las que no pueden salir y ya están en la barra de su chat;
     *  sinChat = tampoco pueden, y no hay chat donde dejarlas: no se borran hasta que el aviso las enseña enteras;
     *  mudosHechos = silencios ya en su lista. */
    @Synchronized fun recoge(hechas: List<String>, mudosHechos: List<String>, noSalen: List<String> = emptyList(), sinChat: List<String> = emptyList()): List<AvisoBotones.Cosa> {
        lee()
        (hechas + noSalen + mudosHechos).forEach { id ->
            val c = pend[id] ?: return@forEach
            borra(id)
            if (c is AvisoBotones.Resp) t.enHilo(0) { try { if (id in noSalen) noSale(c) else saleYa(c.chat) } catch (e: Throwable) { t.falla("poner al día", e) } finally { suelta(id) } }
        }
        sinChat.forEach { id -> if ((pend[id] as? AvisoBotones.Resp)?.di == false) t.enHilo(0) { try { sinSuChat(id) } catch (e: Throwable) { t.falla("poner al día", e) } finally { suelta(id) } } }
        return pend.values.toList().also { l -> dadas.addAll(l.map { it.id }) }
    }
    @Synchronized private fun saleYa(chat: String) { val p = puesto(chat); if (!esperan(chat) && p != null && p.nota in ESPERA) pinta(p.copy(nota = "")) }
    /** No puede salir (bloqueado, o ya no hay chat): lo escrito se queda a la vista en su aviso, aunque el aviso ya no estuviera. La de un
     *  teléfono bloqueado ya lo dijo. */
    @Synchronized private fun noSale(c: AvisoBotones.Resp) {
        if (c.no || t.ids(c.chat) != null) return
        val p = puesto(c.chat)?.takeIf { it.que == Que.CONTESTADO } ?: Puesto(c.chat, "", AvisoBotones.lineas(emptyList(), t.texto("me"), c.t), que = Que.CONTESTADO)
        callados.remove(c.chat); contestados.add(c.chat); pinta(p.copy(nota = "nb_no"))
    }
    /** Ya no hay chat: lo escrito solo queda aquí. Desde ya no sale sola, aunque el contacto vuelva (iría a la barra de su chat). */
    @Synchronized private fun sinSuChat(id: String) {
        val c = pend[id] as? AvisoBotones.Resp ?: return; if (c.di) return
        if (!c.no && !guarda(c.copy(no = true)) && id !in sinDisco) { pend[id] = c; return } // en el disco sigue para salir: no se dice que no, y se intenta la próxima vez
        val p = puesto(c.chat)?.takeIf { it.que != Que.CALLADO } ?: Puesto(c.chat, "", emptyList())
        if (!pinta(p.copy(lineas = AvisoBotones.entera(p.lineas, t.texto("me"), c.t), nota = "nb_no", que = Que.CONTESTADO))) return // sin avisos: la próxima vez
        callados.remove(c.chat); contestados.add(c.chat)
        guarda(c.copy(no = true, di = true)) // no se borra: el aviso pudo no enseñarla entera, y se quita con un toque
    }
    private fun suelta(id: String) { val f = synchronized(this) { fines.remove(id) }; f?.invoke() }

    /** La cuenta se borra de este teléfono. */
    @Synchronized fun olvida() {
        lee()
        pend.keys.toList().forEach { borra(it) }; pend.clear(); sinDisco.clear(); dadas.clear(); val f = fines.values.toList(); fines.clear(); f.forEach { it() }
        (contestados + callados).forEach { t.quita(it) }; contestados.clear(); callados.clear()
    }

    /** Un aviso nuevo de verdad deja atrás lo que enseñaba el de antes. */
    @Synchronized fun nuevo(chat: String) { mira(); contestados.remove(chat); callados.remove(chat) }
    /** «Silenciado 8 horas» no lo tapa una puesta al día callada del mismo aviso. */
    @Synchronized fun tapa(chat: String): Boolean { mira(); return chat in callados }
    /** Pone el aviso de un mensaje (MsgNotifier.post). suena = es nuevo de verdad. */
    @Synchronized fun pone(chat: String, suena: Boolean, f: () -> Unit) { if (suena) nuevo(chat) else if (tapa(chat)) return; f() } // f también con el cerrojo: si no, taparía lo contestado mientras tanto
    /** Quitar un aviso sin que otro hilo lo esté poniendo a la vez: si no, quedaría uno de algo ya leído. */
    @Synchronized fun quita(chat: String, f: () -> Unit) { if (chat !in contestados) f() }
    /** La app a la vista puso al día sus avisos: lo ya contestado no hace falta. Lo que no salió se queda: puede ser lo único que lo dice. */
    @Synchronized fun aLaVista() {
        lee(); if (contestados.isEmpty()) return
        val no = t.puestos().filter { it.nota in NO_SALIO }.map { it.chat }
        contestados.filter { !esperan(it) && it !in no }.forEach { t.quita(it); contestados.remove(it) }
    }
    /** Cambió qué chats enseñan su texto en el aviso. */
    @Synchronized fun cambianAvisos() {
        mira(); t.puestos().filter { t.oculto(it.chat) }.forEach { p -> when (p.que) {
            Que.MENSAJE -> if (t.ids(p.chat) != null) t.repinta(p.chat) else pinta(p)
            Que.CONTESTADO -> if (p.nota.isEmpty()) { t.quita(p.chat); contestados.remove(p.chat) } else pinta(p)
            Que.CALLADO -> { } // no enseña nada de lo que llegó
        } }
    }

    /** Se llama en el hilo de los avisos. fin se llama una sola vez, cuando el teléfono ya puede dormirse. */
    fun responde(chat: String, nombre: String, escrito: String, fin: () -> Unit) {
        var espera = false
        try { espera = contesta(chat, nombre, escrito, fin) } catch (e: Throwable) { t.falla("contestar", e) } finally { if (!espera) fin() }
    }
    @Synchronized private fun contesta(chat: String, nombre: String, escrito: String, fin: () -> Unit): Boolean {
        lee()
        val antes = puesto(chat)
        if (escrito.isEmpty()) { if (antes != null) t.pinta(antes); return false } // sin esto el aviso se queda «enviando»
        val lin = (antes?.lineas ?: emptyList()) + listOfNotNull(antes?.nota?.takeIf { it in NO_SALIO }?.let { t.texto(it) }) // la de antes no salió: se sigue diciendo
        val p = Puesto(chat, nombre, AvisoBotones.lineas(lin, t.texto("me"), escrito), que = Que.CONTESTADO, dudoso = antes?.dudoso == true)
        // Android 12+ pide desbloquear él mismo (setAuthenticationRequired); antes, quien no lo desbloqueó no escribe en mi nombre
        val now = t.ahora()
        if (t.bloqueado()) { // no sale, pero no se pierde: la app la deja en la barra del chat
            guarda(AvisoBotones.Resp(AvisoBotones.id(chat, now, t::azar), chat, escrito, now, emptyList(), true)); t.avisaApp()
            pinta(p.copy(ids = antes?.ids ?: emptyList(), nota = "nb_locked")); return false
        }
        val r = AvisoBotones.Resp(AvisoBotones.id(chat, now, t::azar), chat, escrito, now, antes?.ids ?: emptyList()) // solo los que enseñaba el aviso: uno que acaba de llegar sigue sin leer
        val enDisco = guarda(r)
        t.leido(chat, r.vistos); callados.remove(chat); contestados.add(chat)
        t.despierto(ESPERA_APP_MS + 4_000L)
        val viva = t.avisaApp()
        t.log("Aviso: respuesta ${r.id} guardada (disco: ${if (enDisco) "sí" else "no"}; app ${if (viva) "viva" else "cerrada"})")
        fines[r.id] = fin
        if (!viva) { // F-233: sale ya, sin la app
            saleSola(r); pinta(if ((pend[r.id] as? AvisoBotones.Resp)?.sale == 2) p else conNota(p, r)) // si no llega a salir, se dice al rato
            t.enHilo(MIRA_MS) { try { tarda(r.id, p) } catch (e: Throwable) { t.falla("avisar", e) } finally { suelta(r.id) } }
            return true
        }
        pinta(p)
        t.enHilo(ESPERA_SOLA_MS) { try { sinApp(r.id) } catch (e: Throwable) { t.falla("contestar", e) } }
        t.enHilo(ESPERA_APP_MS) { try { tarda(r.id, p) } catch (e: Throwable) { t.falla("avisar", e) } finally { suelta(r.id) } }
        return true
    }
    /** F-233: la manda el teléfono. El id es el mismo que usará la app al abrirse: si sale dos veces, el otro se queda con una. */
    private fun saleSola(r: AvisoBotones.Resp) {
        if (r.no || r.sale > 0 || r.id in sinDisco) return // sin quedar en el disco no: la app no sabría que ya salió
        val n = try { t.manda(r) } catch (e: Throwable) { t.falla("mandar", e); 0 }
        if (n > 0) guarda(r.copy(sale = n))
        t.log("Aviso: respuesta ${r.id} ${if (n == 2) "sale sin la app" else if (n == 1) "sale sin la app para parte del grupo" else "espera a la app: sin llaves para cifrarla"}")
    }
    /** La app vive pero no la recogió: duerme. */
    @Synchronized private fun sinApp(id: String) { (pend[id] as? AvisoBotones.Resp)?.let { if (id !in dadas) saleSola(it) } }
    /** El proceso anterior murió antes de mandarlas. */
    @Synchronized fun reintenta() {
        lee(); if (t.avisaApp()) return
        pend.values.filterIsInstance<AvisoBotones.Resp>().filter { !it.no && it.sale == 0 }.sortedBy { it.at }.forEach { saleSola(it) }
        alDia(true)
    }
    /** Cambió la bandeja (salió algo, volvió la red): lo que dicen los avisos, también. */
    @Synchronized fun alDia(todos: Boolean = false) { // todos: también los que aún no decían nada (el proceso murió antes de mirar si salió)
        lee(); var hay = false
        t.puestos().filter { it.que == Que.CONTESTADO && (it.nota in ESPERA || (todos && it.nota.isEmpty())) }.forEach { p ->
            val n = notaDe(p.chat); if (n != null && n != p.nota) pinta(p.copy(nota = n)); if ((n ?: p.nota).isNotEmpty()) hay = true
        }
        enRed = hay
    }
    /** ¿Hay algún aviso que espere a la red? (sin saberlo aún, sí) */
    @Volatile var enRed = true; private set
    /** La nota de las que el teléfono ya cifró, juntas; null = no hay ninguna que esperar o alguna aún la tiene que mandar la app. */
    private fun notaDe(chat: String): String? {
        val l = pend.values.filterIsInstance<AvisoBotones.Resp>().filter { !it.no && it.chat == chat }
        return if (l.isEmpty()) null else if (l.any { it.sale < 2 }) "nb_later" else if (l.any { t.falta(it.id) }) "nb_net" else ""
    }

    @Synchronized private fun tarda(id: String, p: Puesto) {
        if (id !in pend) return
        (pend[id] as? AvisoBotones.Resp)?.let { saleSola(it) } // la app la tenía y se durmió a medias
        if (t.ids(p.chat) != null) { nota(id); return } // con un mensaje nuevo a la vista no se dice, pero se decide igual
        val r = pend[id] as? AvisoBotones.Resp ?: return; if (r.no) return /* ya se dijo que no salió */; val q = conNota(puesto(p.chat) ?: p, r); if (p.chat in callados) return
        if (q.nota.isNotEmpty()) pinta(q)
    }
    /** Qué decir de una que no ha salido. La que no quedó en el disco y la app no recogió se da por no enviada: ya no sale sola (saldría dos
     *  veces si la escribo otra vez), y la app la deja en la barra de su chat. */
    private fun nota(id: String): String = if (id !in sinDisco) ((pend[id] as? AvisoBotones.Resp)?.let { notaDe(it.chat) } ?: "nb_later").also { if (it.isNotEmpty()) enRed = true } else if (id in dadas) "" else { (pend[id] as? AvisoBotones.Resp)?.let { pend[id] = it.copy(no = true) }; "nb_no" }
    private fun conNota(p: Puesto, r: AvisoBotones.Resp): Puesto { val n = nota(r.id); return p.copy(nota = n, lineas = if (n == "nb_no") AvisoBotones.entera(p.lineas, t.texto("me"), r.t) else p.lineas) }

    @Synchronized fun silencia(chat: String, nombre: String) {
        lee()
        val now = t.ahora(); val antes = t.mudo(chat)
        val p = puesto(chat); val a = Antes(antes ?: AvisoBotones.QUITAR, p)
        calla(chat, AvisoBotones.hasta(antes, now), now)
        callados.add(chat); contestados.remove(chat)
        t.pinta(Puesto(chat, nombre, listOf(t.texto("nb_muted")), que = Que.CALLADO), a)
        t.log("Aviso: $chat silenciado 8 horas")
    }
    @Synchronized fun deshace(chat: String, a: Antes) {
        lee(); calla(chat, a.until, t.ahora()); nuevo(chat)
        if (t.ids(chat) != null) t.repinta(chat) else if (a.p == null) t.quita(chat)
        else { if (a.p.que == Que.CONTESTADO) contestados.add(chat); pinta(if (a.p.nota in ESPERA && !esperan(chat)) a.p.copy(nota = "") else a.p) }
        t.log("Aviso: $chat vuelve a sonar")
    }
    private fun calla(chat: String, until: Long, now: Long) {
        guarda(AvisoBotones.Mudo(AvisoBotones.id(chat, now, t::azar, true), chat, until, now))
        t.mudos(pend.values.filterIsInstance<AvisoBotones.Mudo>()); t.avisaApp()
    }
    /** Con el contenido oculto (o la app con bloqueo) no sale nada de lo que llegó ni de lo que escribí. */
    private fun pinta(p: Puesto): Boolean = t.pinta(if (!t.oculto(p.chat)) p else p.copy(lineas = if (p.que == Que.MENSAJE) listOf(t.texto("msg_new")) else emptyList()))
}
