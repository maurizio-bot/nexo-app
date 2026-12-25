import com.nexo.ble.NetBg
import com.nexo.ble.Secp256k1
import java.math.BigInteger
import java.util.Random
import kotlin.test.*

/** F-32: la escucha nativa firma miles de veces al día (identificarse ante cada relé, cada ✓✓). Cada identificación hacía tres multiplicaciones
 *  de la curva doblando y sumando. Aquí: el resultado es el de siempre, y cuesta mucho menos que hacerlo así (medido en la misma máquina). */
class FirmaRapidaTest {
    private val P = Secp256k1.P; private val N = Secp256k1.N
    private val gx = BigInteger("79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798", 16)
    private val gy = BigInteger("483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8", 16)
    /** La x de k·G con la cuenta de libro (coordenadas normales): otra manera de llegar, sin nada de Secp256k1.kt. */
    private fun libro(k: BigInteger): BigInteger {
        fun suma(a: Pair<BigInteger, BigInteger>?, b: Pair<BigInteger, BigInteger>?): Pair<BigInteger, BigInteger>? {
            if (a == null) return b; if (b == null) return a
            val m = if (a.first == b.first) { if (a.second != b.second) return null; a.first.pow(2).multiply(BigInteger.valueOf(3)).multiply(a.second.shiftLeft(1).modInverse(P)) } else b.second.subtract(a.second).multiply(b.first.subtract(a.first).mod(P).modInverse(P))
            val x = m.multiply(m).subtract(a.first).subtract(b.first).mod(P); return Pair(x, m.multiply(a.first.subtract(x)).subtract(a.second).mod(P))
        }
        var r: Pair<BigInteger, BigInteger>? = null; var a: Pair<BigInteger, BigInteger>? = Pair(gx, gy)
        for (i in 0 until k.bitLength()) { if (k.testBit(i)) r = suma(r, a); a = suma(a, a) }
        return r!!.first
    }
    private fun h(s: String) = Secp256k1.unhex(s.lowercase())

    @Test fun mismaClavePublica() {
        val dos = BigInteger.TWO; val rnd = Random(32)
        val ks = listOf(1L, 2, 3, 15, 16, 17, 255, 256).map { BigInteger.valueOf(it) } + listOf(N - BigInteger.ONE, N - dos, dos.pow(252), dos.pow(255), dos.pow(128) - BigInteger.ONE) + List(60) { BigInteger(256, rnd).mod(N) }
        for (k in ks) assertEquals(libro(k).toString(16), BigInteger(1, Secp256k1.xOnly(Secp256k1.b32(k))).toString(16), "k = ${k.toString(16)}")
    }

    @Test fun vectoresBip340() {
        val v = listOf(
            listOf("0000000000000000000000000000000000000000000000000000000000000003", "F9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9", "0000000000000000000000000000000000000000000000000000000000000000", "0000000000000000000000000000000000000000000000000000000000000000",
                "E907831F80848D1069A5371B402410364BDF1C5F8307B0084C55F1CE2DCA821525F66A4A85EA8B71E482A74F382D2CE5EBEEE8FDB2172F477DF4900D310536C0"),
            listOf("B7E151628AED2A6ABF7158809CF4F3C762E7160F38B4DA56A784D9045190CFEF", "DFF1D77F2A671C5F36183726DB2341BE58FEAE1DA2DECED843240F7B502BA659", "0000000000000000000000000000000000000000000000000000000000000001", "243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89",
                "6896BD60EEAE296DB48A229FF71DFE071BDE413E6D43F917DC8DCF8C78DE33418906D11AC976ABCCB20B091292BFF4EA897EFCB639EA871CFA95F6DE339E4B0A"))
        for ((sk, pub, aux, msg, sig) in v) {
            assertEquals(pub.lowercase(), Secp256k1.hex(Secp256k1.xOnly(h(sk))))
            assertEquals(sig.lowercase(), Secp256k1.hex(Secp256k1.sign(h(msg), h(sk), h(aux))))
            assertTrue(Secp256k1.verify(h(sig), h(msg), h(pub)))
            assertFalse(Secp256k1.verify(h(sig).also { it[40] = (it[40].toInt() xor 1).toByte() }, h(msg), h(pub)), "una firma cambiada no vale")
        }
    }

    @Test fun firmaYComprueba() {
        val rnd = Random(7)
        repeat(40) {
            val sk = Secp256k1.b32(BigInteger(255, rnd).add(BigInteger.ONE)); val ev = NetBg.event(sk, 22242, listOf(listOf("challenge", "r$it")), "")
            assertEquals(Secp256k1.hex(Secp256k1.xOnly(sk)), ev.getString("pubkey"))
            assertTrue(Secp256k1.verify(h(ev.getString("sig")), h(ev.getString("id")), h(ev.getString("pubkey"))))
        }
        assertFailsWith<IllegalArgumentException> { Secp256k1.sign(ByteArray(32), ByteArray(32)) }
        assertFailsWith<IllegalArgumentException> { Secp256k1.sign(ByteArray(32), Secp256k1.b32(N)) }
    }

    /** Lo que costaba: tres multiplicaciones doblando y sumando (256 doblados y ~128 sumas de 8 a 16 productos). La vara es esa cantidad de productos. */
    @Test fun identificarseCuestaPoco() {
        val a = gx; val b = gy; var x = a
        fun vara(): Long { val t = System.nanoTime(); repeat(3 * (256 * 8 + 128 * 12)) { x = x.multiply(b).mod(P) }; return System.nanoTime() - t }
        fun firma(i: Int): Long { val sk = ByteArray(32) { j -> (i + j + 1).toByte() }; val t = System.nanoTime(); NetBg.event(sk, 22242, listOf(listOf("relay", "wss://a"), listOf("challenge", "x")), ""); return System.nanoTime() - t }
        repeat(150) { vara(); firma(it % 60) }
        val v = List(41) { vara() }.sorted()[20]; val f = List(41) { firma(it) }.sorted()[20]
        println("  una identificación: ${f / 1000} µs; tres multiplicaciones doblando y sumando: ${v / 1000} µs")
        assertTrue(f * 3 < v, "cuesta ${f / 1000} µs y como antes serían ${v / 1000}: no llega a un tercio")
    }
}
