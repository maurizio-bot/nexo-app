package com.nexo.ble

import androidx.activity.result.ActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.google.android.gms.auth.api.identity.GetPhoneNumberHintIntentRequest
import com.google.android.gms.auth.api.identity.Identity

// F-165/F-166: lo que piden las pantallas (src/ui/busca_puerto.js) → BuscaHome. Apagado: contesta que este teléfono no puede y no hace nada más.
internal fun NexoBlePlugin.buscaGenteImpl(call: PluginCall) = if (BuscaHome.va && call.getString("que") == "elige" && call.getString("clase") == "numero") hojaNumero(call) else buscaPasa(call)
private fun NexoBlePlugin.buscaPasa(call: PluginCall) = BuscaHome.pide(appCtx ?: context, call.getString("que") ?: "", call.data) { call.resolve(JSObject(it.toString())) }

/** F-166: la hoja «elige tu número» de Google, sin permisos. PORQUÉ del fallo solo el tipo: su texto podría traer el número. */
private fun NexoBlePlugin.hojaNumero(call: PluginCall) {
    BuscaHome.hoja.set(null)
    val no = { e: Throwable -> android.util.Log.w("NEXO_NET", "búsquedas, hoja del número: ${e.javaClass.simpleName}"); call.resolve(JSObject().put("ok", false)) }
    try {
        Identity.getSignInClient(activity).getPhoneNumberHintIntent(GetPhoneNumberHintIntentRequest.builder().build())
            // Capacitor solo lanza Intents: este es el sobre de androidx, que su lanzador entiende (igual que MedidaBuscarHome.kt)
            .addOnSuccessListener { p -> try { startActivityForResult(call, ActivityResultContracts.StartIntentSenderForResult().createIntent(context, IntentSenderRequest.Builder(p.intentSender).build()), "numeroElegido") } catch (e: Exception) { no(e) } }
            .addOnFailureListener { e -> no(e) }
    } catch (e: Throwable) { no(e) }
}
/** Cerrada sin escoger, o lo escogido no es un número: ok:false, y lo de antes se queda. */
internal fun NexoBlePlugin.numeroElegidoImpl(call: PluginCall?, result: ActivityResult) {
    if (call == null) return // Android cerró la app con la hoja abierta: la tarjeta sigue ahí
    val n = try { if (result.resultCode == android.app.Activity.RESULT_OK) BuscaNumero.crudo(Identity.getSignInClient(activity).getPhoneNumberFromIntent(result.data)) else null } catch (e: Throwable) { null }
    if (n == null) { call.resolve(JSObject().put("ok", false)); return }
    BuscaHome.hoja.set(n); buscaPasa(call)
}

/** Hay a quién enseñar: la pantalla vuelve a pedir la lista. */
internal fun NexoBlePlugin.buscaGenteAvisa() { mainHandler.post { try { notifyListeners("buscaGente", JSObject()) } catch (e: Exception) { android.util.Log.w("NEXO_NET", "búsquedas: ${e.javaClass.simpleName}") } } }
