package com.nexo.ble

import android.content.Context
import android.util.Log
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * F-165/F-166, pieza 6: las búsquedas con lo del teléfono: el disco cifrado, la hora, el chip y los relés. APAGADA: [quien] no tiene ninguna clase encendida y
 * nada lo cambia todavía. Con ella apagada no hay hilo, conexión, archivo ni llave del chip, y [mira] no la llama nadie: antes hay que medir en teléfonos la
 * batería y lo que aguantan los relés, y si Android reanuda la sesión TLS entre las dos clases y el buzón (el relé las uniría).
 */
internal object BuscaHome {
    private const val TAG = "NEXO_NET"; private const val DIA_MS = 86_400_000L
    /** Lo que la persona eligió. [base] y [ficha], como en BuscaRecibe.Telefono. */
    interface Quien { fun encendidas(): List<String>; fun base(clase: String, dia: String): ByteArray?; fun ficha(clase: String): BuscaRecibe.Ficha?; fun enLinea(): Boolean }
    private object Nadie : Quien { override fun encendidas() = emptyList<String>(); override fun base(clase: String, dia: String): ByteArray? = null; override fun ficha(clase: String): BuscaRecibe.Ficha? = null; override fun enLinea() = false }
    private val quien: Quien = Nadie
    @Volatile private var una: Una? = null

    fun mira(ctx: Context) {
        val app = ctx.applicationContext ?: ctx
        if (quien.encendidas().isEmpty()) { synchronized(this) { una.also { una = null } }?.para(); return }
        if ((NexoBlePlugin.live ?: NexoBlePlugin.orphan)?.moveFrozen == true) return
        (una ?: synchronized(this) { una ?: Una(app).also { una = it } }).mira()
    }
    /** La cuenta sale de este teléfono: antes de borrar los archivos, para que lo que esté a medias no los vuelva a escribir. */
    fun olvida() { synchronized(this) { una.also { una = null } }?.para() }

    /** Lo de una cuenta. Al borrarla se tira entero, con lo que recuerda en memoria. */
    private class Una(private val app: Context) : BuscaRecibe.Telefono {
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
        // Uno solo (BuscaRecibe) y con límite: lo que no cabe vuelve a pedirse al relé
        private val hilo = ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, ArrayBlockingQueue(64), { Thread(it, "nexo-busca").apply { isDaemon = true } }, ThreadPoolExecutor.AbortPolicy())
        private fun haz(f: () -> Unit): Boolean = try { hilo.execute { try { f() } catch (e: Throwable) { Log.w(TAG, "búsquedas: ${e.javaClass.simpleName}") } }; true } catch (e: java.util.concurrent.RejectedExecutionException) { false }
        private val redes = HashMap<String, BuscaRed>(); private var parada = false // las dos, con redes cogido
        init { TorRoute.load(app.filesDir) } // sin la app nadie lo ha leído, y saldría directo
        private var cambia = 0L; private var repaso = 0L; private var listaAt = 0L; private var lista: Pair<Long, Set<String>>? = null

        private fun reloj() = android.os.SystemClock.elapsedRealtime()
        private fun hora() = BuscaHora(GwRecipHome.hoy(app), GwRecipHome.ahora(app), reloj(), android.provider.Settings.Global.getInt(app.contentResolver, android.provider.Settings.Global.BOOT_COUNT, -1))

        fun para() { caja.olvida(); hilo.shutdownNow(); synchronized(redes) { parada = true; redes.values.toList().also { redes.clear() } }.forEach { it.cierra() } }

        /** Lo de cada rato. Barato si no toca nada. */
        fun mira() { haz {
            val t = hora(); val van = quien.encendidas()
            synchronized(redes) { redes.keys.filter { it !in van }.mapNotNull { redes.remove(it) } }.forEach { it.cierra() }
            if (t.ms >= cambia || t.ms < cambia - DIA_MS || van.any { it !in redes }) {
                val x = BuscaEscucha.etiquetas(t.ms, van, quien::base)
                for (c in van) red(c).escucha(x.oye.filter { it.clase == c }.map { BuscaRed.Oye(it.dia, it.pub, it.sk) })
                cambia = if (x.faltan.isEmpty()) t.ms + BuscaEscucha.cambiaEn(t.ms) else 0L
            }
            synchronized(redes) { redes.values.toList() }.forEach { it.mantiene() }
            val nueva = bajaLista(t)
            if (nueva || repaso == 0L || t.el - repaso >= 3_600_000L) { repaso = t.el; recibe.repasa(t) }
            recibe.contesta(t, quien.enLinea())
        } }
        private fun red(c: String) = synchronized(redes) { if (parada) throw IllegalStateException("la cuenta se borró"); redes.getOrPut(c) { BuscaRed({ NetBgHome.peek()?.allRelays() ?: emptyList() }, ::abre, { GwRecipHome.ahora(app) }, ::reloj, ::haz) { dia, t -> recibe.llega(t, c, dia, hora()) != BuscaRecibe.LUEGO } } }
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
        override fun conectado(): Long? = synchronized(redes) { redes.values.toList() }.mapNotNull { it.conectado() }.maxOrNull()
        override fun publica(clase: String, buzon: ByteArray, contenido: String) = synchronized(redes) { redes[clase] }?.publica(buzon, contenido, NetBg.randomSk()) ?: BuscaRecibe.Salida.NO
    }
}
