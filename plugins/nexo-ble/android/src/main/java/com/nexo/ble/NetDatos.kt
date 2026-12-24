package com.nexo.ble

import java.net.HttpURLConnection
import java.net.Socket
import java.net.URL

/**
 * F-86 (dueño 23-12): con el Wi-Fi conectado pero SIN internet, lo de internet va por datos móviles mientras tanto.
 *  1. Manda Android (VALIDATED): sin él, se pide la red de datos y los relés se abren en ELLA; el resto del teléfono y el Wi-Fi local no cambian.
 *  2. Se vuelve al Wi-Fi cuando Android avisa de que ya tiene internet. Mientras diga que no, el Wi-Fi no se sondea (batería).
 *  3. Comprobación propia, una y corta (varios relés a la vez), solo si Android dice que SÍ hay internet y aun así un mensaje no sale o no
 *     abre ningún relé (a Android ya se le pidió que lo mire). Si falla se pasa a datos. Si él lo confirma, manda (1). Si insiste en que hay internet
 *     no habrá aviso de vuelta: se repite UNA comprobación al minuto, a los 2, 4… (30 min como mucho), para no quedarse en datos para siempre.
 *  4. F-146: si Android no deja usar NINGUNA red (la tiene bloqueada para la app, o no queda ninguna), los datos tampoco servirían: no se piden,
 *     se dice por qué y la escucha lo sabe (`cortada`), para reabrirlo todo en cuanto se pueda.
 *  5. F-88 (dueño 24-12): de datos a Wi-Fi solo cuando el Wi-Fi está estable. Android ya cambió, pero lo de internet SIGUE por los datos, sin cerrar
 *     nada: a los 0, 15 y 30 s, tres lecturas seguidas con internet según Android y la señal dentro de MARGEN_DB; si una falla, de cero. Entonces se
 *     cambia, una vez. Si el Wi-Fi se va antes, no pasó nada. Con la señal bailando pero ESTABLE_TOPE_MS seguidos con internet, también se cambia (no
 *     gastar datos sin fin). Al cambiar, los datos siguen puestos SOLAPA_MS: lo nuevo se abre antes de soltar lo de antes. Lo del Wi-Fi local (hablar con alguien en la misma red) no espera.
 * Nunca con «Usar Tor siempre» (nada sale directo) ni con una VPN (abrir en la red de datos se la saltaría).
 * Sin Android aquí (pruebas en JVM): lo del teléfono lo pone NetDatosHome.
 */
class NetDatos(private val tel: Telefono) {
    /** Abrir en una red concreta del teléfono, con los nombres resueltos por ella. */
    interface Salida {
        fun conecta(s: Socket, host: String, port: Int, ms: Int)
        fun abre(u: URL): HttpURLConnection
    }
    interface Telefono {
        /** false = no se pudo pedir. */
        fun pide(): Boolean
        fun suelta()
        /** ¿Responde algún relé por el Wi-Fi? Bloquea hasta COMPRUEBA_MS: siempre en `fondo`. */
        fun responde(): Boolean
        /** Lo de internet cambió de red: hay que reabrirlo. */
        fun cambio(datos: Boolean)
        fun luego(ms: Long, f: () -> Unit)
        fun fondo(f: () -> Unit)
        fun ahora(): Long
        fun log(m: String)
        /** ¿Hay alguien que use internet ahora (la app o la escucha)? Sin nadie, los datos no se piden: tendrían la radio encendida para nada. */
        fun quiere(): Boolean = true
        // F-146: con la red bloqueada para la app, `activa` está vacía aunque el teléfono siga en ella (`existe`)
        /** La red que Android deja usar ahora ("" = ninguna). */
        fun activa(): String = "x"
        fun existe(id: String): Boolean = true
        /** ¿Android avisa de los bloqueos (10 o más)? */
        fun avisaBloqueo(): Boolean = true
        /** Por qué puede estar bloqueada (ahorro de batería, reposo…), para el registro. */
        fun motivo(): String = ""
        /** Cambió si la red se puede usar (`cortada`). ms = cuánto duró el corte, al acabar. */
        fun uso(ms: Long) { }
        // F-88
        /** Cómo abrir en esa red de datos, la que se usaba hasta ahora (null = ya no se puede: se cambia como siempre). */
        fun salidaDe(id: String): Salida? = null
        /** Señal del Wi-Fi en dBm (0 = no se sabe). */
        fun senal(): Int = 0
        /** Lo de internet sigue por la misma red de datos (true) o ya no hace falta decirlo (false): nada que reabrir. */
        fun sigue(datos: Boolean) { }
    }

    @Volatile private var corte = ""     // por qué no hay red que usar ("" = la hay)
    private var giro = 0
    /** ¿Sin red que usar, aunque la del teléfono siga ahí o Android no avisara de que se perdió? */
    fun cortada(): Boolean = corte.isNotEmpty()
    /** Lo dice Android (10 o más): bloqueó o soltó la red por defecto para esta app. */
    @Synchronized fun bloqueo(b: Boolean) { if (b) corta(BLOQUEADA) else libre() }
    private fun corta(por: String) {
        if (corte == por) return
        val antes = corte; corte = por; if (antes.isEmpty()) corteAt = tel.ahora()
        tel.log("Internet: " + (if (por == BLOQUEADA) "Android tiene bloqueada la red para Nexbeat" else "el teléfono no tiene ninguna red") + "; los datos móviles no se piden, no servirían (${tel.motivo()})")
        if (antes.isEmpty()) enDatos = movilId.isNotEmpty()
        suelta("no hay red que usar") // la radio no se queda pedida para nada
        tel.uso(0L)
        if (antes.isEmpty()) miraCorte()
    }
    // Por si Android no avisa de la vuelta: una pregunta local por minuto, sin usar la radio ni despertar el teléfono
    private fun miraCorte() { val g = ++giro; tel.luego(REVISA_MS) { synchronized(this) { if (g == giro && cortada()) { if (hay()) libre() else miraCorte() } } } }
    private var corteAt = 0L
    private var enDatos = false          // al cortarse se iba por datos móviles: al soltarse, otra vez, sin esperar
    private fun hay() = try { tel.activa().isNotEmpty() } catch (e: Throwable) { false }
    private fun libre() {
        if (!cortada()) return
        corte = ""; giro++
        tel.log("Internet: ya hay red que usar, tras ${(tel.ahora() - corteAt) / 1000} s; se abre todo otra vez")
        tel.uso(tel.ahora() - corteAt)
        if (!sirve() || pidiendo) return
        if (!valida) { if (fueValida || enDatos) pide("el Wi-Fi está sin internet") else margen(MARGEN_MS) }
        else if (enDatos && pide("se sigue como antes del corte")) { propia = true; revisaLuego() }
    }

    private var red = ""; private var tipo = ""; private var vpn = false; private var valida = false
    private var fueValida = false        // esta red ya tuvo internet: si lo pierde, no hay margen que esperar
    private var pidiendo = false
    private var propia = false           // pedida por la comprobación propia, con Android diciendo que hay internet
    private var espera = REVISA_MS; private var volvioAt = Long.MIN_VALUE / 2 // cuándo se soltaron los datos por última vez
    private var turno = 0                // invalida lo que estaba programado
    private var movilId = ""            // la red de datos en uso
    private var mirando = false; private var miradoAt = Long.MIN_VALUE / 2

    /** Lo que dice Android de la red por defecto. id = la red concreta ("" = ninguna). */
    @Synchronized fun red(id: String, tipo: String, vpn: Boolean, valida: Boolean) {
        val nueva = id != red
        val antes = this.valida; val venia = this.tipo; val vieja = red
        red = id; this.tipo = tipo; this.vpn = vpn; this.valida = valida
        if (nueva) { fueValida = false; espera = REVISA_MS; turno++; enDatos = false }
        if (cortada() && id.isNotEmpty() && hay()) libre()
        if (solapa && tel.ahora() - volvioAt >= SOLAPA_MS) finSolape() // con el teléfono dormido el reloj se para
        if (estable && id == movilId) { suelta("el Wi-Fi se fue antes de estar estable: se sigue por la misma red de datos", callado = true); return }
        if (!sirve()) { suelta("la red por defecto ya no es ese Wi-Fi"); return }
        if (nueva && venia == "cell" && !pidiendo && !cortada() && espera(vieja)) return
        if (estable) { sigueEstable(nueva, antes); return }
        if (valida) {
            fueValida = true
            if (pidiendo && (nueva || !propia || !antes)) suelta("Android dice que el Wi-Fi ya tiene internet")
            return
        }
        if (propia) { propia = false; turno++ } // Android lo confirma: desde aquí manda su aviso
        if (pidiendo || cortada()) return // cortada: al soltarse (libre)
        if (fueValida) pide("Android dice que el Wi-Fi se quedó sin internet")
        else if (nueva || antes) margen(MARGEN_MS)
    }
    // ===== F-88: ¿el Wi-Fi al que se acaba de entrar está estable? =====
    @Volatile private var estable = false // esperando a que lo esté, con lo de internet aún por los datos de antes
    private var turnoE = 0; private var leidoAt = 0L; private var validaDesde = 0L
    private val senales = ArrayList<Int>()
    /** true = Android ya está en el Wi-Fi, pero para la app lo de internet no ha cambiado de red. */
    fun estabiliza() = estable
    private fun espera(cell: String): Boolean {
        val s = tel.salidaDe(cell) ?: return false
        finSolape(); if (!tel.pide()) return false
        pidiendo = true; estable = true; movilId = cell; actual = s
        tel.log("Internet: entró un Wi-Fi; se sigue por datos móviles hasta que esté estable (el Wi-Fi local ya se usa)")
        tel.sigue(true)
        sigueEstable(nueva = true, antes = false)
        return true
    }
    private fun sigueEstable(nueva: Boolean, antes: Boolean) {
        if (!valida) { senales.clear(); turnoE++; return } // sin internet no se lee nada: Android avisará
        fueValida = true
        if (nueva || !antes) { senales.clear(); validaDesde = tel.ahora() }
        if (nueva || !antes || tel.ahora() - leidoAt >= LEE_MS) lee() // con el teléfono dormido el reloj se para: vale también cada aviso de Android
    }
    private fun lee() {
        val g = ++turnoE; val x = tel.senal(); leidoAt = tel.ahora()
        val v = if (x == 0) senales.lastOrNull() ?: 0 else x
        if (senales.any { it != 0 && v != 0 && kotlin.math.abs(it - v) > MARGEN_DB }) senales.clear()
        senales.add(v)
        val s = (tel.ahora() - validaDesde) / 1000
        if (senales.size >= LECTURAS) suelta("el Wi-Fi está estable, tras $s s", solape = true)
        else if (tel.ahora() - validaDesde >= ESTABLE_TOPE_MS) suelta("el Wi-Fi lleva $s s con internet, aunque la señal se mueve", solape = true)
        else tel.luego(LEE_MS) { synchronized(this) { if (g == turnoE && estable && valida) lee() } }
    }

    // El cambio ya está hecho (salida() es el Wi-Fi), pero la red de datos sigue pedida un rato para que valgan las conexiones que van por ella
    @Volatile private var solapa = false
    /** true = lo de antes aún vale: abrir lo nuevo y soltarlo después. */
    fun solapa() = solapa
    private fun finSolape() { if (solapa) { solapa = false; tel.suelta() } }

    /** Cambió «Usar Tor siempre» o si hay alguien que use internet (quiere): con él, o sin nadie, se sueltan los datos; si no, si el Wi-Fi sigue sin internet, se piden. */
    @Synchronized fun revisa() { if (!sirve()) suelta(if (TorRoute.always) "ahora todo va por Tor" else "nadie usa internet ahora") else if (!valida && !pidiendo) margen(MARGEN_MS) }
    // Al conectarse a un Wi-Fi siempre pasa un momento sin validar
    private fun margen(ms: Long) { val t = ++turno; tel.luego(ms) { siSigue(t) } }
    @Synchronized private fun siSigue(t: Int) { if (t == turno && sirve() && !valida && !pidiendo && !cortada()) pide("Android no da por bueno el Wi-Fi") }

    private fun sirve() = tipo == "wifi" && !vpn && !TorRoute.always && tel.quiere()

    /** Un mensaje no sale o no abre ningún relé estando en Wi-Fi. */
    fun sospecha(por: String) {
        synchronized(this) {
            if (!sirve() || !valida || pidiendo || mirando || cortada() || tel.ahora() - miradoAt < CADA_MS) return
            mirando = true
            if (tel.ahora() - volvioAt > REVISA_MAX_MS) espera = REVISA_MS // otra avería, no la de antes: sin ir y venir, pero desde un minuto
        }
        mira { ok -> if (ok == false && valida && !pidiendo && pide("$por y ningún relé responde por el Wi-Fi, aunque Android dice que tiene internet")) { propia = true; revisaLuego() } }
    }
    // f va con el cerrojo puesto y solo si sigue siendo la misma red. null = no hay red que usar: no se sabe
    private fun mira(f: (Boolean?) -> Unit) {
        val id = synchronized(this) { red }
        tel.fondo {
            // F-146: `activa` vacía no es «el Wi-Fi responde»: o la app la tiene bloqueada, o ya no hay red, o el Wi-Fi sigue y Android no lo da (a datos)
            val falta = try { if (tel.activa().isNotEmpty()) "" else if (!tel.existe(id)) SIN_RED else if (cortada() || !tel.avisaBloqueo()) BLOQUEADA else "wifi" } catch (e: Throwable) { "" }
            val ok = if (falta.isNotEmpty()) false else try { tel.responde() } catch (e: Throwable) { true } // sin poder comprobar, lo que diga Android
            synchronized(this) {
                mirando = false; miradoAt = tel.ahora()
                if (id == red && sirve()) {
                    val sin = falta == SIN_RED || falta == BLOQUEADA; val vuelta = sin && hay() // volvió mientras se miraba
                    if (sin && !vuelta) corta(falta)
                    f(if (vuelta || cortada()) null else ok)
                }
            }
        }
    }
    private fun revisaLuego() {
        val t = ++turno
        tel.luego(espera) {
            val toca = synchronized(this) { t == turno && pidiendo && propia && valida && !mirando }
            if (toca) { synchronized(this) { mirando = true }; mira { ok ->
                if (t == turno && pidiendo && propia && valida) {
                    if (ok == null) revisaLuego() else if (ok) suelta("el Wi-Fi vuelve a responder") else { espera = minOf(espera * 2, REVISA_MAX_MS); revisaLuego() }
                }
            } }
        }
    }

    private fun pide(por: String): Boolean {
        finSolape(); pidiendo = true
        tel.log("Internet por datos móviles: $por; se pide la red de datos (el Wi-Fi local sigue)")
        if (tel.pide()) return true
        pidiendo = false
        if (!valida) margen(REVISA_MS)
        return false
    }
    private fun suelta(por: String, callado: Boolean = false, solape: Boolean = false) {
        if (!pidiendo) return
        pidiendo = false; propia = false; turno++; volvioAt = tel.ahora()
        estable = false; turnoE++; senales.clear()
        val habia = actual != null
        actual = null; movilId = ""
        tel.log("Internet por datos móviles: se deja ($por)")
        solapa = solape && habia
        if (callado) tel.sigue(false) else if (habia) tel.cambio(false)
        if (!solapa) { tel.suelta(); return }
        val t = volvioAt; tel.luego(SOLAPA_MS) { synchronized(this) { if (t == volvioAt) finSolape() } }
    }
    /** Lo que dice Android de la red de datos pedida. Solo se usa si tiene internet (sin saldo o con portal se seguiría peor que en el Wi-Fi); si
     *  la cambia por otra (otra SIM), a esa. */
    @Synchronized fun movil(id: String, s: Salida, valida: Boolean) {
        if (!pidiendo) return
        if (!valida) { movilFuera(id); return }
        if (id == movilId) return
        movilId = id; actual = s
        tel.log("Internet por datos móviles: abierto"); tel.cambio(true)
    }
    /** Se perdió (sin cobertura, datos apagados): se vuelve a la red por defecto y la petición sigue puesta. */
    @Synchronized fun movilFuera(id: String) {
        if (movilId.isEmpty() || id != movilId) return
        if (estable) { suelta("la red de datos se fue: al Wi-Fi ya"); return }
        movilId = ""; actual = null
        tel.log("Internet por datos móviles: la red de datos dejó de servir"); tel.cambio(false)
    }

    companion object {
        private const val BLOQUEADA = "bloqueada"; private const val SIN_RED = "sin red"
        const val MARGEN_MS = 3_000L
        const val LEE_MS = 15_000L; const val LECTURAS = 3; const val MARGEN_DB = 6; const val ESTABLE_TOPE_MS = 5 * 60_000L; const val SOLAPA_MS = 15_000L // F-88
        const val COMPRUEBA_MS = 2_000
        const val CADA_MS = 20_000L
        const val REVISA_MS = 60_000L
        const val REVISA_MAX_MS = 30 * 60_000L
        @Volatile private var actual: Salida? = null
        /** Por dónde abrir lo de internet: null = la red por defecto, como siempre. Con «Usar Tor siempre», nunca. */
        fun salida(): Salida? = if (TorRoute.always) null else actual
    }
}
