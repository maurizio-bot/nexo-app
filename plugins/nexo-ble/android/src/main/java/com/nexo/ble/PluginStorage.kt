package com.nexo.ble

import android.os.Build
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import java.io.File

// Archivos de la app, cifrado en reposo, huella y pantalla segura.
// 3118 (reestructuración 15-11): código movido TAL CUAL desde NexoBlePlugin.kt, sin cambiar lo que hace. Son extensiones
// de NexoBlePlugin (el mismo objeto y los mismos campos, que siguen en la clase); los @PluginMethod siguen declarados
// en la clase (Capacitor los busca allí) y solo llaman a su «…Impl» de aquí.

private fun NexoBlePlugin.ioFor(name: String) = if (name.startsWith("nexo_att_") || name.startsWith("nexo_relay_")) ioBig else ioSmall
private fun NexoBlePlugin.ioRun(name: String, op: String, call: PluginCall, block: () -> Unit) {
    ioFor(name).execute {
        val t0 = System.currentTimeMillis()
        try { block() } catch (e: Throwable) { call.reject("Error $op archivo: ${e.message}") }
        val ms = System.currentTimeMillis() - t0
        // Sin el nombre (puede llevar el NEXO ID de un contacto): solo el tipo
        if (ms > 300) remLog("WARN", "FILE_IO", "$op lento: ${ms} ms (${if (ioFor(name) === ioBig) "adjunto" else name.substringBefore("_nx").substringBefore(".")})")
    }
}

// Al arrancar (hilo de prioridad baja): lo que una build anterior cifró de vuelta a claro y migrate(). S5/I2 (diseño 15): lo que queda
// en claro se cuenta y se dice (antes el fallo se tragaba); P-27: se mide si el teléfono nunca tuvo clave antes de decidir negarle la
// escritura (en claro con la regla nueva sería ilegible: APROBACIONES 13-12 16:40).
internal fun NexoBlePlugin.atRestStartup(t0: Long) {
    val r = atRest().also { AtRestStore.NATIVE_PLAIN.forEach { f -> AtRestStore.ensurePlain(File(context.filesDir, f)) } }.migrate()
    val nunca = if (AtRestKey.everEnabled(context)) "" else " sin_clave_nunca"
    atRestMigration = if (atRestDataKey() != null) "${r.cifrados} archivo(s) cifrados ahora (${System.currentTimeMillis() - t0} ms); ${r.linea()}" else "sin clave$nunca"
    remLog(if (r.enClaro.isNotEmpty()) "WARN" else "INFO", "AT_REST", if (atRestDataKey() != null) "Cifrado en reposo activo; $atRestMigration" else "Cifrado en reposo NO disponible$nunca")
}

// S5/I2: un cifrado que no abre (manipulado, de otro archivo, llave desconocida) = «dañado»: se apunta (solo la categoría) y no se borra.
internal fun NexoBlePlugin.atRestDamaged(name: String) = remLog("WARN", "AT_REST", "Archivo cifrado que no abre (${AtRestStore.categoria(name)}): no se borra")

// I3 E1 (SOMBRA, sin cambiar la conducta): mide qué habría negado la lista blanca de nombres (NombresWeb) y lo anota en el registro nativo
// SIN el nombre (puede llevar un NEXO ID): solo el tipo. E2 niega cuando los diagnósticos de usuarios muestren 0.
// El total por tipo se guarda (un reinicio no lo pone a cero): almacenTotales() sale en el diagnóstico, también cuando es 0.
private fun NexoBlePlugin.almacenPrefs() = context.getSharedPreferences("nexo_almacen_sombra", android.content.Context.MODE_PRIVATE)
private fun NexoBlePlugin.almacenSuma(tipo: String) = synchronized(NombresWeb) {
    val p = almacenPrefs(); almacenDesde()
    p.edit().putString("n2", NombresWeb.suma(p.getString("n2", null), tipo)).apply()
}
private fun NexoBlePlugin.almacenDesde(): Long {
    val p = almacenPrefs(); val d = p.getLong("desde2", 0L) // SEG-A 1b: cuenta nueva con la tabla nueva (lo de antes no baja nunca y taparía el resultado)
    if (d > 0L) return d
    val now = System.currentTimeMillis(); p.edit().putLong("desde2", now).apply(); return now
}
internal fun NexoBlePlugin.almacenTotales(): String = synchronized(NombresWeb) { "desde=" + almacenDesde() + " " + NombresWeb.totales(almacenPrefs().getString("n2", null)) }
// Devuelve el tipo (null = pasa) para NombresWeb.negado; si no se pudo comprobar, «sin_comprobar»: con la etapa encendida tampoco pasa.
private fun NexoBlePlugin.almacenSombra(op: String, filename: String): String? {
    return try {
        val f = File(context.filesDir, filename)
        val tipo = NombresWeb.motivo(filename)
            ?: if (NombresWeb.esEnlace(f)) "enlace" else if (!NombresWeb.enDirectorio(f, context.filesDir)) "fuera_dir" else null
        if (tipo != null) { almacenSuma(tipo); remLog("WARN", "ALMACEN", "negado=$tipo op=$op clase=${NombresWeb.clase(filename)}") }
        tipo
    } catch (e: Throwable) { // apagada, la sombra nunca estorba; pero se cuenta: con un 0 falso se encendería y ese teléfono no guardaría nada
        try { almacenSuma("sin_comprobar"); remLog("WARN", "ALMACEN", "negado=sin_comprobar op=$op error=${e.javaClass.simpleName}") } catch (_: Throwable) { }
        "sin_comprobar"
    }
}

internal fun NexoBlePlugin.saveToFileImpl(call: PluginCall) {
    val filename = call.getString("filename") ?: run {
        call.reject("filename requerido")
        return
    }
    NombresWeb.negado(almacenSombra("guardar", filename))?.let { call.reject(it); return }
    if (moveFrozen) { call.resolve(JSObject().put("success", true).put("frozen", true)); return } // pasando la cuenta
    val content = call.getString("content") ?: run {
        call.reject("content requerido")
        return
    }
    val path = File(context.filesDir, filename).absolutePath
    ioRun(filename, "guardando", call) {
        atRest().write(filename, content) // cifrado en reposo (AtRestStore)
        call.resolve(JSObject().put("success", true).put("path", path))
    }
}

internal fun NexoBlePlugin.loadFromFileImpl(call: PluginCall) {
    val filename = call.getString("filename") ?: run {
        call.reject("filename requerido")
        return
    }
    NombresWeb.negado(almacenSombra("leer", filename))?.let { call.reject(it); return }
    val path = File(context.filesDir, filename).absolutePath
    ioRun(filename, "leyendo", call) {
        val content = atRest().read(filename)
        if (content == null) call.resolve(JSObject().put("exists", false).put("content", ""))
        else call.resolve(JSObject().put("exists", true).put("content", content).put("path", path))
    }
}

internal fun NexoBlePlugin.deleteFileImpl(call: PluginCall) {
    val filename = call.getString("filename") ?: run {
        call.reject("filename requerido")
        return
    }
    NombresWeb.negado(almacenSombra("borrar", filename))?.let { call.reject(it); return }
    if (moveFrozen) { call.resolve(JSObject().put("deleted", false).put("frozen", true)); return }
    ioRun(filename, "borrando", call) {
        call.resolve(JSObject().put("deleted", atRest().delete(filename)))
    }
}

internal fun NexoBlePlugin.atRestStatusImpl(call: PluginCall) {
    val act = atRestDataKey() != null // P7·S-4 a2: «perdida» para el aviso con elección al abrir la app
    call.resolve(JSObject().put("active", act).put("perdida", atRestPerdida).put("migration", atRestMigration).put("sync", AtRestStore.syncLinea()))
}

// P7·S-4 a2 (v1 validador, FOCO 0): con «DEK perdida» el usuario elige. Reintentar (w4): se vuelve a probar la clave ya, sin apartar ni
// borrar nada (AtRestKey sigue negando crear una DEK nueva mientras haya cifrado sin su clave).
internal fun NexoBlePlugin.atRestReintentarImpl(call: PluginCall) {
    synchronized(this) { atRestFailedAt = 0L }
    val ok = atRestDataKey() != null
    call.resolve(JSObject().put("ok", ok).put("perdida", atRestPerdida))
}
// Empezar de nuevo (w2: comprobado aquí, solo con «DEK perdida» y por elección explícita): lo viejo se aparta (ilegible, no se borra
// nunca solo) y se crea una DEK nueva; lo recibido mientras tanto lo guarda la app al volver (w3: 'nexo:atrest:back')
internal fun NexoBlePlugin.atRestEmpezarDeNuevoImpl(call: PluginCall) {
    synchronized(this) {
        if (!atRestPerdida) { call.reject("no hay DEK perdida"); return }
        val dest = try { AtRestKey.empezarDeNuevo(context, System.currentTimeMillis()) } catch (e: Throwable) { call.reject("no se pudo: ${e.message}"); return }
        atRestKey = null; atRestFailedAt = 0L; atRestPerdida = false
        remLog("WARN", "AT_REST", "DEK perdida: el usuario eligió empezar de nuevo; lo viejo quedó apartado en ${dest.name}")
    }
    val ok = atRestDataKey() != null
    call.resolve(JSObject().put("ok", ok))
}

// Ronda 2803 (pedido del dueño #103): «Face ID opcional». Por defecto exige biometría FUERTE (Clase 3) en API 30+,
// que en muchos teléfonos deja fuera el ROSTRO (es Clase 2/débil, se engaña con una foto) y solo ofrece la huella.
// Si el usuario activa el «desbloqueo rápido por rostro (menos seguro)», se permite BIOMETRIC_WEAK y entonces el
// rostro Clase 2 también desbloquea. Es solo una puerta de presencia (no cifra nada), así que el cambio es seguro;
// el aviso de «menos seguro» es honesto. En API <30 ya se usaba WEAK (STRONG+credential daba problemas ahí).
private fun NexoBlePlugin.biometricAuthenticators(allowWeak: Boolean): Int =
    if (allowWeak || Build.VERSION.SDK_INT < 30) BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
    else BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL

internal fun NexoBlePlugin.biometricStatusImpl(call: PluginCall) {
    val r = BiometricManager.from(context).canAuthenticate(biometricAuthenticators(call.getBoolean("allowWeak", false) == true))
    call.resolve(JSObject().put("available", r == BiometricManager.BIOMETRIC_SUCCESS).put("code", r))
}

// Huella / cara / PIN del teléfono. Resuelve { ok: true } o { ok: false, reason }
internal fun NexoBlePlugin.biometricAuthImpl(call: PluginCall) {
    val act = activity as? FragmentActivity ?: run { call.resolve(JSObject().put("ok", false).put("reason", "sin actividad")); return }
    val title = call.getString("title") ?: "Desbloquear Nexbeat"
    val subtitle = call.getString("subtitle") ?: ""
    val allowWeak = call.getBoolean("allowWeak", false) == true   // #103: desbloqueo rápido por rostro (opcional)
    act.runOnUiThread {
        try {
            val prompt = BiometricPrompt(act, ContextCompat.getMainExecutor(context), object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { call.resolve(JSObject().put("ok", true)) }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) { call.resolve(JSObject().put("ok", false).put("reason", errString.toString()).put("code", errorCode)) }
            })
            val info = BiometricPrompt.PromptInfo.Builder().setTitle(title).setSubtitle(subtitle).setAllowedAuthenticators(biometricAuthenticators(allowWeak)).build()
            prompt.authenticate(info)
        } catch (e: Exception) {
            call.resolve(JSObject().put("ok", false).put("reason", e.message ?: "error"))
        }
    }
}

// Bloquear capturas y grabación de pantalla (y ocultar NEXO en "recientes")
// Mientras se escribe un PIN o una contraseña, ninguna otra app dibuja encima (Android 12 y después); al salir del campo, todo como antes
internal fun NexoBlePlugin.hideOverlaysImpl(call: PluginCall) {
    val on = call.getBoolean("on", false) ?: false
    val act = activity
    if (act == null || android.os.Build.VERSION.SDK_INT < 31) { call.resolve(JSObject().put("on", false)); return }
    act.runOnUiThread { val r = try { act.window.setHideOverlayWindows(on); on } catch (e: Throwable) { false }; call.resolve(JSObject().put("on", r)) }
}
internal fun NexoBlePlugin.setSecureScreenImpl(call: PluginCall) {
    val on = call.getBoolean("on") ?: false
    val act = activity ?: run { call.reject("sin actividad"); return }
    act.runOnUiThread {
        if (on) act.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else act.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        call.resolve(JSObject().put("on", on))
    }
}

internal fun NexoBlePlugin.listFilesImpl(call: PluginCall) {
    try {
        val dir: File = activity.filesDir
        val fileArray: Array<File>? = dir.listFiles()
        val fileNames: List<String> = if (fileArray != null) {
            fileArray.map { file: File -> file.name }
        } else {
            emptyList<String>()
        }
        val arr = JSArray()
        for (name in fileNames) {
            arr.put(name)
        }
        val sizes = JSArray() // D-13: lo que ocupa cada uno, en el mismo orden
        fileArray?.forEach { sizes.put(it.length()) }
        call.resolve(JSObject().put("files", arr).put("sizes", sizes))
    } catch (e: Exception) {
        call.reject("Error listando archivos: ${e.message}")
    }
}

/** S4 r2 punto 1: la G del manifiesto del cifrado en reposo pasa al Keystore al ir a segundo plano (fuera del hilo principal). */
internal fun NexoBlePlugin.anclarReposo() { Thread({ try { atRest().anclar() } catch (e: Throwable) { } }, "nexo-ancla").start() }
