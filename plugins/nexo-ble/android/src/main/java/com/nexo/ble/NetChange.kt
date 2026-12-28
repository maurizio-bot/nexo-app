package com.nexo.ble

// 3085 (dueño 14-11: «el S24 cambia de Wi-Fi a datos en automático y muy rápido, ¿por qué nosotros somos lentos?»): la app solo se
// enteraba de «entré a un Wi-Fi». Esto decide, a partir de lo que Android dice de la red POR DEFECTO, qué tipo es y si cambió
// (solo se avisa a la app en un cambio de tipo: Android repite el aviso de capacidades con cada cambio de señal).
object NetChange {
    /** F-39: ¿la red es un satélite (o una que Android da por muy angosta)? El Wi-Fi y el cable, nunca. */
    fun esSat(wifi: Boolean, eth: Boolean, satelite: Boolean, angosta: Boolean): Boolean = !wifi && !eth && (satelite || angosta)
    /** Lo que se le dice a la app; la parte nativa lo trata como datos. */
    fun paraApp(tipo: String, sat: Boolean): String = if (sat) "sat" else tipo
    fun typeOf(wifi: Boolean, cell: Boolean, eth: Boolean, vpn: Boolean, sat: Boolean = false): String = when {
        wifi -> "wifi"
        cell || sat -> "cell"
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
        /** Wi-Fi o cable sin validar (aún puede estar dentro del margen). */
        @Synchronized fun enDuda(): Boolean = sinValidarDesde >= 0
        @Synchronized fun sinInternet(now: Long): Boolean = tipo == "none" || (sinValidarDesde >= 0 && now - sinValidarDesde >= MARGEN_MS)
    }
    /**
     * F-BTSINRED-c: cuándo dar el repaso de la búsqueda al quedarse sin internet (con internet está parado): una vez YA; con el Wi-Fi sin
     * validar, tras su margen (ESPERA, una a la vez; al vencer se vuelve a preguntar). ok = si el repaso encontró a quién buscar.
     */
    class Aviso {
        private var hecho = false; private var esperando = false
        @Synchronized fun toca(sin: Boolean, duda: Boolean): Int {
            if (sin) return if (hecho) NADA else YA
            hecho = false
            if (!duda || esperando) return NADA
            esperando = true
            return ESPERA
        }
        @Synchronized fun dado(ok: Boolean) { hecho = ok }
        @Synchronized fun vencio() { esperando = false }
        companion object { const val NADA = 0; const val YA = 1; const val ESPERA = 2 }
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
