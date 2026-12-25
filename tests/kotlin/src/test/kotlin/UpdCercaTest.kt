import com.nexo.ble.UpdCerca
import com.nexo.ble.UpdateSpec
import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue

// F-109, parte 1: qué APK llegada de otro teléfono se puede instalar. Lo ilegible se rechaza.
class UpdCercaTest {
    private val k1 = "a".repeat(64); private val k2 = "b".repeat(64); private val k3 = "c".repeat(64)
    private val yo = UpdCerca.Aqui("com.nexo.app", 3824, setOf(k1), 34, setOf("arm64-v8a", "armeabi-v7a"))
    private val buena = UpdCerca.Archivo("com.nexo.app", 3830, setOf(k1), emptySet(), publicada = true, depurable = false, minSdk = 26, abis = setOf("arm64-v8a", "armeabi-v7a"), bytes = 43_000_000)
    private fun no(motivo: String, a: UpdCerca.Archivo?, y: UpdCerca.Aqui = yo) = assertEquals(motivo, UpdCerca.rechazo(a, y))
    private fun si(a: UpdCerca.Archivo, y: UpdCerca.Aqui = yo) = assertNull(UpdCerca.rechazo(a, y))

    @Test fun mismaFirmaYMayorPasa() { si(buena); si(buena.copy(version = 3825)) }

    @Test fun igualOMenorNo() {
        no("version", buena.copy(version = 3824)); no("version", buena.copy(version = 3823)); no("version", buena.copy(version = null))
        no("version", buena, yo.copy(version = 0)); no("version", buena, yo.copy(version = 1))   // compilación local: sin número propio no se sabe qué es más nuevo
    }

    @Test fun otroPaqueteNo() { no("paquete", buena.copy(paquete = "com.otra.app")); no("paquete", buena.copy(paquete = null)); no("ilegible", null) }

    @Test fun firmaIlegibleNo() {
        no("firma_ilegible", buena.copy(firmantes = emptySet()))
        no("firma_ilegible", buena, yo.copy(firmantes = emptySet()))
        no("firma_ilegible", buena.copy(firmantes = emptySet()), yo.copy(firmantes = emptySet()))   // dos vacías no son «la misma»
        no("firma_ilegible", buena.copy(firmantes = emptySet(), historial = setOf(k1)))
    }

    @Test fun otraFirmaNo() {
        no("firma", buena.copy(firmantes = setOf(k2)))
        no("firma", buena.copy(firmantes = setOf(k1, k2)))                  // la mía y otra más
        no("firma", buena, yo.copy(firmantes = setOf(k1, k2)))              // le falta una de las mías
        si(buena.copy(firmantes = setOf(k1, k2)), yo.copy(firmantes = setOf(k2, k1)))
    }

    @Test fun llaveRotada() {
        val rotada = buena.copy(firmantes = setOf(k2), historial = setOf(k1, k2))
        si(rotada)                                                         // yo con la vieja
        si(rotada, yo.copy(firmantes = setOf(k2)))                         // yo ya con la nueva
        no("firma", buena, yo.copy(firmantes = setOf(k2)))                 // yo con la nueva y llega una firmada con la vieja
        no("firma", rotada, yo.copy(firmantes = setOf(k3)))
        no("firma", buena.copy(firmantes = setOf(k2), historial = setOf(k3, k2)))
        no("firma", rotada.copy(firmantes = setOf(k2, k3)))                // con varios firmantes no hay rotación
        no("firma", rotada, yo.copy(firmantes = setOf(k1, k3)))
        val tres = setOf(k1, k2, k3)                                       // con todas en el historial: manda el número de firmantes
        no("firma", rotada.copy(firmantes = setOf(k2, k3), historial = tres))
        no("firma", rotada.copy(historial = tres), yo.copy(firmantes = setOf(k1, k3)))
        no("firma", rotada.copy(historial = setOf(k1)))                    // el historial tiene que incluir al firmante del archivo
        si(rotada.copy(firmantes = setOf(k3), historial = tres)); si(rotada.copy(firmantes = setOf(k3), historial = tres), yo.copy(firmantes = setOf(k2)))
    }

    @Test fun soloPublicadas() { no("sin_publicar", buena.copy(publicada = false)); no("sin_publicar", buena.copy(publicada = null)) }

    @Test fun depurableNo() { no("depurable", buena.copy(depurable = true)); no("depurable", buena.copy(depurable = null)) }

    @Test fun queSirvaParaEsteTelefono() {
        no("android", buena.copy(minSdk = 35)); no("android", buena.copy(minSdk = null)); si(buena.copy(minSdk = 34))
        no("procesador", buena.copy(abis = setOf("x86_64"))); no("procesador", buena.copy(abis = null))
        si(buena.copy(abis = setOf("armeabi-v7a"))); si(buena.copy(abis = emptySet()))
    }

    @Test fun procesadoresDeLaApk() {
        assertEquals(setOf("arm64-v8a", "armeabi-v7a"), UpdCerca.abisDe(sequenceOf("AndroidManifest.xml", "lib/arm64-v8a/libtor.so", "lib/arm64-v8a/libz.so", "lib/armeabi-v7a/libtor.so")))
        assertEquals(emptySet<String>(), UpdCerca.abisDe(sequenceOf("classes.dex", "assets/lib/x86/a.so", "lib/x86/", "lib/a.so", "lib//a.so", "lib/x86/leeme.txt")))
    }

    // La marca se pone al compilar: solo en NEXOCHAT (lo comprueba además el CI sobre la APK ya hecha)
    @Test fun laMarcaSaleDelManifiesto() {
        val raiz = java.io.File("../..")
        assertTrue(raiz.resolve("android/app/src/main/AndroidManifest.xml").readText().contains("<meta-data android:name=\"${UpdCerca.MARCA}\" android:value=\"\${nexoPublicada}\" />"))
        assertTrue(raiz.resolve("android/app/build.gradle").readText().contains("System.getenv('GITHUB_REF') == 'refs/heads/NEXOCHAT' ? '${UpdCerca.MARCA_SI}' : 'no'"))
    }

    @Test fun tope() {
        no("tamano", buena.copy(bytes = UpdateSpec.MAX_APK_BYTES + 1)); no("tamano", buena.copy(bytes = 0)); no("tamano", buena.copy(bytes = -1))
        si(buena.copy(bytes = UpdateSpec.MAX_APK_BYTES))
    }

    @Test fun laDeTiendaNoEntra() {
        val t = "com.nexbeat.app"
        assertFalse(UpdCerca.permitida(t)); assertFalse(UpdCerca.permitida(null)); assertFalse(UpdCerca.permitida("")); assertTrue(UpdCerca.permitida("com.nexo.app"))
        no("tienda", buena.copy(paquete = t), yo.copy(paquete = t))
        no("paquete", buena.copy(paquete = t))
        no("paquete", buena.copy(paquete = "com.nexo.app"), yo.copy(paquete = "com.nexo.otra"))
    }
}
