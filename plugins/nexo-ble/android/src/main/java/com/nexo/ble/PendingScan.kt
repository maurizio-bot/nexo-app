package com.nexo.ble

import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

/**
 * #90 (b), CONFIRMADO d1–d6 (docs/diseños_grandes/90_despertar.md): con el proceso MUERTO, BT LE no despierta a NEXO hasta la alarma de
 * ~15 min. Se registra UN escaneo por PendingIntent del sistema (BluetoothLeScanner.startScan(filters, settings, PendingIntent), API 26+)
 * con el MISMO filtro que ScanRunner (datos de fabricante NEXO: el anuncio no lleva UUID de servicio); el sistema entrega los hallazgos
 * a NexoRestartReceiver (ACTION_BLE_SCAN) aunque el proceso no exista. No conecta ni lee nada: solo despierta (d5).
 * Puro aquí: [callbackType], [reArmDue]; Android abajo.
 */
object PendingScan {
    private const val TAG = "PendingScan"
    private const val PREFS = "nexo_restart"

    private fun pi(ctx: Context): PendingIntent {
        val i = Intent(ctx, NexoRestartReceiver::class.java).setAction(RestartPolicy.ACTION_BLE_SCAN)   // explícito (d2)
        // MUTABLE: el sistema rellena los resultados en los extras; explícito al paquete, receptor no exportado
        val fl = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        return PendingIntent.getBroadcast(ctx, PendingScanPolicy.REQ, i, fl)
    }

    /** Registra (o re-registra) el escaneo del sistema. Sin cuenta, sin BT, sin permiso o API < 26: nada. Devuelve si quedó registrado. */
    @Synchronized fun arm(ctx: Context, force: Boolean = true): Boolean {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
            val f = java.io.File(ctx.filesDir, RestartPolicy.NEXO_ID_FILE)
            if (!RestartPolicy.configured(f.exists(), f.length())) { disarm(ctx); return false }
            val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val now = System.currentTimeMillis()
            if (!PendingScanPolicy.reArmDue(prefs.getLong("pscan_at", 0L), now, force)) return false
            val ad = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
            if (ad == null || !ad.isEnabled) return false
            val sc = ad.bluetoothLeScanner ?: return false
            val offload = ad.isOffloadedFilteringSupported
            val filters = listOf(ScanFilter.Builder()
                .setManufacturerData(NexoBlePlugin.MANUFACTURER_ID, byteArrayOf(NexoBlePlugin.NEXO_MAGIC_HIGH, NexoBlePlugin.NEXO_MAGIC_LOW), byteArrayOf(0xFF.toByte(), 0xFF.toByte()))
                .build())
            val st = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).setCallbackType(PendingScanPolicy.callbackType(offload)).setReportDelay(0L).build()
            val p = pi(ctx)
            try { sc.stopScan(p) } catch (e: Throwable) { }   // uno solo (d2): se reemplaza
            val rc = sc.startScan(filters, st, p)
            prefs.edit().putLong("pscan_at", now).apply()
            Log.i(TAG, "escaneo del sistema registrado (rc=$rc, offload=$offload)")
            return rc == 0
        } catch (e: Throwable) { Log.w(TAG, "escaneo del sistema no registrado: ${e.javaClass.simpleName}"); return false }
    }

    fun disarm(ctx: Context) {
        try {
            val ad = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
            ad?.bluetoothLeScanner?.stopScan(pi(ctx))
        } catch (e: Throwable) { }
    }
}
