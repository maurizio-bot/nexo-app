// Android de mentira, lo justo para CORRER ConciertoNative.kt de verdad en la JVM (ConciertoNativeTest): el reloj que no salta, el hilo
// principal y el GPS los mueve la prueba a mano, sin esperar nada. Solo lo ve esa prueba: el resto de tests/kotlin sigue sin Android.
@file:Suppress("PackageDirectoryMismatch", "unused", "UNUSED_PARAMETER")
package android.content

open class Context {
    open val applicationContext: Context? get() = this
    open fun checkSelfPermission(p: String): Int = 0
    open fun getSystemService(n: String): Any? = android.location.LocationManager.unico
    companion object { const val LOCATION_SERVICE = "location" }
}
