import com.nexo.ble.GwHora
import com.nexo.ble.GwRecip
import com.nexo.ble.GwRecipCaja
import org.json.JSONObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * F-150: GwRecip.kt da lo mismo que la regla de la app (src/net/gw_recip.js, tests/sim/gwrecipvec.js) con los vectores comunes
 * tests/vectores/gw_recip.json.
 */
class GwRecipTest {
    private val v = JSONObject(File("../vectores/gw_recip.json").readText())

    @Test fun constantes() {
        assertEquals(v.getInt("FALLAS"), GwRecip.FALLAS)
        assertEquals(v.getInt("VENTANA_DIAS"), GwRecip.VENTANA_DIAS)
        assertEquals(v.getInt("SEMANAS_MAX"), GwRecip.SEMANAS_MAX)
        assertEquals(v.getInt("BYTES_DIA"), GwRecip.BYTES_DIA); assertEquals(v.getInt("LEVANTA_DIAS"), GwRecip.LEVANTA_DIAS); assertEquals(v.getInt("NUEVA_DIAS"), GwRecip.NUEVA_DIAS)
    }

    @Test fun vectores() {
        val casos = v.getJSONArray("casos")
        assertTrue(casos.length() >= 22)
        for (i in 0 until casos.length()) {
            val c = casos.getJSONObject(i); val pasos = c.getJSONArray("pasos")
            var r = GwRecip("")
            for (j in 0 until pasos.length()) {
                val p = pasos.getJSONArray(j); val n = c.getString("n") + " · paso $j $p"
                when (p.getString(0)) {
                    "guarda" -> r = GwRecip(r.texto())
                    "bt" -> r.bt(p.getBoolean(1), p.getBoolean(2), p.getBoolean(3))
                    "presto" -> r.presto(p.getInt(1), p.optString(2))
                    "visto" -> r.visto()
                    "nace" -> r.nace(p.getInt(1), p.getString(2), p.optBoolean(3, true)); "fija" -> r.fija(p.getInt(1))
                    "soy" -> r.soy(p.getString(1))
                    "limitado" -> assertEquals(p.getBoolean(2), r.limitado(p.getInt(1)), n)
                    "aviso" -> assertEquals(p.getBoolean(2), r.aviso(p.getInt(1)), n)
                    "falla" -> assertEquals(p.getBoolean(3), r.falla(p.getInt(1), p.getInt(2)), n)
                    "pidio" -> assertEquals(p.getBoolean(2), r.pidio(p.getInt(1)), n)
                    "abre" -> assertEquals(p.getBoolean(2), r.abre(p.getInt(1)), n)
                    "recortado" -> assertEquals(p.getBoolean(2), r.recortado(p.getInt(1)), n)
                    "queda" -> assertEquals(p.getInt(2), r.queda(p.getInt(1)), n)
                    "gasta" -> assertEquals(p.getInt(4), r.gasta(p.getInt(1), p.getString(2), p.getInt(3)), n)
                    "semanas" -> assertEquals(p.getInt(1), r.semanas(), n)
                    else -> fail("operación desconocida en los vectores: $n")
                }
            }
        }
    }

    @Test fun loGuardadoRotoEmpiezaDeCero() {
        for (t in listOf("", "{", "null", "[]", "{\"f\":\"x\",\"h\":{},\"s\":-3}")) {
            val r = GwRecip(t)
            assertFalse(r.recortado(100), t); assertEquals(0, r.semanas(), t)
        }
    }

    // ---- el sitio guardado (GwRecipCaja): lo comparten las dos instancias del puente nativo y la app ----
    private class Disco { @Volatile var t = ""; var escrituras = 0 }
    private fun caja(d: Disco, dia: () -> Int) = GwRecipCaja({ d.t }, { d.t = it; d.escrituras++ }, dia)

    @Test fun dosInstanciasCuentanLoMismo() {
        val d = Disco(); var hoy = 100
        val a = caja(d) { hoy }; val b = caja(d) { hoy }
        a.falla(); b.falla(); hoy = 101; b.falla(); a.falla()
        assertFalse(a.foto().getBoolean("recortado"))
        hoy = 102; assertTrue(b.falla(), "el tercer día, lo apunte quien lo apunte")
        val f = a.foto()
        assertTrue(f.getBoolean("recortado")); assertTrue(f.getBoolean("aviso")); assertEquals(GwRecip.BYTES_DIA, f.getInt("queda")); assertEquals(1, f.getInt("semanas"))
        a.presto()
        assertFalse(b.foto().getBoolean("recortado")); assertEquals(-1, b.foto().getInt("queda"))
    }

    /** La cuenta nueva la dice la app al crearla; con otra cuenta puesta después (recuperada o pasada de otro teléfono) ya no es nueva. */
    @Test fun cuentaNuevaHastaElPrimerPrestamo() {
        val d = Disco(); var hoy = 100; val a = caja(d) { hoy }; val b = caja(d) { hoy }
        assertFalse(a.foto().getBoolean("recortado"), "la de quien ya la tenía al actualizar")
        a.nace("nxa"); val f = b.foto("nxa")
        assertTrue(f.getBoolean("recortado")); assertTrue(f.getBoolean("nueva")); assertFalse(f.getBoolean("aviso")); assertEquals(0, f.getInt("semanas")); assertEquals(GwRecip.BYTES_DIA, f.getInt("queda"))
        b.gasta("x", 200); assertEquals(GwRecip.BYTES_DIA - 200, a.foto("nxa").getInt("queda"))
        assertFalse(a.foto("nxvieja").getBoolean("recortado")); assertFalse(b.foto("nxa").getBoolean("recortado"), "queda guardado")
        a.nace("nxa"); b.presto("nxb"); assertFalse(a.foto("nxa").getBoolean("recortado"))
    }

    /** Con la fecha del teléfono un mes atrás y sin red al crear la cuenta, los siete días ya salían cumplidos en cuanto se sabía la hora. */
    @Test fun laFechaAtrasadaNoSaltaLosSieteDias() {
        val utc = java.util.TimeZone.getTimeZone("UTC"); val dia = 86_400_000L; val hoy = 1_798_000_000_000L; val h = GwHora(""); var tel = hoy - 30 * dia; var el = 1000L
        val d = Disco(); val a = GwRecipCaja({ d.t }, { d.t = it }, { h.dia(tel, el, 5, utc) }, segura = { h.segura() })
        a.nace("nxa"); assertTrue(a.foto("nxa").getBoolean("nueva"))
        tel = hoy; el += 60_000; assertTrue(a.foto("nxa").getBoolean("nueva"), "poner la fecha bien, sin comprobar")
        h.comprobada(hoy, tel, el, 5); assertTrue(a.foto("nxa").getBoolean("nueva"), "un relé le dice la hora de verdad")
        el += 6 * dia; tel += 6 * dia; assertTrue(a.foto("nxa").getBoolean("nueva")); el += dia; tel += dia; assertFalse(a.foto("nxa").getBoolean("nueva"), "a los siete días de verdad, ya no")
    }

    /** F-178: la cuenta de archivos vive en el mismo sitio; el mes solo cambia con la hora dicha por alguien más que este teléfono. */
    @Test fun laCuentaDeArchivosSeGuardaYSoloSeRenuevaConHoraDeOtro() {
        var t = ""; var mes = Pair(24_324, false); val mb = 1_048_576L
        fun c() = GwRecipCaja({ "" }, { }, { 100 }, leeCuenta = { t }, guardaCuenta = { t = it }, mes = { mes })
        assertEquals(25 * mb, c().cuenta().getLong("tiene")); assertTrue(c().archivoAbre("a", 20 * mb)); assertFalse(c().archivoAbre("b", 6 * mb), "lo apartado no se gasta dos veces")
        assertEquals(20 * mb, c().archivoUsa("a", 30 * mb)); c().archivoCierra("a"); assertEquals(5 * mb, c().cuenta().getLong("tiene")); assertEquals(20 * mb, c().cuenta().getLong("usado"))
        mes = Pair(24_325, false); assertEquals(5 * mb, c().cuenta().getLong("tiene"), "la fecha del teléfono no renueva"); c().presta(3 * mb); assertEquals(8 * mb, c().cuenta().getLong("tiene"))
        mes = Pair(24_325, true); assertEquals(28 * mb, c().cuenta().getLong("tiene"), "el regalo se renueva y lo prestado se conserva"); assertEquals(0L, c().cuenta().getLong("usado"))
        assertTrue(c().bolsa(10 * mb)); assertFalse(c().bolsa(1)); assertTrue(c().datos(100 * mb)); assertFalse(c().datos(1))
    }

    @Test fun borrarLaCuentaLoBorraTodo() {
        val d = Disco(); var hoy = 100; val a = caja(d) { hoy }
        a.falla(); hoy = 101; a.falla(); hoy = 102; a.falla()
        d.t = "" // PluginMove vacía la preferencia
        assertFalse(a.foto().getBoolean("recortado"), "nada de antes se queda en la memoria del proceso")
    }

    @Test fun noEscribeSiNadaCambia() {
        val d = Disco(); val a = caja(d) { 100 }
        a.falla(); val n = d.escrituras
        repeat(50) { a.falla(); a.foto(); a.abre() }
        assertEquals(n, d.escrituras)
    }

    @Test fun variosHilosNoPierdenGasto() {
        val d = Disco(); var hoy = 100; val a = caja(d) { hoy }
        a.falla(); hoy = 101; a.falla(); hoy = 102; a.falla()
        val hilos = (0 until 4).map { h -> Thread { for (i in 0 until 25) a.gasta("h$h-$i", 10) } }
        hilos.forEach { it.start() }; hilos.forEach { it.join() }
        assertEquals(GwRecip.BYTES_DIA - 1000, a.foto().getInt("queda"))
    }

    @Test fun elDiaEsElDelCalendarioLocal() {
        val mx = java.util.TimeZone.getTimeZone("America/Mexico_City")
        val t = java.time.ZonedDateTime.of(2026, 12, 25, 23, 59, 0, 0, mx.toZoneId()).toInstant().toEpochMilli()
        val dia = java.time.LocalDate.of(2026, 12, 25).toEpochDay().toInt()
        assertEquals(dia, GwRecip.dia(t, mx)); assertEquals(dia + 1, GwRecip.dia(t + 60_000, mx))
        assertEquals(dia + 1, GwRecip.dia(t, java.util.TimeZone.getTimeZone("UTC")))
    }

    // ---- lo que cada persona sube por mi internet (GwRecipCaja.sube): una sola cuenta para la app y las dos instancias nativas ----
    @Test fun loQueSubeCadaPersonaSeGuardaPorDia() {
        val g = Disco(); var hoy = 100
        val a = GwRecipCaja({ "" }, { }, { hoy }, { g.t }, { g.t = it }); val b = GwRecipCaja({ "" }, { }, { hoy }, { g.t }, { g.t = it })
        assertEquals(500, a.sube("nxaaaaaaaa", 500)); assertEquals(700, b.sube("nxaaaaaaaa", 200)); assertEquals(10, b.sube("nxbbbbbbbb", 10))
        assertEquals(700, a.sube("nxaaaaaaaa", 0), "con 0 solo se lee")
        hoy = 101; assertEquals(0, a.sube("nxaaaaaaaa", 0)); assertEquals(5, a.sube("nxaaaaaaaa", 5))
        for (i in 0..400) a.sube("nx" + i.toString().padStart(8, '0'), 1)
        assertTrue(g.t.length < 12_000, "no crece sin fin"); assertEquals(5, a.sube("nxaaaaaaaa", 0), "sale antes quien menos subió")
        g.t = "roto{"; assertEquals(3, a.sube("nxaaaaaaaa", 3))
    }

    // ---- comprobante de app oficial ----
    @Test fun elComprobanteDura30DiasYSePideTresVecesAlDia() {
        val g = Disco(); val p = Disco(); var hoy = 100; val a = "nxaaaaaaaa"
        fun c() = GwRecipCaja({ "" }, { }, { hoy }, { g.t }, { g.t = it }, leePrueba = { p.t }, guardaPrueba = { p.t = it })
        fun GwRecipCaja.pide(x: String) = tocaPedir(x).also { if (it) pedido(x) }
        assertFalse(c().tocaPedir(a)); c().sube(a, 25_599); assertFalse(c().tocaPedir(a)); c().sube(a, 1); assertTrue(c().tocaPedir(a), "mirar no gasta"); repeat(3) { assertTrue(c().pide(a)) }; assertFalse(c().pide(a), "tres al día")
        hoy = 101; assertFalse(c().tocaPedir(a), "otro día, otra cuenta"); c().sube(a, 30_000); assertTrue(c().tocaPedir(a)); assertFalse(c().comprobado(a))
        c().prueba(a); assertTrue(c().comprobado(a)); assertFalse(c().comprobado("nxbbbbbbbb")); hoy = 130; assertTrue(c().comprobado(a)); c().sube(a, 30_000); assertFalse(c().tocaPedir(a)); hoy = 131; assertFalse(c().comprobado(a))
        hoy = 50; assertFalse(c().comprobado(a), "apuntado en el futuro"); p.t = "roto{"; assertFalse(c().comprobado(a))
        for (i in 0..400) c().prueba("nx" + i.toString().padStart(8, '0')); assertTrue(p.t.length < 12_000, "no crece sin fin")
    }

    // ---- cuándo le fueron los datos por última vez, y si hoy usó internet de otros (GwCulpa) ----
    @Test fun recuerdaCuandoLeFueronLosDatos() {
        var v = 0; var hoy = 100; var n = 0
        fun c() = GwRecipCaja({ "" }, { }, { hoy }, leeDatos = { v }, guardaDatos = { v = it; n++ })
        assertEquals(0, c().diasSinDatos(), "sin dato se empieza a contar hoy"); hoy = 105; assertEquals(5, c().diasSinDatos())
        c().datosVan(); c().datosVan(); assertEquals(0, c().diasSinDatos()); assertEquals(2, n, "una escritura al día")
        hoy = 90; assertEquals(0, c().diasSinDatos(), "reloj hacia atrás: a favor")
    }

    @Test fun sabeSiHoyUsoInternetDeOtros() {
        val d = Disco(); var hoy = 100; val a = caja(d) { hoy }
        assertFalse(a.usoHoy()); a.pidio(); assertTrue(a.usoHoy()); hoy = 101; assertFalse(a.usoHoy())
    }

    /** Red que funciona y ningún relé abre por datos: se cuenta desde la primera vez que se vio así, y se borra al abrir uno por datos. */
    @Test fun cuantosDiasLlevaSinAbrirUnRelePorDatos() {
        var v = ""; var hoy = 20000
        fun c() = GwRecipCaja({ "" }, { }, { hoy }, leeRele = { v }, guardaRele = { v = it })
        assertEquals(0 to false, c().sinRele()); hoy += 3; c().rele(false)
        hoy += 5; assertEquals(8 to true, c().sinRele(), "por Wi-Fi sí abrió en ese tiempo")
        c().rele(true); assertEquals(0 to false, c().sinRele(), "abrió por datos: vuelve a empezar")
        hoy += 9; assertEquals(9 to false, c().sinRele(), "lo de Wi-Fi era de antes")
        hoy -= 100; assertEquals(0 to false, c().sinRele(), "la fecha se movió hacia atrás")
    }

    /** Cerrarla a la fuerza (o quitarle el permiso) el mismo día en que pidió y no ha prestado: como apagar el Bluetooth. */
    @Test fun cerrarlaALaFuerzaTrasPedirCuenta() {
        val d = Disco(); var hoy = 20000; val c = caja(d) { hoy }
        c.bt(true, false, true)
        assertFalse(c.cierre(20000)); assertFalse(d.t.contains("\"f\":[20000]"), "no había pedido")
        for (i in 0..2) {
            c.pidio(); assertFalse(c.cierre(hoy - 1), "ese cierre fue antes de pedir")
            assertEquals(i == 2, c.cierre(hoy), "tres días distintos: recorte"); assertFalse(c.cierre(hoy), "el mismo cierre no cuenta dos veces"); hoy++
        }
    }
    @Test fun siPrestoAntesDeCerrarlaNoCuenta() {
        val d = Disco(); val c = caja(d) { 20000 }; c.bt(true, false, true); c.pidio(); c.presto(); c.cierre(20000)
        assertTrue(d.t.contains("\"f\":[]"))
    }
}
