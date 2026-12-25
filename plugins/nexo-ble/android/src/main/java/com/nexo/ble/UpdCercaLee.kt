package com.nexo.ble

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import java.io.File

/** F-109, parte 2: lo que UpdCerca necesita saber, leído de la APK recibida y de este teléfono. Lo que Android no deja leer queda en null o vacío: UpdCerca lo rechaza. */
@Suppress("DEPRECATION")
internal object UpdCercaLee {
    private val FLAGS = PackageManager.GET_META_DATA or
        (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES)

    /** Motivo por el que no se puede instalar, o null. Se llama al terminar de recibir y otra vez justo antes de abrir el instalador. */
    fun rechazo(ctx: Context, apk: File): String? = try { UpdCerca.rechazo(archivo(ctx, apk), aqui(ctx)) } catch (e: Exception) { "ilegible" }

    fun archivo(ctx: Context, apk: File): UpdCerca.Archivo? {
        val bytes = apk.length()
        val pi = ctx.packageManager.getPackageArchiveInfo(apk.path, FLAGS) ?: return null
        val ai = pi.applicationInfo
        return UpdCerca.Archivo(
            paquete = pi.packageName, version = version(pi), firmantes = firmantes(pi), historial = historial(pi),
            publicada = publicada(ai), depurable = ai?.let { it.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 },
            minSdk = ai?.minSdkVersion, abis = abis(apk), bytes = bytes,
        )
    }

    fun aqui(ctx: Context): UpdCerca.Aqui {
        val pi = ctx.packageManager.getPackageInfo(ctx.packageName, FLAGS)
        return UpdCerca.Aqui(ctx.packageName, version(pi), firmantes(pi), Build.VERSION.SDK_INT, Build.SUPPORTED_ABIS.toSet())
    }

    /** ¿La instalada se puede pasar a otro? Publicada, de fuera de la tienda y en un solo archivo (una parte suelta no se instala). */
    fun instaladaParaPasar(ctx: Context): File? = try {
        val ai = ctx.packageManager.getPackageInfo(ctx.packageName, FLAGS).applicationInfo
        if (ai == null || !UpdCerca.permitida(ctx.packageName) || publicada(ai) != true || !ai.splitSourceDirs.isNullOrEmpty()) null
        else ai.sourceDir?.let { File(it) }?.takeIf { it.isFile && it.canRead() && it.length() in 1L..UpdateSpec.MAX_APK_BYTES }
    } catch (e: Exception) { null }

    private fun publicada(ai: ApplicationInfo?): Boolean? = ai?.metaData?.getString(UpdCerca.MARCA)?.let { it == UpdCerca.MARCA_SI }
    private fun version(pi: PackageInfo): Long = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pi.longVersionCode else pi.versionCode.toLong()
    private fun firmantes(pi: PackageInfo): Set<String> =
        huellas(if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pi.signingInfo?.apkContentsSigners else pi.signatures)
    private fun historial(pi: PackageInfo): Set<String> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return emptySet()
        val si = pi.signingInfo ?: return emptySet()
        return if (si.hasMultipleSigners()) emptySet() else huellas(si.signingCertificateHistory)
    }
    private fun huellas(l: Array<android.content.pm.Signature>?): Set<String> = l?.map { s ->
        java.security.MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { b -> "%02x".format(b) }
    }?.toSet() ?: emptySet()
    private fun abis(apk: File): Set<String>? = try {
        java.util.zip.ZipFile(apk).use { z -> UpdCerca.abisDe(z.entries().asSequence().map { it.name }) }
    } catch (e: Exception) { null }
}
