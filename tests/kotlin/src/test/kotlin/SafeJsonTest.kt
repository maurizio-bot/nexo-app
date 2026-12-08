import com.nexo.ble.BgInbox
import com.nexo.ble.SafeJson
import kotlin.test.*

// Auditoría (ronda 2774): un JSON ajeno muy anidado podía tumbar la app (el analizador del sistema es recursivo). El
// cribado lo rechaza antes de analizarlo. Aquí se comprueba el cribado y que un paquete así por Bluetooth/Wi-Fi se
// clasifica como "no hacer nada" (no revienta, no avisa, no confirma).
class SafeJsonTest {
    @Test fun rechazaLoMuyAnidado() {
        val hondo = "[".repeat(5000) + "]".repeat(5000)
        assertTrue(SafeJson.reject(hondo), "un JSON con 5000 niveles debe rechazarse")
        assertTrue(SafeJson.reject("{\"a\":".repeat(200) + "1" + "}".repeat(200)))
    }
    @Test fun aceptaLoNormal() {
        assertFalse(SafeJson.reject("""{"v":1,"type":"chat","from":"nx12345678","msgId":"x","payload":{"text":"hola","b2":{"a":{"b":{"c":1}}}}}"""))
        assertFalse(SafeJson.reject("[1,2,3,[4,5,[6]]]"))
        assertFalse(SafeJson.reject(""))
    }
    @Test fun lasLlavesDentroDeTextoNoCuentan() {
        // Mucho "{" pero dentro de una cadena: no es anidamiento real
        assertFalse(SafeJson.reject("{\"t\":\"" + "{".repeat(100000) + "\"}"))
    }
    @Test fun rechazaLoDescomunal() {
        assertTrue(SafeJson.reject("x".repeat(SafeJson.MAX_LEN + 1)))
    }
    @Test fun classifyIgnoraLoMuyAnidado() {
        val hondo = "[".repeat(5000) + "]".repeat(5000)
        assertEquals(BgInbox.Kind.IGNORE, BgInbox.classify(hondo, "nx99999999").kind)
    }

    // 3059: resincronizar al momento cuando un mensaje quedó cortado (diagnóstico del Motorola 13-11 07:50)
    @Test fun reconoceElPrincipioDeUnMensaje() {
        assertTrue(SafeJson.startsMessage("{\"v\":1,\"type\":\"ping\",\"pingId\":\"p1\"}"), "un ping")
        assertTrue(SafeJson.startsMessage("{\"v\":2,\"t\":\"ba\",\"m\":\"msg1\""), "el principio de un acuse")
        assertTrue(SafeJson.startsMessage("{\"type\":\"kx\",\"rq\":1"), "el saludo")
    }

    @Test fun unTrozoDelMedioNoEmpiezaMensaje() {
        assertFalse(SafeJson.startsMessage("dos\"},\"ts\":5}"), "el final de un mensaje")
        assertFalse(SafeJson.startsMessage("{\"text\":\"hola\"}"), "un objeto interno")
        assertFalse(SafeJson.startsMessage("{\\\"v\\\":1}"), "un mensaje metido como texto (comillas escapadas)")
        assertFalse(SafeJson.startsMessage(" {\"v\":1}"), "no empieza al principio del trozo")
        assertFalse(SafeJson.startsMessage(""), "vacío")
    }

    // 08-12 (APK 3246 en rojo, ridsecreto.js): el saludo lleva DENTRO un objeto que empieza como un mensaje ("b2":{"v":2,…}); si lo
    // pendiente acaba donde toca un valor, el trozo que llega puede ser ese objeto: no es un mensaje nuevo, no se tira lo pendiente
    @Test fun loPendientePuedeSeguirConUnObjetoInterno() {
        assertTrue(SafeJson.expectsValue("{\"v\":1,\"type\":\"kx\",\"nm\":\"A\",\"l2p\":1,\"b2\":"), "tras los dos puntos (la cabeza del saludo)")
        assertTrue(SafeJson.expectsValue("{\"v\":1,\"lista\":["), "al abrir una lista")
        assertTrue(SafeJson.expectsValue("{\"v\":1,\"lista\":[{\"t\":\"a\"},"), "tras la coma de una lista")
        assertTrue(SafeJson.expectsValue("{\"v\":1,\"b2\": \n"), "con espacios detrás")
    }

    @Test fun loPendienteCortadoNoPuedeSeguirConUnObjeto() {
        assertFalse(SafeJson.expectsValue("{\"v\":1,\"type\":\"chat\",\"text\":\"hola a to"), "dentro de un texto")
        assertFalse(SafeJson.expectsValue("{\"v\":1,\"text\":\"dice \\\"b2\\\":"), "dentro de un texto con comillas escapadas")
        assertFalse(SafeJson.expectsValue("{\"v\":1,\"a\":1,"), "tras la coma de un objeto toca una clave, no un objeto")
        assertFalse(SafeJson.expectsValue("{\"v\":1,\"a\":[1,2],"), "coma de objeto tras cerrar una lista")
        assertFalse(SafeJson.expectsValue("{\"v\":1,\"a\":{\"b\":2}"), "tras un valor")
        assertFalse(SafeJson.expectsValue("{\"v\":1,\"type\":\"ping\"}"), "un mensaje entero")
        assertFalse(SafeJson.expectsValue(""), "vacío")
    }
}
