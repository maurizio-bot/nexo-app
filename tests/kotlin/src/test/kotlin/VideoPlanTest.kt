import com.nexo.ble.VideoPlan
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

// P3·F3: la parte pura de la recodificación nativa de vídeo (VideoPlan.kt): límites ANTES de empezar, lado y bitrates, nombres de
// archivo y barrido de la caché propia
class VideoPlanTest {
    @Test fun limitesAntesDeEmpezar() {
        assertNull(VideoPlan.check(5_000_000, 20_000, 1920, 1080, 60), "vídeo normal")
        assertNull(VideoPlan.check(5_000_000, 60_000, 1920, 1080, 60), "justo 60 s")
        assertEquals("TOO_LONG", VideoPlan.check(5_000_000, 60_001, 1920, 1080, 60))
        assertEquals("TOO_LONG", VideoPlan.check(5_000_000, 121_000, 1920, 1080, 9999), "el tope de la página no pasa de 120 s")
        assertEquals("TOO_BIG", VideoPlan.check(VideoPlan.MAX_INPUT_BYTES + 1, 20_000, 1920, 1080, 60))
        assertEquals("VACIO", VideoPlan.check(0, 20_000, 1920, 1080, 60))
        assertEquals("DIMS", VideoPlan.check(5_000_000, 20_000, 0, 1080, 60))
        assertEquals("DIMS", VideoPlan.check(5_000_000, 20_000, 9000, 1080, 60))
        assertEquals("SIN_DURACION", VideoPlan.check(5_000_000, 0, 1920, 1080, 60))
    }

    @Test fun topesDeEspera() {
        // r2 (8): la página espera siempre más que el teléfono; y es la misma regla que video_native.js watchdogMs (dur×4 + 180 s)
        for (d in listOf(0L, 1_000L, 8_200L, 60_000L, 120_000L)) {
            assertEquals(d * 2 + 60_000L, VideoPlan.stageWaitMs(d))
            assertEquals(d * 4 + 120_000L, VideoPlan.jobMaxMs(d))
            assertTrue(VideoPlan.pageWatchdogMs(d) >= VideoPlan.jobMaxMs(d) + VideoPlan.PAGE_MARGIN_MS, "margen $d")
            assertEquals(d * 4 + 180_000L, VideoPlan.pageWatchdogMs(d), "debe coincidir con watchdogMs de video_native.js")
        }
    }

    @Test fun ladoParesYRotacion() {
        assertEquals(Pair(426, 240), VideoPlan.fit(1920, 1080, 0, 426))
        assertEquals(Pair(1280, 720), VideoPlan.fit(1920, 1080, 0, 1280))
        assertEquals(Pair(240, 426), VideoPlan.fit(1920, 1080, 90, 426), "cámara en vertical: ancho y alto se intercambian")
        assertEquals(Pair(720, 1280), VideoPlan.fit(1080, 1920, 0, 1280))
        assertEquals(Pair(320, 240), VideoPlan.fit(320, 240, 0, 1280), "no se agranda")
        val (w, h) = VideoPlan.fit(1001, 563, 0, 426)
        assertTrue(w % 2 == 0 && h % 2 == 0 && maxOf(w, h) <= 428, "pares: $w x $h")
    }

    @Test fun bitrates() {
        assertEquals(200_000, VideoPlan.previewBps(5.0), "corto: tope de 200 kbps")
        assertEquals(60_000, VideoPlan.previewBps(60.0), "largo: mínimo de 60 kbps")
        assertEquals(Math.round(250000 * 8 / 20.0).toInt() - 24_000, VideoPlan.previewBps(20.0))
        assertEquals(1_200_000, VideoPlan.hdBps(30.0, 0, 1_200_000), "sin objetivo: el de siempre")
        assertEquals(350_000, VideoPlan.hdBps(60.0, 1_000_000, 1_200_000), "mínimo 350 kbps")
        assertEquals(736_000, VideoPlan.hdBps(20.0, 2_000_000, 1_200_000), "2 MB en 20 s: 800 kbps menos 64 de audio")
        assertEquals(1_200_000, VideoPlan.hdBps(10.0, 2_000_000, 1_200_000), "nunca más que el de siempre")
    }

    @Test fun hayHdAparte() {
        assertTrue(VideoPlan.needHd(10_000_000, 1920, 1080, 0, 2_500_000, 1280), "original grande")
        assertTrue(VideoPlan.needHd(1_000_000, 1920, 1080, 0, 2_500_000, 1280), "más de 720p")
        assertTrue(VideoPlan.needHd(1_000_000, 640, 360, 5_000_000, 2_500_000, 1280), "estado con objetivo de bytes")
        assertFalse(VideoPlan.needHd(1_000_000, 640, 360, 0, 2_500_000, 1280), "chico y pequeño: solo la previa")
    }

    @Test fun nombresSeguros() {
        assertEquals("vabc123", VideoPlan.safeId("vabc123"))
        assertNull(VideoPlan.safeId("../../etc/passwd"))
        assertNull(VideoPlan.safeId("a/b"))
        assertNull(VideoPlan.safeId(""))
        assertNull(VideoPlan.safeId(null))
        assertNull(VideoPlan.safeId("x".repeat(41)))
        assertEquals("vabc.in", VideoPlan.inName("vabc"))
        assertEquals("vabc.prev.mp4", VideoPlan.outName("vabc", "prev"))
    }

    @Test fun barridoYBorradoDeLaCachePropia() {
        val dir = File.createTempFile("nexo_tc", "").also { it.delete(); it.mkdirs() }
        try {
            for (n in listOf("va.in", "va.prev.mp4", "va.hd.mp4", "vb.in", "otra_cosa.txt")) File(dir, n).writeText("x")
            assertEquals(3, VideoPlan.deleteJob(dir, "va"), "entrada y las dos salidas de ESA recodificación")
            assertTrue(File(dir, "vb.in").exists(), "las demás no se tocan")
            assertEquals(1, VideoPlan.sweepAll(dir), "el barrido solo borra lo nuestro")
            assertTrue(File(dir, "otra_cosa.txt").exists(), "lo ajeno se queda")
            assertEquals(0, VideoPlan.sweepAll(File(dir, "no_existe")), "carpeta que no existe: nada")
        } finally { dir.deleteRecursively() }
    }
}
