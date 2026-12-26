// Lo del plugin que ConciertoNative toca y que sí necesita un teléfono: el servicio, el registro, la clave de reposo y la llamada de Capacitor.
@file:Suppress("PackageDirectoryMismatch", "unused", "UNUSED_PARAMETER")
package com.nexo.ble

import android.content.Context

class BleService {
    fun foreground(llamada: Boolean) = "ok"
    companion object { @Volatile var ccLoc = false; var live: BleService? = null; var inCall = false; var fgsState = ""; fun ccSetFast(on: Boolean) {} }
}
object NetBgHome {
    fun log(c: Context, msg: String, level: String = "INFO") {}
    fun peek(): NetBg? = null
    fun loadMuted(c: Context) { MutedChats.set(emptyMap(), emptySet()) }
}
class ReposoMentira { fun read(f: String): String? = null; fun write(f: String, s: String) {}; fun delete(f: String) {} }
object AtRestKey { fun store(c: Context) = ReposoMentira() }
object UwbSesion { fun cerrar(por: String) {} }
class NexoBlePlugin { val context = Context() }
