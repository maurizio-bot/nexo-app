import com.nexo.ble.AtRestManifiesto
import com.nexo.ble.AtRestStore
import java.io.File
import java.io.IOException
import java.nio.file.Files
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import kotlin.test.*

/**
 * P3·S4 tanda 1 (diseño r2 `docs/diseños_grandes/S4_vault_reposo.md`, APROBADO 15-12 11:44 con condiciones a–d): NXE3 con época en el
 * AAD, manifiesto autenticado con ancla fuera del disco, lápidas, contadores en el manifiesto, marcas fail-closed y marca v3.
 */
class AtRestS4Test {
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val dirs = mutableListOf<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-s4").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear(); AtRestManifiesto.TOPE_LAPIDAS = 2000 }
    private fun libro() = AtRestStore.MemBook().also { it.setClosed(); it.setV2() }
    private fun store(d: File, k: SecretKey?, book: AtRestStore.Book = libro()) = AtRestStore.forApp(d, book, { true }) { k }
    private fun f(d: File, n: String) = File(d, n)
    private fun copia(d: File): Map<String, ByteArray> = d.listFiles()!!.filter { it.isFile && !it.name.endsWith(".lock") }.associate { it.name to it.readBytes() }
    private fun restaura(d: File, c: Map<String, ByteArray>) {
        d.listFiles()!!.filter { it.isFile && !it.name.endsWith(".lock") }.forEach { it.delete() }
        c.forEach { (n, b) -> File(d, n).writeBytes(b) }
    }
    private val RED = "nexo_netbg_x.json"     // no crítica: sin ancla
    private val CLAVE = "nexo_identity.json"  // crítica: anclada

    @Test fun s4EscribeNXE3ConLaMagiaNXE2YKidDesconocidoParaLaBuildVieja() {
        // condición c: una build vieja (isV2 = solo la magia; decryptV2 exige kid == 1) lo ve «NXE2» de llave desconocida y lo niega
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write(CLAVE, "yo")
        val b = f(d, CLAVE).readBytes()
        assertEquals("NXE2", String(b, 0, 4, Charsets.US_ASCII))
        assertNotEquals(AtRestStore.KID, b[4])
        assertTrue(AtRestStore.isV3(b)); assertFalse(AtRestStore.isV2(b))
        assertFailsWith<IOException> { AtRestStore.decryptV2(k, CLAVE, b) }
        assertEquals("yo", s.read(CLAVE))
    }

    @Test fun s4NXE3ViejoCopiadoEncimaNoAbre() {
        val d = tmp(); val k = key(); val s = store(d, k); val danados = mutableListOf<String>(); s.onDamaged = { danados.add(it) }
        s.write(RED, "v1"); val viejo = f(d, RED).readBytes()
        s.write(RED, "v2")
        f(d, RED).writeBytes(viejo)
        assertFailsWith<IOException> { s.read(RED) }
        assertTrue(RED in danados)
    }

    @Test fun s4NXE2ViejoEncimaDeNXE3SeNiega() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write(RED, "nuevo")
        f(d, RED).writeBytes(AtRestStore.encryptV2(k, RED, "viejo".toByteArray()))
        assertFailsWith<IOException> { s.read(RED) }
    }

    @Test fun s4NXE2PlantadoConLaMarcaV3SeNiega() {
        val d = tmp(); val k = key(); val b = libro().also { it.setV3() }; val s = store(d, k, b)
        f(d, "nexo_pins.json").writeBytes(AtRestStore.encryptV2(k, "nexo_pins.json", "p".toByteArray()))
        assertFailsWith<IOException> { s.read("nexo_pins.json") }
    }

    @Test fun s4IntercambioDeNombresNoAbre() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write("nexo_groups.json", "g"); s.write("nexo_grp_1.json", "h")
        f(d, "nexo_grp_1.json").writeBytes(f(d, "nexo_groups.json").readBytes())
        assertFailsWith<IOException> { s.read("nexo_grp_1.json") }
    }

    @Test fun s4CaidaEntreArchivoYManifiestoNoEsAtaque() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write(RED, "a")
        val e = s.manifiesto.epoca(RED)!!
        f(d, RED).writeBytes(AtRestStore.encryptV3(k, RED, "b".toByteArray(), e + 1)) // el archivo llegó; el manifiesto no
        assertEquals("b", s.read(RED))
        assertEquals(e + 1, s.manifiesto.epoca(RED)) // reparado
        s.write(RED, "c"); assertEquals("c", s.read(RED))
    }

    @Test fun s4CaidaEntreAliasYManifiestoNoEsAtaque() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a") // anclada
        val g = b.anclas().max()
        b.setAncla(g + 1) // alias G' creado; caída antes de publicar el manifiesto G' (el viejo sigue vivo)
        assertEquals("a", s.read(CLAVE))
        s.write(RED, "x"); assertEquals("x", s.read(RED))
        s.write(CLAVE, "b"); assertEquals("b", s.read(CLAVE))
        assertEquals(1, b.anclas().size)
    }

    @Test fun s4V1_CaidaEnElAnclaPeriodicaTrasNoCriticasSeLee() {
        // validador v1 (13:10): escritura crítica (alias G), 3 no críticas (manifiesto G+3), alias G+4 creado y caída antes de publicar
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); s.write(RED, "1"); s.write(RED, "2"); s.write(RED, "3")
        b.setAncla(b.anclas().max() + 4)
        val s2 = store(d, k, b) // el teléfono vuelve a arrancar
        assertEquals("3", s2.read(RED)); assertEquals("a", s2.read(CLAVE))
        s2.write(RED, "4"); assertEquals("4", s2.read(RED))
    }

    @Test fun s4V1_UnSoloAliasYManifiestoViejoEsRollback() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); val viejo = copia(d)
        s.write(CLAVE, "b") // ancla nueva; el alias viejo se suelta
        assertEquals(1, b.anclas().size)
        restaura(d, viejo)
        val s2 = store(d, k, b)
        assertFailsWith<IOException> { s2.read(CLAVE) }
    }

    @Test fun s4CondicionA_CaidaEntreBakYPrincipalMandaElDeMayorG() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write(RED, "1"); val principalViejo = f(d, AtRestManifiesto.NOMBRE).readBytes()
        s.write(RED, "2")
        f(d, AtRestManifiesto.NOMBRE).writeBytes(principalViejo) // el .bak llegó con G+1; el principal se quedó en G
        assertEquals("2", s.read(RED))
        s.write(RED, "3"); assertEquals("3", s.read(RED))
    }

    @Test fun s4ManifiestoViejoConAnclaInferiorEsRollback() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write(CLAVE, "a"); s.write(RED, "r")
        val foto = copia(d)
        s.write(CLAVE, "b") // ancla nueva
        restaura(d, foto)
        assertFailsWith<IOException> { s.read(CLAVE) }
        assertFailsWith<IOException> { s.read(RED) }
        assertFailsWith<IOException> { s.write(RED, "z") }
        assertEquals(AtRestManifiesto.Estado.ROLLBACK, s.manifiesto.estado())
    }

    @Test fun s4RollbackDeLaCarpetaDentroDeLaVentanaYFuera() {
        // límite dicho tal cual: dentro de la ventana (sin ancla desde la foto) no se detecta; tras un ancla (crítica o pausa), sí
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write(CLAVE, "a"); s.write(RED, "1")
        val foto = copia(d)
        s.write(RED, "2")
        restaura(d, foto)
        assertEquals("1", s.read(RED))
        s.write(RED, "2"); s.anclar() // onPause
        restaura(d, foto)
        assertFailsWith<IOException> { s.read(RED) }
    }

    @Test fun s4ManifiestoAusenteConV3_SeRehaceDelBak() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); b.setV3()
        f(d, AtRestManifiesto.NOMBRE).delete()
        assertEquals("a", s.read(CLAVE))
        s.write(CLAVE, "b"); assertEquals("b", s.read(CLAVE))
        assertTrue(f(d, AtRestManifiesto.NOMBRE).exists())
    }

    @Test fun s4ManifiestoAusenteConV3SinBak_SoloLecturaYAviso() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); b.setV3()
        f(d, AtRestManifiesto.NOMBRE).delete(); f(d, AtRestManifiesto.BAK).delete()
        assertEquals("a", s.read(CLAVE)) // se exporta lo que autentica
        assertFailsWith<IOException> { s.write(CLAVE, "b") } // no se escribe
        assertTrue(f(d, CLAVE).exists()) // nunca se borra nada
        val avisos = mutableListOf<String>(); s.onDamaged = { avisos.add(it) }
        val r = s.migrate()
        assertEquals("incompleto", r.manifiesto); assertTrue(AtRestManifiesto.NOMBRE in avisos)
    }

    @Test fun s4ArchivoBorradoFrenteALapida() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write("nexo_pins.json", "p"); val viejo = f(d, "nexo_pins.json").readBytes()
        assertTrue(s.delete("nexo_pins.json"))
        assertNull(s.read("nexo_pins.json")) // borrado legítimo = vacío
        f(d, "nexo_pins.json").writeBytes(viejo) // replantado bajo la lápida
        assertFailsWith<IOException> { s.read("nexo_pins.json") }
        s.write("nexo_pins.json", "q"); assertEquals("q", s.read("nexo_pins.json")) // recrear vale
        f(d, "nexo_pins.json").delete() // borrado selectivo por fuera
        val e = assertFailsWith<IOException> { s.read("nexo_pins.json") }
        assertTrue(e.message!!.contains("REPOSO_FALTA"))
    }

    // S5 resto (docs/diseños_grandes/s5_resto.md): con el manifiesto ilegible o vuelto atrás ya no se sabe qué está vivo; si ya hubo NXE3
    // (v3), falta = REPOSO_FALTA + aviso (falla cerrado y visible), nunca «vacío»; sin v3 (instalación vieja o primera vez), como antes.
    private fun dañaManifiesto(d: File) = listOf(AtRestManifiesto.NOMBRE, AtRestManifiesto.BAK).forEach { n ->
        f(d, n).takeIf { it.exists() }?.let { it.writeBytes(it.readBytes().also { b -> for (i in 8 until b.size) b[i] = (b[i].toInt() xor 0x5a).toByte() }) } }
    @Test fun s5rA_V3ManifiestoDañadoYArchivoBorrado_EsFalta() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); s.write(RED, "r"); b.setV3()
        dañaManifiesto(d); f(d, CLAVE).delete()
        val avisos = mutableListOf<String>(); s.onDamaged = { avisos.add(it) }
        assertTrue(assertFailsWith<IOException> { s.read(CLAVE) }.message!!.contains("REPOSO_FALTA"))
        assertTrue(CLAVE in avisos)
        assertTrue(f(d, RED).exists()) // nunca se borra nada
    }
    @Test fun s5rA2_V3AnclaIlegibleYArchivoBorrado_EsFalta() {
        val d = tmp(); val k = key(); val m = libro(); var rota = false
        val b = object : AtRestStore.Book by m { override fun anclas(): List<Long> = if (rota) throw IOException("Keystore") else m.anclas(); override fun v3() = true }
        val s = store(d, k, b); s.write(RED, "r")
        rota = true; f(d, RED).delete()
        assertTrue(assertFailsWith<IOException> { s.read(RED) }.message!!.contains("REPOSO_FALTA"))
    }
    @Test fun s5rB_SinV3ManifiestoDañadoYArchivoBorrado_SigueVacio() {
        val d = tmp(); val k = key(); val s = store(d, k)
        s.write(CLAVE, "a"); dañaManifiesto(d); f(d, CLAVE).delete()
        assertNull(s.read(CLAVE))
    }
    @Test fun s5rC_V3ManifiestoVueltoAtrasYArchivoBorrado_EsFalta() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); s.write(RED, "r"); b.setV3()
        val foto = copia(d); s.write(CLAVE, "b") // ancla nueva
        restaura(d, foto); f(d, RED).delete()
        assertEquals(AtRestManifiesto.Estado.ROLLBACK, s.manifiesto.estado())
        assertTrue(assertFailsWith<IOException> { s.read(RED) }.message!!.contains("REPOSO_FALTA"))
    }
    @Test fun s5rE_NoSeConV3_ArranqueNoSeTrabaYAvisaUnaVez() {
        // c1 revisora: con NO_SE todo archivo que nunca existió da REPOSO_FALTA; quien lee opcionales lo atrapa y sigue (sin bucle) y onDamaged avisa UNA vez
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); b.setV3(); val foto = copia(d); s.write(CLAVE, "b"); restaura(d, foto)
        assertEquals(AtRestManifiesto.Estado.ROLLBACK, s.manifiesto.estado())
        var avisos = 0; s.onDamaged = { avisos++ }
        var atrapados = 0
        for (n in listOf("nexo_a.json", "nexo_b.json", "nexo_c.json", "nexo_a.json")) { try { s.read(n) } catch (e: IOException) { assertTrue(e.message!!.contains("REPOSO_FALTA")); atrapados++ } }
        assertEquals(4, atrapados); assertEquals(1, avisos)
    }
    @Test fun s5rD_V3ManifiestoBienYNombreNuncaEscrito_SigueVacio() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write(CLAVE, "a"); b.setV3()
        assertNull(s.read("nexo_nunca.json")) // con el manifiesto legible, lo que nunca existió sigue siendo vacío
    }

    @Test fun s4CondicionD_TopeDeLapidas() {
        val d = tmp(); val k = key(); val s = store(d, k); AtRestManifiesto.TOPE_LAPIDAS = 2
        for (i in 1..4) { s.write("nexo_att_$i", "x"); s.delete("nexo_att_$i") }
        assertNull(s.manifiesto.epoca("nexo_att_1")); assertNull(s.manifiesto.epoca("nexo_att_2"))
        assertEquals(-1L, s.manifiesto.epoca("nexo_att_4"))
    }

    @Test fun s4MigraNXE2aNXE3YPoneV3() {
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        f(d, CLAVE).writeBytes(AtRestStore.encryptV2(k, CLAVE, "i".toByteArray()))
        f(d, "nexo_pins.json").writeBytes(AtRestStore.encryptV2(k, "nexo_pins.json", "p".toByteArray()))
        val r = s.migrate()
        assertEquals(2, r.nxe3); assertTrue(b.v3()); assertTrue(r.v3)
        assertTrue(AtRestStore.isV3(f(d, CLAVE).readBytes()))
        assertEquals("i", s.read(CLAVE)); assertEquals("p", s.read("nexo_pins.json"))
    }

    @Test fun s4MigracionInterrumpidaNoPoneV3() {
        val d = tmp(); val k = key()
        val b = object : AtRestStore.Book by libro() { override fun setAncla(g: Long) { throw IOException("Keystore") } }
        val s = store(d, k, b)
        f(d, CLAVE).writeBytes(AtRestStore.encryptV2(k, CLAVE, "i".toByteArray())) // crítica: necesita ancla → falla
        f(d, "nexo_pins.json").writeBytes(AtRestStore.encryptV2(k, "nexo_pins.json", "p".toByteArray()))
        val r = s.migrate()
        assertFalse(b.v3()); assertEquals(1, r.nxe2)
        assertEquals("i", s.read(CLAVE)) // el archivo llegó sin su manifiesto (época 1): se lee y se repara
    }

    @Test fun s4KeystoreQueLanzaEnLaMigracionFallaCerradoYNoPoneMarcas() {
        val d = tmp(); val k = key(); val base = libro()
        val b = object : AtRestStore.Book by base {
            override fun v3(): Boolean = throw IOException("Keystore"); override fun anclas(): List<Long> = throw IOException("Keystore")
            override fun setV3() { fail("no debe poner v3") }
        }
        val s = store(d, k, b)
        f(d, "nexo_pins.json").writeBytes(AtRestStore.encryptV2(k, "nexo_pins.json", "p".toByteArray()))
        val r = s.migrate()
        assertEquals(0, r.nxe3); assertTrue(AtRestStore.isV2(f(d, "nexo_pins.json").readBytes()))
        assertFailsWith<IOException> { s.write("nexo_pins.json", "q") } // sin ancla legible no se escribe
    }

    @Test fun s4BookQueLanzaNiegaClaroYNXE1() {
        val d = tmp(); val k = key()
        val b = object : AtRestStore.Book {
            override fun closed(): Boolean = throw IOException("Keystore"); override fun setClosed() {}
            override fun v2(): Boolean = throw IOException("Keystore")
        }
        val s = store(d, k, b)
        f(d, "nexo_pins.json").writeText("plantado")
        f(d, "nexo_groups.json").writeBytes(AtRestStore.encrypt(k, "g".toByteArray()))
        assertFailsWith<IOException> { s.read("nexo_pins.json") }
        assertFailsWith<IOException> { s.read("nexo_groups.json") }
    }

    @Test fun s4BorrarIntentosNoReiniciaLaCuenta() {
        val d = tmp(); val k = key(); val s = store(d, k, AtRestStore.MemBook().also { it.setClosed() })
        f(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray())) // abre: prueba la clave (KCV)
        f(d, "nexo_groups.json").writeBytes(AtRestStore.MAGIC + ByteArray(40) { 7 }) // NXE1 que no abre
        var r = s.migrate(); assertEquals(1, r.nxe1)
        for (i in 2..AtRestStore.CUARENTENA_TRAS) { f(d, AtRestStore.INTENTOS).delete(); r = s.migrate() }
        assertEquals(1, r.cuarentena)
    }

    @Test fun s4CarreraEntreProcesosNoEsRollback() {
        // CAMBIOS 1 (revisora 12:27): otro proceso escribe archivo y manifiesto entre nuestra lectura del archivo y la de la vista
        val d = tmp(); val k = key(); val b = libro(); val a = store(d, k, b); val otro = store(d, k, b)
        a.write(RED, "1"); a.write(RED, "2")
        var una = true; val danados = mutableListOf<String>(); a.onDamaged = { danados.add(it) }
        a.onRead = { if (una) { una = false; otro.write(RED, "3"); otro.write(RED, "4") } }
        assertEquals("4", a.read(RED))
        assertTrue(danados.isEmpty())
    }

    @Test fun s4BorrarSinClaveNoBorraUnCifrado() {
        // CAMBIOS 2 (revisora 12:27): sin clave no hay lápida; borrar dejaría un REPOSO_FALTA falso
        val d = tmp(); val k = key(); val b = libro(); val s = store(d, k, b)
        s.write("nexo_pins.json", "p")
        val sinClave = store(d, null, b)
        assertFailsWith<IOException> { sinClave.delete("nexo_pins.json") }
        assertEquals("p", s.read("nexo_pins.json"))
    }

    @Test fun s4CosteDelAncla() {
        val d = tmp(); val k = key(); val s = store(d, k)
        val t0 = System.nanoTime(); repeat(100) { s.write(CLAVE, "x$it") }
        println("S4 ancla+escritura crítica ×100: ${(System.nanoTime() - t0) / 100_000}µs/u" + AtRestStore.syncLinea())
        assertEquals("x99", s.read(CLAVE))
    }

    // P7·S-4 pieza a (A37, 21-12): fail-open por preferencias. «Activado» y «se puede crear DEK» salen también del DISCO (manifiesto o
    // archivo NXE), no solo de la preferencia «dek» que quien escribe los archivos de la app también puede borrar.
    @Test fun s4aActivadoSaleDelDiscoSinLaPreferencia() {
        val vacio = tmp(); assertFalse(AtRestStore.activado(false, vacio), "teléfono sin cifrado: sigue en claro")
        val claro = tmp(); f(claro, "nexo_pins.json").writeText("{}"); assertFalse(AtRestStore.activado(false, claro))
        val cif = tmp(); f(cif, "nexo_pins.json").writeBytes(AtRestStore.encryptV3(key(), "nexo_pins.json", "p".toByteArray(), 1))
        assertTrue(AtRestStore.activado(false, cif), "pref «dek» borrada con un NXE en disco: sigue cerrado")
        val mf = tmp(); f(mf, AtRestManifiesto.NOMBRE).writeBytes(ByteArray(40) { 1 }); assertTrue(AtRestStore.activado(false, mf))
        assertTrue(AtRestStore.activado(true, vacio))
    }
    @Test fun s4aNoSeCreaDekNuevaEncimaDeDatosCifrados() {
        val cif = tmp(); f(cif, "nexo_groups.json").writeBytes(AtRestStore.encrypt(key(), "g".toByteArray()))
        assertFalse(AtRestStore.puedeCrearDek(cif), "DEK perdida: no se crea otra encima (se avisa)")
        assertTrue(AtRestStore.puedeCrearDek(tmp()))
    }
    @Test fun s4aIntentosInfladosEnClaroNoAdelantanLaCuarentena() {
        val d = tmp(); val k = key(); val s = store(d, k, AtRestStore.MemBook().also { it.setClosed() })
        f(d, "nexo_pins.json").writeBytes(AtRestStore.encrypt(k, "p".toByteArray()))
        f(d, "nexo_groups.json").writeBytes(AtRestStore.MAGIC + ByteArray(40) { 7 })
        var r = s.migrate(); assertEquals(1, r.nxe1)
        assertEquals(AtRestManifiesto.Estado.OK, AtRestManifiesto(d, { AtRestStore.MemBook().also { it.setClosed() } }, { k }).estado())
        f(d, AtRestStore.INTENTOS).writeText("{\"nexo_groups.json\":99}")
        r = s.migrate(); assertEquals(0, r.cuarentena, "con el manifiesto bien manda solo la cuenta autenticada")
    }
    @Test fun s4aFuenteAtRestKeyUsaElDisco() {
        val k = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/AtRestKey.kt").readText()
        assertTrue(Regex("""fun everEnabled[^\n]*AtRestStore\.activado\(""").containsMatchIn(k), "everEnabled = pref O disco (AtRestStore.activado)")
        assertTrue(k.contains("AtRestStore.puedeCrearDek("), "get(create) no crea DEK nueva con datos cifrados en disco")
    }
    // P7·S-4 a, v2 del validador / (2) de la revisora: Keystore que lanza de forma TRANSITORIA → 3 intentos con espera corta (≤ 2 s en
    // total) antes de fallar cerrado; una llave invalidada para siempre (KeyPermanentlyInvalidated/UnrecoverableKey) no reintenta
    @Test fun s4aKeystoreTransitorioReintentaYElPermanenteNo() {
        var n = 0
        assertEquals(7, AtRestStore.reintentar(longArrayOf(1, 1)) { n++; if (n < 3) throw IllegalStateException("ocupado"); 7 })
        assertEquals(3, n)
        n = 0; assertFailsWith<IllegalStateException> { AtRestStore.reintentar(longArrayOf(1, 1)) { n++; throw IllegalStateException("x") } }
        assertEquals(3, n, "tres intentos y falla cerrado")
        n = 0; assertFailsWith<java.security.UnrecoverableKeyException> { AtRestStore.reintentar(longArrayOf(1, 1)) { n++; throw java.security.UnrecoverableKeyException("p") } }
        assertEquals(1, n, "permanente: sin reintento")
        assertTrue(AtRestStore.ESPERAS_KS.sum() <= 2000, "≤ 2 s en total")
        val k = File("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/AtRestKey.kt").readText()
        assertTrue(Regex("""AtRestStore\.reintentar""").findAll(k).count() >= 4, "marcas v2, cerrado, v3 y la clave van con reintento")
    }
}
