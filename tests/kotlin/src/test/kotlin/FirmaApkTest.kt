import com.nexo.ble.FirmaApk
import com.nexo.ble.FirmaApk.Firma
import java.io.File
import kotlin.test.*

// SEG-Q (25-12): al cambiar la llave de firma con rotación (APK Signature Scheme v3), en Android 9+ el APK nuevo lo firma la llave NUEVA y trae el
// historial VERIFICADO de llaves (vieja → nueva). El actualizador comparaba solo los firmantes de ahora y lo borraba como «otra firma»: nadie
// habría podido actualizar. Pasa si mi llave está en su historial; todo lo demás, igual de estricto que antes.
class FirmaApkTest {
    private val V = "aa"; private val N = "bb"; private val N2 = "cc"; private val X = "ee"
    private fun f(vararg a: String, h: List<String> = emptyList()) = Firma(a.toSet(), h)

    @Test fun laMismaLlavePasa() { assertNull(FirmaApk.motivo(f(V, h = listOf(V)), f(V, h = listOf(V)))); assertNull(FirmaApk.motivo(f(V), f(V))) }
    @Test fun laLlaveRotadaPasa() {
        assertNull(FirmaApk.motivo(f(N, h = listOf(V, N)), f(V, h = listOf(V))))
        assertNull(FirmaApk.motivo(f(N2, h = listOf(V, N, N2)), f(V, h = listOf(V))), "dos cambios seguidos, sin pasar por la de en medio")
        assertNull(FirmaApk.motivo(f(N2, h = listOf(V, N, N2)), f(N, h = listOf(V, N))))
        assertNull(FirmaApk.motivo(f(N, h = listOf(V, N)), f(N, h = listOf(V, N))), "ya rotada")
    }
    @Test fun otraLlaveNo() {
        assertNotNull(FirmaApk.motivo(f(X, h = listOf(X)), f(V, h = listOf(V))))
        assertNotNull(FirmaApk.motivo(f(X, h = listOf(N, X)), f(V, h = listOf(V))), "un historial que no pasa por la mía")
        assertNotNull(FirmaApk.motivo(f(X), f(V)))
    }
    @Test fun volverALaLlaveViejaNo() {
        assertNotNull(FirmaApk.motivo(f(V, h = listOf(V)), f(N, h = listOf(V, N))), "quien tenga la llave retirada no puede firmar una actualización")
        assertNotNull(FirmaApk.motivo(f(X, h = listOf(V, X)), f(N, h = listOf(V, N))), "otra rama desde la llave retirada")
    }
    @Test fun conVariosFirmantesSoloExacto() {
        assertNull(FirmaApk.motivo(f(V, N), f(N, V)))
        assertNotNull(FirmaApk.motivo(f(V, X), f(V)))
        assertNotNull(FirmaApk.motivo(f(N, X, h = listOf(V, N)), f(V)), "el historial solo vale con un firmante")
        assertNotNull(FirmaApk.motivo(f(N, h = listOf(V, N)), f(V, X)))
    }
    @Test fun elHistorialTieneQueAcabarEnQuienFirma() { assertNotNull(FirmaApk.motivo(f(X, h = listOf(V, N)), f(V, h = listOf(V)))) }
    @Test fun sinPoderLeerlaComoAntes() { assertNull(FirmaApk.motivo(f(), f(V))); assertNull(FirmaApk.motivo(f(V), f())) }

    // El camino real: apkNotOurs decide con esto y le da el historial que Android verificó en el archivo
    @Test fun elActualizadorLoUsa() {
        val kt = File("../../plugins/nexo-ble/android/src/debug/java/com/nexo/ble/PluginUpdate.kt").readText().substringAfter("fun NexoBlePlugin.apkNotOurs(")
        assertTrue(kt.contains("FirmaApk.motivo(firmaDe(info), firmaDe(mine))"))
        assertTrue(kt.contains("signingCertificateHistory") && kt.contains("hasMultipleSigners()"))
    }
}
