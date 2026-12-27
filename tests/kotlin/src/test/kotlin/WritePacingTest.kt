import com.nexo.ble.WritePacing
import org.junit.Test
import org.junit.Assert.assertEquals

// Prueba de WritePacing.insertIndex (pacing 2b, #141): texto/control (ALTA) salta delante de los trozos de archivo
// (BAJA) en la cola de escritura BLE, sin mover el item en vuelo (índice 0) y manteniendo FIFO entre iguales.
class WritePacingTest {
    private val H = true   // ALTA: texto / control / ack
    private val L = false  // BAJA: trozo de archivo

    @Test fun colaVacia() {
        assertEquals(0, WritePacing.insertIndex(listOf(), true))
        assertEquals(0, WritePacing.insertIndex(listOf(), false))
    }

    @Test fun archivoVaAlFinal() {
        assertEquals(3, WritePacing.insertIndex(listOf(H, L, L), false))
        assertEquals(2, WritePacing.insertIndex(listOf(L, L), false))
        assertEquals(1, WritePacing.insertIndex(listOf(H), false))
    }

    @Test fun textoSaltaDelanteDeLosArchivos() {
        // [archivo(en vuelo), archivo, archivo] + texto -> índice 1: tras el que está saliendo, delante del resto
        assertEquals(1, WritePacing.insertIndex(listOf(L, L, L), true))
    }

    @Test fun textoRespetaFifoEntreAltas() {
        // [ALTA(en vuelo), ALTA, archivo] + texto -> 2: detrás de los dos textos, delante del archivo
        assertEquals(2, WritePacing.insertIndex(listOf(H, H, L), true))
    }

    @Test fun nuncaDesplazaElItemEnVuelo() {
        // Con cola no vacía, un ALTA nunca va al índice 0 (ese puede estar escribiéndose)
        assertEquals(1, WritePacing.insertIndex(listOf(L), true))
        assertEquals(1, WritePacing.insertIndex(listOf(H), true))
    }

    @Test fun todoAltaValAlFinal() {
        assertEquals(3, WritePacing.insertIndex(listOf(H, H, H), true))
    }

    @Test fun variosArchivosTrasUnTextoYaEncolado() {
        // [ALTA(en vuelo), archivo, archivo] + texto -> 1 (delante de los archivos, tras el en vuelo)
        assertEquals(1, WritePacing.insertIndex(listOf(H, L, L), true))
    }

    // Fase 2 de Bluetooth, paso 2: la pregunta de la prueba de vida va delante de todo, pero nunca en medio de un mensaje
    @Test fun laPreguntaUrgenteVaDelanteDeTodoSinPartirUnMensaje() {
        assertEquals(0, WritePacing.urgentIndex(emptyList()))
        // [texto 7 (3 trozos, saliendo), texto 8, archivo 9, archivo 9] -> 3: tras lo que le queda al mensaje 7, delante del texto 8
        assertEquals(3, WritePacing.urgentIndex(listOf(7L, 7L, 7L, 8L, 9L, 9L)))
        // un solo trozo en cabeza (puede estar en vuelo): detrás de él
        assertEquals(1, WritePacing.urgentIndex(listOf(7L, 8L, 8L)))
        assertEquals(1, WritePacing.urgentIndex(listOf(7L)))
        // toda la cola es un archivo de 200 trozos: espera a ese mensaje (no se mete en medio) y nada más
        assertEquals(200, WritePacing.urgentIndex(List(200) { 5L }))
    }

    // 02-12: llave de un texto (no se encola otra copia mientras la anterior no salió)
    @Test fun llaveDeTexto() {
        assertEquals("chat|m1", WritePacing.textKey("{\"v\":1,\"type\":\"chat\",\"from\":\"nx1\",\"to\":\"\",\"ts\":1,\"seq\":2,\"msgId\":\"m1\",\"payload\":{}}"))
        assertEquals(null, WritePacing.textKey("{\"v\":1,\"type\":\"ack\",\"msgId\":\"m1\",\"from\":\"nx1\"}"))
        assertEquals(null, WritePacing.textKey("{\"type\":\"chunk\",\"msgId\":\"m1\",\"idx\":3,\"total\":9,\"data\":\"xx\"}"))
        assertEquals(null, WritePacing.textKey("corto"))
    }
    // esperas eternas, punto 4: lo urgente por rango; entre acuses, en orden de llegada; la prueba de vida delante de los acuses
    @Test fun urgentesPorRangoYEnOrden() {
        val R = WritePacing.RANK_RECEIPT; val P = WritePacing.RANK_LP
        // [texto 7 saliendo (2 trozos), acuse 8, acuse 9, texto 10] + acuse -> 4: detrás de los acuses ya encolados (antes: 2, al revés)
        assertEquals(4, WritePacing.rankedIndex(listOf(7L, 7L, 8L, 9L, 10L), listOf(0, 0, R, R, 0), R))
        // + prueba de vida -> 2: delante de los acuses
        assertEquals(2, WritePacing.rankedIndex(listOf(7L, 7L, 8L, 9L, 10L), listOf(0, 0, R, R, 0), P))
        // [pregunta 5 saliendo, pregunta 6, acuse 8 (3 trozos)] + pregunta -> 2; + acuse -> 5
        assertEquals(2, WritePacing.rankedIndex(listOf(5L, 6L, 8L, 8L, 8L), listOf(P, P, R, R, R), P))
        assertEquals(5, WritePacing.rankedIndex(listOf(5L, 6L, 8L, 8L, 8L), listOf(P, P, R, R, R), R))
        assertEquals(0, WritePacing.rankedIndex(emptyList(), emptyList(), R))
        assertEquals(true, WritePacing.isReceipt("{\"v\":1,\"type\":\"acks\",\"from\":\"nx1\",\"ts\":1,\"l\":[]}"))
    }
    @Test fun acuseVaDelante() {
        assertEquals(true, WritePacing.isReceipt("{\"v\":1,\"type\":\"ack\",\"msgId\":\"m1\",\"from\":\"nx1\",\"ts\":1}"))
        assertEquals(true, WritePacing.isReceipt("{\"v\":1,\"type\":\"read_receipt\",\"msgId\":\"m1\"}"))
        assertEquals(false, WritePacing.isReceipt("{\"v\":1,\"type\":\"chat\",\"msgId\":\"m1\"}"))
    }
    // 15-12 (rojo btcopias): al llegar el acuse se sueltan solo las copias aún NO empezadas de ese texto
    @Test fun acuseSueltaCopiaNoEmpezada() {
        val k = "chat|m1"
        // [copia 5 de m1 saliendo (2 de 3 trozos), acuse 6, copia 7 de m1 entera (3), texto 8 de otro]
        val w = listOf(5L, 5L, 6L, 7L, 7L, 7L, 8L)
        val keys = listOf(k, k, null, k, k, k, "chat|m2")
        val ns = listOf(3, 3, 1, 3, 3, 3, 1)
        assertEquals(setOf(7L), WritePacing.unstartedCopies(w, keys, ns, k))
        // la que está saliendo (índice 0) nunca, aunque tenga todos sus trozos
        assertEquals(emptySet<Long>(), WritePacing.unstartedCopies(listOf(7L, 7L, 7L), listOf(k, k, k), listOf(3, 3, 3), k))
        // otra llave o cola vacía: nada
        assertEquals(emptySet<Long>(), WritePacing.unstartedCopies(w, keys, ns, "chat|m9"))
        assertEquals(emptySet<Long>(), WritePacing.unstartedCopies(emptyList(), emptyList(), emptyList(), k))
    }
    // Llamada por Bluetooth: lo que espera la voz. Los trozos de archivo van detrás y no cuentan, aunque lleven más tiempo
    @Test fun atrasoDeLaCola() {
        assertEquals(0L, WritePacing.atraso(emptyList(), emptyList(), 1000L))
        assertEquals(400L, WritePacing.atraso(listOf(true, true), listOf(600L, 900L), 1000L))
        assertEquals(100L, WritePacing.atraso(listOf(false, true, false), listOf(1L, 900L, 5L), 1000L))
        assertEquals(0L, WritePacing.atraso(listOf(false, false), listOf(1L, 2L), 1000L))
        assertEquals(0L, WritePacing.atraso(listOf(true), listOf(0L), 1000L)) // sin hora: no se inventa
    }
}
