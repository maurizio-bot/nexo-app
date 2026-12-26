package com.nexo.ble

import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// F-165/F-166: lo que piden las pantallas (src/ui/busca_puerto.js) → BuscaHome. Apagado: contesta que este teléfono no puede y no hace nada más.
internal fun NexoBlePlugin.buscaGenteImpl(call: PluginCall) = BuscaHome.pide(appCtx ?: context, call.getString("que") ?: "", call.data) { call.resolve(JSObject(it.toString())) }

/** Hay a quién enseñar: la pantalla vuelve a pedir la lista. */
internal fun NexoBlePlugin.buscaGenteAvisa() { mainHandler.post { try { notifyListeners("buscaGente", JSObject()) } catch (e: Exception) { android.util.Log.w("NEXO_NET", "búsquedas: ${e.javaClass.simpleName}") } } }
