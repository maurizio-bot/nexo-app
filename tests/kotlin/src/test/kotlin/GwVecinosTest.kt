import com.nexo.ble.GwVecinos
import kotlin.test.*

/** F-150: lo que dos vecinos se dicen de su compañía y de si por sus datos abre algún relé: cifrado con la clave de la pareja, y dura poco. */
class GwVecinosTest {
    private val k = ByteArray(32) { 7 }; private val a = "nxaaaaaaaa"; private val b = "nxbbbbbbbb"; private val t = 1_800_000_000_000L
    @AfterTest fun limpia() = GwVecinos.olvida()

    @Test fun soloLoLeeElOtroDeLaPareja() {
        val s = GwVecinos.sella(k, a, b, "33420", true, t)
        assertFalse(s.contains("33420")); assertNotEquals(s, GwVecinos.sella(k, a, b, "33420", true, t), "cada vez distinto")
        assertEquals("33420" to true, GwVecinos.abre(k, a, b, s, t + 1000))
        assertNull(GwVecinos.abre(ByteArray(32) { 8 }, a, b, s, t), "otra clave"); assertNull(GwVecinos.abre(k, b, a, s, t), "devuelto a quien lo dijo")
        assertNull(GwVecinos.abre(k, "nxcccccccc", b, s, t), "a nombre de otro"); assertNull(GwVecinos.abre(k, a, b, s.dropLast(4) + "AAAA", t), "tocado")
        assertNull(GwVecinos.abre(k, a, b, s, t + 11 * 60_000), "guardado y repetido más tarde")
        for (x in listOf("", "x", "?".repeat(80), "A".repeat(5000))) assertNull(GwVecinos.abre(k, a, b, x, t))
    }

    @Test fun unoPorPersonaYPorEnlaceYDuraUnRato() {
        fun van(ms: Long) = GwVecinos.lista(ms).map { it.compania to it.va }
        GwVecinos.oye(a, "m1", "33420", true, 0); GwVecinos.oye(a, "m2", "33420", true, 0); assertEquals(1, van(0).size, "la misma persona por dos enlaces")
        GwVecinos.oye(b, "m2", "33420", false, 1); assertEquals(listOf("33420" to false), van(1), "el mismo enlace con otro nombre")
        GwVecinos.oye(a, "m1", "33420", true, 2); assertEquals(2, van(2).size)
        assertEquals(1, van(GwVecinos.DURA_MS + 2).size); assertEquals(0, van(GwVecinos.DURA_MS + 3).size)
    }

    @Test fun loQueDigoDeMi() {
        assertEquals(true, GwVecinos.va(abre = true, porDatos = true, wifi = false, sano = true))
        assertNull(GwVecinos.va(abre = true, porDatos = false, wifi = true, sano = true), "por Wi-Fi no se sabe cómo van los datos")
        assertEquals(false, GwVecinos.va(abre = false, porDatos = false, wifi = false, sano = true))
        assertNull(GwVecinos.va(abre = false, porDatos = false, wifi = false, sano = false), "los tiene apagados, cortados o sin señal: es cosa suya")
        assertNull(GwVecinos.va(abre = false, porDatos = false, wifi = true, sano = true))
    }
}
