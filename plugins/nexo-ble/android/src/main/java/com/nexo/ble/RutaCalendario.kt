package com.nexo.ble

// Fase 1 del contrato de los caminos (docs/CONTRATO_CAMINOS_28-11.md §B.4, §B.5.4, §B.5.6 y §A.7.2): las piezas MECÁNICAS del calendario
// por mensaje, el cupo por relé y los toques degradados, copiadas línea a línea de la app (src/core/ruta/calendario.js, reles_puntos.js,
// contacto_ruta.js). Puras: sin red ni reloj propio. Se prueban con los mismos vectores (tests/vectores/calendario.json;
// RutaCalendarioTest.kt y tests/sim/calvectores.js). PORQUÉ (contrato A.7.2 [RIESGO]): si la app y el nativo usan números distintos
// volvemos a «el nativo le sigue mandando al relé que ya limitaba» (auditoría 28-11 §6). El nativo hoy usa `toqueDegradado`
// (NexoFcmService); el resto queda listo para cuando el nativo sea el ejecutor del calendario (contrato A.7.3).
object RutaCalendario {
    const val BASE_TEXTO_MS = 2_000L; const val BASE_ARCH_MS = 15_000L; const val TECHO_MS = 600_000L
    const val TOPE_HORA = 3; const val LENTO_MS = 30 * 60_000L
    val TOQUES_MS = longArrayOf(0L, 120_000L, 600_000L, 1_800_000L, 7_200_000L)
    const val SIN_ACK_MIN_MS = 8_000L; const val SIN_ACK_MAX_MS = 60_000L
    const val SOBRES_MIN = 6
    const val MAX_CONTENT = 60_000
    // Cupo de lo pesado por relé (reles_puntos.js PUNTOS)
    const val CUPO_MIN = 600; const val CUPO_CALMA = 30
    const val CALMA_MS = 300_000L; const val MITAD_MS = 3_600_000L; const val SUBIDA_MS = 3_600_000L

    data class Siguiente(val at: Long, val lento: Boolean)
    data class Item(val msgId: String, val nx: String, val carril: String, val tipo: String, val chars: Int)

    fun espera(base: Long, n: Int, r: Double): Long = Math.floor(r * Math.min(TECHO_MS.toDouble(), base * Math.pow(2.0, Math.max(0, n).toDouble()))).toLong()
    // 14 E5b (= calendario.js esperaNet/esperaBle): esperas de NetOutbox; azar SOLO hacia abajo: base·(0,9+0,1·r), r ∈ [0,1), mínimo 1 s
    fun esperaNetBase(tries: Int, accepted: Boolean): Long = if (accepted) when { tries <= 1 -> 15 * 60_000L; tries == 2 -> 3_600_000L; else -> 6 * 3_600_000L }
        else minOf(300_000L, 20_000L * (1L shl minOf(maxOf(tries - 1, 0), 4)))
    fun esperaBleBase(tries: Int): Long = when { tries <= 1 -> 8_000L; tries == 2 -> 16_000L; tries == 3 -> 32_000L; tries == 4 -> 60_000L; tries == 5 -> 120_000L; else -> 300_000L }
    private fun conAzarAbajo(base: Long, r: Double): Long = Math.max(1_000L, Math.round(base * (0.9 + 0.1 * r)))
    fun esperaNet(tries: Int, accepted: Boolean, r: Double): Long = conAzarAbajo(esperaNetBase(tries, accepted), r)
    fun esperaBle(tries: Int, r: Double): Long = conAzarAbajo(esperaBleBase(tries), r)
    // 14 E7a (= calendario.js esperaOutbox/esperaGrande): reintento de la bandeja (2 s, 4 s… 1 min) y escalón del archivo grande (1/5/30 min)
    fun esperaOutboxBase(n: Int): Long = minOf(60_000L, 1_000L * (1L shl minOf(maxOf(1, n), 20)))
    fun esperaOutbox(n: Int, r: Double): Long = conAzarAbajo(esperaOutboxBase(n), r)
    fun esperaGrandeBase(e: Int): Long = when { e < 0 -> 0L; e == 0 -> 60_000L; e == 1 -> 300_000L; else -> 1_800_000L }
    fun esperaGrande(e: Int, r: Double): Long = if (e < 0) 0L else conAzarAbajo(esperaGrandeBase(e), r)
    // 14 E7b (= calendario.js esperaKx/esperaE1/esperaReenvio): pedido de clave (5 s… 5 min), paquete del protocolo 2 (2/5/30 min), vuelta sin confirmar (15 s… 2 min)
    fun esperaKxBase(n: Int): Long = minOf(300_000L, 5_000L * (1L shl minOf(maxOf(0, n), 20)))
    fun esperaKx(n: Int, r: Double): Long = conAzarAbajo(esperaKxBase(n), r)
    fun esperaE1Base(n: Int): Long = when { n <= 0 -> 120_000L; n == 1 -> 300_000L; else -> 1_800_000L }
    fun esperaE1(n: Int, r: Double): Long = conAzarAbajo(esperaE1Base(n), r)
    fun esperaReenvioBase(n: Int): Long = minOf(120_000L, 15_000L * (1L shl minOf(maxOf(0, n - 1), 20)))
    fun esperaReenvio(n: Int, r: Double): Long = conAzarAbajo(esperaReenvioBase(n), r)
    fun esArchivo(tipo: String): Boolean = tipo.startsWith("ARCH_") || tipo == "NOTA_VOZ"
    fun sinAckMs(p90: Long): Long = Math.min(SIN_ACK_MAX_MS, Math.max(SIN_ACK_MIN_MS, 3 * p90))
    fun siguienteTrasFallo(tipo: String, n: Int, usados: Int, now: Long, r: Double): Siguiente =
        if (usados >= TOPE_HORA) Siguiente(now + LENTO_MS, true) else Siguiente(now + espera(if (esArchivo(tipo)) BASE_ARCH_MS else BASE_TEXTO_MS, n, r), false)
    // -1 = ya no hay más toques
    fun toqueAt(guardadoAt: Long, i: Int): Long = if (i < TOQUES_MS.size) guardadoAt + TOQUES_MS[i] else -1L
    // Grande 14 E3 (vectores respaldoApunta/respaldoReintentoAt): el respaldo por el buzón a los 10 s sin ✓✓, como paso del calendario
    const val RESPALDO_MS = 10_000L
    fun respaldoApunta(oculto: Boolean, llamada: Boolean, entregado: Boolean): Boolean = !oculto && !llamada && !entregado
    // F-17 S2 (= calendario.js respaldoReintentoAt): con `usados` ≥ TOPE_HORA salidas de ese mensaje en la última hora, modo lento; si no,
    // un suelo que se dobla (RESPALDO_MS, 2×, 4×… tope TECHO_MS) más el azar de siempre. Antes: now + azar(0, 2 s·2^n) → ráfaga
    fun respaldoReintentoAt(n: Int, now: Long, r: Double, usados: Int): Long {
        val s = siguienteTrasFallo("TEXTO", n, usados, now, r)
        return if (s.lento) s.at else s.at + Math.min(TECHO_MS.toDouble(), RESPALDO_MS * Math.pow(2.0, (Math.max(1, n) - 1).toDouble())).toLong()
    }
    fun cabeSobre(salidas: List<Long>, now: Long): Boolean = salidas.count { now - it < 60_000L } < SOBRES_MIN
    fun juntar(lista: List<Item>): List<List<String>> {
        val out = ArrayList<MutableList<String>>(); val abiertos = HashMap<String, Pair<MutableList<String>, IntArray>>()
        for (m in lista) {
            if (m.tipo != "TEXTO" && m.tipo != "ACUSE") { out.add(mutableListOf(m.msgId)); continue }
            val k = m.nx + "|" + m.carril; val g = abiertos[k]
            if (g != null && g.second[0] + m.chars <= MAX_CONTENT) { g.first.add(m.msgId); g.second[0] += m.chars; continue }
            val ids = mutableListOf(m.msgId); abiertos[k] = Pair(ids, intArrayOf(m.chars)); out.add(ids)
        }
        return out
    }
    // Sobres pesados por minuto tras un límite a las `limitAt` (0 = nunca): 30 los 5 primeros min, la mitad 1 h, y vuelve en otra hora
    fun cupoPorMin(limitAt: Long, now: Long): Int {
        val b = CUPO_MIN
        if (limitAt == 0L || now < limitAt) return b
        val d = now - limitAt
        if (d < CALMA_MS) return CUPO_CALMA
        if (d < CALMA_MS + MITAD_MS) return Math.floor(b / 2.0).toInt()
        if (d < CALMA_MS + MITAD_MS + SUBIDA_MS) return Math.floor(b / 2.0 + (b / 2.0) * (d - CALMA_MS - MITAD_MS) / SUBIDA_MS).toInt()
        return b
    }
    // B.5.6: el toque llegó con prioridad NORMAL (2) habiéndose pedido ALTA (1): Android lo degradó (RemoteMessage.PRIORITY_*)
    fun toqueDegradado(prio: Int, original: Int): Boolean = original == 1 && prio == 2
    // ¿Sigue vigente? El último toque de alta llegó degradado (después del último que llegó bien) y hace < 7 días
    const val DEGRADADO_VIGENCIA_MS = 7 * 24 * 3_600_000L
    fun degradadoVigente(degAt: Long, okAt: Long, now: Long): Boolean = degAt > 0L && degAt > okAt && now - degAt < DEGRADADO_VIGENCIA_MS
    // ¿Tocar? F11 (16-12): con toques degradados no se calla nunca; el cupo lo cuida el límite de 1 por contacto por minuto de quien manda
    fun tocar(tiene: Boolean, degradado: Boolean, despierto: String, tipo: String, primeroPendiente: Boolean): Boolean {
        if (!tiene) return false
        if (tipo == "llamada") return true
        if (despierto == "APP") return false
        return true
    }
}
