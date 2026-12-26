@file:Suppress("PackageDirectoryMismatch", "unused", "UNUSED_PARAMETER")
package android.location

/** time es la hora del satélite o del teléfono; elapsedRealtimeNanos, cuándo se tomó según el reloj que no salta. */
class Location(val provider: String, val latitude: Double, val longitude: Double, val accuracy: Float, val time: Long, val elapsedRealtimeNanos: Long)
interface LocationListener {
    fun onLocationChanged(l: Location)
    fun onStatusChanged(p: String?, s: Int, e: android.os.Bundle?) {}
    fun onProviderEnabled(p: String) {}
    fun onProviderDisabled(p: String) {}
}
class LocationManager {
    @Volatile var oye: LocationListener? = null
    fun isProviderEnabled(p: String) = p == GPS_PROVIDER
    fun requestLocationUpdates(p: String, ms: Long, m: Float, l: LocationListener, o: android.os.Looper) { oye = l }
    fun removeUpdates(l: LocationListener) { oye = null }
    companion object { const val GPS_PROVIDER = "gps"; const val NETWORK_PROVIDER = "network"; val unico = LocationManager() }
}
