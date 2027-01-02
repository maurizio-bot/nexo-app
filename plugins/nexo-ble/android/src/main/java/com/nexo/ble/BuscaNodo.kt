package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64

/**
 * F-165/F-166: une las búsquedas de una cuenta: los dos lados, sus relés y el disco, y lo que piden las pantallas (contrato: src/ui/busca_puerto.js).
 * Sin Android: BuscaNodoTest, dos teléfonos y un relé. Lo del teléfono entra por [Tel]; con él, BuscaHome (apagado).
 * Conexiones: una por clase para mi etiqueta y mis puertas; otra por clase («m:») para los buzones de lo que busco, porque por la misma el relé uniría
 * quién soy con a quién busco; y otra («s:») solo mientras quede un sí por mandar de una clase que ya no se escucha.
 */
class BuscaNodo(private val tel: Tel, disco: BuscaCaja.Disco) : BuscaRecibe.Telefono, BuscaMia.Telefono, BuscaTrato.Telefono {
    interface Tel {
        /** Buscar a otros, y que me encuentren. */
        val busca: Boolean; val encontrar: Boolean
        fun hora(): BuscaHora
        fun azar(n: Int): ByteArray
        fun certifica(reto: ByteArray): List<ByteArray>?
        fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean): String
        /** La lista de Google de llaves retiradas; null = no se pudo bajar. */
        fun bajaRetiradas(): Set<String>?
        /** El testigo de Google de ese correo para esa llave; null = ahora no se tiene. */
        fun testigo(correo: String, k: ByteArray): String?
        /** {aud, keys}; null = ahora no se pudo. */
        fun google(nuevas: Boolean): JSONObject?
        /** La hoja de Google: el correo o número elegido, en su forma única; null = ninguno. */
        fun elige(clase: String): String?
        fun reles(): List<String>
        fun abre(url: String, texto: (String) -> Unit, cierra: () -> Unit): BuscaRed.Sock?
        /** ¿Vale el chip? null = aún no se sabe. */
        fun chip(): Boolean?
        fun pais(): String
        /** El de los relés y el chip: tarda. false = no cabe. */
        fun lento(f: () -> Unit): Boolean
        /** El de lo que solo mira el disco: la pantalla no espera a los relés. */
        fun rapido(f: () -> Unit): Boolean
        /** Aviso del teléfono. */
        fun aviso(acepta: Boolean, id: String, nombre: String)
        /** Hay algo nuevo que enseñar. */
        fun cambio()
        fun nota(t: String)
        /** Toca el despertador de quien se busca (no espera), y con cuáles despertadores se despierta este teléfono: los del mes y el que viene. Barato si no cambió nada. */
        fun timbra(h: String) {}; fun timbres(l: Set<String>) {}
        /** En qué paso va, para el diagnóstico (dueño 2-01: no se encontraban y nada decía dónde). Nunca el correo, el número, la base ni el nombre. */
        fun traza(t: String) {}
        /** Que vuelva a mirar dentro de esto. Sin reloj aquí. */
        fun otraVez(ms: Long) {}
    }
    private val caja = BuscaCaja(disco) { tel.hora().el }
    private val cuenta = BuscaContesta({ caja.lee(BuscaCaja.CONTESTA) }, { caja.guarda(BuscaCaja.CONTESTA, it) })
    private val pideTopes = BuscaPide({ caja.lee(BuscaCaja.PIDE) }, { caja.guarda(BuscaCaja.PIDE, it) })
    private val recibe = BuscaRecibe(cuenta, this); private val mia = BuscaMia(this, pideTopes); private val trato = BuscaTrato(this)
    private val redes = HashMap<String, BuscaRed>(); private var parada = false // las dos, con redes cogido
    private var cambia = 0L; private var oidas = emptyList<BuscaEscucha.Etiqueta>(); private var repaso = 0L; private var listaAt = 0L; private var listaNo = 0; private var listaMal = 0L; private var dicho = ""; private var lista: Pair<Long, Set<String>>? = null
    @Volatile private var buzonesAt = 0L
    private val puertas = HashMap<Pair<String, String>, BuscaRed.Oye>()

    fun para() { caja.olvida(); synchronized(redes) { parada = true; redes.values.toList().also { redes.clear() } }.forEach { it.cierra() }; synchronized(esperan) { esperan.toList() }.forEach { it(NO()) } }

    // ---------- lo que la persona eligió ----------
    /** en: ¿se ve cuándo estoy en línea? Sin saberlo, no: se contesta por tandas. { a: 0|1, en: 0|1, ficha: {nombre, fotos}, bases: {clase: {mes: hex}}, mio: {clase: valor} } */
    private val CANDADO_A = Any()
    @Volatile private var eligio: JSONObject? = null
    private fun ajustes(): JSONObject = eligio ?: synchronized(CANDADO_A) { eligio ?: caja.lee(BuscaCaja.AJUSTES).let { if (it.isEmpty()) JSONObject() else JSONObject(it) }.also { eligio = it } }
    private fun bases(a: JSONObject, c: String): JSONObject = a.optJSONObject("bases")?.optJSONObject(c) ?: JSONObject()
    /** Un único ajuste para el correo y el número (dueño 26-12). De fábrica, aparece; pero sin elegir con qué no hay por dónde. */
    private fun encendidas(): List<String> = if (!tel.encontrar) emptyList() else ajustes().let { a -> if (a.optInt("a", 1) != 1) emptyList() else CLASES.filter { bases(a, it).length() > 0 } }
    private fun ajusta(o: JSONObject, t: BuscaHora): Boolean {
        if (o.opt("a").let { it != 0 && it != 1 }) return false // otra cosa no puede acabar en «aparezco»
        val a = ajustes(); val n = JSONObject(a.toString()).put("a", if (o.optInt("a", 1) == 1) 1 else 0).put("en", if (o.optInt("en") == 1) 1 else 0)
        o.optJSONObject("ficha")?.let { f -> val l = f.optJSONArray("fotos") ?: JSONArray(); n.put("ficha", JSONObject().put("nombre", f.optString("nombre")).put("fotos", JSONArray((0 until minOf(l.length(), 3)).map { l.getString(it) }.filter { it.length <= 10_924 }))) }
        o.optJSONObject("bases")?.let { b -> val g = JSONObject(); for (c in CLASES) { val x = b.optJSONObject(c) ?: continue; val y = JSONObject(); for (m in x.keys()) if (MES.matches(m) && BASE.matches(x.getString(m))) y.put(m, x.getString(m)); g.put(c, y) }; n.put("bases", g) }
        return pon(a, n, t)
    }
    /** Lo apagado, o lo de un correo o número que ya no es el suyo, se olvida: ni se contesta ni se escucha más. */
    private fun pon(a: JSONObject, n: JSONObject, t: BuscaHora): Boolean {
        // Antes de guardar: si muere en medio, lo de un correo que ya no es el suyo no puede quedar por contestar
        for (c in CLASES) { val x = bases(a, c); val y = bases(n, c); val otra = x.keys().asSequence().any { y.has(it) && y.getString(it) != x.getString(it) }
            if (otra || n.optInt("a", 1) != 1 || (x.length() > 0 && y.length() == 0)) cuenta.olvida(c, t) }
        if (!synchronized(CANDADO_A) { caja.guarda(BuscaCaja.AJUSTES, n.toString()).also { if (it) eligio = n } }) return false
        cambia = 0L; return true
    }
    private fun elige(c: String, t: BuscaHora): Boolean {
        require(c in CLASES); val v = tel.elige(c) ?: return false; val a = ajustes(); val n = JSONObject(a.toString()); val m = n.optJSONObject("mio") ?: JSONObject()
        if (m.optString(c) != v) { n.put("mio", m.put(c, v)); n.optJSONObject("bases")?.remove(c) } // las de ese valor las calcula la app
        return pon(a, n, t)
    }

    // ---------- lo de cada rato ----------
    private val enCola = java.util.concurrent.atomic.AtomicBoolean()
    /** Barato si no toca nada. También al abrirse una conexión, para mandar lo que la esperaba. Uno en cola basta. */
    fun mira() { if (enCola.compareAndSet(false, true) && !tel.lento { enCola.set(false); miraYa() }) enCola.set(false) }
    private fun miraYa() {
        if (synchronized(redes) { parada }) return
        trasRed(); if (sinRed) return tel.otraVez(60_000L)
        val t = tel.hora(); paso("escucha") { escucha(t) }
        if (tel.busca) paso("buzones") { buzones(t); previo(t) }
        paso("relés") { synchronized(redes) { redes.values.toList() }.forEach { it.mantiene() } }
        val si = encendidas().isNotEmpty()
        paso("despertador") { val a = ajustes(); val m = listOf(t.ms, t.ms + 31 * DIA_MS).map { BuscaPide.utc(it).substring(0, 7) }; tel.timbres(encendidas().flatMap { c -> m.mapNotNull { x -> bases(a, c).optString(x).takeIf { BASE.matches(it) }?.let { BuscaFormato.timbre(c, Secp256k1.unhex(it)) } } }.toSet()) }
        if (si || tel.busca) paso("contesta") { val nueva = synchronized(redes) { redes.isNotEmpty() } && bajaLista(t); if (nueva || repaso == 0L || t.el - repaso >= HORA_MS) { repaso = t.el; if (si) recibe.repasa(t); trato.limpia(t) }
            if (si) recibe.contesta(t, ajustes().optInt("en") == 1).let { n -> if (n > 0) { tel.traza("búsquedas: contesté $n"); escucha(t) } } } // la puerta que se abrió al contestar
        if (tel.busca) paso("busca") { mia.publica(t) }
        paso("trato") { salidas(t); trato.publica(t) }
        paso("avisos") { trato.avisos(t) }
        val como = "búsquedas: me encuentran por ${encendidas().joinToString(" y ").ifEmpty { "nada" }}, relés abiertos " + synchronized(redes) { redes.map { (k, r) -> "$k ${r.cuantos()}" } }.joinToString().ifEmpty { "0" } + (if (guardada() == null) ", sin la lista de Google" else "")
        if (como != dicho) { dicho = como; tel.traza(como) }
        // Dueño 2-01: quien busca está mirando la pantalla; lo que falló, a los 5 segundos y no al siguiente minuto
        val el = tel.hora().el; val faltan = listOfNotNull(if (listaNo > 0) listaAt + BuscaRed.otra(listaAt - listaMal) - el else null, mia.falta(el), trato.falta(el)) + synchronized(redes) { redes.values.mapNotNull { it.falta() } }
        tel.otraVez(faltan.fold(60_000L) { a, b -> minOf(a, b) }.coerceAtLeast(1_000L))
    }
    // ---------- la red del teléfono ----------
    private val CANDADO_R = Any(); private var enRed: String? = ""; @Volatile private var sinRed = false; private var corta = false; private var cero = false // enRed: "" = aún no se sabe; null = no hay
    /** Lo dice Android (NetBgHome, el mismo aviso que usan los mensajes). null = sin red: no se intenta ni se cuenta nada. Otra red, o [vale] = ya da internet de verdad:
     *  de cero, y se mira el buzón ya (dueño 2-01: «en cuanto regrese el internet empieza desde cero»). */
    fun red(id: String?, vale: Boolean) {
        synchronized(CANDADO_R) { if (id == enRed && !(id != null && vale)) return; if (id != enRed && (id == null || enRed != "")) corta = true; enRed = id; sinRed = id == null; if (id != null) cero = true }
        mira()
    }
    /** Alguien me busca (el despertador): lo abierto puede llevar rato muerto. Se abre de nuevo y se mira el buzón. */
    fun toque() { synchronized(CANDADO_R) { corta = true; cero = true }; mira() }
    private fun trasRed() {
        val (k, c) = synchronized(CANDADO_R) { Pair(corta, cero).also { corta = false; cero = false } }; if (!k && !c) return
        synchronized(redes) { redes.values.toList() }.forEach { it.deCero(k) }
        if (c) { mia.deCero(); trato.deCero(); if (listaNo > 0) { listaNo = 0; listaAt = 0L }; tel.traza("búsquedas: de cero (volvió internet, o alguien me busca)") } else tel.traza("búsquedas: sin internet, en pausa")
    }
    /** Un fallo en uno no deja sordo a lo demás. */
    private fun paso(que: String, f: () -> Unit) = try { f() } catch (e: Exception) { tel.nota("búsquedas, $que: ${e.javaClass.simpleName}") }
    /** Mis etiquetas y mis puertas. */
    private fun escucha(t: BuscaHora) {
        val van = encendidas(); val ps = if (van.isEmpty()) emptyList() else cuenta.puertas(t).filter { it.first in van }
        if (t.ms >= cambia || t.ms < cambia - DIA_MS) { val x = BuscaEscucha.etiquetas(t.ms, van, ::base); oidas = x.oye; cambia = if (x.faltan.isEmpty()) t.ms + BuscaEscucha.cambiaEn(t.ms) else 0L }
        puertas.keys.retainAll(ps.toSet())
        for (c in CLASES) {
            val oye = oidas.filter { it.clase == c && c in van }.map { BuscaRed.Oye(it.dia, it.pub, it.sk) } +
                ps.filter { it.first == c }.map { p -> puertas.getOrPut(p) { BuscaFormato.puerta(secreto(), c, p.second).let { BuscaRed.Oye(PUERTA + p.second, Secp256k1.hex(it.pb), it.skB) } } }
            pon(c, oye) { que, x -> if (que.startsWith(PUERTA)) trato.solicitud(x, c, que.substring(PUERTA.length), tel.hora()) else recibe.llega(x, c, que, tel.hora()).let { r -> tel.traza("búsquedas: llegó una pregunta por $c: $r"); if (r == BuscaRecibe.PENDIENTE) mira(); r != BuscaRecibe.LUEGO } } // se contesta ya: antes, al minuto
        }
    }
    /** Los buzones de mis búsquedas y de mis solicitudes. Al cambiar algo, y cada hora. */
    private fun buzones(t: BuscaHora) {
        if (buzonesAt != 0L && t.el - buzonesAt < HORA_MS) return
        try { buzonesYa(t) } catch (e: Exception) { buzonesAt = 0L; throw e }
    }
    private fun buzonesYa(t: BuscaHora) {
        paso("limpieza") { caja.limpiaLlaves(pideTopes, t) }
        val at = t.el; buzonesAt = at; var faltan = false
        val l = mia.buzones(t) { faltan = true }.map { Pair(it.clase, BuscaRed.Oye(Secp256k1.hex(it.rid), Secp256k1.hex(it.pub), it.sk)) } + trato.buzones(t).map { Pair(it.clase, BuscaRed.Oye(SI + it.que, Secp256k1.hex(it.pub), it.sk)) }
        for (c in BUSCAN) l.filter { it.first == c }.map { it.second }.let { o -> if (o.isNotEmpty()) hereda(MIAS + c); pon(MIAS + c, o, ::alMio) }
        if (faltan && buzonesAt == at) buzonesAt = 0L
    }
    private fun alMio(que: String, x: String): Boolean = if (que.startsWith(SI)) { val r = trato.aceptacion(que.substring(SI.length), x, tel.hora()); if (r) { buzonesAt = 0L; tel.cambio() }; r } else respondio(que, x)
    /** Se abrió la pantalla de buscar (dueño 2-01: que sea instantáneo): las conexiones se abren ya, con una llave de usar y tirar que no dice nada de mí, y la primera búsqueda se las
     *  queda. Sin búsqueda, a los 2 minutos se cierran. La comprobación del chip no se adelanta: va atada a cada pregunta. */
    @Volatile private var previoAt = 0L
    private fun previo(t: BuscaHora) {
        val hace = previoAt != 0L && t.el - previoAt < PREVIO_MS; if (!hace) { previoAt = 0L; return pon(PREVIO, emptyList(), ::alMio) }
        if (synchronized(redes) { PREVIO !in redes && BUSCAN.none { MIAS + it in redes } }) NetBg.randomSk().let { sk -> pon(PREVIO, listOf(BuscaRed.Oye("", Secp256k1.hex(Secp256k1.xOnly(sk)), sk)), ::alMio) }
    }
    private fun hereda(k: String) = synchronized(redes) { if (k !in redes) redes.remove(PREVIO)?.let { redes[k] = it; previoAt = 0L } }
    /** Un sí que falta por mandar de una clase que ya no se escucha: por una conexión con una llave de usar y tirar. */
    private fun salidas(t: BuscaHora) { val faltan = trato.porSalir(t); for (c in CLASES) {
        val hace = c in faltan && synchronized(redes) { c !in redes }
        if (!hace) pon(SOLO + c, emptyList()) { _, _ -> true } else if (synchronized(redes) { SOLO + c !in redes }) NetBg.randomSk().let { sk -> pon(SOLO + c, listOf(BuscaRed.Oye("", Secp256k1.hex(Secp256k1.xOnly(sk)), sk))) { _, _ -> true } } } }
    private fun pon(k: String, oye: List<BuscaRed.Oye>, llega: (String, String) -> Boolean) {
        val r = synchronized(redes) { if (parada) return; if (oye.isEmpty()) redes.remove(k) else redes.getOrPut(k) { BuscaRed(tel::reles, tel::abre, { tel.hora().ms }, { tel.hora().el }, tel::lento, llega, { mia.abrio(); trato.abrio(); mira() }, ::mira, if (k.startsWith(MIAS) || k == PREVIO) BuscaRed.RELES_BUSCA else BuscaRed.RELES) } }
        if (oye.isEmpty()) r?.cierra() else r?.escucha(oye)
    }
    private fun respondio(rid: String, contenido: String): Boolean { val x = mia.llega(Secp256k1.unhex(rid), contenido, tel.hora()); tel.traza("búsquedas: llegó una respuesta: ${x.como}"); if (x.como == BuscaMia.ENCONTRADA) tel.cambio(); return x.como != BuscaMia.LUEGO }

    /** Una vez al día. true = hay una nueva. */
    private fun bajaLista(t: BuscaHora): Boolean {
        val ya = guardada(); if ((ya != null && t.ms - ya.first in 0 until DIA_MS) || (listaAt != 0L && t.el - listaAt < (if (listaNo == 0) HORA_MS else BuscaRed.otra(t.el - listaMal)))) return false // sin ella no se contesta a nadie
        listaAt = t.el; val l = tel.bajaRetiradas(); if (l == null) { if (listaNo == 0) listaMal = t.el; tel.traza("búsquedas: la lista de Google: no se pudo bajar (${++listaNo})"); return false }; listaNo = 0
        return caja.guarda(BuscaCaja.RETIRADAS, "${t.ms}\n" + l.joinToString("\n")).also { if (it) lista = Pair(t.ms, l) }
    }
    private fun guardada(): Pair<Long, Set<String>>? = lista ?: caja.lee(BuscaCaja.RETIRADAS).split('\n').let { l -> l[0].toLongOrNull()?.let { Pair(it, l.drop(1).toSet()) } }?.also { lista = it }

    // ---------- lo que piden las pantallas ----------
    /** [contesta] se llama siempre, una vez; también si la cuenta se va antes de hacerlo. */
    fun pide(que: String, o: JSONObject, contesta: (JSONObject) -> Unit) {
        val no = NO(); val una = java.util.concurrent.atomic.AtomicBoolean(); lateinit var sale: (JSONObject) -> Unit
        sale = { r -> if (una.compareAndSet(false, true)) { synchronized(esperan) { esperan.remove(sale) }; contesta(r) } }; synchronized(esperan) { esperan.add(sale) }
        if (synchronized(redes) { parada }) return sale(no)
        val f = { val r = try { hace(que, o) } catch (e: Throwable) { tel.nota("búsquedas, $que: ${e.javaClass.simpleName}"); no }; sale(r); if (que in CAMBIAN) { if (que != "ajustes" && que != "elige" && que != "prepara") buzonesAt = 0L; mira() } }
        if (!(if (que in LENTAS) tel.lento(f) else tel.rapido(f))) sale(no)
    }
    private val esperan = LinkedHashSet<(JSONObject) -> Unit>(); private fun NO() = JSONObject().put("como", BuscaPide.NO_PUDO).put("ok", false)
    private fun hace(que: String, o: JSONObject): JSONObject { val t = tel.hora(); val r = JSONObject(); when (que) {
        "estado" -> { val m = ajustes().optJSONObject("mio") ?: JSONObject(); tel.chip()?.let { r.put("chip", it) }; r.put("pais", tel.pais()).put("correo", m.has("correo")).put("numero", m.has("numero")).put("numero2", m.has("numero2")).put("mio", m) }
        "busca" -> { val c = o.getString("clase"); val b = o.getString("base"); val v = o.getString("valor"); require(c in BUSCAN && BASE.matches(b) && v.length <= 254)
            if (!tel.busca || tel.chip() != true) r.put("como", "no aquí") else mia.busca(c, Secp256k1.unhex(b), o.getString("mes"), v, t).let { s -> r.put("como", s.como).put("faltaMs", s.faltaMs).put("mes", BuscaPide.utc(t.ms).substring(0, 7)); s.rid?.let { r.put("rid", Secp256k1.hex(it)) } } }
        "lista" -> r.put("l", JSONArray(mia.lista(t).map { a -> JSONObject().put("rid", Secp256k1.hex(a.rid)).put("clase", a.clase).put("valor", a.valor).put("hay", JSONArray(a.hay.map { x ->
            JSONObject().put("n", x.n).put("nombre", x.nombre).put("foto", a64(x.foto)).put("enviada", trato.enviada(a.rid, x.n)) })) }))
        "cierra" -> r.put("ok", mia.cancela(Secp256k1.unhex(o.getString("rid")), t))
        "manda" -> { val rid = Secp256k1.unhex(o.getString("rid")); val n = o.getInt("n"); val a = mia.lista(t).firstOrNull { it.rid.contentEquals(rid) }; val h = a?.hay?.firstOrNull { it.n == n }
            if (a == null || h == null) r.put("ok", false) else firmar(r, trato.manda(rid, a.clase, a.valor, h, un(o.getString("k")), o.getString("nombre"), un(o.optString("foto")), t)) }
        "acepta" -> try { firmar(r, trato.acepta(un(o.getString("suK")), un(o.getString("k")), o.getString("nombre"), t)) } catch (e: BuscaTrato.Falta) { r.put("ok", false).put("falta", e.que) }
        "firma" -> r.put("ok", trato.firma(o.getString("ref"), un(o.getString("sg"))))
        "llegadas" -> r.put("l", JSONArray(trato.llegadas(t).map { x -> JSONObject().put("ref", x.ref).put("acepta", x.acepta).put("clase", if (x.clase == "numero2") "numero" else x.clase).put("valor", x.valor).put("id", x.id).put("k", a64(x.k)).put("nombre", x.nombre).put("foto", a64(x.foto)).put("jwt", x.jwt).put("ts", x.ts) }))
        "recogido" -> r.put("ok", trato.recogido(o.getString("ref")))
        "ajustes" -> r.put("ok", ajusta(o, t))
        "elige" -> r.put("ok", elige(o.getString("clase"), t))
        "prepara" -> { previoAt = if (tel.busca && tel.chip() == true) t.el else 0L; r.put("ok", previoAt != 0L) }
        "google" -> return tel.google(o.optInt("nuevas") == 1) ?: r.put("ok", false)
        else -> r.put("ok", false)
    }; return r }
    private fun firmar(r: JSONObject, f: BuscaTrato.Firma?) = if (f == null) r.put("ok", true) else r.put("ref", f.ref).put("dato", a64(f.dato))

    // ---------- BuscaRecibe, BuscaMia y BuscaTrato ----------
    override fun base(clase: String, dia: String): ByteArray? = if (clase in encendidas()) bases(ajustes(), clase).optString(dia.substring(0, 7)).takeIf { BASE.matches(it) }?.let { Secp256k1.unhex(it) } else null
    override fun ficha(clase: String): BuscaRecibe.Ficha? = if (clase !in encendidas()) null else (ajustes().optJSONObject("ficha") ?: JSONObject()).let { f -> val l = f.optJSONArray("fotos") ?: JSONArray(); BuscaRecibe.Ficha(f.optString("nombre"), (0 until l.length()).map { un(l.getString(it)) }, "", "") } // nunca el correo ni el número (dueño 26-12)
    override fun retiradas(): Set<String>? = guardada()?.takeIf { tel.hora().ms - it.first in -DIA_MS until 7 * DIA_MS }?.second
    override fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean) = tel.comprueba(cert, reto, cuando, retiradas, tope).also { if (it.isNotEmpty()) tel.traza("búsquedas: el comprobante del otro teléfono: $it") }
    override fun certifica(reto: ByteArray) = tel.certifica(reto).also { if (it.isNullOrEmpty()) tel.traza("búsquedas: el chip no dio su comprobante") }
    override fun azar(n: Int) = tel.azar(n)
    override fun timbra(h: String) = tel.timbra(h)
    override fun secreto() = caja.secreto(tel::azar)
    override fun guarda(id: String, contenido: String) = caja.pon(id, contenido)
    override fun lee(id: String) = caja.de(id)
    override fun tira(id: String) = caja.tira(id)
    override fun cajon() = caja.cajon()
    /** La última en abrirse: con «en línea» apagado, lo de antes esperaría a la hora siguiente. */
    override fun conectado(): Long? = CLASES.mapNotNull { red(it)?.conectado() }.maxOrNull()
    private fun red(k: String) = synchronized(redes) { redes[k] }
    override fun publica(clase: String, buzon: ByteArray, contenido: String) = red(clase)?.publica(buzon, contenido, NetBg.randomSk()) ?: BuscaRecibe.Salida.NO
    override fun guarda(rid: ByteArray, t: String) = caja.ponLlaves(rid, t)
    override fun lee(rid: ByteArray) = caja.llaves(rid)
    override fun guardaHalladas(rid: ByteArray, t: String) = caja.ponHalladas(rid, t)
    override fun halladas(rid: ByteArray) = caja.halladas(rid)
    override fun publica(clase: String, buzon: ByteArray, contenido: String, ya: Set<String>, hasta: Long) = red(MIAS + clase)?.publicaEn(buzon, contenido, NetBg.randomSk(), ya, hasta).also { tel.traza("búsquedas: mi pregunta por $clase: " + (it?.let { l -> "la tienen ${(ya + l).size} relé(s)" } ?: "aún sin relés")) }
    override fun guardaTrato(id: String, t: String) = caja.ponTrato(id, t)
    override fun trato(id: String) = caja.trato(id)
    override fun tiraTrato(id: String) = caja.tiraTrato(id)
    override fun tratos() = caja.tratos()
    override fun testigo(k: ByteArray): String? = ajustes().optJSONObject("mio")?.optString("correo")?.takeIf { it.isNotEmpty() }?.let { tel.testigo(it, k) }
    override fun esSuyo(jwt: String, k: ByteArray, correo: String): Boolean? {
        for (nuevas in listOf(false, true)) {
            val g = tel.google(nuevas) ?: return null; val aud = g.optString("aud"); if (aud.isEmpty()) return null
            when (BuscaGoogle.motivo(jwt, g.getJSONArray("keys"), aud, k, correo, tel.hora().ms)) { "" -> return true; "kid" -> {} ; "iat" -> return null // la hora de aquí pudo dar un salto
                else -> return false }
        }
        return null
    }
    override fun publicaTrato(mia: Boolean, clase: String, buzon: ByteArray, contenido: String, ya: Set<String>, hasta: Long) = (if (mia) red(MIAS + clase) else red(clase) ?: red(SOLO + clase))?.publicaEn(buzon, contenido, NetBg.randomSk(), ya, hasta)
    override fun avisa(acepta: Boolean, id: String, nombre: String) { try { tel.aviso(acepta, id, nombre) } finally { tel.cambio() } }

    companion object {
        private const val DIA_MS = 86_400_000L; private const val HORA_MS = 3_600_000L; private const val MIAS = "m:"; private const val SOLO = "s:"; private const val PREVIO = "p:"; private const val PREVIO_MS = 120_000L; private const val PUERTA = "p|"; private const val SI = "a|"
        /** Por lo que me encuentran; y por lo que se busca. */
        private val CLASES = listOf("correo", "numero", "numero2"); private val BUSCAN = listOf("correo", "numero"); private val BASE = Regex("[0-9a-f]{64}"); private val MES = Regex("\\d{4}-\\d\\d")
        /** Usan el chip, internet o lo que cada rato está usando. */
        private val LENTAS = setOf("busca", "ajustes", "elige", "google"); private val CAMBIAN = setOf("busca", "cierra", "firma", "recogido", "ajustes", "elige", "prepara")
        private fun a64(x: ByteArray) = Base64.getEncoder().encodeToString(x)
        private fun un(s: String) = Base64.getDecoder().decode(s)
    }
}
