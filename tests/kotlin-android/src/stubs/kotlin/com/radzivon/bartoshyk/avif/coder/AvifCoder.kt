// Molde MÍNIMO (solo firmas) de io.github.awxkee:avif-coder:3.0.0 para la comprobación de tipos (ver ../../../../../../../stubs/README.txt).
// En Kotlin y no en Java porque PluginAvif.kt llama al constructor con argumentos por nombre. Firmas copiadas de las fuentes de la
// 3.0.0 (avif-coder-3.0.0-release-sources.jar, 06-12): si se sube de versión, volver a mirarlas.
package com.radzivon.bartoshyk.avif.coder

import android.graphics.Bitmap
import java.nio.ByteBuffer

enum class AvSpeed(internal val value: Int) { FAST(0), MEDIUM(1), SLOW(2) }

data class AvifEncodingOptions @JvmOverloads constructor(
    val quality: Int = 80,
    val speed: AvSpeed = AvSpeed.FAST,
    val screenContentCoding: Boolean = false,
)

class Coder {
    fun encodeAvif(bitmap: Bitmap, exif: ByteBuffer? = null, options: AvifEncodingOptions = AvifEncodingOptions()): ByteArray = ByteArray(0)
}
