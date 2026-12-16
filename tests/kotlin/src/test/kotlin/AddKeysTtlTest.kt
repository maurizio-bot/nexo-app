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
}
