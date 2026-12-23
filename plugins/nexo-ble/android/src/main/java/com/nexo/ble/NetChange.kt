package com.nexo.ble

// 3085 (dueño 14-11: «el S24 cambia de Wi-Fi a datos en automático y muy rápido, ¿por qué nosotros somos lentos?»): la app solo se
// enteraba de «entré a un Wi-Fi». Esto decide, a partir de lo que Android dice de la red POR DEFECTO, qué tipo es y si cambió
// (solo se avisa a la app en un cambio de tipo: Android repite el aviso de capacidades con cada cambio de señal).
object NetChange {
    fun typeOf(wifi: Boolean, cell: Boolean, eth: Boolean, vpn: Boolean): String = when {
        wifi -> "wifi"
        cell -> "cell"
        eth -> "eth"
        vpn -> "vpn"
        else -> "other"
    }

    /**
     * F-BTSINRED-b (dueño 21-12): ¿el teléfono está sin internet? Sin red, o Wi-Fi/cable que Android no da por bueno (VALIDATED) durante
     * [MARGEN_MS] seguidos: al conectar siempre pasa unos segundos sin validar. Gemelo de sinInternet() de net_relays.js, para la búsqueda
     * por Bluetooth con la app oculta o cerrada (F-BTSINRED-c). Sin ningún aviso aún: no se sabe → con internet, como siempre.
     */
    class Salida {
        private var tipo = ""
        private var sinValidarDesde = -1L
        @Synchronized fun nota(tipo: String, validada: Boolean, now: Long) {
            val sin = (tipo == "wifi" || tipo == "eth") && !validada
            if (!sin) sinValidarDesde = -1L else if (sinValidarDesde < 0 || tipo != this.tipo) sinValidarDesde = now
            this.tipo = tipo
        }
        @Synchronized fun sinInternet(now: Long): Boolean = tipo == "none" || (sinValidarDesde >= 0 && now - sinValidarDesde >= MARGEN_MS)
    }
    const val MARGEN_MS = 12_000L

    class Tracker {
        var last = ""
            private set
        // Devuelve el tipo ANTERIOR si hubo cambio (y no es el primero que se ve); null si no hay que avisar
        fun update(t: String): String? {
            if (t.isEmpty() || t == last) return null
            val prev = last
            last = t
            return if (prev.isEmpty()) null else prev
        }
    }
}
