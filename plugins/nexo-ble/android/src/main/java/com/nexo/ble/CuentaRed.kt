package com.nexo.ble

import org.json.JSONArray
import org.json.JSONObject

/**
 * F-191 (b): cuántos paquetes manda y recibe la parte nativa, y por qué causa. Android solo da el total de la app; esto lo reparte. Cuenta lo que
 * se escribe y se lee, a un paquete por cada MTU bytes: los acuses que pone la red por debajo no se ven y quedan en «resto» (uso_red.js). Solo
 * números, desde que arrancó el proceso: ni con quién ni qué. Puro, para probarlo en la JVM (MedidaGastoTest).
 */
class CuentaRed {
    private val m = LinkedHashMap<String, LongArray>()
    @Synchronized fun nota(causa: String, sale: Boolean, bytes: Int) {
        val v = m.getOrPut(causa) { LongArray(4) }; val i = if (sale) 0 else 2
        v[i] += if (bytes <= 0) 1L else 1L + (bytes - 1) / MTU; v[i + 1] += maxOf(0, bytes).toLong(); aDisco()
    }
    // F-226: la app solo mira estas cuentas cuando corre. Si Android mataba el proceso tras horas detrás, lo contado desde su última mirada se perdía y
    // salía como «resto». Lo contado queda escrito cada [CADA_MS]; [antes] son las cuentas de los procesos que murieron, con la hora de lo último escrito.
    private var guarda: ((String) -> Unit)? = null; private var ini = 0L; private var antes: List<JSONObject> = emptyList(); private var escritoAt = 0L
    @Synchronized fun conDisco(ini: Long, leido: String?, now: Long = System.currentTimeMillis(), guarda: (String) -> Unit) {
        this.ini = ini; escritoAt = now
        antes = try { JSONArray(leido ?: "[]").let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.filter { it.optLong("ini", -1) != ini && now - it.optLong("at") in 0..VALE_MS }.takeLast(PROCESOS) } catch (e: Exception) { emptyList() }
        this.guarda = guarda
    }
    /** Las cuentas de los que murieron, para la app (uso_red.js gastoResta elige las que aún no sumó). */
    @Synchronized fun deAntes(): JSONArray = JSONArray(antes)
    private fun aDisco() {
        val g = guarda ?: return; val now = System.currentTimeMillis(); if (now - escritoAt in 0 until CADA_MS) return
        escritoAt = now; val t = JSONArray(antes + JSONObject().put("ini", ini).put("at", now).put("red", JSONObject().also { o -> m.forEach { (c, v) -> o.put(c, JSONArray(v.toList())) } })).toString()
        try { mano.execute { try { g(t); alEscribir?.invoke() } catch (e: Throwable) { } } } catch (e: Throwable) { }
    }
    @Volatile var alEscribir: (() -> Unit)? = null // LibroRed: una vuelta con cada escritura, fuera del cerrojo
    private val mano by lazy { java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "nexo-cuenta").apply { isDaemon = true } } }
    /** F-226: qué parte de lo de un relé no es un mensaje nuevo (uso_red.js PARTES); va aparte y no se suma. */
    fun parte(causa: String, que: String, sale: Boolean, bytes: Int) = nota("${causa}_$que", sale, bytes)
    /** Lo que sale hacia un relé: identificarse, o un trozo del buzón de archivos. */
    fun sale(causa: String, t: String) { if (t.startsWith("[\"AUTH\"")) parte(causa, "id", true, t.length) else if (t.length > 2000 && (BLOB in t.take(700) || BLOB in t.takeLast(700))) parte(causa, "buz", true, t.length) }
    private val pico = HashMap<String, Long>()
    /** Un archivo que va seguido: los trozos en que se lee no son paquetes; se juntan los bytes y se cuenta uno por cada MTU. */
    @Synchronized fun corrido(causa: String, sale: Boolean, bytes: Int) {
        val v = m.getOrPut(causa) { LongArray(4) }; val i = if (sale) 0 else 2; val k = "$causa|$sale"
        val t = (pico[k] ?: 0L) + bytes; v[i] += t / MTU; v[i + 1] += bytes.toLong(); pico[k] = t % MTU; aDisco()
    }
    /** F-226: cómo va el latido de la red local, en cuentas que solo crecen (LanHub.apunta): vueltas, teléfonos por vuelta, su ida y vuelta y por qué se pregunta. */
    private val lat = LinkedHashMap<String, Long>()
    @Synchronized fun late(k: String, n: Long = 1L) { lat[k] = (lat[k] ?: 0L) + n }
    @Synchronized fun latido(): Map<String, Long> = LinkedHashMap(lat)
    /** causa → [paquetes mandados, bytes mandados, paquetes recibidos, bytes recibidos] */
    @Synchronized fun foto(): Map<String, LongArray> = m.mapValues { it.value.copyOf() }
    companion object { const val MTU = 1400; const val CADA_MS = 120_000L; private const val VALE_MS = 86_400_000L; private const val PROCESOS = 20; private const val BLOB = "\"kind\":1064"; val shared = CuentaRed() } // una para todo el proceso
}
