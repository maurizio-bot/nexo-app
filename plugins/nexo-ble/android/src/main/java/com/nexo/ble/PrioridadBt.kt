package com.nexo.ble

import java.lang.ref.WeakReference

/**
 * F-210 (gasto): a qué velocidad va cada enlace Bluetooth que abrimos nosotros. Antes se pedía ALTA (CONNECTION_PRIORITY_HIGH: la radio
 * despierta cada 11-15 ms) al conectar y nadie volvía nunca a la normal: 3-4 enlaces a toda máquina todo el día. Ahora ALTA solo:
 *  - al abrir el enlace, hasta [QUIETO_MS] después de quedar listo (servicios, MTU, notificaciones e identificarse);
 *  - con un archivo o una llamada de voz por ESE enlace, desde su primer trozo (`t:"f"`, binario o `vf`), en cualquiera de los dos sentidos;
 *  - con una ráfaga: [RAFAGA] bytes en cola o vistos en [VENTANA_MS]. Un texto suelto (~2 KB) no llega.
 * [QUIETO_MS] después de lo último grande, NORMAL. Quien abrió el enlace manda sobre su velocidad (el otro papel no puede pedirla): por eso
 * cuenta también lo que RECIBE. Si Android dice que no, nada cambia: se espera [FALLO_MS] para repetir y NORMAL se deja tras [FALLOS] veces.
 * Puro (sin Android): PrioridadBtTest en la JVM. El tiempo se le da (ms que no se paran con el teléfono dormido).
 */
class PrioridadBt {
    enum class Modo { ALTA, NORMAL }

    companion object {
        const val ABRIR_MS = 20_000L   // plazo para quedar listo (el del servicio son 15 s); al quedar listo manda QUIETO_MS
        const val QUIETO_MS = 8_000L   // más que la espera entre ventanas de un archivo: no baja y sube a mitad
        const val VENTANA_MS = 3_000L
        const val RAFAGA = 6_000
        const val SIGUE = 2_000        // ya en ALTA, con esto en la ventana sigue: una ráfaga por un enlace lento (MTU 23) no se corta
        const val FALLO_MS = 5_000L
        const val FALLOS = 3
        private val ARCHIVO = Regex("^\\{\"v\":\\d+,\"t\":\"f\"")

        /** ¿Este mensaje (o su primer trozo) es de los que piden velocidad ya? Un trozo de archivo o un paquete de voz de una llamada. */
        fun esGrande(cabeza: String): Boolean = cabeza.startsWith("{\"type\":\"vf\"") || (cabeza.startsWith("{\"v\":") && ARCHIVO.containsMatchIn(cabeza))
        fun esGrande(b: ByteArray): Boolean = b.size > 11 && b[0] == '{'.code.toByte() && esGrande(String(b, 0, minOf(b.size, 24), Charsets.ISO_8859_1))
    }

    /** Lo último que Android aceptó. Un enlace nuevo empieza en NORMAL (lo que Android pone solo). */
    var modo = Modo.NORMAL; private set
    var ultimo = 0L; private set
    private var altaHasta = 0L
    private var otraVez = 0L
    private var fallos = 0
    private var pidiendo = false
    private var tramoAt = 0L; private var tramo = 0; private var antes = 0

    @Synchronized fun conectado(now: Long) { ultimo = now; altaHasta = now + ABRIR_MS }
    @Synchronized fun listo(now: Long) { ultimo = now; altaHasta = now + QUIETO_MS }

    /** Pasaron `bytes` por el enlace (entraron o salieron). `grande`: archivo o voz. `enCola`: bytes que esperan para salir. */
    @Synchronized fun trafico(now: Long, bytes: Int, grande: Boolean, enCola: Int = 0) {
        ultimo = now
        val paso = now - tramoAt
        if (paso >= VENTANA_MS / 2) { antes = if (paso < VENTANA_MS) tramo else 0; tramo = 0; tramoAt = now }
        tramo += bytes
        if (grande || enCola >= RAFAGA || antes + tramo >= (if (modo == Modo.ALTA) SIGUE else RAFAGA)) { altaHasta = maxOf(altaHasta, now + QUIETO_MS); fallos = 0 }
    }

    private fun quiere(now: Long) = if (now < altaHasta) Modo.ALTA else Modo.NORMAL

    /** Qué hay que pedirle a Android ahora; null = nada (ya está así, se está pidiendo o acaba de decir que no). Quien lo pide contesta con [contesta]. */
    @Synchronized fun pide(now: Long): Modo? {
        val m = quiere(now)
        if (m == modo || pidiendo || now < otraVez || (m == Modo.NORMAL && fallos >= FALLOS)) return null
        pidiendo = true
        return m
    }

    @Synchronized fun contesta(m: Modo, ok: Boolean, now: Long) {
        pidiendo = false
        if (ok) { modo = m; otraVez = 0L; fallos = 0 }
        else { otraVez = now + FALLO_MS; if (m == Modo.NORMAL) fallos++ }
    }

    /** Dentro de cuánto hay que volver a mirar aunque no pase nada por el enlace; 0 = no hace falta (NORMAL: ni un aviso de más). */
    @Synchronized fun revisaEn(now: Long): Long = when {
        modo != Modo.ALTA -> 0L
        quiere(now) == Modo.ALTA -> (altaHasta - now).coerceIn(1L, QUIETO_MS)
        fallos >= FALLOS -> 0L
        else -> (otraVez - now).coerceIn(1L, FALLO_MS)
    }
}

/**
 * Los enlaces del proceso, por dirección: la app y el servicio sin la app comparten la tabla, así que un enlace que la app adopta sigue con
 * su velocidad y su cuenta. `G` es el BluetoothGatt; `pedir` es requestConnectionPriority y `programa` un Handler (PrioridadBtHome).
 */
class PrioridadesBt<G : Any>(private val pedir: (G, PrioridadBt.Modo) -> Boolean, private val programa: (Long, () -> Unit) -> Unit, private val reloj: () -> Long) {
    private class E<G>(val g: WeakReference<G>) { val p = PrioridadBt(); @Volatile var avisado = false }
    private val tabla = java.util.concurrent.ConcurrentHashMap<String, E<G>>()

    fun conectado(mac: String, g: G) {
        if (tabla.size >= MAX && !tabla.containsKey(mac)) tabla.entries.minByOrNull { it.value.p.ultimo }?.let { tabla.remove(it.key) }
        val e = E(WeakReference(g)); tabla[mac] = e; e.p.conectado(reloj()); mira(e)
    }
    fun listo(mac: String, g: G) { val e = de(mac, g) ?: return; e.p.listo(reloj()); mira(e) }
    fun trafico(mac: String, g: G?, bytes: Int, grande: Boolean, enCola: Int = 0) {
        val e = de(mac, g) ?: return // sin enlace abierto por nosotros: la velocidad la decide el otro
        e.p.trafico(reloj(), bytes, grande, enCola); mira(e)
    }
    fun modo(mac: String): PrioridadBt.Modo? = tabla[mac]?.p?.modo
    fun cuantos() = tabla.size

    private fun de(mac: String, g: G?): E<G>? = if (g == null) null else tabla[mac]?.takeIf { it.g.get() === g }

    private fun mira(e: E<G>) {
        val g = e.g.get() ?: return
        e.p.pide(reloj())?.let { m -> e.p.contesta(m, try { pedir(g, m) } catch (x: Throwable) { false }, reloj()) }
        val ms = e.p.revisaEn(reloj())
        if (ms <= 0L || e.avisado) return // un solo aviso en espera por enlace, aunque pasen mil trozos
        e.avisado = true
        programa(ms) { e.avisado = false; mira(e) }
    }
    companion object { const val MAX = 64 }
}
