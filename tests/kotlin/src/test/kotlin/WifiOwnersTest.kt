import com.nexo.ble.WifiOwners
import com.nexo.ble.WifiOwners.Act
import kotlin.test.*

// Arreglos 3247 (zona 6): un WifiLock para todo el proceso con dueños contados: se toma con el primero y se suelta con el último;
// soltar dos veces o soltar sin haber tomado no hace nada (antes la app y la escucha sin la app tenían cada una el suyo y el de la app
// quedaba tomado para siempre al destruirse la actividad).
class WifiOwnersTest {
    @Test fun primeroTomaUltimoSuelta() {
        val w = WifiOwners()
        assertEquals(Act.ACQUIRE, w.hold("app", true))
        assertEquals(Act.NONE, w.hold("netbg", true))
        assertEquals(Act.NONE, w.hold("app", false))
        assertEquals(setOf("netbg"), w.who())
        assertEquals(Act.RELEASE, w.hold("netbg", false))
    }
    @Test fun repetirNoCambiaNada() {
        val w = WifiOwners()
        assertEquals(Act.NONE, w.hold("app", false))
        assertEquals(Act.ACQUIRE, w.hold("app", true))
        assertEquals(Act.NONE, w.hold("app", true))
        assertEquals(Act.RELEASE, w.hold("app", false))
        assertEquals(Act.NONE, w.hold("app", false))
    }
}
