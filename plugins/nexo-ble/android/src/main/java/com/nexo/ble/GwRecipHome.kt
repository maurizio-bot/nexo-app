package com.nexo.ble

import android.content.Context
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall

// F-150: la cuenta del internet recíproco con lo del teléfono: dónde se guarda, el día y quién tiene la culpa de no prestar (GwCulpaHome).
internal object GwRecipHome {
    private const val PREFS = "nexo_gw_recip" // se borra con la cuenta (AccountMove.WIPE_PREFS)
    private const val KEY = "r"
    private const val DATOS = "v" // último día en que le funcionaron los datos móviles
    private const val RELE = "a" // cuándo le abrieron los relés por datos y por Wi-Fi
    private const val GENTE = "g" // lo que subió hoy cada persona por mi internet

    fun caja(ctx: Context): GwRecipCaja {
        val p = (ctx.applicationContext ?: ctx).getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return GwRecipCaja({ p.getString(KEY, "") ?: "" }, { p.edit().putString(KEY, it).apply() },
            { GwRecip.dia(System.currentTimeMillis(), java.util.TimeZone.getDefault()) },
            { p.getString(GENTE, "") ?: "" }, { p.edit().putString(GENTE, it).apply() },
            { p.getInt(DATOS, 0) }, { p.edit().putInt(DATOS, it).apply() },
            { p.getString(RELE, "") ?: "" }, { p.edit().putString(RELE, it).apply() })
    }

}

// La app: {op, id, bytes} → {recortado, queda, semanas, aviso}. Sin op, solo lo lee.
// Los vecinos (GwVecinos): {op:'red', id, abre} → red = lo que le digo a ese contacto, cifrado, o nada; {op:'oye', id, enlace, red}; {op:'rele'}
internal fun NexoBlePlugin.gwRecipImpl(call: PluginCall) {
    try {
        val ctx = appCtx ?: context
        val c = GwRecipHome.caja(ctx)
        var sube = -1; var red: String? = null
        when (call.getString("op") ?: "") {
            "sube" -> sube = c.sube((call.getString("id") ?: "").take(12), call.getInt("bytes") ?: 0)
            "falla" -> if (GwCulpaHome.cuenta(ctx, c)) c.falla()
            "presto" -> c.presto()
            "red" -> red = GwCulpaHome.dice(ctx, nexoAdvertisingId ?: "", call.getString("id") ?: "", call.getBoolean("abre", false) == true)
            "oye" -> GwCulpaHome.oye(nexoAdvertisingId ?: "", call.getString("id") ?: "", call.getString("enlace") ?: "", call.getString("red") ?: "")
            "rele" -> GwCulpaHome.rele(ctx)
            "pidio" -> c.pidio()
            "abre" -> c.abre()
            "gasta" -> c.gasta(call.getString("id") ?: "", call.getInt("bytes") ?: 0)
            "visto" -> c.visto()
            "" -> { }
            else -> { call.reject("operación desconocida"); return }
        }
        call.resolve(JSObject(c.foto().also { if (sube >= 0) it.put("sube", sube); red?.let { x -> it.put("red", x) } }.toString()))
    } catch (e: Throwable) { call.reject("gwRecip: ${e.message}") }
}
