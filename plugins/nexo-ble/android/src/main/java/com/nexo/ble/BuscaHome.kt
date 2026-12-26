package com.nexo.ble

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * F-165/F-166, pieza 6: las búsquedas con lo del teléfono: el disco cifrado, la hora, el chip y los relés. APAGADAS las dos partes: buscar ([BUSCAR]) y que me
 * encuentren ([quien] no tiene ninguna clase encendida). Así no hay hilo, conexión, archivo ni llave del chip, aunque se llame a [mira] o a [pide]. Antes de
 * encender hay que medir en teléfonos la batería y lo que aguantan los relés, y si Android reanuda la sesión TLS entre conexiones (el relé las uniría).
 */
internal object BuscaHome {
    private const val TAG = "NEXO_NET"; private const val DIA_MS = 86_400_000L
    private const val MIAS = "m:"; private val CLASES = listOf("correo", "numero"); private val BASE = Regex("[0-9a-f]{64}")
    /** Lo que la persona eligió. [base] y [ficha], como en BuscaRecibe.Telefono. */
    interface Quien { fun encendidas(): List<String>; fun base(clase: String, dia: String): ByteArray?; fun ficha(clase: String): BuscaRecibe.Ficha?; fun enLinea(): Boolean }
    private object Nadie : Quien { override fun encendidas() = emptyList<String>(); override fun base(clase: String, dia: String): ByteArray? = null; override fun ficha(clase: String): BuscaRecibe.Ficha? = null; override fun enLinea() = false }
    private val quien: Quien = Nadie
    @Volatile private var una: Una? = null
    /** Buscar a otros. No se enciende sin el sí del dueño, y antes faltan la solicitud y la aceptación en el nativo ('manda'). */
    private val BUSCAR = false

    fun mira(ctx: Context) {
        val app = ctx.applicationContext ?: ctx
        if (!BUSCAR && quien.encendidas().isEmpty()) { synchronized(this) { una.also { una = null } }?.para(); return }
        deLaCuenta(app)?.mira()
    }
    /** null = se está pasando la cuenta a otro teléfono. */
    private fun deLaCuenta(app: Context): Una? = if ((NexoBlePlugin.live ?: NexoBlePlugin.orphan)?.moveFrozen == true) null else una ?: synchronized(this) { una ?: Una(app).also { una = it; it.cadaRato() } }
    /** Lo que pide la pantalla; el contrato, en src/ui/busca_puerto.js. [sale] se llama siempre, una vez. */
    fun pide(ctx: Context, que: String, o: JSONObject, sale: (JSONObject) -> Unit) {
        val x = if (BUSCAR) deLaCuenta(ctx.applicationContext ?: ctx) else null
        if (x == null) sale(if (BUSCAR) JSONObject().put("como", BuscaPide.NO_PUDO).put("ok", false) else JSONObject().put("chip", false)) else x.pide(que, o, sale)
    }
    /** La cuenta sale de este teléfono: antes de borrar los archivos, para que lo que esté a medias no los vuelva a escribir. */
    fun olvida() { synchronized(this) { una.also { una = null } }?.para() }

    /** Lo de una cuenta. Al borrarla se tira entero, con lo que recuerda en memoria. */
    private class Una(private val app: Context) : BuscaRecibe.Telefono, BuscaMia.Telefono {
        private fun plugin() = NexoBlePlugin.live ?: NexoBlePlugin.orphan
        private fun almacen() = plugin()?.atRest() ?: AtRestKey.store(app)
        val caja = BuscaCaja(object : BuscaCaja.Disco {
            override fun lee(n: String): String? = almacen().read(n)
            override fun escribe(n: String, t: String) {
                if (plugin()?.moveFrozen == true) throw java.io.IOException("pasando la cuenta")
                if (!llave()) throw java.io.IOException("sin cifrado") // aquí van llaves: nunca en claro
                almacen().write(n, t)
            }
            override fun llave(): Boolean = try { AtRestKey.get(app, create = false) != null } catch (e: Throwable) { false }
        }, { reloj() })
        private val cuenta = BuscaContesta({ caja.lee(BuscaCaja.CONTESTA) }, { caja.guarda(BuscaCaja.CONTESTA, it) })
        private val recibe = BuscaRecibe(cuenta, this)
        private val pide = BuscaPide({ caja.lee(BuscaCaja.PIDE) }, { caja.guarda(BuscaCaja.PIDE, it) }); private val mia = BuscaMia(this, pide)
        // Uno solo (BuscaRecibe) y con límite: lo que no cabe vuelve a pedirse al relé
        private val hilo = ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, ArrayBlockingQueue(64), { Thread(it, "nexo-busca").apply { isDaemon = true } }, ThreadPoolExecutor.AbortPolicy())
        private fun haz(f: () -> Unit): Boolean = try { hilo.execute { try { f() } catch (e: Throwable) { Log.w(TAG, "búsquedas: ${e.javaClass.simpleName}") } }; true } catch (e: java.util.concurrent.RejectedExecutionException) { false }
        private val redes = HashMap<String, BuscaRed>(); private var parada = false // las dos, con redes cogido
        init { TorRoute.load(app.filesDir) } // sin la app nadie lo ha leído, y saldría directo
        private var cambia = 0L; private var repaso = 0L; private var buzonesAt = 0L; private var listaAt = 0L; private var lista: Pair<Long, Set<String>>? = null

        private fun reloj() = android.os.SystemClock.elapsedRealtime()
        private fun hora() = BuscaHora(GwRecipHome.hoy(app), GwRecipHome.ahora(app), reloj(), android.provider.Settings.Global.getInt(app.contentResolver, android.provider.Settings.Global.BOOT_COUNT, -1))

        private val principal = android.os.Handler(android.os.Looper.getMainLooper()); private val rato = Runnable { BuscaHome.mira(app); cadaRato() }
        /** Cada minuto, mientras el proceso viva; con el teléfono dormido no lo despierta. */
        fun cadaRato() { principal.removeCallbacks(rato); if (!synchronized(redes) { parada }) principal.postDelayed(rato, 60_000L) }
        fun para() { principal.removeCallbacks(rato); caja.olvida(); hilo.shutdownNow(); synchronized(redes) { parada = true; redes.values.toList().also { redes.clear() } }.forEach { it.cierra() } }

        /** Lo de cada rato. Barato si no toca nada. */
        fun mira() { haz {
            val t = hora(); val van = quien.encendidas()
            synchronized(redes) { redes.keys.filter { !it.startsWith(MIAS) && it !in van }.mapNotNull { redes.remove(it) } }.forEach { it.cierra() }
            if (t.ms >= cambia || t.ms < cambia - DIA_MS || van.any { it !in redes }) {
                val x = BuscaEscucha.etiquetas(t.ms, van, quien::base)
                for (c in van) red(c).escucha(x.oye.filter { it.clase == c }.map { BuscaRed.Oye(it.dia, it.pub, it.sk) })
                cambia = if (x.faltan.isEmpty()) t.ms + BuscaEscucha.cambiaEn(t.ms) else 0L
            }
            if (BUSCAR) buzones(t)
            synchronized(redes) { redes.values.toList() }.forEach { it.mantiene() }
            val nueva = bajaLista(t)
            if (nueva || repaso == 0L || t.el - repaso >= 3_600_000L) { repaso = t.el; recibe.repasa(t) }
            recibe.contesta(t, quien.enLinea())
            if (BUSCAR) mia.publica(t)
        } }
        /** Los buzones de mis búsquedas, por conexiones aparte: por la de mi propia etiqueta el relé uniría quién soy con a quién busco. Al cambiar algo, y cada hora. */
        private fun buzones(t: BuscaHora) {
            if (buzonesAt != 0L && t.el - buzonesAt < 3_600_000L) return
            try { caja.limpiaLlaves(pide, t) } catch (e: Exception) { Log.w(TAG, "búsquedas, limpieza: ${e.javaClass.simpleName}") } // no poder limpiar no deja sordo lo demás
            var faltan = false; val l = mia.buzones(t) { faltan = true }.groupBy { it.clase }
            for (c in CLASES) { val oye = l[c].orEmpty().map { BuscaRed.Oye(Secp256k1.hex(it.rid), Secp256k1.hex(it.pub), it.sk) }
                if (oye.isNotEmpty()) red(MIAS + c).escucha(oye) else synchronized(redes) { redes.remove(MIAS + c) }?.cierra() }
            buzonesAt = if (faltan) 0L else t.el
        }
        private fun respondio(rid: String, contenido: String): Boolean {
            val x = mia.llega(Secp256k1.unhex(rid), contenido, hora()); if (x.como == BuscaMia.ENCONTRADA) NexoBlePlugin.live?.buscaGenteAvisa(); return x.como != BuscaMia.LUEGO
        }

        /** Por el hilo de las búsquedas: crear una usa el chip y tarda. */
        fun pide(que: String, o: JSONObject, sale: (JSONObject) -> Unit) {
            val no = JSONObject().put("como", BuscaPide.NO_PUDO).put("ok", false)
            if (!haz { val r = try { hace(que, o) } catch (e: Throwable) { Log.w(TAG, "búsquedas, $que: ${e.javaClass.simpleName}"); no }; sale(r); if (que == "busca" || que == "cierra") { buzonesAt = 0L; mira() } }) sale(no)
        }
        private fun hace(que: String, o: JSONObject): JSONObject { val t = hora(); val r = JSONObject(); when (que) {
            "estado" -> { val si = quien.encendidas(); if (GwRecipHome.propio(app).isNotEmpty()) r.put("chip", puede()); r.put("pais", pais()).put("correo", "correo" in si).put("numero", "numero" in si) }
            "busca" -> { val c = o.getString("clase"); val b = o.getString("base"); val v = o.getString("valor"); require(c in CLASES && BASE.matches(b) && v.length <= 254)
                if (!puede()) r.put("como", "no aquí") else mia.busca(c, Secp256k1.unhex(b), o.getString("mes"), v, t).let { s -> r.put("como", s.como).put("faltaMs", s.faltaMs).put("mes", BuscaPide.utc(t.ms).substring(0, 7)); s.rid?.let { r.put("rid", Secp256k1.hex(it)) } } }
            "lista" -> r.put("l", JSONArray(mia.lista(t).map { a -> JSONObject().put("rid", Secp256k1.hex(a.rid)).put("clase", a.clase).put("valor", a.valor).put("hay", JSONArray(a.hay.map { x ->
                JSONObject().put("n", x.n).put("nombre", x.nombre).put("foto", java.util.Base64.getEncoder().encodeToString(x.foto)).put("cm", x.cm).put("nm", x.nm).put("enviada", false) })) }))
            "cierra" -> mia.cancela(Secp256k1.unhex(o.getString("rid")), t)
            "elige" -> r.put("ok", false) // PUNTO DE CONEXIÓN con Google: la hoja de la cuenta ('correo') y la del número ('numero'); al elegir, [quien] deja de ser Nadie
            else -> r.put("ok", false) // 'manda' (la solicitud, §3 y §4 del formato) y 'ajustes': sin hacer en el nativo
        }; return r }
        /** ¿Vale el chip? Se mira solo cada cierto tiempo (GwPruebaHome.prepara). */
        private fun puede() = GwRecipHome.propio(app) == "sí"
        private fun pais(): String = app.getSystemService(android.telephony.TelephonyManager::class.java)?.let { m -> m.simCountryIso.orEmpty().ifEmpty { m.networkCountryIso.orEmpty() } }.orEmpty().uppercase(java.util.Locale.ROOT)
        private fun red(c: String) = synchronized(redes) { if (parada) throw IllegalStateException("la cuenta se borró"); redes.getOrPut(c) { BuscaRed({ NetBgHome.peek()?.allRelays() ?: emptyList() }, ::abre, { GwRecipHome.ahora(app) }, ::reloj, ::haz) { d, t -> if (c.startsWith(MIAS)) respondio(d, t) else recibe.llega(t, c, d, hora()) != BuscaRecibe.LUEGO } } }
        /** Con «Usar Tor siempre», por Tor o nada; nunca por internet prestado. */
        private fun abre(url: String, texto: (String) -> Unit, cierra: () -> Unit): BuscaRed.Sock? {
            val via = try { TorRoute.route() } catch (e: TorRoute.WaitTor) { null }; if (via == null && TorRoute.always) return null
            val ws = WsClient(url, texto, { _ -> cierra() }, proxy = via, red = if (via == null) NetDatos.salida() else null, causa = "buscar"); ws.connect()
            return object : BuscaRed.Sock { override fun send(t: String) = ws.send(t); override fun close() = ws.close(); override fun ping() { ws.ping() }
                override fun callado() = System.currentTimeMillis() - ws.vida; override fun vale() = via != null || !TorRoute.always }
        }

        /** La de Google, una vez al día. true = hay una nueva. */
        private fun bajaLista(t: BuscaHora): Boolean {
            val ya = guardada(); if ((ya != null && t.ms - ya.first in 0 until DIA_MS) || (listaAt != 0L && t.el - listaAt < 3_600_000L)) return false
            listaAt = t.el
            return try {
                val h = TorRoute.abrir("https://android.googleapis.com/attestation/status", 10_000L); h.connectTimeout = 15_000; h.readTimeout = 15_000
                val s = try { if (h.responseCode != 200) return false; h.inputStream.use { i -> val b = java.io.ByteArrayOutputStream(); val q = ByteArray(16_384); while (true) { val n = i.read(q); if (n < 0) break; b.write(q, 0, n); if (b.size() > 4_000_000) return false }; b.toString("UTF-8") } } finally { h.disconnect() }
                val l = GwPrueba.leeRevocadas(s) ?: return false
                caja.guarda(BuscaCaja.RETIRADAS, "${t.ms}\n" + l.joinToString("\n")).also { if (it) lista = Pair(t.ms, l) }
            } catch (e: Exception) { Log.w(TAG, "lista de retiradas: ${e.javaClass.simpleName}"); false }
        }
        private fun guardada(): Pair<Long, Set<String>>? = lista ?: caja.lee(BuscaCaja.RETIRADAS).split('\n').let { l -> l[0].toLongOrNull()?.let { Pair(it, l.drop(1).toSet()) } }?.also { lista = it }

        override fun base(clase: String, dia: String) = if (clase in quien.encendidas()) quien.base(clase, dia) else null
        override fun retiradas(): Set<String>? = guardada()?.takeIf { GwRecipHome.ahora(app) - it.first in -DIA_MS until 7 * DIA_MS }?.second
        override fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean) = GwPrueba.comprueba(cert, reto, cuando, revocadas = retiradas, tope = tope)
        override fun guarda(id: String, contenido: String) = caja.pon(id, contenido)
        override fun lee(id: String) = caja.de(id)
        override fun tira(id: String) = caja.tira(id)
        override fun cajon() = caja.cajon()
        override fun ficha(clase: String) = if (clase in quien.encendidas()) quien.ficha(clase) else null
        /** Por el hilo del comprobante: usan la misma llave del chip, y dos a la vez se la borrarían. */
        override fun certifica(reto: ByteArray): List<ByteArray>? {
            val f = CompletableFuture<List<ByteArray>?>()
            if (!GwPruebaHome.aparte { try { f.complete(GwPruebaHome.certificados(reto)) } catch (e: Throwable) { f.complete(null); throw e } }) return null
            return try { f.get(60, TimeUnit.SECONDS) } catch (e: java.util.concurrent.TimeoutException) { null }
        }
        override fun secreto() = caja.secreto(::azar)
        override fun azar(n: Int) = ByteArray(n).also { java.security.SecureRandom().nextBytes(it) }
        /** La última en abrirse: con «en línea» apagado, lo de antes esperaría a la hora siguiente. */
        override fun conectado(): Long? = synchronized(redes) { redes.filterKeys { !it.startsWith(MIAS) }.values.toList() }.mapNotNull { it.conectado() }.maxOrNull()
        override fun publica(clase: String, buzon: ByteArray, contenido: String) = synchronized(redes) { redes[clase] }?.publica(buzon, contenido, NetBg.randomSk()) ?: BuscaRecibe.Salida.NO
        override fun guarda(rid: ByteArray, t: String) = caja.ponLlaves(rid, t)
        override fun lee(rid: ByteArray) = caja.llaves(rid)
        override fun guardaHalladas(rid: ByteArray, t: String) = caja.ponHalladas(rid, t)
        override fun halladas(rid: ByteArray) = caja.halladas(rid)
        override fun publica(clase: String, buzon: ByteArray, contenido: String, ya: Set<String>, hasta: Long) = synchronized(redes) { redes[MIAS + clase] }?.publicaEn(buzon, contenido, NetBg.randomSk(), ya, hasta)
    }
}
