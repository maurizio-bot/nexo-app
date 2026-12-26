import android.content.Context
import android.location.Location
import android.location.LocationManager
import android.os.Handler
import android.os.SystemClock
import com.nexo.ble.ConciertoCore
import com.nexo.ble.ConciertoNative
import com.nexo.ble.MutedChats
import com.nexo.ble.OutboxBle
import org.json.JSONArray
import org.json.JSONObject
import java.util.Base64
import kotlin.test.*

/**
 * Modo concierto con la app fuera de la vista, por el camino entero: llega «te busco», se enciende el GPS, da una posición y el repaso la vuelve a
 * mandar (ConciertoNative.sendLoc) por el enlace Bluetooth. Lo que sale dice cuándo se TOMÓ la posición, no cuándo se mandó.
 */
class ConciertoNativeTest {
    private val g = "gr12345678"; private val a = "nxaaaaaaaa"; private val b = "nxbbbbbbbb"
    private val kA = ByteArray(32) { 1 }; private val kB = ByteArray(32) { 2 }
    private val salio = ArrayList<JSONObject>()

    private fun busca() { val u = System.currentTimeMillis() + 600_000L; ConciertoNative.onMark(a, "$g.$u." + ConciertoCore.mark(kA, g, a, b, u).substringAfterLast('.')); leido() }
    // Lo primero que llega espera a que otro hilo lea lo guardado (PrimeroLee, F-157): la prueba sigue cuando ese hilo acaba, no antes
    private fun leido() { Thread.getAllStackTraces().keys.filter { it.name == "nexo-primero-lee" }.forEach { it.join() } }
    private fun repaso() { val r = synchronized(Handler.luego) { Handler.luego.first { it.second == ConciertoCore.LOC_MS }.also { Handler.luego.remove(it) } }; r.first.run() }
    private fun gps(tomadaHace: Long) = LocationManager.unico.oye!!.onLocationChanged(Location("gps", 19.4326, -99.1332, 8f, 0L, (SystemClock.ahora - tomadaHace) * 1_000_000L))

    @BeforeTest fun monta() {
        MutedChats.set(emptyMap(), emptySet())
        val enlace = object : OutboxBle.Link {
            override fun ready(mac: String) = true
            override fun send(mac: String, json: String): Boolean {
                val o = JSONObject(json)
                if (o.optString("type") == "ccl") salio.add(JSONObject(ConciertoCore.openLoc(kA, g, b, a, o.getString("ccl").substringAfter('.'))!!))
                return true
            }
            override fun log(msg: String) {}
        }
        OutboxBle.current = OutboxBle({ b }, { null }, { null }, enlace).also { it.seed("aa", a) }
        val hasta = System.currentTimeMillis() + 3_600_000L
        fun k(x: ByteArray) = Base64.getEncoder().encodeToString(x)
        ConciertoNative.setModes(Context(), JSONObject().put("me", b).put("modes", JSONArray().put(JSONObject().put("g", g).put("u", hasta).put("k", k(kB))
            .put("mem", JSONArray().put(JSONObject().put("nx", a).put("u", hasta).put("k", k(kA)))))).toString()); leido()
        salio.clear()
    }
    @AfterTest fun quita() { ConciertoNative.setModes(Context(), "{}"); OutboxBle.current = null; OutboxBle.ccHook = null; com.nexo.ble.NetBg.ccHook = null; MutedChats.clear() }

    @Test fun laPosicionRepetidaDiceCuandoSeTomo() {
        busca(); gps(0L)
        assertEquals(1, salio.size, "la primera sale ya")
        SystemClock.ahora += 60_000L // quieto: el GPS no da otra
        busca() // (así la siguiente no espera los 15 s de reloj de verdad)
        val antes = System.currentTimeMillis(); repaso(); val despues = System.currentTimeMillis()
        assertEquals(2, salio.size, "sigue mandando señal aunque no haya otra posición")
        assertTrue(salio[1].getLong("ts") in (antes - 60_000L)..(despues - 60_000L), "la hora es la de cuando se tomó, no la de ahora: ${salio[1]}")
        assertEquals(60_000L, salio[1].optLong("ag", -1L), "y cuánto hace, que no depende de la hora del teléfono")
        assertEquals(0L, salio[0].optLong("ag", -1L), "la primera, recién tomada")
    }

    @Test fun laPrimeraQueDaElTelefonoPuedeSerVieja() {
        busca(); gps(200_000L) // Android entrega la última que tenía guardada
        assertEquals(200_000L, salio.single().optLong("ag", -1L))
    }
}
