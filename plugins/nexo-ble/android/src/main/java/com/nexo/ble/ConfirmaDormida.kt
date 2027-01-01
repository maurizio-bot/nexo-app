package com.nexo.ble

/**
 * F-217 (diagnóstico): qué hizo la parte nativa con los mensajes enteros de cada contacto mientras la app dormía. PORQUÉ: un teléfono repitió
 * 100 s lo mismo a otro con la app detrás, y en el registro del otro no quedaba por qué no lo había confirmado. Solo cuentas, en memoria y con
 * tope: ni contenido ni ids. Sin Android: ConfirmaDormidaTest.
 * [Que.VUELVE]: la app contestó que corre, se le dejó a ella, y el otro lo volvió a mandar pasado [VUELVE_MS]: no lo confirmó (o su ✓✓ se
 * perdió). Dejarlo sin más es lo normal y no se cuenta: no decía nada.
 */
object ConfirmaDormida {
    private const val MAX = 40
    const val VUELVE_MS = 3000L
    enum class Que(val txt: String) { VISTO("confirmados"), VUELVE("se los dejé a la app y volvieron a llegar"), SELLO("sin su sello"), LLENO("sin guardar (buzón)"), VOLVIO("la app volvió antes") }
    private val m = object : LinkedHashMap<String, IntArray>(16, 0.75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, IntArray>?) = size > MAX }
    @Synchronized fun nota(nx: String, q: Que) { if (nx.isNotEmpty()) m.getOrPut(nx.lowercase()) { IntArray(Que.values().size) }[q.ordinal]++ }
    @Synchronized fun resumen(): Map<String, String> = m.mapValues { (_, n) -> Que.values().filter { n[it.ordinal] > 0 }.joinToString(", ") { "${it.txt} ${n[it.ordinal]}" } }
    // F-273: las últimas ✓✓ que mandó la app estando detrás (lo que escribe al Bluetooth o al Wi-Fi local), para saber si confirmó ese mensaje
    private val salidas = ArrayDeque<String>()
    @Synchronized fun salio(texto: String) { if (texto.length > 8000 || !texto.contains("\"type\":\"ack")) return; salidas.addLast(texto); while (salidas.size > 60) salidas.removeFirst() }
    @Synchronized fun salioDe(id: String): Boolean = id.isNotEmpty() && salidas.any { it.contains(id) }
    // de quién y qué mensaje se dejó a la app, y desde cuándo (solo en memoria)
    private val dejados = object : LinkedHashMap<String, Long>() { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Long>?) = size > 200 }
    @Synchronized fun deja(nx: String, id: String, now: Long) { val k = nx.lowercase() + "|" + id; if (k !in dejados) dejados[k] = now }
    /** Llega (de verdad, no el repaso propio) un mensaje entero: ¿ya se le había dejado a la app hace [VUELVE_MS]? */
    @Synchronized fun copia(nx: String, id: String, now: Long): Boolean = (dejados[nx.lowercase() + "|" + id]?.let { now - it >= VUELVE_MS } == true).also { if (it) nota(nx, Que.VUELVE) }
}
