package com.nexo.ble

/**
 * F-266 y F-267 (diagnósticos de Mau del 28-12): QUÉ despierta al teléfono con la app detrás y QUÉ vuelve a bajar de los relés. En el S23, 8,9 de 13,1 MB por
 * datos eran cosas que ya tenía, y despertó 1776 veces por recibir (188 dos días antes), y nada decía de qué relé ni de qué clase. Solo cuenta, en memoria y
 * sin contactos ni contenido: no decide nada. Sin Android: RecibeQueTest.
 */
object RecibeQue {
    private class R { var n = 0L; var bytes = 0L; var horas = 0L }
    private const val MAX = 40
    private val TIPO = Regex("\"type\"\\s*:\\s*\"([a-zA-Z0-9_]{1,16})\"")
    private val TROZO = Regex("\"t\"\\s*:\\s*\"([a-z]{1,3})\"")
    private val reles = LinkedHashMap<String, R>(); private val clases = LinkedHashMap<String, Long>()

    /** Un relé mandó otra vez algo ya visto. [desde]: desde cuándo (ms) se le había pedido. */
    @Synchronized fun repetido(url: String, bytes: Int, desde: Long, now: Long) {
        val k = MedidaRed.nombreDe(url); val r = reles[k] ?: if (reles.size >= MAX) return else R().also { reles[k] = it }
        r.n++; r.bytes += bytes; if (desde in 1 until now) r.horas = maxOf(r.horas, (now - desde) / 3_600_000L)
    }
    /** Algo recibido con la app detrás tomó el candado de recibir. [por]: por dónde; [txt]: el sobre, del que solo se mira la clase. */
    fun despierta(por: String, txt: String?, que: String = "") {
        val k = por + ":" + (txt?.let { clase(it) } ?: ("? " + que.take(24)).trim())
        synchronized(this) { val v = clases[k]; if (v != null || clases.size < MAX) clases[k] = (v ?: 0L) + 1 }
    }
    /** La clase que dice el sobre: «type» al principio o al final, o «t» en un trozo; si no dice ninguna, su tamaño. */
    private fun clase(x: String): String = (TIPO.find(x.take(400)) ?: if (x.length > 400) TIPO.find(x.takeLast(200)) else null)?.groupValues?.get(1)
        ?: TROZO.find(x.take(400))?.groupValues?.get(1)?.let { "trozo $it" } ?: if (x.length < 2048) "? <2 KB" else if (x.length < 8192) "? 2-8 KB" else "? >8 KB"
    @Synchronized fun texto(): String {
        val a = clases.entries.sortedByDescending { it.value }.take(10).joinToString(", ") { "${it.key} ${it.value}" }
        val b = reles.entries.sortedByDescending { it.value.bytes }.take(9).joinToString(", ") { "${it.key} ${it.value.bytes / 1024} KB en ${it.value.n}, pedido desde hace ${it.value.horas} h" }
        return listOf(if (a.isEmpty()) "" else "despertó al recibir: $a", if (b.isEmpty()) "" else "repetido por relé: $b").filter { it.isNotEmpty() }.joinToString(" · ")
    }
    @Synchronized internal fun limpia() { reles.clear(); clases.clear() }
}
