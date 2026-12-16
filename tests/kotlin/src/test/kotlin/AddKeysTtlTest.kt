import com.nexo.ble.AddKeysTtl
import kotlin.test.*

/** S24 (P-33a, 3341): las claves de agregados en curso caducan a los 30 min sin renovar; re-darlas renueva; lo que no viene se va. */
class AddKeysTtlTest {
    private val k = byteArrayOf(1, 2, 3)
    private val min = 60_000L
    @Test fun dentroDelTtlDaLaClave() { val a = AddKeysTtl(); a.replace(mapOf("nx11111111" to k), 0); assertContentEquals(k, a.get("nx11111111", 29 * min)) }
    @Test fun pasadoElTtlNullYSeBorra() {
        val a = AddKeysTtl(); a.replace(mapOf("nx11111111" to k), 0)
        assertNull(a.get("nx11111111", 31 * min)); assertEquals(0, a.size())
        assertNull(a.get("nx11111111", 1 * min)) // borrada: ni con un reloj atrasado vuelve
    }
    @Test fun reDarlasRenueva() {
        val a = AddKeysTtl(); a.replace(mapOf("nx11111111" to k), 0); a.replace(mapOf("nx11111111" to k), 25 * min)
        assertContentEquals(k, a.get("nx11111111", 50 * min)); assertNull(a.get("nx11111111", 56 * min))
    }
    @Test fun loQueNoVieneSeVa() { val a = AddKeysTtl(); a.replace(mapOf("nx11111111" to k, "nx22222222" to k), 0); a.replace(mapOf("nx22222222" to k), 1); assertNull(a.get("nx11111111", 2)); assertNotNull(a.get("nx22222222", 2)) }
    @Test fun clearBorraTodo() { val a = AddKeysTtl(); a.replace(mapOf("nx11111111" to k), 0); a.clear(); assertNull(a.get("nx11111111", 1)) }
    @Test fun sinSelloNoVale() { val a = AddKeysTtl(); assertNull(a.get("nx33333333", 0)) }
    @Test fun bordeDelTtl() {
        val a = AddKeysTtl(); a.replace(mapOf("nx11111111" to k), 0)
        assertNotNull(a.get("nx11111111", AddKeysTtl.TTL_MS))      // justo en el TTL: vale
        assertNull(a.get("nx11111111", AddKeysTtl.TTL_MS + 1))     // TTL+1: caducada
    }
    @Test fun renovadaNoLaBorraUnGetCaducado() { // carrera: replace renueva entre la lectura y el borrado de get
        val a = AddKeysTtl(); a.replace(mapOf("nx11111111" to k), 0); a.replace(mapOf("nx11111111" to k), 40 * min)
        assertNotNull(a.get("nx11111111", 41 * min)); assertEquals(1, a.size())
    }
    @Test fun muchosHilosReplaceYGetNuncaPierdenUnaVigente() {
        val a = AddKeysTtl(); val m = mapOf("nx11111111" to k); a.replace(m, 0)
        var perdidas = 0
        val w = Thread { for (i in 1..20000) a.replace(m, 1L) }
        val r = Thread { for (i in 1..20000) if (a.get("nx11111111", 2L) == null) perdidas++ }
        w.start(); r.start(); w.join(); r.join()
        assertEquals(0, perdidas)
    }
}
