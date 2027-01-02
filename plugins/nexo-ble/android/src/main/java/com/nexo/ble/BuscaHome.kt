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
 * F-165/F-166, pieza 6: las búsquedas ([BuscaNodo]) con lo del teléfono: el disco cifrado, la hora, el chip, los avisos y los relés. APAGADAS las dos partes:
 * buscar ([BUSCAR]) y que me encuentren ([ENCONTRAR]). Así no hay hilo, conexión, archivo ni llave del chip, aunque se llame a [mira] o a [pide]. Antes de
 * encender hay que medir en teléfonos la batería y lo que aguantan los relés, y si Android reanuda la sesión TLS entre conexiones (el relé las uniría).
 */
internal object BuscaHome {
    private const val TAG = "NEXO_NET"
    @Volatile private var una: Una? = null
    /** Buscar a otros, y que me encuentren. No se encienden para todos sin el sí del dueño. */
    private val BUSCAR = false; private val ENCONTRAR = false
    /** Solo en el teléfono donde alguien lo encendió a mano para probarlo (Ajustes → Diagnóstico; en la tienda no está el botón). null = sin leer. */
    @Volatile private var prueba: Boolean? = null
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("nexo_busca", Context.MODE_PRIVATE)
    internal fun va(ctx: Context): Boolean = BUSCAR || ENCONTRAR || (prueba ?: prefs(ctx).getBoolean("prueba", false).also { prueba = it })
    internal fun prueba(ctx: Context, on: Boolean): Boolean { if (!prefs(ctx).edit().putBoolean("prueba", on).commit()) return false; prueba = on; if (on) mira(ctx) else if (!BUSCAR && !ENCONTRAR) olvida(); return true }
    /** El número recién escogido, solo en memoria, hasta que [BuscaNodo] lo guarda cifrado. */
    internal val hoja = java.util.concurrent.atomic.AtomicReference<String?>(null)
    /** Lo mismo con el correo; y su testigo (nonce, jwt) para aceptar, que se usa una vez. */
    internal val cuenta = java.util.concurrent.atomic.AtomicReference<String?>(null); internal val jwt = java.util.concurrent.atomic.AtomicReference<Pair<String, String>?>(null)
    /** El «cliente web» de la consola de Google: público, el mismo para la APK de siempre y la de la tienda (google-services.json; lo compara BuscaGoogleTest). */
    internal const val AUD = "542237388502-mh2rdbu96v02scccb5g56aeaa6ebnbhv.apps.googleusercontent.com"

    fun mira(ctx: Context) { if (va(ctx)) deLaCuenta(ctx.applicationContext ?: ctx)?.nodo?.mira() }
    /** La red del teléfono, por el aviso de siempre (NetBgHome.watchNet). Si las búsquedas aún no han arrancado, nada. */
    fun red(id: String?, vale: Boolean) { una?.nodo?.red(id, vale) }
    /** Llegó el despertador de una búsqueda (NexoFcmService), quizá con el proceso recién nacido. */
    fun toque(ctx: Context) { if (va(ctx)) deLaCuenta(ctx.applicationContext ?: ctx)?.nodo?.toque() }
    /** Otra dirección de Google: los despertadores de la vieja ya no valen. */
    fun sinTimbres(ctx: Context) { prefs(ctx).edit().remove("timbres").apply(); timbresAt = 0L }
    @Volatile private var timbresAt = 0L; private const val TIMBRE = "nxb-"
    /** null = se está pasando la cuenta a otro teléfono. */
    private fun deLaCuenta(app: Context): Una? = if ((NexoBlePlugin.live ?: NexoBlePlugin.orphan)?.moveFrozen == true) null else una ?: synchronized(this) { una ?: Una(app).also { una = it; it.cadaRato() } }
    /** Lo que pide la pantalla; el contrato, en src/ui/busca_puerto.js. [sale] se llama siempre, una vez. */
    fun pide(ctx: Context, que: String, o: JSONObject, sale: (JSONObject) -> Unit) {
        if (!va(ctx)) return sale(JSONObject().put("chip", false))
        deLaCuenta(ctx.applicationContext ?: ctx)?.nodo?.pide(que, o, sale) ?: sale(JSONObject().put("como", BuscaPide.NO_PUDO).put("ok", false))
    }
    /** La cuenta sale de este teléfono: antes de borrar los archivos, para que lo que esté a medias no los vuelva a escribir. */
    fun olvida() { synchronized(this) { una.also { una = null } }?.let { it.para(); it.timbres(emptySet()) } }

    /** Lo de una cuenta. Al borrarla se tira entero, con lo que recuerda en memoria. */
    private class Una(private val app: Context) : BuscaNodo.Tel, BuscaCaja.Disco {
        private fun plugin() = NexoBlePlugin.live ?: NexoBlePlugin.orphan
        private fun almacen() = plugin()?.atRest() ?: AtRestKey.store(app)
        override fun lee(n: String): String? = almacen().read(n)
        override fun escribe(n: String, t: String) {
            if (plugin()?.moveFrozen == true) throw java.io.IOException("pasando la cuenta")
            if (!llave()) throw java.io.IOException("sin cifrado") // aquí van llaves: nunca en claro
            almacen().write(n, t)
        }
        override fun llave(): Boolean = try { AtRestKey.get(app, create = false) != null } catch (e: Throwable) { false }

        override val busca get() = BUSCAR || prueba == true; override val encontrar get() = ENCONTRAR || prueba == true
        // Uno para los relés y el chip, y otro para lo que solo mira el disco. Con límite: lo que no cabe vuelve a pedirse al relé
        private fun hilo(n: String) = ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, ArrayBlockingQueue(64), { Thread(it, n).apply { isDaemon = true } }, ThreadPoolExecutor.AbortPolicy())
        private val lento = hilo("nexo-busca"); private val rapido = hilo("nexo-busca-ve")
        private fun haz(h: ThreadPoolExecutor, f: () -> Unit): Boolean = try { h.execute { try { f() } catch (e: Throwable) { nota("búsquedas: ${e.javaClass.simpleName}") } }; true } catch (e: java.util.concurrent.RejectedExecutionException) { false }
        override fun lento(f: () -> Unit) = haz(lento, f)
        override fun rapido(f: () -> Unit) = haz(rapido, f)
        init { TorRoute.load(app.filesDir) } // sin la app nadie lo ha leído, y saldría directo
        val nodo = BuscaNodo(this, this)

        override fun hora() = BuscaHora(GwRecipHome.hoy(app), GwRecipHome.ahora(app), android.os.SystemClock.elapsedRealtime(), android.provider.Settings.Global.getInt(app.contentResolver, android.provider.Settings.Global.BOOT_COUNT, -1))
        private val principal = android.os.Handler(android.os.Looper.getMainLooper()); private val rato = Runnable { BuscaHome.mira(app); cadaRato() }; @Volatile private var parada = false
        /** Cada minuto (o antes, si algo falló: BuscaNodo), mientras el proceso viva; con el teléfono dormido no lo despierta. */
        fun cadaRato() = otraVez(60_000L)
        override fun otraVez(ms: Long) { principal.removeCallbacks(rato); if (!parada) principal.postDelayed(rato, ms) }
        fun para() { parada = true; principal.removeCallbacks(rato); nodo.para(); lento.shutdownNow(); rapido.shutdownNow() }

        /** Apuntarse a los que faltan y quitarse de los que sobran. Si Google no contesta, a los 5 minutos otra vez. */
        override fun timbres(l: Set<String>) { try {
            val p = prefs(app); val ya = p.getStringSet("timbres", emptySet())!!.toSet(); val el = android.os.SystemClock.elapsedRealtime(); if (ya == l || (l.isNotEmpty() && timbresAt != 0L && el - timbresAt < 300_000L)) return
            timbresAt = el; val g = com.google.firebase.messaging.FirebaseMessaging.getInstance(); val apunta = { h: String, si: Boolean -> synchronized(BuscaHome) { val x = p.getStringSet("timbres", emptySet())!!.toSet(); p.edit().putStringSet("timbres", if (si) x + h else x - h).apply() } }
            (l - ya).forEach { h -> g.subscribeToTopic(TIMBRE + h).addOnSuccessListener { apunta(h, true); traza("búsquedas: despertador puesto") }.addOnFailureListener { traza("búsquedas: el despertador no se pudo poner") } }
            (ya - l).forEach { h -> g.unsubscribeFromTopic(TIMBRE + h).addOnSuccessListener { apunta(h, false) } }
        } catch (e: Throwable) { traza("búsquedas: sin despertador (${e.javaClass.simpleName})") } } // sin servicios de Google
        /** Por el mismo enviador y las mismas reglas que el toque de un mensaje (NetBgHome.wakePost): con «Usar Tor siempre», por Tor o nada. */
        override fun timbra(h: String) { Thread({
            for (i in 0 until 6) { if (parada) return@Thread; val c = try { if (TorRoute.always) torEnsureForBg(app) { traza(it) }; val via = TorRoute.awaitRoute(60_000).getOrThrow(); TorRoute.post("https://" + TorRoute.WAKE_HOST, JSONObject().put("busca", h).toString(), if (via != null) 30_000 else 10_000, via) } catch (e: Throwable) { 0 }
                if (c == 200 || i == 5 || c in 400..499) { traza("búsquedas: despertador de quien busco: $c"); return@Thread }; try { Thread.sleep(5_000) } catch (e: InterruptedException) { return@Thread } }
        }, "nexo-timbre").apply { isDaemon = true }.start() }
        override fun nota(t: String) = NetBgHome.log(app, t, "WARN") // al diagnóstico: antes solo a logcat, y no se veía
        override fun traza(t: String) = NetBgHome.log(app, t)
        override fun azar(n: Int) = ByteArray(n).also { java.security.SecureRandom().nextBytes(it) }
        /** Se mira solo cada cierto tiempo (GwPruebaHome.prepara). */
        override fun chip(): Boolean? = GwRecipHome.propio(app).let { if (it.isEmpty()) null else it == "sí" }
        override fun pais(): String = app.getSystemService(android.telephony.TelephonyManager::class.java)?.let { m -> m.simCountryIso.orEmpty().ifEmpty { m.networkCountryIso.orEmpty() } }.orEmpty().uppercase(java.util.Locale.ROOT)
        override fun cambio() { NexoBlePlugin.live?.buscaGenteAvisa() }
        /** Como los de las demás solicitudes (NetBg): ni de lo bloqueado, ni de quien ya tengo, ni de mí. El ID de los avisos va en minúsculas. */
        override fun aviso(acepta: Boolean, id: String, nombre: String) {
            val nx = id.lowercase(java.util.Locale.ROOT); if (MutedChats.isBlocked(nx) || NetBgHome.peek()?.conocido(nx) == true) return
            NetBgHome.requestNotify(app, NetBg.Req(nx, nombre.replace(Regex("[<>]"), "").take(40), if (acepta) "acc" else "req", busca = true))
        }
        /** Lo que la persona escogió en la hoja, que se abre antes de llamar aquí (PluginBusca.kt): el hilo de los relés no espera a una persona. */
        override fun elige(clase: String): String? = if (clase != "correo") hoja.getAndSet(null) else cuenta.getAndSet(null)
        /** Solo si es de ese correo y para esa llave: con el de otra cuenta, a quien me buscó le saldría que no soy yo. */
        override fun testigo(correo: String, k: ByteArray): String? = jwt.getAndSet(null)?.takeIf { (n, j) -> n == BuscaGoogle.nonce(k) && BuscaGoogle.mio(j, AUD, n).first == BuscaGoogle.norm(correo) }?.second
        private var llaves: Pair<Long, JSONArray>? = null
        /** Las llaves con que Google firma. Por el hilo lento. */
        override fun google(nuevas: Boolean): JSONObject? {
            val ya = llaves; val hace = if (ya == null) Long.MAX_VALUE else hora().el - ya.first
            val l = if (ya != null && hace < (if (nuevas) 60_000L else 3_600_000L)) ya.second else baja("https://www.googleapis.com/oauth2/v3/certs", 100_000)?.let { JSONObject(it).getJSONArray("keys") }?.also { llaves = Pair(hora().el, it) } ?: return null
            return JSONObject().put("aud", AUD).put("keys", l)
        }
        override fun reles() = NetBgHome.peek()?.allRelays() ?: emptyList()
        /** Con «Usar Tor siempre», por Tor o nada; nunca por internet prestado. */
        override fun abre(url: String, texto: (String) -> Unit, cierra: () -> Unit): BuscaRed.Sock? {
            val via = try { TorRoute.route() } catch (e: TorRoute.WaitTor) { null }; if (via == null && TorRoute.always) return null
            val ws = WsClient(url, texto, { _ -> cierra() }, proxy = via, red = if (via == null) NetDatos.salida() else null, causa = "buscar")
            return BuscaRed.Aparte(object : BuscaRed.Sock { override fun conecta(lista: (Boolean) -> Unit) { ws.connect(); lista(true) }; override fun send(t: String) = ws.send(t); override fun close() { if (ws.open) ws.close() else ws.corta() }; override fun ping() { ws.ping() }
                override fun callado() = System.currentTimeMillis() - ws.vida; override fun vale() = via != null || !TorRoute.always })
        }

        /** null = no se pudo. */
        private fun baja(url: String, tope: Int): String? { try {
                val h = TorRoute.abrir(url, 10_000L); h.connectTimeout = 15_000; h.readTimeout = 15_000
                return try { if (h.responseCode != 200) return null; h.inputStream.use { i -> val b = java.io.ByteArrayOutputStream(); val q = ByteArray(16_384); while (true) { val n = i.read(q); if (n < 0) break; b.write(q, 0, n); if (b.size() > tope) return null }; b.toString("UTF-8") } } finally { h.disconnect() }
        } catch (e: Exception) { nota("búsquedas, bajar: ${e.javaClass.simpleName}"); return null } }
        override fun bajaRetiradas(): Set<String>? = baja("https://android.googleapis.com/attestation/status", 4_000_000)?.let { GwPrueba.leeRevocadas(it) }

        override fun comprueba(cert: List<ByteArray>, reto: ByteArray, cuando: Long, retiradas: Set<String>, tope: () -> Boolean) = GwPrueba.comprueba(cert, reto, cuando, revocadas = retiradas, tope = tope)
        /** Por el hilo del comprobante: usan la misma llave del chip, y dos a la vez se la borrarían. */
        override fun certifica(reto: ByteArray): List<ByteArray>? {
            val f = CompletableFuture<List<ByteArray>?>()
            if (!GwPruebaHome.aparte { try { f.complete(GwPruebaHome.certificados(reto)) } catch (e: Throwable) { f.complete(null); throw e } }) return null
            return try { f.get(60, TimeUnit.SECONDS) } catch (e: java.util.concurrent.TimeoutException) { null }
        }
    }
}
