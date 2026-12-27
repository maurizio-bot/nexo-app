package com.nexo.ble

import android.bluetooth.BluetoothGatt
import android.os.Handler
import android.os.Looper
import android.os.SystemClock

/** F-210: lo de Android de [PrioridadBt]: el ÚNICO sitio que llama a requestConnectionPriority. Se puede llamar desde cualquier hilo. */
internal object PrioridadBtHome {
    private val hilo by lazy { Handler(Looper.getMainLooper()) }
    private val todos = PrioridadesBt<BluetoothGatt>(
        pedir = { g, m -> g.requestConnectionPriority(if (m == PrioridadBt.Modo.ALTA) BluetoothGatt.CONNECTION_PRIORITY_HIGH else BluetoothGatt.CONNECTION_PRIORITY_BALANCED) },
        programa = { ms, f -> hilo.postDelayed({ f() }, ms) },
        reloj = { SystemClock.elapsedRealtime() }, // no se para con el teléfono dormido
    )
    private fun mac(s: String) = s.replace(":", "").lowercase()

    fun conectado(g: BluetoothGatt) { try { todos.conectado(mac(g.device.address), g) } catch (e: Throwable) { } }
    fun listo(g: BluetoothGatt) { try { todos.listo(mac(g.device.address), g) } catch (e: Throwable) { } }
    /** `g`: nuestro enlace de cliente con esa dirección (null = lo abrió el otro: la velocidad la decide él). */
    fun trafico(g: BluetoothGatt?, bytes: Int, grande: Boolean, enCola: Int = 0) {
        if (g != null) try { todos.trafico(mac(g.device.address), g, bytes, grande, enCola) } catch (e: Throwable) { }
    }
}
