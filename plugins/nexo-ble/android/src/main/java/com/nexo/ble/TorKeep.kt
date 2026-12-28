package com.nexo.ble

import android.content.Context
import android.content.Intent

/**
 * 3324 (cierres nativos del S24 23-11 18:24, 21:26 y 24-11 06:01, SIGABRT; el volcado de la 3142 lo dijo: hilo «tor», «FORTIFY:
 * pthread_mutex_lock called on a destroyed mutex» en tor_cond_wait). Tor (tor-android) NO se puede apagar dentro del proceso: al soltar la
 * última conexión con TorService, Android lo destruye, tor libera sus cerrojos y uno de sus hilos sigue esperando en uno → el proceso
 * entero cae. Pasaba sobre todo con la vista previa de enlaces (desde la 3125: suelta su Tor a los 5 min sin uso, con la app detrás) y al
 * apagar «Usar Tor». Ahora hay UNA sola conexión con TorService que dura lo que el proceso: nunca se suelta. Cuando nadie lo usa, Tor se
 * DUERME (señal DORMANT: sin circuitos ni tráfico, casi sin batería) y se despierta (ACTIVE) al volver a necesitarlo.
 */
object TorKeep {
    @Volatile var svc: org.torproject.jni.TorService? = null
        private set
    @Volatile private var conn: android.content.ServiceConnection? = null
    private val lock = Any()
    /** Arrancar y parar, de uno en uno y en orden, en todo el proceso: la actividad nueva espera a que acabe de soltar la vieja (misma dirección .onion). */
    val exec: java.util.concurrent.ExecutorService = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "nexo-tor").apply { isDaemon = true } }
    /** Sube al pedir que pare: el arranque que estaba a medias no se queda encendido. */
    val paradas = java.util.concurrent.atomic.AtomicInteger()
    @Volatile private var asleep = false

    /** El servicio de Tor (lo arranca y se queda enlazado para siempre). null si no llegó a conectar en 60 s. */
    fun bind(ctx: Context): org.torproject.jni.TorService? {
        svc?.let { return it }
        synchronized(lock) {
            svc?.let { return it }
            if (conn == null) {
                val latch = java.util.concurrent.CountDownLatch(1)
                val c = object : android.content.ServiceConnection {
                    override fun onServiceConnected(name: android.content.ComponentName?, binder: android.os.IBinder?) {
                        svc = (binder as? org.torproject.jni.TorService.LocalBinder)?.service; latch.countDown()
                    }
                    override fun onServiceDisconnected(name: android.content.ComponentName?) { svc = null; TorRoute.proxy = null }
                }
                conn = c
                val app = ctx.applicationContext ?: ctx
                android.os.Handler(android.os.Looper.getMainLooper()).post { app.bindService(Intent(app, org.torproject.jni.TorService::class.java), c, Context.BIND_AUTO_CREATE) }
                latch.await(60, java.util.concurrent.TimeUnit.SECONDS)
            } else {
                // ya se pidió (otra llamada lo está esperando, o Android lo reinicia): se espera a que aparezca
                val t0 = System.currentTimeMillis()
                while (svc == null && System.currentTimeMillis() - t0 < 60_000L) Thread.sleep(200)
            }
            return svc
        }
    }

    // F-239: lo que Tor bajó y mandó desde que arrancó, según él mismo (conectarse, mantenerse y lo de la app que va por él): no lo contaba nadie. Se
    // pregunta en su propio hilo y se da lo último que dijo: si no contesta, no espera nadie.
    @Volatile private var bytes: LongArray? = null
    private val preguntando = java.util.concurrent.atomic.AtomicBoolean()
    /** [mandados, bajados] o null si Tor no se ha usado. */
    fun trafico(): LongArray? {
        val s = svc ?: return bytes
        if (preguntando.compareAndSet(false, true)) Thread({
            try { val c = s.torControlConnection; bytes = longArrayOf(c.getInfo("traffic/written").trim().toLong(), c.getInfo("traffic/read").trim().toLong()) } catch (e: Throwable) { } finally { preguntando.set(false) }
        }, "nexo-tor-cuenta").apply { isDaemon = true }.start()
        return bytes
    }

    /** Despierta a Tor (si estaba dormido) antes de usarlo. */
    fun active() {
        val s = svc ?: return
        if (!asleep) return
        try { s.torControlConnection?.signal("ACTIVE"); asleep = false } catch (e: Exception) { }
    }

    /** Nadie lo usa: a dormir (nunca se apaga: apagarlo tumba el proceso). */
    fun dormant(): Boolean {
        val s = svc ?: return false
        if (asleep) return true
        return try { s.torControlConnection?.signal("DORMANT"); asleep = true; true } catch (e: Exception) { false }
    }
}
