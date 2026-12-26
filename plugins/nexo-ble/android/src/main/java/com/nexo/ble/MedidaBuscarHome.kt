package com.nexo.ble

import android.os.Build
import android.telephony.TelephonyManager
import androidx.activity.result.ActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.google.android.gms.auth.api.identity.GetPhoneNumberHintIntentRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException

// F-165/F-166, medida temporal: medirBusca({que:'chip'}) → {vale, motivo, ms, tel}; medirBusca({que:'numero'}) → {hoja, prefijo, sims, motivo}.
// Solo cuando la persona toca el botón. Nada se guarda ni va al registro; el número no pasa de MedidaBuscar.numero. Sin permisos.

internal fun NexoBlePlugin.medirBuscaImpl(call: PluginCall) {
    if (call.getString("que") == "numero") { medirNumero(call); return }
    val ctx = context.applicationContext
    val va = GwPruebaHome.aparte {
        val t0 = android.os.SystemClock.elapsedRealtime()
        val por = try { GwPruebaHome.propia(ctx) } catch (e: Throwable) { "el teléfono no lo da: ${GwPruebaHome.motivo(e)}" }
        call.resolve(JSObject().put("vale", por.isEmpty()).put("motivo", por).put("ms", android.os.SystemClock.elapsedRealtime() - t0).put("tel", "${Build.MODEL} · Android ${Build.VERSION.RELEASE}"))
    }
    if (!va) call.reject("ocupado")
}

/** Cuántas SIM listas hay (sin permiso), para comparar con lo que enseña la hoja. */
private fun NexoBlePlugin.sims(): Int = try {
    val tm = context.getSystemService(TelephonyManager::class.java)
    val n = if (Build.VERSION.SDK_INT >= 30) tm.activeModemCount else @Suppress("DEPRECATION") tm.phoneCount
    if (Build.VERSION.SDK_INT >= 26) (0 until n).count { tm.getSimState(it) == TelephonyManager.SIM_STATE_READY } else if (tm.simState == TelephonyManager.SIM_STATE_READY) 1 else 0
} catch (e: Exception) { 0 }

private fun NexoBlePlugin.dice(call: PluginCall, hoja: String, prefijo: Boolean = false, motivo: String = "") =
    call.resolve(JSObject().put("hoja", hoja).put("prefijo", prefijo).put("sims", sims()).put("motivo", motivo))

private fun fallo(e: Throwable) = MedidaBuscar.motivo(e.javaClass.simpleName, (e as? ApiException)?.statusCode ?: 0)

private fun NexoBlePlugin.medirNumero(call: PluginCall) {
    try {
        Identity.getSignInClient(activity).getPhoneNumberHintIntent(GetPhoneNumberHintIntentRequest.builder().build())
            .addOnSuccessListener { p ->
                // La hoja se abre con un IntentSender y Capacitor solo lanza Intents: este es el sobre de androidx, que su lanzador entiende
                try { startActivityForResult(call, ActivityResultContracts.StartIntentSenderForResult().createIntent(context, IntentSenderRequest.Builder(p.intentSender).build()), "numeroMedido") }
                catch (e: Exception) { dice(call, "error", motivo = fallo(e)) }
            }
            // 16 = CANCELED: no enseñó ninguno. No está escrito que siempre sea por no tenerlos: va también el código
            .addOnFailureListener { e -> if ((e as? ApiException)?.statusCode == 16) dice(call, "ninguno", motivo = fallo(e)) else dice(call, "error", motivo = fallo(e)) }
    } catch (e: Throwable) { dice(call, "error", motivo = fallo(e)) }
}

internal fun NexoBlePlugin.numeroMedidoImpl(call: PluginCall?, result: ActivityResult) {
    if (call == null) return
    if (result.data?.action == ActivityResultContracts.StartIntentSenderForResult.ACTION_INTENT_SENDER_REQUEST) { dice(call, "error", motivo = "no se abrió"); return }
    if (result.resultCode != android.app.Activity.RESULT_OK) { dice(call, "cerrada"); return }
    try { val (hoja, pais) = MedidaBuscar.numero(Identity.getSignInClient(activity).getPhoneNumberFromIntent(result.data)); dice(call, hoja, pais) }
    catch (e: Throwable) { dice(call, "error", motivo = fallo(e)) }
}
