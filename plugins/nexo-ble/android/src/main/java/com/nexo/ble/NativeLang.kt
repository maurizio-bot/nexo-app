package com.nexo.ble

import android.content.Context
import android.os.LocaleList
import java.util.Locale

/**
 * 3122 — El idioma de la app para los avisos del teléfono. La app lo manda al arrancar y al cambiarlo (setAppLang) y se guarda;
 * con la app cerrada (aviso de FCM, servicio) se lee de aquí. Sin guardar: el primero de los idiomas del teléfono que tengamos; si ninguno, inglés (dueño 06-12).
 */
object NativeLang {
    private const val PREFS = "nexo_native_lang"
    @Volatile private var cached: String? = null

    @JvmStatic
    fun get(ctx: Context?): String {
        cached?.let { return it }
        val saved = try { ctx?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.getString("lang", null) } catch (e: Throwable) { null }
        val l = if (saved != null) NativeText.norm(saved) else NativeText.fromDevice(deviceLangs())
        if (saved != null) cached = l
        return l
    }

    private fun deviceLangs(): List<String?> = try {
        val ll = LocaleList.getDefault()
        (0 until ll.size()).map { ll[it]?.language } + Locale.getDefault().language
    } catch (e: Throwable) { listOf(Locale.getDefault().language) }

    @JvmStatic
    fun set(ctx: Context?, lang: String?) {
        val l = NativeText.norm(lang)
        cached = l
        try { ctx?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.edit()?.putString("lang", l)?.apply() } catch (e: Throwable) {}
    }

    /** Atajo: el texto [key] en el idioma de la app. */
    @JvmStatic
    fun t(ctx: Context?, key: String, vararg args: Pair<String, Any?>): String = NativeText.t(get(ctx), key, *args)
}
