package com.nexo.ble

/**
 * F-37 parte 2 y F-68 (bloque «tres estados»): la app está en segundo plano y llega un trozo de una foto, voz, archivo o texto largo.
 * Si la app sigue viva lo recibe y lo confirma ella; si el teléfono la congeló, nadie contestaba y el envío se quedaba parado.
 * Antes de decidir se le pregunta a la web ([pregunta]: una orden mínima que solo contesta si corre de verdad):
 *  - contesta: es cosa suya, y no se vuelve a preguntar en VALE_MS;
 *  - no contesta en PLAZO_MS: congelada. Lo que llegó mientras tanto y lo que siga va a [atiende] (TrozosBt: disco y luego confirmar)
 *    hasta que la web conteste. La app recibe además los mismos trozos al descongelarse; los repetidos los descarta ella.
 * Un mensaje ENTERO no espera a esa respuesta (F-273): con sus relojes parados la web contesta «corro» y no confirma nada, y salían 4 copias
 * de cada texto con la ✓✓ a los 3,8 s. Si en ENTERO_MS no salió la ✓✓ de la app, lo guarda y lo confirma el nativo.
 * Equivocarse es inofensivo: guardar de más es un repetido, y lo que falte en disco TrozosBt lo vuelve a pedir.
 * Sin Android: se prueba en JVM (TrozosDormidaTest).
 */
class TrozosDormida(
    private val pregunta: (viva: () -> Unit) -> Unit,
    private val luego: (ms: Long, f: () -> Unit) -> Unit,
    private val atiende: (Trozo) -> Unit,
    private val log: (msg: String) -> Unit,
    private val now: () -> Long,
    private val deLaApp: (Trozo) -> Unit = {}, // F-217: contestó: es cosa suya
    // F-217: ¿se le dejó a la app y vuelve a llegar? Contestar solo prueba que la web corre, no que lo guarde y lo confirme: lo hace el nativo
    // (primero al disco). Si la app también lo tenía, el cifrado descarta la copia. Hasta la 3850 era así siempre, a los 4 s
    private val vuelve: (Trozo) -> Boolean = { false },
    private val confirmado: (Trozo) -> Boolean = { false } // F-273: ¿la app ya mandó su ✓✓? (ConfirmaDormida.salio)
) {
    /** [entero]: no es un trozo sino un mensaje completo (F-173). */
    class Trozo(val link: String, val json: String, val info: BgInbox.Info, val sello: Boolean, val entero: Boolean = false, val repaso: Boolean = false) // [repaso]: el propio de los 4 s, no otra copia
    companion object {
        const val PLAZO_MS = 1500L
        const val VALE_MS = 2000L
        const val ENTERO_MS = 500L        // menos que la primera repetición de quien manda (1 s)
        const val MAX_COLA = 4_000_000L   // en memoria mientras contesta; lo que no quepa se vuelve a pedir
    }
    private var congelada = false
    private var vivaAt = -VALE_MS - 1
    private var vuelta = 0
    private var preguntando = false
    private val cola = ArrayList<Trozo>(); private var pesa = 0L

    @Synchronized fun llega(t: Trozo) {
        if (t.entero && !t.repaso && vuelve(t)) { atiende(t); return }
        if (congelada) { atiende(t); return }
        if (!t.entero && !preguntando && now() - vivaAt in 0..VALE_MS) return
        if (t.entero) { if (t.repaso) respalda(t) else luego(ENTERO_MS) { respalda(t) } }
        else if (pesa + t.json.length <= MAX_COLA) { cola.add(t); pesa += t.json.length }
        if (preguntando) return
        preguntando = true
        val v = ++vuelta
        pregunta { viva() }
        luego(PLAZO_MS) { vence(v) }
    }
    @Synchronized private fun respalda(t: Trozo) { if (confirmado(t)) deLaApp(t) else atiende(t) }
    @Synchronized private fun viva() {
        if (congelada) log("la app vuelve a correr: los trozos que lleguen son cosa suya")
        congelada = false; preguntando = false; vivaAt = now(); suelta()
    }
    @Synchronized private fun vence(v: Int) {
        if (!preguntando || v != vuelta) return
        preguntando = false; congelada = true
        log("la app está congelada: lo que llega en trozos se guarda y se confirma sin ella")
        val l = cola.toList(); suelta()
        l.forEach { atiende(it) }
    }
    private fun suelta() { cola.clear(); pesa = 0 }
}

/**
 * F-173 (S23 3838: 49 repetidos por Bluetooth en 31 min): los mensajes enteros que llegan con la app congelada. Antes se confirmaban a los
 * 4 s, con el aviso, y las copias que llegaban después no se contestaban: quien manda repite al cabo de 1 s y salían 4 de cada uno.
 * Primero al disco y luego la ✓✓; una copia igual a lo ya guardado solo se confirma otra vez (la ✓✓ anterior se pudo perder).
 */
class EnterosDormida(private val guarda: (TrozosDormida.Trozo) -> Boolean, private val confirma: (TrozosDormida.Trozo) -> Unit) {
    companion object { const val MAX = 500 }
    private val hechos = LinkedHashSet<String>()
    // La misma copia = lo mismo que ata el sello `s2` (texto y marcas). La hora y el número del sobre cambian en cada reenvío y nadie los firma:
    // contando con ellos se guardaba cada reenvío, y quien repitiera un mensaje cambiándolos llenaba el buzón.
    private fun clave(t: TrozosDormida.Trozo) = "${t.info.from.lowercase()}|${t.info.msgId}|" +
        try { SelloMarcas.campos(org.json.JSONObject(t.json), t.info.from, "") } catch (e: Exception) { "${t.json.length}|${t.json.hashCode()}" }
    @Synchronized fun tiene(t: TrozosDormida.Trozo): Boolean = clave(t) in hechos
    @Synchronized fun llega(t: TrozosDormida.Trozo) {
        val k = clave(t)
        if (k !in hechos) {
            if (!guarda(t)) return // buzón lleno: sin ✓✓, el otro reintenta
            hechos.add(k); if (hechos.size > MAX) hechos.remove(hechos.first())
        }
        confirma(t)
    }
}

/** Lo que atiende los trozos es de UNA instancia del plugin (la de la vieja se quedaría con sus enlaces y su web ya cerrados). */
class PorDueno<T : Any> {
    private var dueno: Any? = null; private var valor: T? = null
    @Synchronized fun de(d: Any, crea: () -> T): T {
        valor?.let { if (dueno === d) return it }
        return crea().also { dueno = d; valor = it }
    }
    /** Lo olvida y lo devuelve (para cerrarlo). */
    @Synchronized fun suelta(): T? = valor.also { valor = null; dueno = null }
}

/** Los plazos de los trozos, en su propio hilo: guardarlos espera al disco (fsync) y en el principal congelaría la app. Se crea al usarse. */
class HiloTrozos {
    private val ex by lazy {
        java.util.concurrent.ScheduledThreadPoolExecutor(1) { r -> Thread(r, "nexo-trozos").apply { isDaemon = true } }.apply {
            setKeepAliveTime(30, java.util.concurrent.TimeUnit.SECONDS); allowCoreThreadTimeOut(true)
        }
    }
    fun luego(ms: Long, f: () -> Unit) { ex.schedule({ try { f() } catch (e: Throwable) { } }, ms, java.util.concurrent.TimeUnit.MILLISECONDS) }
}
