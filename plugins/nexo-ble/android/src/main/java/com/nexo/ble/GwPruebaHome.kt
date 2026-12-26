package com.nexo.ble

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.spec.ECGenParameterSpec

// F-150: el comprobante de app oficial (GwPrueba) con lo del teléfono: las llaves del chip y la clave de cada pareja.
internal object GwPruebaHome {
    private const val ALIAS = "nexo_gw_app"
    private const val TAG = "NEXO_NET"
    private const val PRUEBA_MS = 7 * 86_400_000L
    // Crear una llave puede tardar segundos: un hilo aparte y de una en una, nunca el de los envíos ni bajo un candado
    private val hilo = java.util.concurrent.ThreadPoolExecutor(1, 1, 0L, java.util.concurrent.TimeUnit.MILLISECONDS, java.util.concurrent.ArrayBlockingQueue(8), { Thread(it, "nexo-gw-app").apply { isDaemon = true } })
    /** false = hay demasiado esperando y no se hará. */
    fun aparte(f: () -> Unit): Boolean = try { hilo.execute { try { f() } catch (e: Throwable) { Log.w(TAG, "comprobante: ${e.javaClass.simpleName}") } }; true }
        catch (e: java.util.concurrent.RejectedExecutionException) { false }
    /** ¿Espero su respuesta y puede serlo? */
    fun espero(de: String, d: String): Boolean = d.length <= 40_000 && GwPrueba.retos.hay(de.lowercase(), reloj())

    private fun reloj() = android.os.SystemClock.elapsedRealtime()
    private fun almacen() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    /** También al borrar la cuenta (wipeAccountHere). */
    fun borra() { try { almacen().deleteEntry(ALIAS) } catch (e: Throwable) { Log.w(TAG, "llave del comprobante: ${e.javaClass.simpleName}") } }

    /** Los certificados que da el chip a una llave atada a este reto. La llave se borra en cuanto se leen: solo sirve para esto. */
    private fun certificados(reto: ByteArray): List<ByteArray> = try {
        borra()
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").run {
            initialize(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN).setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256).setAttestationChallenge(reto).build())
            generateKeyPair()
        }
        almacen().getCertificateChain(ALIAS)?.map { it.encoded } ?: emptyList()
    } finally { borra() }

    /** Quien presta: ¿le pido el comprobante a esta persona? El reto sellado, o null (no toca, o no es un contacto con clave). */
    fun pide(caja: GwRecipCaja, yo: String, a: String, archivo: Boolean = false): String? {
        val nx = a.lowercase(); val k = SobreOculto.claves[nx] ?: return null
        if (yo.isEmpty() || !caja.tocaPedir(nx, archivo) || !GwPrueba.pedidos.deja(nx, reloj())) return null
        caja.pedido(nx)
        return GwPrueba.sella(k, "ct", yo, nx, GwPrueba.retos.nuevo(nx, reloj()))
    }

    /** Quien pide: contesta al reto. null = no es suyo, ya contestó hace poco o este teléfono no puede. Tarda: llamar dentro de [aparte]. */
    fun contesta(yo: String, a: String, d: String): String? {
        val nx = a.lowercase(); val k = SobreOculto.claves[nx] ?: return null; if (yo.isEmpty()) return null
        val n = GwPrueba.abre(k, "ct", nx, yo, d)?.takeIf { it.size == 16 } ?: return null
        if (!GwPrueba.freno.deja(nx, reloj())) return null
        val c = try { certificados(GwPrueba.reto(yo, nx, n)) } catch (e: Exception) { Log.w(TAG, "comprobante: este teléfono no lo da (${e.javaClass.simpleName})"); return null }
        return if (c.size < 2) null else GwPrueba.sella(k, "cp", yo, nx, GwPrueba.empaca(n, c))
    }

    /** Quien presta: la respuesta. true = es la app oficial, y queda apuntado. No se guarda ni se registra nada de los certificados. */
    fun comprueba(ctx: Context, yo: String, de: String, d: String): Boolean {
        val nx = de.lowercase(); val k = SobreOculto.claves[nx] ?: return false; if (yo.isEmpty()) return false
        val (n, c) = GwPrueba.desempaca(GwPrueba.abre(k, "cp", nx, yo, d) ?: return false) ?: return false
        if (!GwPrueba.retos.gasta(nx, n, reloj())) return false
        val por = GwPrueba.comprueba(c, GwPrueba.reto(nx, yo, n), GwRecipHome.ahora(ctx))
        Log.i(TAG, "comprobante de app oficial: " + por.ifEmpty { "bueno" })
        if (por.isNotEmpty() || SobreOculto.claves[nx]?.contentEquals(k) != true) return false // (o se borró la cuenta mientras)
        GwRecipHome.caja(ctx).prueba(nx)
        return true
    }

    /** ¿Da este teléfono un comprobante bueno? "" = sí; si no, por qué no. Tarda: llamar dentro de [aparte]. */
    fun propia(ctx: Context): String { val r = ByteArray(32); return GwPrueba.comprueba(certificados(r), r, GwRecipHome.ahora(ctx)) }

    /**
     * Desde Android 12 las llaves con que el chip firma las reparte Google por internet, y quien necesita el comprobante es justo quien no tiene:
     * con internet propio, una de prueba cada semana para que ya esté. Se comprueba aquí mismo y el diagnóstico dice si vale o por qué no.
     */
    fun prepara(ctx: Context) {
        if (!GwRecipHome.toca(ctx, if (GwRecipHome.propio(ctx) == "sí") PRUEBA_MS else PRUEBA_MS / 7)) return
        aparte {
            val por = try { propia(ctx) } catch (e: Exception) { "el teléfono no lo da: ${motivo(e)}" }
            GwRecipHome.propio(ctx, if (por.isEmpty()) "sí" else "no ($por)")
        }
    }
    private fun motivo(e: Exception): String {
        val c = generateSequence<Throwable>(e) { it.cause }.take(5).last()
        return c.javaClass.simpleName + if (android.os.Build.VERSION.SDK_INT >= 33 && c is android.security.KeyStoreException) " " + c.numericErrorCode else ""
    }
}
