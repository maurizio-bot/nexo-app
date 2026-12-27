package com.nexo.ble

/**
 * F-217 (diagnóstico): qué hizo la parte nativa con los mensajes enteros de cada contacto mientras la app dormía. PORQUÉ: un teléfono repitió
 * 100 s lo mismo a otro con la app detrás, y en el registro del otro no quedaba por qué no lo había confirmado. Solo cuentas, en memoria y con
 * tope: ni contenido ni ids. Sin Android: ConfirmaDormidaTest.
 */
object ConfirmaDormida {
    private const val MAX = 40
    enum class Que(val txt: String) { VISTO("confirmados"), APP("se los dejé a la app (contestó)"), SELLO("sin su sello"), LLENO("sin guardar (buzón)"), VOLVIO("la app volvió antes") }
    private val m = object : LinkedHashMap<String, IntArray>(16, 0.75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, IntArray>?) = size > MAX }
    @Synchronized fun nota(nx: String, q: Que) { if (nx.isNotEmpty()) m.getOrPut(nx.lowercase()) { IntArray(Que.values().size) }[q.ordinal]++ }
    @Synchronized fun resumen(): Map<String, String> = m.mapValues { (_, n) -> Que.values().filter { n[it.ordinal] > 0 }.joinToString(", ") { "${it.txt} ${n[it.ordinal]}" } }
}
