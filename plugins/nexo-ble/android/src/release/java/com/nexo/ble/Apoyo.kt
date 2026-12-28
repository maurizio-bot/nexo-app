package com.nexo.ble

import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.ConsumeParams
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// D-20 (dueño 26-12): «Apoya a Nexbeat», SOLO en la versión de tienda. Los montos son productos de una vez de la consola de Google; el precio es el que
// da Google. Lo pagado se CONSUME (eso lo confirma ante Google, que si no lo devuelve a los 3 días, y deja repetir). No da nada a cambio, así que no
// hay nada que proteger con un servidor. No se registra ni se guarda ningún dato de la compra: ni el recibo ni el monto.
private val APOYOS = listOf("apoyo_1", "apoyo_2", "apoyo_3")
@Volatile private var cliente: BillingClient? = null
@Volatile private var productos: Map<String, ProductDetails> = emptyMap()
@Volatile private var pagando: PluginCall? = null

private fun estado(code: Int): String = when (code) {
    BillingResponseCode.OK -> "ok"
    BillingResponseCode.USER_CANCELED -> "cancelado"
    BillingResponseCode.NETWORK_ERROR, BillingResponseCode.SERVICE_UNAVAILABLE, BillingResponseCode.SERVICE_DISCONNECTED -> "red"
    BillingResponseCode.BILLING_UNAVAILABLE, BillingResponseCode.FEATURE_NOT_SUPPORTED -> "sin_tienda"
    else -> "error"
}
private fun PluginCall.di(e: String) = resolve(JSObject().put("estado", e))
@Synchronized private fun toma(): PluginCall? { val c = pagando; pagando = null; return c }
@Synchronized private fun pon(c: PluginCall): Boolean { if (pagando != null) return false; pagando = c; return true }

/** Solo para el diagnóstico: el código de Google, sin nada de la compra. */
private fun NexoBlePlugin.nota(que: String, r: BillingResult) { if (r.responseCode != BillingResponseCode.OK) remLog("INFO", "APOYO", "$que: código ${r.responseCode}") }

private fun NexoBlePlugin.conCliente(mal: (String) -> Unit, bien: (BillingClient) -> Unit) {
    val ya = cliente
    if (ya != null && ya.isReady) { bien(ya); return }
    val c = BillingClient.newBuilder(context.applicationContext)
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .setListener { r, compras -> compro(r, compras) }
        .build()
    var dicho = false // la conexión puede avisar más de una vez
    c.startConnection(object : BillingClientStateListener {
        override fun onBillingSetupFinished(r: BillingResult) {
            if (dicho) return
            dicho = true; nota("conectar", r)
            if (r.responseCode == BillingResponseCode.OK) { cliente = c; bien(c) } else { c.endConnection(); mal(estado(r.responseCode)) }
        }
        override fun onBillingServiceDisconnected() { if (!dicho) { dicho = true; mal("red") } }
    })
}

/** Google dice cómo acabó la compra. */
private fun NexoBlePlugin.compro(r: BillingResult, compras: List<Purchase>?) {
    nota("comprar", r)
    if (r.responseCode != BillingResponseCode.OK) { toma()?.di(estado(r.responseCode)); return }
    val c = cliente
    val pagadas = compras.orEmpty().filter { it.purchaseState == Purchase.PurchaseState.PURCHASED }
    if (c == null || pagadas.isEmpty()) { toma()?.di(if (compras.isNullOrEmpty()) "error" else "pendiente"); return }
    consume(c, pagadas) { todas -> toma()?.di(if (todas) "hecho" else "pagado") } // «pagado»: falta confirmarlo; se repite al abrir la app
}

private fun NexoBlePlugin.consume(c: BillingClient, l: List<Purchase>, fin: (Boolean) -> Unit) {
    val faltan = java.util.concurrent.atomic.AtomicInteger(l.size); val mal = java.util.concurrent.atomic.AtomicBoolean(false)
    l.forEach { p ->
        c.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(p.purchaseToken).build()) { r, _ ->
            nota("confirmar", r)
            if (r.responseCode != BillingResponseCode.OK && r.responseCode != BillingResponseCode.ITEM_NOT_OWNED) mal.set(true)
            if (faltan.decrementAndGet() == 0) fin(!mal.get())
        }
    }
}

/** Lo ya pagado y sin confirmar. fin: «nada», «hecho», «pendiente» o el fallo. */
private fun NexoBlePlugin.recoge(c: BillingClient, fin: (String) -> Unit) {
    c.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build()) { r, l ->
        val pagadas = l.filter { it.purchaseState == Purchase.PurchaseState.PURCHASED }
        when {
            r.responseCode != BillingResponseCode.OK -> { nota("recoger", r); fin(estado(r.responseCode)) }
            l.isEmpty() -> fin("nada")
            pagadas.isEmpty() -> fin("pendiente")
            else -> consume(c, pagadas) { todas -> fin(if (!todas) "error" else if (pagadas.size < l.size) "pendiente" else "hecho") }
        }
    }
}

internal fun NexoBlePlugin.apoyoImpl(call: PluginCall) {
    when (call.getString("que")) {
        "precios" -> conCliente({ call.di(it) }) { c ->
            recoge(c) { precios(c, call) } // antes, lo que quedara a medias: si no, Google no deja repetir ese monto
        }
        "recoge" -> conCliente({ call.di(it) }) { c -> recoge(c) { call.di(it) } }
        "paga" -> {
            val d = productos[call.getString("id") ?: ""]
            val act = activity
            if (d == null || act == null) { call.di("error"); return }
            conCliente({ call.di(it) }) { c ->
                if (!pon(call)) { call.di("error"); return@conCliente }
                val p = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d)
                d.oneTimePurchaseOfferDetailsList?.firstOrNull()?.offerToken?.let { p.setOfferToken(it) }
                act.runOnUiThread {
                    val r = try { c.launchBillingFlow(act, BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(p.build())).build()) } catch (e: Exception) { null }
                    if (r == null || r.responseCode != BillingResponseCode.OK) { r?.let { nota("abrir", it) }; toma()?.di(if (r == null) "error" else estado(r.responseCode)) }
                }
            }
        }
        else -> call.di("error")
    }
}

private fun NexoBlePlugin.precios(c: BillingClient, call: PluginCall) {
    val pide = APOYOS.map { QueryProductDetailsParams.Product.newBuilder().setProductId(it).setProductType(BillingClient.ProductType.INAPP).build() }
    c.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(pide).build()) { r, q ->
        nota("precios", r)
        if (r.responseCode != BillingResponseCode.OK) { call.di(estado(r.responseCode)); return@queryProductDetailsAsync }
        val l = q.productDetailsList
        productos = l.associateBy { it.productId }
        val montos = JSArray()
        l.forEach { d -> d.oneTimePurchaseOfferDetailsList?.firstOrNull()?.let { o -> montos.put(JSObject().put("id", d.productId).put("precio", o.formattedPrice).put("micros", o.priceAmountMicros)) } }
        call.resolve(JSObject().put("estado", "ok").put("montos", montos))
    }
}
