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
    private const val HORA = "h" // GwHora
    private const val CUENTA = "f" // la cuenta de archivos (GwCuenta)
    private const val TOPES = "t" // lo prestado esta hora y hoy (GwTopes)
    private const val PRUEBA = "c" // quién probó tener la app oficial (GwPrueba)
    private const val LLAVE = "k" // última llave de prueba
    private const val PROPIO = "p" // si este teléfono podría dar el comprobante
    private const val MARCA = "m" // arranque y versión en que se dejó la señal del cierre a la fuerza (solo Android 8 a 10)

    private fun prefs(ctx: Context) = (ctx.applicationContext ?: ctx).getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun arranque(ctx: Context) = android.provider.Settings.Global.getInt(ctx.contentResolver, android.provider.Settings.Global.BOOT_COUNT, -1)

    private val relojLock = Any()
    @Volatile private var redAt = 0L
    /** La hora que no se mueve cambiando la fecha (GwHora). Se guarda si cambió algo o cada 10 min. */
    private fun <T> hora(ctx: Context, f: (GwHora, Long, Long, Int) -> T): T = synchronized(relojLock) {
        val p = prefs(ctx); val h = GwHora(p.getString(HORA, "")); val antes = h.marca(); val u = h.sabida()
        val tel = System.currentTimeMillis(); val el = android.os.SystemClock.elapsedRealtime(); val boot = arranque(ctx)
        // Android 13+: la hora que el sistema sacó de la red, que la persona no puede cambiar
        if (android.os.Build.VERSION.SDK_INT >= 33 && (redAt == 0L || el - redAt > GwHora.APUNTA_MS)) {
            redAt = el
            try { h.comprobada(android.os.SystemClock.currentNetworkTimeClock().millis(), tel, el, boot) } catch (_: java.time.DateTimeException) { }
        }
        val out = f(h, tel, el, boot)
        if (h.marca() != antes || h.sabida() - u > GwHora.APUNTA_MS) p.edit().putString(HORA, h.texto()).apply()
        out
    }
    fun hoy(ctx: Context): Int = hora(ctx) { h, tel, el, boot -> h.dia(tel, el, boot, java.util.TimeZone.getDefault()) }
    /** F-192: el día de al lado si la medianoche está a menos de media hora; si no, hoy. */
    fun vecino(ctx: Context): Int { val n = ahora(ctx); val tz = java.util.TimeZone.getDefault(); val d = GwRecip.dia(n, tz); return listOf(-1, 1).map { GwRecip.dia(n + it * 30 * 60_000L, tz) }.firstOrNull { it != d } ?: hoy(ctx) }
    fun ahora(ctx: Context): Long = hora(ctx) { h, tel, el, boot -> h.ahora(tel, el, boot) }
    /** La llave de prueba (GwPruebaHome.prepara): ¿pasó este rato? Y se apunta. */
    fun toca(ctx: Context, ms: Long): Boolean = synchronized(relojLock) {
        val p = prefs(ctx); val t = System.currentTimeMillis(); (t - p.getLong(LLAVE, 0L) !in 0 until ms).also { if (it) p.edit().putLong(LLAVE, t).apply() }
    }
    fun propio(ctx: Context, t: String) = prefs(ctx).edit().putString(PROPIO, t).apply()
    fun propio(ctx: Context): String = prefs(ctx).getString(PROPIO, "") ?: ""
    /** La cabecera Date de un relé. */
    fun horaRele(ctx: Context, ms: Long) { try { hora(ctx) { h, tel, el, boot -> h.comprobada(ms, tel, el, boot) } } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "hora del relé: ${e.javaClass.simpleName}") } }
    /** Me la dijo quien me presta internet. */
    fun horaDicha(ctx: Context, ms: Long) = hora(ctx) { h, tel, el, boot -> h.dicha(ms, tel, el, boot) }
    /** Con la app cerrada: que la última hora sabida no se quede atrás. */
    fun apunta(ctx: Context) { try { hoy(ctx) } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "hora: ${e.javaClass.simpleName}") } }

    /** F-184: lo prestado esta hora y hoy, de la app y del puente sin ella. */
    fun topes(ctx: Context): GwTopes { val p = prefs(ctx); return GwTopes({ p.getString(TOPES, "") ?: "" }, { p.edit().putString(TOPES, it).apply() }) }

    fun caja(ctx: Context): GwRecipCaja {
        val p = prefs(ctx)
        return GwRecipCaja({ p.getString(KEY, "") ?: "" }, { p.edit().putString(KEY, it).apply() },
            { hoy(ctx) },
            { p.getString(GENTE, "") ?: "" }, { p.edit().putString(GENTE, it).apply() },
            { p.getInt(DATOS, 0) }, { p.edit().putInt(DATOS, it).apply() },
            { p.getString(RELE, "") ?: "" }, { p.edit().putString(RELE, it).apply() },
            { p.getString(PRUEBA, "") ?: "" }, { p.edit().putString(PRUEBA, it).apply() },
            segura = { hora(ctx) { h, _, _, _ -> h.segura() } },
            leeCuenta = { p.getString(CUENTA, "") ?: "" }, guardaCuenta = { p.edit().putString(CUENTA, it).apply() },
            mes = { hora(ctx) { h, tel, el, boot -> java.util.Calendar.getInstance().apply { timeInMillis = h.ahora(tel, el, boot) }.let { Pair(it.get(java.util.Calendar.YEAR) * 12 + it.get(java.util.Calendar.MONTH) + 1, h.dichaPorOtro()) } } })
    }

    private fun aLaVista() = NexoBlePlugin.live?.let { !it.appInBackground && !it.closedMode } == true
    /** El Bluetooth se encendió o se apagó. Con poca batería, apagarlo no cuenta. */
    fun bt(ctx: Context, encendido: Boolean) { try { caja(ctx).bt(encendido, !relayPowerOk(ctx), aLaVista()) } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "Bluetooth en la cuenta: ${e.javaClass.simpleName}") } }

    private val mirado = java.util.concurrent.atomic.AtomicBoolean(false)
    /**
     * Una vez por proceso, al arrancar: cómo está el Bluetooth y cómo acabó el proceso anterior. Solo se mira el último cierre: uno de antes
     * pudo ser anterior a lo que pidió. Quitarla de Recientes no es cerrarla a la fuerza.
     */
    fun arranca(ctx: Context) {
        if (!mirado.compareAndSet(false, true)) return
        val app = ctx.applicationContext ?: ctx
        WsClient.alDarHora = { horaRele(app, it) }
        try {
            // Antes de avanzar la hora: el último día que contó el proceso anterior. Con la fecha del teléfono movida no se puede creer la del cierre
            val (ultimo, movida) = hora(ctx) { h, tel, el, boot -> val d = h.ultimoDia(); Pair(d, kotlin.math.abs(tel - h.ahora(tel, el, boot)) > 3_600_000L) }
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                val e = (ctx.getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager).getHistoricalProcessExitReasons(ctx.packageName, 0, 1).firstOrNull()
                val sinPermiso = android.os.Build.VERSION.SDK_INT >= 31 && ctx.checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT) != android.content.pm.PackageManager.PERMISSION_GRANTED
                if (e != null && ExitReasons.aPosta(e.reason, e.description, sinPermiso)) caja(ctx).cierre(if (movida) ultimo else GwRecip.dia(e.timestamp, java.util.TimeZone.getDefault()))
            } else if (cerradaSinMotivo(ctx)) caja(ctx).cierre(ultimo)
            (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? android.bluetooth.BluetoothManager)?.adapter?.let { bt(ctx, it.isEnabled) }
        } catch (e: Throwable) { android.util.Log.w("NEXO_NET", "cierre anterior: ${e.javaClass.simpleName}") }
    }

    /**
     * Android 8 a 10 no dicen por qué acabó el proceso. Cerrarla a la fuerza borra las alarmas de la app y nada más lo hace (que la cierre el
     * sistema, no): se deja una a diez años que nadie recibe y, si falta sin haber reiniciado ni actualizado, la cerraron a la fuerza.
     */
    private fun cerradaSinMotivo(ctx: Context): Boolean {
        val i = android.content.Intent("com.nexo.ble.F150_MARCA").setPackage(ctx.packageName)
        fun pi(f: Int) = android.app.PendingIntent.getBroadcast(ctx, 0, i, f or android.app.PendingIntent.FLAG_IMMUTABLE)
        val ahora = "${arranque(ctx)},${ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime}"
        val p = prefs(ctx); val falta = pi(android.app.PendingIntent.FLAG_NO_CREATE) == null
        val cerrada = falta && p.getString(MARCA, "") == ahora
        if (falta) (ctx.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager).set(android.app.AlarmManager.RTC, System.currentTimeMillis() + 315_360_000_000L, pi(android.app.PendingIntent.FLAG_UPDATE_CURRENT))
        p.edit().putString(MARCA, ahora).apply()
        return cerrada
    }
}

// La app: {op, id, bytes} → {recortado (o cuenta nueva), nueva, queda, semanas, aviso}. Sin op, solo lo lee.
// El comprobante (GwPrueba): sube → comprobado y, si toca pedirlo, ct; {op:'comprobante', id, d} → cp; {op:'comprueba', id, d} → comprobado
// Los vecinos (GwVecinos): {op:'red', id, abre} → red = lo que le digo a ese contacto, cifrado, o nada; {op:'oye', id, enlace, red}; {op:'rele'}; {op:'hora', ms} = la de quien me presta
internal fun NexoBlePlugin.gwRecipImpl(call: PluginCall) {
    try {
        val ctx = appCtx ?: context
        val c = GwRecipHome.caja(ctx)
        val yo = nexoAdvertisingId ?: ""; val de = (call.getString("id") ?: "").lowercase().let { it.take(if (it.startsWith("m|")) 34 else 12) }; val d = call.getString("d") ?: ""
        val mas = JSObject(); val archivo = (call.getString("id") ?: "").take(64); val tam = call.data.optLong("bytes")
        fun fin() = call.resolve(JSObject(c.foto(yo.lowercase().take(12)).toString()).also { it.put("propio", GwRecipHome.propio(ctx)); it.put("cuenta", JSObject(c.cuenta().toString())); mas.keys().forEach { k -> it.put(k, mas.get(k)) } })
        val enlace = call.getString("enlace") ?: ""
        when (call.getString("op") ?: "") {
            // F-192 (GwMarca). Quien pide: marcaPide → e; marcaResponde {e, d} → quien, d. Quien presta: marcaOfrece {e} → e, t; marcaOye {d} y marcaDe → marca
            "marcaPide" -> { call.resolve(JSObject().also { o -> GwMarcaHome.pregunta(ctx, enlace)?.let { o.put("e", it) } }); return }
            "marcaOfrece" -> { call.resolve(JSObject().also { o -> GwMarcaHome.ofrece(ctx, enlace, call.getString("e") ?: "")?.let { o.put("e", it.e); o.put("t", it.t) } }); return }
            "marcaResponde" -> { call.resolve(JSObject().also { o -> GwMarcaHome.responde(ctx, enlace, call.getString("e") ?: "", d)?.let { o.put("quien", it.quien); o.put("d", it.d) } }); return }
            "marcaOye", "marcaDe" -> { if (d.isNotEmpty()) GwMarcaHome.recibe(ctx, enlace, d); call.resolve(JSObject().also { o -> GwMarcaHome.de(ctx, enlace)?.let { o.put("marca", it) } }); return }
            "sube" -> { val n = call.getInt("bytes") ?: 0; mas.put("sube", c.sube(de, n)).put("comprobado", c.comprobado(de)); if (call.getBoolean("suyo", false) == true) GwPruebaHome.pide(c, yo, de, call.getBoolean("archivo", false) == true)?.let { mas.put("ct", it) } }
            // Tardan: en su hilo
            "comprobante", "comprueba" -> {
                val pide = call.getString("op") == "comprobante"
                if (!pide && !GwPruebaHome.espero(de, d)) { mas.put("comprobado", c.comprobado(de)); fin(); return }
                val va = GwPruebaHome.aparte { try { if (pide) GwPruebaHome.contesta(yo, de, d)?.let { mas.put("cp", it) } else mas.put("comprobado", GwPruebaHome.comprueba(ctx, yo, de, d)); fin() } catch (e: Throwable) { call.reject("gwRecip: ${e.message}") } }
                if (!va) call.reject("ocupado")
                return
            }
            "falla" -> if (GwCulpaHome.cuenta(ctx, c)) c.falla()
            "presto" -> c.presto((call.getString("id") ?: "").take(12))
            "red" -> GwCulpaHome.dice(ctx, yo, de, call.getBoolean("abre", false) == true)?.let { mas.put("red", it) }
            "oye" -> GwCulpaHome.oye(nexoAdvertisingId ?: "", call.getString("id") ?: "", call.getString("enlace") ?: "", call.getString("red") ?: "")
            "rele" -> { GwCulpaHome.rele(ctx); GwPruebaHome.prepara(ctx) }
            "hora" -> GwRecipHome.horaDicha(ctx, call.data.optLong("ms"))
            "pidio" -> c.pidio()
            "abre" -> c.abre()
            "gasta" -> c.gasta(call.getString("id") ?: "", call.getInt("bytes") ?: 0)
            "nace" -> c.nace((call.getString("id") ?: "").lowercase().take(12))
            "visto" -> c.visto()
            // F-178, los archivos: ok = cabe. Lo de quien manda va por id de archivo; lo de quien presta, solo por bytes
            "cuenta" -> { }
            "archivoAbre" -> mas.put("ok", c.archivoAbre(archivo, tam))
            "archivoUsa" -> mas.put("pago", c.archivoUsa(archivo, tam))
            "archivoCierra" -> c.archivoCierra(archivo)
            "archivoQuedan" -> { val l = call.getArray("ids"); c.archivoQuedan((0 until (l?.length() ?: 0)).map { l.optString(it) }) }
            "archivoAviso" -> mas.put("ok", c.archivoAviso())
            "archivoPresta" -> c.presta(tam)
            "archivoDatos" -> mas.put("ok", c.datos(tam))
            "archivoBolsa" -> mas.put("ok", c.bolsa(tam))
            // F-184: {id, enlace (gw_link.js, _linkKey), bytes} → lo gastado por esa persona y por ese enlace [empezó la hora, esa hora, hoy] y el total de hoy
            "tope" -> {
                val t = System.currentTimeMillis(); val ks = listOf(de, "link|" + (call.getString("enlace") ?: "").lowercase().take(64)); val w = GwRecipHome.topes(ctx); val (usos, total) = w.gasta(ks, tam, t)
                val u = usos.map { org.json.JSONArray().put(it.h0).put(it.h).put(it.d) }
                mas.put("tope", org.json.JSONObject().put("de", u[0]).put("enlace", u[1]).put("t", total).put("dia", w.dia(t)))
            }
            "" -> { }
            else -> { call.reject("operación desconocida"); return }
        }
        fin()
    } catch (e: Throwable) { call.reject("gwRecip: ${e.message}") }
}
