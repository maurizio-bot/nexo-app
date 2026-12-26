package com.nexo.ble

import android.content.Context
import android.provider.Settings
import android.util.Log

// F-192: la marca (GwMarca) con lo del teléfono: ANDROID_ID, propio de esta app en este teléfono, y el día de la cuenta. Ni se guarda ni se registra.
internal object GwMarcaHome {
    @android.annotation.SuppressLint("HardwareIds")
    private fun semilla(ctx: Context) = GwMarca.semilla(Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ANDROID_ID) ?: "")
    private fun <T> con(no: T, f: () -> T): T = try { f() } catch (e: Exception) { Log.w("NEXO_NET", "marca: ${e.javaClass.simpleName}"); no }

    fun pregunta(ctx: Context, enlace: String): String? = con(null) { if (semilla(ctx) == null) null else GwMarca.saludos.pregunta(enlace) }
    fun ofrece(ctx: Context, enlace: String, e: String): GwMarca.Oferta? = con(null) { GwMarca.saludos.ofrece(semilla(ctx), enlace, e, GwRecipHome.hoy(ctx)) }
    fun responde(ctx: Context, enlace: String, e: String, t: String): GwMarca.Respuesta? = con(null) { GwMarca.saludos.responde(semilla(ctx), enlace, e, t, GwRecipHome.hoy(ctx), GwRecipHome.vecino(ctx)) }
    fun recibe(ctx: Context, enlace: String, d: String): Boolean = con(false) { GwMarca.saludos.recibe(enlace, d, GwRecipHome.hoy(ctx)) }
    fun de(ctx: Context, enlace: String): String? = con(null) { GwMarca.saludos.marca(enlace, GwRecipHome.hoy(ctx)) }
    fun olvida(enlace: String) = GwMarca.saludos.olvida(enlace)
}
