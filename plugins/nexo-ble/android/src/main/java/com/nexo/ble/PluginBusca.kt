package com.nexo.ble

import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialException
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.google.android.gms.auth.api.identity.GetPhoneNumberHintIntentRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

// F-165/F-166: lo que piden las pantallas (src/ui/busca_puerto.js) → BuscaHome. Apagado: contesta que este teléfono no puede y no hace nada más.
internal fun NexoBlePlugin.buscaGenteImpl(call: PluginCall) {
    val que = call.getString("que"); val va = BuscaHome.va(appCtx ?: context)
    if (que == "prueba") { call.resolve(JSObject().put("ok", BuscaHome.prueba(appCtx ?: context, call.getInt("on") == 1))); return }
    if (va && que == "elige" && call.getString("clase").let { it == "numero" || it == "numero2" }) hojaNumero(call)
    else if (va && que == "elige" && call.getString("clase") == "correo") eligeCorreo(call)
    else if (va && que == "acepta") acepta(call)
    else buscaPasa(call)
}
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

/** F-165: la hoja «elige tu cuenta» de Google. [sale] siempre, una vez: el testigo, o null (la cerró, no hay cuenta o el teléfono no tiene servicios de Google). */
private fun NexoBlePlugin.hojaCorreo(nonce: String, sale: (String?) -> Unit) {
    val no = { e: Throwable -> android.util.Log.w("NEXO_NET", "búsquedas, hoja del correo: ${e.javaClass.simpleName}"); sale(null) }
    try {
        val pide = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(BuscaHome.AUD).setNonce(nonce).build()).build()
        CredentialManager.create(context).getCredentialAsync(activity, pide, null, { it.run() }, object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
            override fun onResult(result: GetCredentialResponse) {
                val j = try { result.credential.let { if (it.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) GoogleIdTokenCredential.createFrom(it.data).idToken else null } } catch (e: Throwable) { return no(e) }
                sale(j)
            }
            override fun onError(e: GetCredentialException) = no(e)
        })
    } catch (e: Throwable) { no(e) }
}
/** Al elegir, el testigo solo dice qué correo es y se tira: no se guarda ni sale. por:'dominio' = Google no responde por ese correo. */
private fun NexoBlePlugin.eligeCorreo(call: PluginCall) {
    BuscaHome.cuenta.set(null)
    val n = Base64.encodeToString(ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    hojaCorreo(n) { j ->
        val (c, por) = if (j == null) "" to "" else BuscaGoogle.mio(j, BuscaHome.AUD, n)
        if (c.isEmpty()) call.resolve(JSObject().put("ok", false).put("por", por)) else { BuscaHome.cuenta.set(c); buscaPasa(call) }
    }
}
/** Si me buscó por mi correo hace falta un testigo nuevo, atado a mi llave: se pide a Google con la persona delante y se vuelve a intentar una vez. */
private fun NexoBlePlugin.acepta(call: PluginCall) {
    val ctx = appCtx ?: context
    BuscaHome.pide(ctx, "acepta", call.data) { r ->
        val k = try { Base64.decode(call.getString("k") ?: "", Base64.DEFAULT) } catch (e: Exception) { ByteArray(0) }
        if (r.optString("falta") != "testigo" || k.isEmpty()) call.resolve(JSObject(r.toString()))
        else mainHandler.post { val n = BuscaGoogle.nonce(k); hojaCorreo(n) { j -> if (j == null) call.resolve(JSObject(r.toString())) else { BuscaHome.jwt.set(n to j); buscaPasa(call) } } }
    }
}

/** Hay a quién enseñar: la pantalla vuelve a pedir la lista. */
internal fun NexoBlePlugin.buscaGenteAvisa() { mainHandler.post { try { notifyListeners("buscaGente", JSObject()) } catch (e: Exception) { android.util.Log.w("NEXO_NET", "búsquedas: ${e.javaClass.simpleName}") } } }
