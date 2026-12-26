@file:Suppress("PackageDirectoryMismatch", "unused", "UNUSED_PARAMETER")
package android.os

class Bundle
object Build { object VERSION { @JvmField val SDK_INT = 34 } }
class Looper { companion object { private val l = Looper(); fun getMainLooper() = l } }
/** El reloj que no salta con la hora del teléfono: lo mueve la prueba. */
object SystemClock {
    @Volatile var ahora = 5_000_000L
    fun elapsedRealtime() = ahora
    fun elapsedRealtimeNanos() = ahora * 1_000_000L
}
/** Lo inmediato (post) corre al momento; lo de más tarde espera a que la prueba lo pida. */
class Handler(l: Looper) {
    fun post(r: Runnable): Boolean { r.run(); return true }
    fun post(f: () -> Unit): Boolean { f(); return true }
    fun postDelayed(r: Runnable, ms: Long): Boolean { synchronized(luego) { luego.add(r to ms) }; return true }
    fun removeCallbacks(r: Runnable) { synchronized(luego) { luego.removeAll { it.first === r } } }
    companion object { val luego = ArrayList<Pair<Runnable, Long>>() }
}
