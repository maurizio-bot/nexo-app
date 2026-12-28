package com.nexo.ble

/**
 * F-102 (medir en 2G, 3G y teléfonos de gama baja): qué red de datos usa el teléfono y de qué gama es, para el diagnóstico. Sin permisos
 * nuevos: el número de red es el de ConnectivityManager (TelephonyManager.NETWORK_TYPE_*); si el teléfono no lo dice, vacío. El 5G que se
 * apoya en 4G (NSA) Android lo da como 4G. Puro (sin Android): TelInfoTest.
 */
internal object TelInfo {
    fun gen(red: Int): String = when (red) {
        1, 2, 4, 7, 11, 16 -> "2G"                        // GPRS, EDGE, CDMA, 1xRTT, iDEN, GSM
        3, 5, 6, 8, 9, 10, 12, 14, 15, 17 -> "3G"         // UMTS, EVDO, HSPA, eHRPD, HSPA+, TD-SCDMA
        13, 19 -> "4G"                                    // LTE (y con portadoras juntas)
        20 -> "5G"
        else -> ""
    }
    /** Por la memoria que ve Android (algo menos que la anunciada): de 3 GB o menos, baja; hasta 6 GB, media; más, alta. */
    fun gama(poca: Boolean, ram: Long): String = when {
        poca -> "baja"
        ram <= 0L -> ""
        ram < 3_200_000_000L -> "baja"
        ram < 6_500_000_000L -> "media"
        else -> "alta"
    }
    /**
     * F-257: y por lo que tarda de verdad en calcular (us, de mideUs; 0 = sin medir): cuenta la peor de las dos. Los cortes son ESTIMADOS (28-12): salen
     * de una medida en un servidor (370 us) y de la velocidad publicada de cada procesador; hay que ajustarlos con el número de teléfonos de verdad.
     */
    const val LENTO_US = 800L
    const val MEDIO_US = 380L
    fun gama(poca: Boolean, ram: Long, us: Long): String {
        val m = gama(poca, ram)
        return if (m.isEmpty() || us <= 0L) m else if (us > LENTO_US || m == "baja") "baja" else if (us > MEDIO_US) "media" else m
    }
    /** Ordenar 8192 números, siempre los mismos: la mejor de 24 veces, en millonésimas de segundo (un teléfono lento: ~40 ms en total). */
    fun mideUs(): Long {
        val a = IntArray(8192)
        var mejor = Long.MAX_VALUE
        repeat(24) {
            var x = 12345
            for (i in a.indices) { x = x * 1103515245 + 12345; a[i] = x }
            val t = System.nanoTime()
            java.util.Arrays.sort(a)
            mejor = minOf(mejor, System.nanoTime() - t)
        }
        return maxOf(1L, mejor / 1000)
    }
}
